// 분실 신고: 작성·권한·상태 규칙과, 비슷한 물건이 등록됐을 때의 알림
const { setup } = require('./helpers');

const REPORT = { title: '검은색 반지갑', category: '지갑', lost_place: '중앙도서관', lost_at: '2026-12-01', description: '가죽' };

describe('분실 신고', () => {
  let t; let owner; let finder; let other; let admin;
  beforeEach(async () => {
    t = setup();
    owner = await t.user('owner'); finder = await t.user('finder'); other = await t.user('other');
    admin = await t.user('admin', 'ADMIN');
  });
  const post = (who, body = REPORT) => t.api().post('/api/reports').set('Authorization', who.auth).send(body);

  test('로그인해야 신고할 수 있다 (401)', async () => {
    const res = await t.api().post('/api/reports').send(REPORT);
    expect(res.status).toBe(401);
  });

  test('필수값·종류·날짜 형식을 검사한다 (400)', async () => {
    expect((await post(owner, { ...REPORT, title: '' })).status).toBe(400);
    expect((await post(owner, { ...REPORT, category: '우주선' })).status).toBe(400);
    expect((await post(owner, { ...REPORT, lost_at: '12월 1일' })).status).toBe(400);
    expect((await post(owner, { ...REPORT, lost_lat: 37.5, lost_lng: 127 })).body.code).toBe('LOCATION_OUT_OF_RANGE');
  });

  test('신고하면 공개 목록에 보이고, 닫으면 빠진다', async () => {
    const r = (await post(owner)).body;
    expect(r.status).toBe('OPEN');
    expect((await t.api().get('/api/reports')).body.map((x) => x.id)).toContain(r.id);
    const closed = await t.api().post(`/api/reports/${r.id}/close`).set('Authorization', owner.auth);
    expect(closed.body.status).toBe('CLOSED');
    expect((await t.api().get('/api/reports')).body).toHaveLength(0);
  });

  test('남의 신고는 닫을 수 없고(403), 관리자는 닫을 수 있다', async () => {
    const r = (await post(owner)).body;
    expect((await t.api().post(`/api/reports/${r.id}/close`).set('Authorization', other.auth)).status).toBe(403);
    expect((await t.api().post(`/api/reports/${r.id}/close`).set('Authorization', admin.auth)).status).toBe(200);
  });

  test('이미 닫힌 신고를 또 닫으면 409, 없는 신고는 404', async () => {
    const r = (await post(owner)).body;
    await t.api().post(`/api/reports/${r.id}/close`).set('Authorization', owner.auth);
    const again = await t.api().post(`/api/reports/${r.id}/close`).set('Authorization', owner.auth);
    expect(again.status).toBe(409);
    expect((await t.api().post('/api/reports/999/close').set('Authorization', owner.auth)).status).toBe(404);
  });

  test('비슷한 물건이 등록되면 신고자에게 MATCH 알림이 간다', async () => {
    await post(owner);
    const item = await t.createItem(finder, { title: '반지갑 (검정)', found_at: '2026-12-03' });
    const res = await t.api().get('/api/notifications').set('Authorization', owner.auth);
    expect(res.body.unread).toBe(1);
    expect(res.body.items[0]).toMatchObject({ type: 'MATCH', link: `#/items/${item.id}` });
    // 내 신고 목록에도 비슷한 물건으로 보인다
    const mine = await t.api().get('/api/my/reports').set('Authorization', owner.auth);
    expect(mine.body[0].matches.map((m) => m.id)).toEqual([item.id]);
  });

  test('종류가 다르거나, 잃어버리기 전에 주웠거나, 닫힌 신고면 알림이 없다', async () => {
    const r = (await post(owner)).body;
    await t.createItem(finder, { title: '반지갑', category: '가방', found_at: '2026-12-03' });
    await t.createItem(finder, { title: '반지갑', found_at: '2026-11-20' });
    await t.api().post(`/api/reports/${r.id}/close`).set('Authorization', owner.auth);
    await t.createItem(finder, { title: '반지갑', found_at: '2026-12-05' });
    expect((await t.api().get('/api/notifications').set('Authorization', owner.auth)).body.unread).toBe(0);
  });

  test('제목이 달라도 잃어버린 곳 근처(500m)에서 주우면 비슷한 물건으로 본다', async () => {
    await post(owner, { ...REPORT, title: '지갑', lost_lat: 35.8468, lost_lng: 127.1294 });
    await t.createItem(finder, { title: '카드 지갑', found_at: '2026-12-02', found_lat: 35.8480, found_lng: 127.1300 });
    await t.createItem(finder, { title: '빨간 장지갑', found_at: '2026-12-02', found_lat: 35.8700, found_lng: 127.1294 });
    const mine = await t.api().get('/api/my/reports').set('Authorization', owner.auth);
    expect(mine.body[0].matches).toHaveLength(2); // 하나는 낱말('지갑'), 하나는 거리로 걸림
  });

  test('내가 주운 물건은 내 신고와 비교하지 않는다', async () => {
    await post(owner);
    await t.createItem(owner, { title: '검은색 반지갑', found_at: '2026-12-03' });
    expect((await t.api().get('/api/notifications').set('Authorization', owner.auth)).body.unread).toBe(0);
  });
});
