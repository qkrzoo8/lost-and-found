const { setup } = require('./helpers');

// 공통 준비: kim 이 지갑 등록, lee 가 신청, park 은 관계없는 학생, admin 은 관리자
async function prepare() {
  const t = setup();
  const kim = await t.user('kim');
  const lee = await t.user('lee');
  const park = await t.user('park');
  const admin = await t.user('admin', 'ADMIN');
  const item = await t.createItem(kim);
  const claim = (await t.claim(lee, item.id)).body;
  const send = (u, body, id = claim.id) => t.api().post(`/api/claims/${id}/messages`).set('Authorization', u.auth).send({ body });
  const read = (u, id = claim.id) => t.api().get(`/api/claims/${id}/messages`).set('Authorization', u.auth);
  return { t, kim, lee, park, admin, item, claim, send, read };
}

describe('메시지', () => {
  test('신청자·습득자·관리자는 같은 대화방에서 주고받을 수 있다', async () => {
    const { lee, kim, admin, send, read } = await prepare();

    expect((await send(lee, '혹시 영화표 들어 있었나요?')).status).toBe(201);
    expect((await send(kim, '네, 두 장 있었어요.')).status).toBe(201);
    expect((await send(admin, '학생지원팀에 맡겨 두었습니다.')).status).toBe(201);

    const res = await read(lee);
    expect(res.status).toBe(200);
    expect(res.body.messages.map((m) => m.sender_label)).toEqual(['신청자', '습득자', '관리자']);
    expect(res.body.messages[0].mine).toBe(true);
    expect(res.body.open).toBe(true);
  });

  test('관계없는 학생은 읽기·쓰기 모두 403', async () => {
    const { t, park, send, read, claim } = await prepare();
    expect((await read(park)).status).toBe(403);
    expect((await send(park, '저도 볼래요')).status).toBe(403);
    expect(t.db.prepare('SELECT COUNT(*) n FROM messages WHERE claim_id = ?').get(claim.id).n).toBe(0);
  });

  test('로그인하지 않으면 401', async () => {
    const { t, claim } = await prepare();
    expect((await t.api().get(`/api/claims/${claim.id}/messages`)).status).toBe(401);
  });

  test('빈 메시지는 400, 저장 안 됨', async () => {
    const { t, lee, send } = await prepare();
    const res = await send(lee, '   ');
    expect(res.status).toBe(400);
    expect(res.body.message).toContain('메시지');
    expect(t.db.prepare('SELECT COUNT(*) n FROM messages').get().n).toBe(0);
  });

  test('취소된 신청의 대화방에는 보낼 수 없지만 읽을 수는 있다', async () => {
    const { t, lee, send, read, claim } = await prepare();
    await send(lee, '제 지갑 같아요');
    await t.api().post(`/api/claims/${claim.id}/cancel`).set('Authorization', lee.auth);

    const res = await send(lee, '취소했어요');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ROOM_CLOSED');
    const history = await read(lee);
    expect(history.status).toBe(200);
    expect(history.body.open).toBe(false);
    expect(history.body.messages).toHaveLength(1);
  });

  test('인계 완료된 물건의 대화방에는 보낼 수 없다', async () => {
    const { t, admin, lee, item, claim, send } = await prepare();
    await t.api().post(`/api/admin/claims/${claim.id}/approve`).set('Authorization', admin.auth);
    expect((await send(lee, '언제 받으러 갈까요?')).status).toBe(201); // 승인 후 인계 전에는 가능
    await t.api().post(`/api/admin/items/${item.id}/handover`).set('Authorization', admin.auth);
    expect((await send(lee, '잘 받았어요')).status).toBe(409);
  });

  test('안 읽은 메시지 수: 상대가 보내면 늘고, 읽으면 0', async () => {
    const { t, lee, kim, send, read } = await prepare();
    const unread = async (u) => (await t.api().get('/api/messages/unread').set('Authorization', u.auth)).body.count;

    await send(kim, '안녕하세요');
    await send(kim, '지갑 색이 어땠나요?');
    expect(await unread(lee)).toBe(2);
    expect(await unread(kim)).toBe(0); // 내가 보낸 건 안 셈

    await read(lee);
    expect(await unread(lee)).toBe(0);
  });

  test('대화 목록에는 내가 참여한 대화방만 나온다', async () => {
    const { t, lee, kim, park, send } = await prepare();
    await send(lee, '안녕하세요');
    const list = async (u) => (await t.api().get('/api/messages').set('Authorization', u.auth)).body;

    expect(await list(lee)).toHaveLength(1);
    expect((await list(lee))[0]).toMatchObject({ relation: '내 신청', last_body: '안녕하세요' });
    expect((await list(kim))[0]).toMatchObject({ relation: '내가 주운 물건', unread: 1 });
    expect(await list(park)).toHaveLength(0);
  });
});

describe('습득자의 신청 목록', () => {
  test('습득자는 자기 물건의 신청을 볼 수 있고(이메일 제외), 다른 학생은 403', async () => {
    const { t, kim, park, admin, item } = await prepare();
    const asKim = await t.api().get(`/api/items/${item.id}/claims`).set('Authorization', kim.auth);
    expect(asKim.status).toBe(200);
    expect(asKim.body[0].claimant_name).toBe('lee');
    expect(asKim.body[0]).not.toHaveProperty('claimant_email');

    const asAdmin = await t.api().get(`/api/items/${item.id}/claims`).set('Authorization', admin.auth);
    expect(asAdmin.body[0].claimant_email).toBe('lee@test.ac.kr');
    expect((await t.api().get(`/api/items/${item.id}/claims`).set('Authorization', park.auth)).status).toBe(403);
  });

  test('습득자라도 승인은 할 수 없다 (403)', async () => {
    const { t, kim, claim } = await prepare();
    const res = await t.api().post(`/api/admin/claims/${claim.id}/approve`).set('Authorization', kim.auth);
    expect(res.status).toBe(403);
  });
});
