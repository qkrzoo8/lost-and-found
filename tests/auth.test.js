const { setup } = require('./helpers');

describe('회원가입·로그인', () => {
  test('회원가입하면 STUDENT로 만들어지고 로그인할 수 있다', async () => {
    const t = setup();
    // 수행: role 을 ADMIN 으로 보내도
    const res = await t.api().post('/api/auth/signup')
      .send({ email: 'New@Campus.ac.kr', password: 'password123', name: '새학생', role: 'ADMIN' });
    // 예상: 201, 역할은 STUDENT (관리자는 회원가입으로 못 만든다)
    expect(res.status).toBe(201);
    expect(res.body.role).toBe('STUDENT');
    expect(res.body).not.toHaveProperty('password_hash');

    const login = await t.api().post('/api/auth/login').send({ email: 'new@campus.ac.kr', password: 'password123' });
    expect(login.status).toBe(200);
    expect(login.body.token).toEqual(expect.any(String));
  });

  test('학교 이메일(@campus.ac.kr)이 아니면 400, 계정은 만들어지지 않음', async () => {
    const t = setup();
    for (const email of ['a@jbnu.ac.kr', 'a@gmail.com', 'a@campus.ac.kr.evil.com']) {
      const res = await t.api().post('/api/auth/signup').send({ email, password: 'password123', name: '가' });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('EMAIL_DOMAIN');
    }
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM users').get().n).toBe(0);
  });

  test('같은 이메일로 다시 가입하면 409', async () => {
    const t = setup();
    const body = { email: 'a@campus.ac.kr', password: 'password123', name: '가' };
    await t.api().post('/api/auth/signup').send(body);
    const res = await t.api().post('/api/auth/signup').send(body);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EMAIL_TAKEN');
  });

  test('비밀번호가 틀리면 401', async () => {
    const t = setup();
    await t.user('kim');
    const res = await t.api().post('/api/auth/login').send({ email: 'kim@test.ac.kr', password: 'wrong-password' });
    expect(res.status).toBe(401);
  });

  test('토큰 없이 /api/me 를 부르면 401', async () => {
    const t = setup();
    const res = await t.api().get('/api/me');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('LOGIN_REQUIRED');
  });
});
