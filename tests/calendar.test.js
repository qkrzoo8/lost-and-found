// 달력: 등록일(한국 시간)로 거르기와 날짜별 등록 수
const { setup } = require('./helpers');

describe('등록일 달력', () => {
  let t; let finder;
  beforeEach(async () => {
    t = setup(); finder = await t.user('finder');
    const a = await t.createItem(finder, { title: '우산' });
    const b = await t.createItem(finder, { title: '지갑' });
    const c = await t.createItem(finder, { title: '열쇠' });
    // 등록 시각(UTC)을 직접 정한다: 12/15 14:59 UTC = 한국 12/15 23:59, 12/15 15:00 UTC = 한국 12/16 00:00
    const setAt = (id, at) => t.db.prepare('UPDATE items SET created_at = ? WHERE id = ?').run(at, id);
    setAt(a.id, '2026-12-15 14:59:00');
    setAt(b.id, '2026-12-15 15:00:00');
    setAt(c.id, '2026-11-30 03:00:00');
  });

  test('날짜별 등록 수는 한국 시간 기준으로 센다', async () => {
    const res = await t.api().get('/api/items/calendar?month=2026-12');
    expect(res.body).toEqual([{ date: '2026-12-15', count: 1 }, { date: '2026-12-16', count: 1 }]);
    expect((await t.api().get('/api/items/calendar?month=2026-11')).body).toEqual([{ date: '2026-11-30', count: 1 }]);
  });

  test('등록일로 목록을 거를 수 있다', async () => {
    const res = await t.api().get('/api/items?posted=2026-12-16');
    expect(res.body.map((i) => i.title)).toEqual(['지갑']);
  });

  test('잘못된 달·날짜 형식은 400', async () => {
    expect((await t.api().get('/api/items/calendar?month=2026-13')).status).toBe(400);
    expect((await t.api().get('/api/items/calendar')).status).toBe(400);
    expect((await t.api().get('/api/items?posted=2026-02-30')).body.code).toBe('INVALID_DATE');
    expect((await t.api().get('/api/items?posted=어제')).status).toBe(400);
  });
});
