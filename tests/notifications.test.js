// 알림: 신청·승인·거절·메시지 때 만들어지고, 본인 알림만 읽음 처리할 수 있다
const { setup } = require('./helpers');

describe('알림', () => {
  let t; let finder; let a; let b; let admin; let item;
  beforeEach(async () => {
    t = setup();
    finder = await t.user('finder'); a = await t.user('a'); b = await t.user('b');
    admin = await t.user('admin', 'ADMIN');
    item = await t.createItem(finder);
  });
  const list = async (who) => (await t.api().get('/api/notifications').set('Authorization', who.auth)).body;

  test('로그인해야 알림을 볼 수 있다 (401)', async () => {
    expect((await t.api().get('/api/notifications')).status).toBe(401);
  });

  test('소유 신청이 오면 습득자에게 CLAIM_NEW 알림', async () => {
    const c = (await t.claim(a, item.id)).body;
    const n = await list(finder);
    expect(n.items[0]).toMatchObject({ type: 'CLAIM_NEW', link: `#/messages/${c.id}`, read: false });
  });

  test('승인하면 승인된 사람은 APPROVED, 다른 신청자는 REJECTED 알림', async () => {
    const ca = (await t.claim(a, item.id)).body;
    await t.claim(b, item.id);
    await t.api().post(`/api/admin/claims/${ca.id}/approve`).set('Authorization', admin.auth);
    expect((await list(a)).items[0].type).toBe('CLAIM_APPROVED');
    expect((await list(b)).items[0].type).toBe('CLAIM_REJECTED');
  });

  test('승인이 중간에 실패해서 롤백되면 알림도 남지 않는다', async () => {
    const ca = (await t.claim(a, item.id)).body;
    await t.claim(b, item.id);
    t.app.locals.failAt = 'after-reject-others';
    const res = await t.api().post(`/api/admin/claims/${ca.id}/approve`).set('Authorization', admin.auth);
    expect(res.status).toBe(500);
    expect((await list(a)).items).toHaveLength(0);
    expect((await list(b)).items).toHaveLength(0);
  });

  test('거절하면 신청자에게 CLAIM_REJECTED 알림', async () => {
    const ca = (await t.claim(a, item.id)).body;
    await t.api().post(`/api/admin/claims/${ca.id}/reject`).set('Authorization', admin.auth);
    expect((await list(a)).items[0]).toMatchObject({ type: 'CLAIM_REJECTED', link: `#/items/${item.id}` });
  });

  test('메시지를 보내면 상대에게만 알림, 같은 방 알림은 하나로 합쳐진다', async () => {
    const ca = (await t.claim(a, item.id)).body;
    const send = (who, body) => t.api().post(`/api/claims/${ca.id}/messages`).set('Authorization', who.auth).send({ body });
    await send(a, '제 지갑 같아요');
    await send(a, '언제 받을 수 있나요?');
    const n = await list(finder);
    const msgs = n.items.filter((x) => x.type === 'MESSAGE');
    expect(msgs).toHaveLength(1);
    expect(msgs[0].body).toBe('언제 받을 수 있나요?');
    expect((await list(a)).items.filter((x) => x.type === 'MESSAGE')).toHaveLength(0);
  });

  test('본인 알림만 읽음 처리할 수 있다 (남의 것은 404)', async () => {
    await t.claim(a, item.id);
    const n = (await list(finder)).items[0];
    expect((await t.api().post(`/api/notifications/${n.id}/read`).set('Authorization', a.auth)).status).toBe(404);
    expect((await t.api().post(`/api/notifications/${n.id}/read`).set('Authorization', finder.auth)).status).toBe(200);
    expect((await list(finder)).unread).toBe(0);
  });

  test('모두 읽음', async () => {
    await t.claim(a, item.id);
    await t.claim(b, item.id);
    expect((await list(finder)).unread).toBe(2);
    const res = await t.api().post('/api/notifications/read').set('Authorization', finder.auth);
    expect(res.body.updated).toBe(2);
    expect((await list(finder)).unread).toBe(0);
  });
});
