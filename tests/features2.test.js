// 목격자 제보, 유사도 점수, 나의 물품 사전 등록, 스마트 보관소, 공유 이미지, 이동 경로로 찾기
const { setup } = require('./helpers');

const LIB = { lat: 35.84829, lng: 127.13202 }; // 중앙도서관

async function newReport(t, owner, body = {}) {
  return t.api().post('/api/reports').set('Authorization', owner.auth).send({
    title: '검은색 지갑', category: '지갑', lost_place: '중앙도서관', lost_at: '2026-12-09', description: '가죽', ...body,
  });
}

describe('목격자 제보', () => {
  let t, kim, lee, park;
  beforeEach(async () => { t = setup(); kim = await t.user('kim'); lee = await t.user('lee'); park = await t.user('park'); });
  const sight = (u, id, body = {}) => t.api().post(`/api/reports/${id}/sightings`).set('Authorization', u.auth)
    .send({ place: '학생회관 2층', seen_at: '2026-12-10', note: '의자 위에 검은 지갑이 있었어요', ...body });

  test('다른 학생이 제보하면 저장되고 신고자에게 SIGHTING 알림', async () => {
    const r = (await newReport(t, kim)).body;
    const res = await sight(lee, r.id, { lat: LIB.lat, lng: LIB.lng });
    expect(res.status).toBe(201);
    expect(res.body.lat).toBeCloseTo(LIB.lat);
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND type = 'SIGHTING'").get(kim.id).n).toBe(1);
    const mine = (await t.api().get('/api/my/reports').set('Authorization', kim.auth)).body;
    expect(mine[0].sightings[0]).toMatchObject({ place: '학생회관 2층', witness_name: 'lee' });
    expect((await t.api().get('/api/reports')).body[0].sighting_count).toBe(1);
  });

  test('내 신고 403, 로그인 없이 401, 닫힌 신고 409, 잘못된 날짜·짧은 내용 400, 1시간 안에 다시 429', async () => {
    const r = (await newReport(t, kim)).body;
    expect((await sight(kim, r.id)).status).toBe(403);
    expect((await t.api().post(`/api/reports/${r.id}/sightings`).send({})).status).toBe(401);
    expect((await sight(lee, r.id, { seen_at: '2026-02-30' })).status).toBe(400);
    expect((await sight(lee, r.id, { note: '봤음' })).status).toBe(400);
    expect((await sight(lee, r.id)).status).toBe(201);
    expect((await sight(lee, r.id)).status).toBe(429);
    await t.api().post(`/api/reports/${r.id}/close`).set('Authorization', kim.auth);
    expect((await sight(park, r.id)).status).toBe(409);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM report_sightings').get().n).toBe(1);
  });

  test('제보 목록은 신고자 본인만 (다른 학생 403)', async () => {
    const r = (await newReport(t, kim)).body;
    await sight(lee, r.id);
    expect((await t.api().get(`/api/reports/${r.id}/sightings`).set('Authorization', kim.auth)).body).toHaveLength(1);
    expect((await t.api().get(`/api/reports/${r.id}/sightings`).set('Authorization', park.auth)).status).toBe(403);
  });
});

describe('유사도 점수', () => {
  test('제목이 같고 가까운 곳·가까운 날에 주운 물건이 더 높은 점수로 먼저 나온다', async () => {
    const t = setup(); const kim = await t.user('kim'); const lee = await t.user('lee');
    await newReport(t, kim, { lost_lat: LIB.lat, lost_lng: LIB.lng });
    const far = await t.createItem(lee, { title: '지갑', found_at: '2026-12-25', found_lat: 35.8405, found_lng: 127.1290 });
    const near = await t.createItem(lee, { title: '검은색 지갑', found_at: '2026-12-10', found_lat: LIB.lat, found_lng: LIB.lng });
    const m = (await t.api().get('/api/my/reports').set('Authorization', kim.auth)).body[0].matches;
    expect(m.map((x) => x.id)).toEqual([near.id, far.id]);
    expect(m[0].score).toBe(100);
    expect(m[1].score).toBeLessThan(m[0].score);
    const note = t.db.prepare("SELECT body FROM notifications WHERE user_id = ? AND type = 'MATCH' ORDER BY id LIMIT 1").get(kim.id);
    expect(note.body).toMatch(/^유사도 \d+%/);
  });
});

