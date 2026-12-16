// 보관 기한(폐기 예정 표시)과 관리자 통계
const { setup } = require('./helpers');

describe('보관 기한', () => {
  let t; let finder; let admin;
  beforeEach(async () => { t = setup(); finder = await t.user('finder'); admin = await t.user('admin', 'ADMIN'); });

  test('주운 날부터 60일이 지나도 보관 중이면 폐기 예정', async () => {
    const old = await t.createItem(finder, { found_at: '2020-01-01' });
    expect(old).toMatchObject({ keep_until: '2020-03-01', dispose_soon: true });
    const today = new Date().toISOString().slice(0, 10);
    const fresh = await t.createItem(finder, { found_at: today });
    expect(fresh.dispose_soon).toBe(false);
  });

  test('보관 중이 아니면 기한이 지나도 폐기 예정이 아니다', async () => {
    const old = await t.createItem(finder, { found_at: '2020-01-01' });
    await t.api().post(`/api/admin/items/${old.id}/dispose`).set('Authorization', admin.auth);
    const res = await t.api().get(`/api/items/${old.id}`);
    expect(res.body.dispose_soon).toBe(false);
  });
});

describe('관리자 통계', () => {
  let t; let finder; let student; let admin;
  beforeEach(async () => {
    t = setup(); finder = await t.user('finder'); student = await t.user('student'); admin = await t.user('admin', 'ADMIN');
  });

  test('로그인 안 하면 401, 학생은 403', async () => {
    expect((await t.api().get('/api/admin/stats')).status).toBe(401);
    expect((await t.api().get('/api/admin/stats').set('Authorization', student.auth)).status).toBe(403);
  });

  test('물건이 없으면 반환율은 null', async () => {
    const res = await t.api().get('/api/admin/stats').set('Authorization', admin.auth);
    expect(res.body).toMatchObject({ total: 0, return_rate: null });
    expect(res.body.monthly).toHaveLength(6);
  });

  test('상태별 개수, 반환율, 이번 달 등록·인계 수를 센다', async () => {
    const i1 = await t.createItem(finder);
    const i2 = await t.createItem(finder);
    await t.createItem(finder, { category: '가방' });
    const c = (await t.claim(student, i1.id)).body;
    await t.api().post(`/api/admin/claims/${c.id}/approve`).set('Authorization', admin.auth);
    await t.api().post(`/api/admin/items/${i1.id}/handover`).set('Authorization', admin.auth);
    await t.api().post(`/api/admin/items/${i2.id}/dispose`).set('Authorization', admin.auth);

    const s = (await t.api().get('/api/admin/stats').set('Authorization', admin.auth)).body;
    expect(s.total).toBe(3);
    expect(s.by_status).toEqual({ STORED: 1, PENDING_HANDOVER: 0, HANDED_OVER: 1, DISPOSED: 1 });
    expect(s.return_rate).toBe(50);
    const thisMonth = s.monthly[s.monthly.length - 1];
    expect(thisMonth).toMatchObject({ month: new Date().toISOString().slice(0, 7), registered: 3, returned: 1 });
    expect(s.by_category[0]).toEqual({ category: '지갑', n: 2 });
  });
});
