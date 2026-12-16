const { setup } = require('./helpers');

// 아주 작은 진짜 PNG (1x1 픽셀)
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('분실물 사진', () => {
  test('사진과 함께 등록하면 has_photo 가 true 이고, 사진을 내려받을 수 있다', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const item = await t.createItem(kim, { photo: PNG });

    expect(item.has_photo).toBe(true);
    const res = await t.api().get(`/api/items/${item.id}/photo`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.body.length).toBeGreaterThan(0);
  });

  test('사진 없이 등록하면 has_photo 가 false, 사진 조회는 404', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const item = await t.createItem(kim);
    expect(item.has_photo).toBe(false);
    expect((await t.api().get(`/api/items/${item.id}/photo`)).status).toBe(404);
  });

  test('이미지가 아닌 데이터는 400, 글도 저장되지 않는다', async () => {
    // 준비: 이름만 PNG 이고 내용은 글자인 가짜 사진
    const t = setup();
    const kim = await t.user('kim');
    const fake = `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`;

    const res = await t.api().post('/api/items').set('Authorization', kim.auth).send({
      title: '지갑', category: '지갑', found_place: '도서관', found_at: '2026-12-10', secret_detail: '특징', photo: fake,
    });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_PHOTO');
    expect(t.db.prepare('SELECT COUNT(*) n FROM items').get().n).toBe(0);
  });

  test('GIF 같은 허용하지 않는 형식은 400', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const res = await t.api().post('/api/items').set('Authorization', kim.auth).send({
      title: '지갑', category: '지갑', found_place: '도서관', found_at: '2026-12-10', secret_detail: '특징',
      photo: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
    });
    expect(res.status).toBe(400);
  });

  test('사진 바꾸기는 등록자만, 다른 학생은 403', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const lee = await t.user('lee');
    const item = await t.createItem(kim);

    const byLee = await t.api().put(`/api/items/${item.id}/photo`).set('Authorization', lee.auth).send({ photo: PNG });
    expect(byLee.status).toBe(403);
    const byKim = await t.api().put(`/api/items/${item.id}/photo`).set('Authorization', kim.auth).send({ photo: PNG });
    expect(byKim.status).toBe(200);
    expect(byKim.body.has_photo).toBe(true);
  });

  test('폐기된 물건은 사진을 바꿀 수 없다 (409)', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const admin = await t.user('admin', 'ADMIN');
    const item = await t.createItem(kim);
    await t.api().post(`/api/admin/items/${item.id}/dispose`).set('Authorization', admin.auth);

    const res = await t.api().put(`/api/items/${item.id}/photo`).set('Authorization', kim.auth).send({ photo: PNG });
    expect(res.status).toBe(409);
  });

  test('3MB 가 넘는 요청은 413', async () => {
    const t = setup();
    const kim = await t.user('kim');
    const huge = `data:image/png;base64,${'A'.repeat(3.5 * 1024 * 1024)}`;
    const res = await t.api().put(`/api/items/${(await t.createItem(kim)).id}/photo`).set('Authorization', kim.auth).send({ photo: huge });
    expect(res.status).toBe(413);
  });

  test('사진이 아닌 다른 API 는 여전히 20KB 로 제한된다', async () => {
    const t = setup();
    const res = await t.api().post('/api/auth/login').send({ email: 'a@b.c', password: 'x'.repeat(30 * 1024) });
    expect(res.status).toBe(413);
  });
});
