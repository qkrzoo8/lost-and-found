const { setup } = require('./helpers');

describe('분실물 등록·조회', () => {
  test('로그인하지 않으면 등록할 수 없다 (401)', async () => {
    const t = setup();
    const res = await t.api().post('/api/items').send({ title: '우산' });
    expect(res.status).toBe(401);
    expect(t.db.prepare('SELECT COUNT(*) n FROM items').get().n).toBe(0);
  });

  test('필수값이 빠지면 400 과 이유를 돌려준다', async () => {
    // 준비: 로그인한 학생
    const t = setup();
    const kim = await t.user('kim');
    // 수행: 습득 장소 없이 등록
    const res = await t.api().post('/api/items').set('Authorization', kim.auth)
      .send({ title: '우산', category: '기타', found_at: '2026-12-10', secret_detail: '손잡이 이니셜' });
    // 예상: 400, 무엇이 빠졌는지 메시지에 있음, 저장 안 됨
    expect(res.status).toBe(400);
    expect(res.body.message).toContain('습득 장소');
    expect(t.db.prepare('SELECT COUNT(*) n FROM items').get().n).toBe(0);
  });

  test('다른 학생의 상세 조회 응답에는 secret_detail 이 없다', async () => {
    // 준비: kim 이 등록, lee 는 다른 학생, admin 은 관리자
    const t = setup();
    const kim = await t.user('kim');
    const lee = await t.user('lee');
    const admin = await t.user('admin', 'ADMIN');
    const item = await t.createItem(kim);

    // 수행·예상: lee 와 비로그인 → 숨긴 특징 없음
    const asLee = await t.api().get(`/api/items/${item.id}`).set('Authorization', lee.auth);
    expect(asLee.status).toBe(200);
    expect(asLee.body).not.toHaveProperty('secret_detail');
    const asGuest = await t.api().get(`/api/items/${item.id}`);
    expect(asGuest.body).not.toHaveProperty('secret_detail');
    const list = await t.api().get('/api/items').set('Authorization', lee.auth);
    expect(list.body[0]).not.toHaveProperty('secret_detail');

    // 등록자 본인과 관리자 → 보임
    const asKim = await t.api().get(`/api/items/${item.id}`).set('Authorization', kim.auth);
    expect(asKim.body.secret_detail).toBe('안에 영화표 2장');
    const asAdmin = await t.api().get(`/api/items/${item.id}`).set('Authorization', admin.auth);
    expect(asAdmin.body.secret_detail).toBe('안에 영화표 2장');
  });

  test('상태 필터로 목록을 거를 수 있고, 잘못된 상태는 400', async () => {
    const t = setup();
    const kim = await t.user('kim');
    await t.createItem(kim);
    expect((await t.api().get('/api/items?status=STORED')).body).toHaveLength(1);
    expect((await t.api().get('/api/items?status=HANDED_OVER')).body).toHaveLength(0);
    expect((await t.api().get('/api/items?status=LOST')).status).toBe(400);
  });

  test('폐기는 관리자만, 보관 중일 때만 가능하다', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const admin = await t.user('admin', 'ADMIN');
    const item = await t.createItem(kim);

    expect((await t.api().post(`/api/admin/items/${item.id}/dispose`).set('Authorization', kim.auth)).status).toBe(403);
    expect((await t.api().post(`/api/admin/items/${item.id}/dispose`).set('Authorization', admin.auth)).status).toBe(200);
    expect(t.itemRow(item.id).status).toBe('DISPOSED');
    // 이미 폐기된 물건을 다시 폐기 → 409
    expect((await t.api().post(`/api/admin/items/${item.id}/dispose`).set('Authorization', admin.auth)).status).toBe(409);
  });
});

describe('상세 화면의 내 신청 상태', () => {
  test('신청한 학생에게는 my_claim 이 보이고, 안 한 학생에게는 null', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const lee = await t.user('lee');
    const park = await t.user('park');
    const item = await t.createItem(kim);
    await t.claim(lee, item.id);

    const asLee = await t.api().get(`/api/items/${item.id}`).set('Authorization', lee.auth);
    expect(asLee.body.my_claim).toMatchObject({ status: 'REQUESTED' });
    const asPark = await t.api().get(`/api/items/${item.id}`).set('Authorization', park.auth);
    expect(asPark.body.my_claim).toBeNull();
  });
});

describe('검색과 종류 필터', () => {
  async function prepareItems() {
    const t = setup();
    const kim = await t.user('kim');
    await t.createItem(kim, { title: '검은색 지갑', category: '지갑', found_place: '중앙도서관' });
    await t.createItem(kim, { title: '에어팟', category: '전자기기', found_place: '공학관 201호', secret_detail: '고양이 스티커' });
    await t.createItem(kim, { title: '100% 면 목도리', category: '의류', found_place: '학생회관' });
    return t;
  }

  test('검색어는 이름·장소·설명에서 찾는다', async () => {
    const t = await prepareItems();
    expect((await t.api().get('/api/items').query({ q: '공학관' })).body.map((i) => i.title)).toEqual(['에어팟']);
    expect((await t.api().get('/api/items').query({ q: '목도리' })).body).toHaveLength(1);
  });

  test('숨긴 특징으로는 검색되지 않는다', async () => {
    const t = await prepareItems();
    expect((await t.api().get('/api/items').query({ q: '고양이' })).body).toHaveLength(0);
  });

  test('% 같은 특수문자는 글자 그대로 찾는다', async () => {
    const t = await prepareItems();
    expect((await t.api().get('/api/items').query({ q: '%' })).body.map((i) => i.title)).toEqual(['100% 면 목도리']);
  });

  test('종류 필터와 잘못된 종류', async () => {
    const t = await prepareItems();
    expect((await t.api().get('/api/items').query({ category: '전자기기' })).body).toHaveLength(1);
    expect((await t.api().get('/api/items').query({ category: '자동차' })).status).toBe(400);
  });
});

describe('습득 위치', () => {
  const base = { title: '지갑', category: '지갑', found_place: '중앙도서관', found_at: '2026-12-10', secret_detail: '특징' };

  test('전북대 안쪽 좌표는 저장되고 목록에 나온다', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const res = await t.api().post('/api/items').set('Authorization', kim.auth).send({ ...base, found_lat: 35.8476, found_lng: 127.1325 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ found_lat: 35.8476, found_lng: 127.1325 });
    expect((await t.api().get('/api/items')).body[0].found_lat).toBe(35.8476);
  });

  test('위치 없이도 등록할 수 있다 (선택 항목)', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const res = await t.api().post('/api/items').set('Authorization', kim.auth).send(base);
    expect(res.status).toBe(201);
    expect(res.body.found_lat).toBeNull();
  });

  test('서울처럼 먼 곳은 400, 저장 안 됨', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const res = await t.api().post('/api/items').set('Authorization', kim.auth).send({ ...base, found_lat: 37.5665, found_lng: 126.978 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('LOCATION_OUT_OF_RANGE');
    expect(t.db.prepare('SELECT COUNT(*) n FROM items').get().n).toBe(0);
  });

  test('위도만 있거나 숫자가 아니면 400', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const post = (extra) => t.api().post('/api/items').set('Authorization', kim.auth).send({ ...base, ...extra });
    expect((await post({ found_lat: 35.84 })).status).toBe(400);
    expect((await post({ found_lat: 'abc', found_lng: 127.1 })).status).toBe(400);
  });
});