describe('나의 물품 사전 등록', () => {
  test('종류와 이름을 미리 등록해 두면 비슷한 물건이 등록될 때 알림, 특징은 본인만', async () => {
    const t = setup(); const kim = await t.user('kim'); const lee = await t.user('lee');
    const res = await t.api().post('/api/tags').set('Authorization', kim.auth)
      .send({ label: '에어팟 프로', category: '전자기기', features: '케이스에 고양이 스티커' });
    expect(res.status).toBe(201);
    expect((await t.api().get(`/api/t/${res.body.code}`)).body.features).toBeUndefined();
    await t.createItem(lee, { title: '에어팟 케이스', category: '전자기기' });
    await t.createItem(lee, { title: '에어팟', category: '기타' }); // 종류 다름 → 알림 없음
    const notes = t.db.prepare("SELECT * FROM notifications WHERE user_id = ? AND type = 'MATCH'").all(kim.id);
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toMatch(/사전 등록한 '에어팟 프로'/);
  });

  test('없는 종류는 400, 내가 주운 물건이나 꺼진 스티커는 알림 없음', async () => {
    const t = setup(); const kim = await t.user('kim');
    expect((await t.api().post('/api/tags').set('Authorization', kim.auth).send({ label: '우산', category: '우산류' })).status).toBe(400);
    const tag = (await t.api().post('/api/tags').set('Authorization', kim.auth).send({ label: '파란 우산', category: '기타' })).body;
    await t.createItem(kim, { title: '파란 우산', category: '기타' });
    await t.api().post(`/api/tags/${tag.id}/deactivate`).set('Authorization', kim.auth);
    const lee = await t.user('lee');
    await t.createItem(lee, { title: '파란 우산', category: '기타' });
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE type = 'MATCH'").get().n).toBe(0);
  });
});

describe('스마트 보관소', () => {
  let t, kim, lee, admin, item;
  beforeEach(async () => {
    t = setup(); kim = await t.user('kim'); lee = await t.user('lee'); admin = await t.user('admin', 'ADMIN');
    item = await t.createItem(kim);
  });
  const put = (u, body) => t.api().put(`/api/admin/items/${item.id}/storage`).set('Authorization', u.auth).send(body);

  test('관리자가 보관 장소·보관함 번호를 기록, 장소는 누구나 보고 번호는 관리자만', async () => {
    expect((await put(admin, { place: '학생지원팀 보관함', slot: 'A-12' })).status).toBe(200);
    expect((await t.api().get(`/api/items/${item.id}`)).body).toMatchObject({ storage_place: '학생지원팀 보관함' });
    expect((await t.api().get(`/api/items/${item.id}`)).body.storage_slot).toBeUndefined();
    expect((await t.api().get(`/api/items/${item.id}`).set('Authorization', admin.auth)).body.storage_slot).toBe('A-12');
  });

  test('승인된 신청자는 내 신청에서 보관함 번호를 받는다', async () => {
    await put(admin, { place: '학생지원팀 보관함', slot: 'A-12' });
    const c = (await t.claim(lee, item.id)).body;
    expect((await t.api().get('/api/my/claims').set('Authorization', lee.auth)).body[0].storage_slot).toBeUndefined();
    await t.api().post(`/api/admin/claims/${c.id}/approve`).set('Authorization', admin.auth);
    expect((await t.api().get('/api/my/claims').set('Authorization', lee.auth)).body[0]).toMatchObject({ storage_place: '학생지원팀 보관함', storage_slot: 'A-12' });
  });

  test('학생 403, 장소 없음·이상한 번호 400, 인계 끝난 물건 409', async () => {
    expect((await put(kim, { place: '보관함' })).status).toBe(403);
    expect((await put(admin, { place: '' })).status).toBe(400);
    expect((await put(admin, { place: '보관함', slot: 'A 1;' })).status).toBe(400);
    await t.api().post(`/api/admin/items/${item.id}/dispose`).set('Authorization', admin.auth);
    expect((await put(admin, { place: '보관함' })).status).toBe(409);
  });
});

