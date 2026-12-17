// 글 수정: 등록자·관리자만, 보관 중일 때만, 바꿀 수 있는 항목만
const { setup } = require('./helpers');

describe('분실물 글 수정', () => {
  let t, kim, lee, admin, item;
  const edit = (u, id, body) => t.api().patch(`/api/items/${id}`).set('Authorization', u.auth)
    .send({ title: '검은색 반지갑', found_place: '중앙도서관 2층', description: '카드 몇 장', ...body });
  beforeEach(async () => {
    t = setup(); kim = await t.user('kim'); lee = await t.user('lee'); admin = await t.user('admin', 'ADMIN');
    item = await t.createItem(kim);
  });

  test('등록자가 고치면 저장되고 다시 조회해도 바뀐 값', async () => {
    const res = await edit(kim, item.id);
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('검은색 반지갑');
    expect((await t.api().get(`/api/items/${item.id}`)).body.found_place).toBe('중앙도서관 2층');
  });

  test('관리자도 고칠 수 있고, 다른 학생은 403 · 로그인 없으면 401 · 원래 값 유지', async () => {
    expect((await edit(admin, item.id, { title: '관리자 수정' })).status).toBe(200);
    expect((await edit(lee, item.id, { title: '남의 글' })).status).toBe(403);
    expect((await t.api().patch(`/api/items/${item.id}`).send({ title: 'x', found_place: 'y' })).status).toBe(401);
    expect(t.itemRow(item.id).title).toBe('관리자 수정');
  });

  test('필수값이 비면 400, 없는 물건 404', async () => {
    expect((await edit(kim, item.id, { title: '' })).status).toBe(400);
    expect((await edit(kim, 9999)).status).toBe(404);
    expect(t.itemRow(item.id).title).toBe(item.title);
  });

  test('주인이 확인된 뒤(인계 대기)에는 409, 종류·숨긴 특징은 보내도 바뀌지 않음', async () => {
    await edit(kim, item.id, { category: '기타', secret_detail: '바꿈' });
    expect(t.itemRow(item.id)).toMatchObject({ category: item.category });
    expect(t.itemRow(item.id).secret_detail).not.toBe('바꿈');
    const c = (await t.claim(lee, item.id)).body;
    await t.api().post(`/api/admin/claims/${c.id}/approve`).set('Authorization', admin.auth);
    const res = await edit(kim, item.id, { title: '승인 후 수정' });
    expect(res.status).toBe(409);
    expect(t.itemRow(item.id).title).toBe('검은색 반지갑');
  });
});
