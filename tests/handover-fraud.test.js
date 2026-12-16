// 인계 확인 코드, 허위 신청 신고, 과도한 신청 제한
const { setup } = require('./helpers');

async function prepare() {
  const t = setup();
  const kim = await t.user('kim');          // 습득자
  const lee = await t.user('lee');          // 신청자
  const park = await t.user('park');        // 다른 학생
  const admin = await t.user('admin', 'ADMIN');
  const item = await t.createItem(kim);
  return { t, kim, lee, park, admin, item };
}

async function approved() {
  const p = await prepare();
  const claim = (await p.t.claim(p.lee, p.item.id)).body;
  await p.t.api().post(`/api/admin/claims/${claim.id}/approve`).set('Authorization', p.admin.auth);
  return { ...p, claim };
}

describe('인계 확인 코드', () => {
  test('승인하면 신청자 본인의 내 신청에만 6자리 코드가 보인다', async () => {
    const { t, lee, kim, admin, item, claim } = await approved();
    const mine = (await t.api().get('/api/my/claims').set('Authorization', lee.auth)).body;
    expect(mine[0].handover_code).toMatch(/^\d{6}$/);
    expect(mine[0].handover_code).toBe(t.claimRow(claim.id).handover_code);

    // 습득자·관리자가 보는 신청 목록에는 코드가 없다
    const finderView = (await t.api().get(`/api/items/${item.id}/claims`).set('Authorization', kim.auth)).body;
    const adminView = (await t.api().get(`/api/admin/items/${item.id}/claims`).set('Authorization', admin.auth)).body;
    expect(finderView[0].handover_code).toBeUndefined();
    expect(adminView[0].handover_code).toBeUndefined();
  });

  test('코드 없이 또는 틀린 코드로는 인계 완료할 수 없다 (400, 상태 그대로)', async () => {
    const { t, admin, item, claim } = await approved();
    const wrong = t.claimRow(claim.id).handover_code === '123456' ? '654321' : '123456';
    expect((await t.handover(admin, item.id, 'abc')).body.code).toBe('CODE_REQUIRED');
    const res = await t.handover(admin, item.id, wrong);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('WRONG_CODE');
    expect(t.itemRow(item.id).status).toBe('PENDING_HANDOVER');
    expect(t.claimRow(claim.id).code_attempts).toBe(1);
  });

  test('맞는 코드면 인계 완료, 두 번째 요청은 409', async () => {
    const { t, admin, item } = await approved();
    expect((await t.handover(admin, item.id)).status).toBe(200);
    expect(t.itemRow(item.id).status).toBe('HANDED_OVER');
    expect((await t.handover(admin, item.id)).status).toBe(409);
  });

  test('5번 틀리면 맞는 코드도 막힌다 (429)', async () => {
    const { t, admin, item, claim } = await approved();
    const right = t.claimRow(claim.id).handover_code;
    const wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) expect((await t.handover(admin, item.id, wrong)).status).toBe(400);
    const res = await t.handover(admin, item.id, right);
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('CODE_LOCKED');
    expect(t.itemRow(item.id).status).toBe('PENDING_HANDOVER');
  });

  test('신청자 본인 외에는 코드가 응답에 실리지 않는다 (승인 응답 포함)', async () => {
    const { t, lee, admin, item } = await prepare();
    const claim = (await t.claim(lee, item.id)).body;
    expect(claim.handover_code).toBeUndefined();
    const res = await t.api().post(`/api/admin/claims/${claim.id}/approve`).set('Authorization', admin.auth);
    expect(res.body.handover_code).toBeUndefined();
  });
});