describe('공유 이미지', () => {
  test('SVG 카드에 이름·장소와 QR이 들어가고, 숨긴 특징은 없다', async () => {
    const t = setup(); const kim = await t.user('kim');
    const item = await t.createItem(kim, { title: '검은색 <지갑>', secret_detail: '비밀특징XYZ' });
    const res = await t.api().get(`/api/items/${item.id}/share.svg`).buffer(true).parse((r, cb) => { let s = ""; r.on("data", (c) => { s += c; }); r.on("end", () => cb(null, s)); });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/svg/);
    const svg = res.body;
    expect(svg).toContain('검은색 &lt;지갑&gt;');
    expect(svg).toContain('중앙도서관');
    expect(svg).not.toContain('비밀특징XYZ');
    expect(svg).toMatch(/<svg x="800" y="1090"/); // QR
    expect((await t.api().get('/api/items/999/share.svg')).status).toBe(404);
  });
});

describe('이동 경로로 찾기', () => {
  let t, kim;
  beforeEach(async () => { t = setup(); kim = await t.user('kim'); });
  const route = (body) => t.api().post('/api/items/route-search').send(body);
  // 중앙도서관에서 동쪽으로 약 300m 걸은 길
  const path = [LIB, { lat: LIB.lat, lng: LIB.lng + 0.0033 }];

  test('경로에서 가까운 물건만, 가까운 순으로, 거리와 함께', async () => {
    const on = await t.createItem(kim, { title: '길 위', found_lat: LIB.lat + 0.0003, found_lng: LIB.lng + 0.0015 }); // 약 33m
    const edge = await t.createItem(kim, { title: '조금 떨어짐', found_lat: LIB.lat + 0.0008, found_lng: LIB.lng + 0.001 }); // 약 89m
    await t.createItem(kim, { title: '멀리', found_lat: LIB.lat + 0.004, found_lng: LIB.lng }); // 약 445m
    await t.createItem(kim, { title: '위치 없음' });
    const res = await route({ points: path });
    expect(res.status).toBe(200);
    expect(res.body.map((x) => x.id)).toEqual([on.id, edge.id]);
    expect(res.body[0].distance_m).toBeGreaterThan(25);
    expect(res.body[0].distance_m).toBeLessThan(40);
    expect(res.body[0].secret_detail).toBeUndefined();
    expect((await route({ points: path, radius_m: 50 })).body).toHaveLength(1);
  });

  test('보관 중인 물건만이 기본, status=ALL 이면 전부', async () => {
    const admin = await t.user('admin', 'ADMIN');
    const it = await t.createItem(kim, { found_lat: LIB.lat, found_lng: LIB.lng + 0.001 });
    await t.api().post(`/api/admin/items/${it.id}/dispose`).set('Authorization', admin.auth);
    expect((await route({ points: path })).body).toHaveLength(0);
    expect((await route({ points: path, status: 'ALL' })).body).toHaveLength(1);
  });

  test('점이 1개·51개, 캠퍼스 밖 좌표, 거리 범위 밖은 400', async () => {
    expect((await route({ points: [LIB] })).status).toBe(400);
    expect((await route({ points: Array(51).fill(LIB) })).status).toBe(400);
    expect((await route({ points: [LIB, { lat: 37.56, lng: 126.97 }] })).status).toBe(400);
    expect((await route({ points: path, radius_m: 10 })).status).toBe(400);
    expect((await route({ points: path, status: 'NOPE' })).status).toBe(400);
  });
});
