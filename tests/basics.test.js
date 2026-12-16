const { setup } = require('./helpers');

describe('기본 동작', () => {
  test('health 확인 API 는 200', async () => {
    const t = setup();
    const res = await t.api().get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  test('없는 API 는 404 와 메시지', async () => {
    const t = setup();
    const res = await t.api().get('/api/nothing');
    expect(res.status).toBe(404);
    expect(res.body.message).toEqual(expect.any(String));
  });

  test('잘못된 번호는 400, 없는 분실물은 404', async () => {
    const t = setup();
    expect((await t.api().get('/api/items/abc')).status).toBe(400);
    expect((await t.api().get('/api/items/999')).status).toBe(404);
  });

  test('JSON 형식이 깨진 요청은 400', async () => {
    const t = setup();
    const res = await t.api().post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_JSON');
  });
});

describe('기존 DB 자동 반영', () => {
  test('예전 items 테이블에 위치 컬럼이 없으면 추가된다', () => {
    // 준비: 위치 컬럼이 없던 예전 구조의 DB
    const Database = require('better-sqlite3');
    const { migrate } = require('../src/db');
    const db = new Database(':memory:');
    db.exec('CREATE TABLE items (id INTEGER PRIMARY KEY, title TEXT)');
    // 수행
    migrate(db);
    // 예상: 두 컬럼이 생기고, 다시 실행해도 오류 없음
    const columns = db.prepare('PRAGMA table_info(items)').all().map((c) => c.name);
    expect(columns).toEqual(expect.arrayContaining(['found_lat', 'found_lng']));
    expect(() => migrate(db)).not.toThrow();
  });
});
