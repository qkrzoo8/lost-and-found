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