describe('허위 신청 신고', () => {
  const report = (t, who, claimId, reason = '특징을 전혀 모르고 신청한 것 같아요') =>
    t.api().post(`/api/claims/${claimId}/report`).set('Authorization', who.auth).send({ reason });

  test('습득자만 신고할 수 있다 (다른 학생·신청자 본인은 403)', async () => {
    const { t, kim, lee, park, item } = await prepare();
    const claim = (await t.claim(lee, item.id)).body;
    expect((await report(t, park, claim.id)).status).toBe(403);
    expect((await report(t, lee, claim.id)).status).toBe(403);
    expect((await report(t, kim, claim.id)).status).toBe(201);
    expect((await report(t, kim, claim.id)).status).toBe(409); // 같은 신청 두 번 신고
  });

  test('신고 이유가 짧으면 400, 끝난 신청은 409', async () => {
    const { t, kim, lee, item } = await prepare();
    const claim = (await t.claim(lee, item.id)).body;
    expect((await report(t, kim, claim.id, '수상')).status).toBe(400);
    await t.api().post(`/api/claims/${claim.id}/cancel`).set('Authorization', lee.auth);
    expect((await report(t, kim, claim.id)).status).toBe(409);
  });

  test('관리자가 허위로 확인하면 신청 거절, 승인돼 있었다면 물건은 다시 보관 중', async () => {
    const { t, kim, admin, item, claim } = await approved();
    const rep = (await report(t, kim, claim.id)).body;
    const res = await t.api().post(`/api/admin/claim-reports/${rep.id}/resolve`).set('Authorization', admin.auth).send({ action: 'confirm' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('CONFIRMED');
    expect(t.claimRow(claim.id).status).toBe('REJECTED');
    expect(t.claimRow(claim.id).handover_code).toBeNull();
    expect(t.itemRow(item.id).status).toBe('STORED');
    // 두 번 처리하면 409
    const again = await t.api().post(`/api/admin/claim-reports/${rep.id}/resolve`).set('Authorization', admin.auth).send({ action: 'dismiss' });
    expect(again.status).toBe(409);
  });

  test('문제없음으로 처리하면 신청은 그대로, 신고함은 관리자만', async () => {
    const { t, kim, lee, admin, item } = await prepare();
    const claim = (await t.claim(lee, item.id)).body;
    const rep = (await report(t, kim, claim.id)).body;
    expect((await t.api().get('/api/admin/claim-reports').set('Authorization', kim.auth)).status).toBe(403);
    await t.api().post(`/api/admin/claim-reports/${rep.id}/resolve`).set('Authorization', admin.auth).send({ action: 'dismiss' });
    expect(t.claimRow(claim.id).status).toBe('REQUESTED');
    const list = (await t.api().get('/api/admin/claim-reports').set('Authorization', admin.auth)).body;
    expect(list[0].status).toBe('DISMISSED');
  });

  test('허위 신청이 2번 확인된 학생은 더 신청할 수 없다 (403)', async () => {
    const { t, kim, lee, admin } = await prepare();
    for (let i = 0; i < 2; i += 1) {
      const item = await t.createItem(kim);
      const claim = (await t.claim(lee, item.id)).body;
      const rep = (await report(t, kim, claim.id)).body;
      await t.api().post(`/api/admin/claim-reports/${rep.id}/resolve`).set('Authorization', admin.auth).send({ action: 'confirm' });
    }
    const next = await t.createItem(kim);
    const res = await t.claim(lee, next.id);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('CLAIM_BLOCKED');
  });
});

describe('과도한 신청 제한', () => {
  test('24시간 안에 4번째 신청은 429, 저장되지 않는다', async () => {
    const { t, kim, lee } = await prepare();
    for (let i = 0; i < 3; i += 1) {
      const item = await t.createItem(kim);
      expect((await t.claim(lee, item.id)).status).toBe(201);
    }
    const fourth = await t.createItem(kim);
    const res = await t.claim(lee, fourth.id);
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('TOO_MANY_CLAIMS');
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM claims WHERE claimant_id = ?').get(lee.id).n).toBe(3);
  });

  test('하루가 지난 신청은 세지 않는다', async () => {
    const { t, kim, lee } = await prepare();
    for (let i = 0; i < 3; i += 1) await t.claim(lee, (await t.createItem(kim)).id);
    t.db.prepare("UPDATE claims SET created_at = datetime('now', '-2 days')").run();
    expect((await t.claim(lee, (await t.createItem(kim)).id)).status).toBe(201);
  });
});
