const { setup } = require('./helpers');

// 공통 준비: kim 이 지갑을 등록, lee·park 은 다른 학생, admin 은 관리자
async function prepare() {
  const t = setup();
  const kim = await t.user('kim');
  const lee = await t.user('lee');
  const park = await t.user('park');
  const admin = await t.user('admin', 'ADMIN');
  const item = await t.createItem(kim);
  return { t, kim, lee, park, admin, item };
}

describe('정상 흐름', () => {
  test('등록 → 신청 → 승인 → 인계 완료', async () => {
    const { t, lee, park, admin, item } = await prepare();

    // 신청: lee, park 두 명이 신청
    const leeClaim = await t.claim(lee, item.id);
    const parkClaim = await t.claim(park, item.id, '검은 지갑이에요');
    expect(leeClaim.status).toBe(201);
    expect(leeClaim.body.status).toBe('REQUESTED');

    // 승인: lee 의 신청을 승인 → park 은 자동 거절, 물건은 인계 대기
    const approve = await t.api().post(`/api/admin/claims/${leeClaim.body.id}/approve`).set('Authorization', admin.auth);
    expect(approve.status).toBe(200);
    expect(t.claimRow(leeClaim.body.id).status).toBe('APPROVED');
    expect(t.claimRow(parkClaim.body.id).status).toBe('REJECTED');
    expect(t.itemRow(item.id).status).toBe('PENDING_HANDOVER');

    // 인계 완료
    const handover = await t.api().post(`/api/admin/items/${item.id}/handover`).set('Authorization', admin.auth);
    expect(handover.status).toBe(200);
    expect(t.itemRow(item.id).status).toBe('HANDED_OVER');
    expect(t.itemRow(item.id).closed_by).toBe(admin.id);

    // 내 신청 목록에 결과가 보인다
    const mine = await t.api().get('/api/my/claims').set('Authorization', lee.auth);
    expect(mine.body[0]).toMatchObject({ status: 'APPROVED', item_status: 'HANDED_OVER' });
  });
});

describe('권한', () => {
  test('일반 학생이 승인 API 를 부르면 403, 데이터는 그대로', async () => {
    const { t, lee, park, item } = await prepare();
    const claim = await t.claim(lee, item.id);

    // 수행: 학생 park 이 승인 시도
    const res = await t.api().post(`/api/admin/claims/${claim.body.id}/approve`).set('Authorization', park.auth);

    // 예상: 403, 신청·물건 상태 변화 없음
    expect(res.status).toBe(403);
    expect(t.claimRow(claim.body.id).status).toBe('REQUESTED');
    expect(t.itemRow(item.id).status).toBe('STORED');
  });

  test('다른 사람의 신청을 취소하면 403', async () => {
    const { t, lee, park, item } = await prepare();
    const claim = await t.claim(lee, item.id);

    const res = await t.api().post(`/api/claims/${claim.body.id}/cancel`).set('Authorization', park.auth);

    expect(res.status).toBe(403);
    expect(t.claimRow(claim.body.id).status).toBe('REQUESTED');
  });

  test('본인은 REQUESTED 상태의 신청을 취소할 수 있고, 두 번째 취소는 409', async () => {
    const { t, lee, item } = await prepare();
    const claim = await t.claim(lee, item.id);

    expect((await t.api().post(`/api/claims/${claim.body.id}/cancel`).set('Authorization', lee.auth)).status).toBe(200);
    expect(t.claimRow(claim.body.id).status).toBe('CANCELED');
    expect((await t.api().post(`/api/claims/${claim.body.id}/cancel`).set('Authorization', lee.auth)).status).toBe(409);
  });

  test('로그인하지 않으면 신청할 수 없다 (401)', async () => {
    const { t, item } = await prepare();
    const res = await t.api().post(`/api/items/${item.id}/claims`).send({ proof_text: '제 지갑입니다' });
    expect(res.status).toBe(401);
  });
});

describe('소유권', () => {
  test('자기가 등록한 물건에 신청하면 거절', async () => {
    const { t, kim, item } = await prepare();
    const res = await t.claim(kim, item.id);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('OWN_ITEM');
    expect(t.db.prepare('SELECT COUNT(*) n FROM claims').get().n).toBe(0);
  });
});

describe('상태', () => {
  test('취소된 신청은 승인할 수 없다', async () => {
    const { t, lee, admin, item } = await prepare();
    const claim = await t.claim(lee, item.id);
    await t.api().post(`/api/claims/${claim.body.id}/cancel`).set('Authorization', lee.auth);

    const res = await t.api().post(`/api/admin/claims/${claim.body.id}/approve`).set('Authorization', admin.auth);

    expect(res.status).toBe(409);
    expect(t.claimRow(claim.body.id).status).toBe('CANCELED');
    expect(t.itemRow(item.id).status).toBe('STORED');
  });

  test('인계 완료된 물건에는 신청할 수 없다', async () => {
    const { t, lee, park, admin, item } = await prepare();
    const claim = await t.claim(lee, item.id);
    await t.api().post(`/api/admin/claims/${claim.body.id}/approve`).set('Authorization', admin.auth);
    await t.api().post(`/api/admin/items/${item.id}/handover`).set('Authorization', admin.auth);

    const res = await t.claim(park, item.id);

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ITEM_NOT_STORED');
  });

  test('보관 중인 물건은 인계 완료할 수 없다 (승인 먼저)', async () => {
    const { t, admin, item } = await prepare();
    const res = await t.api().post(`/api/admin/items/${item.id}/handover`).set('Authorization', admin.auth);
    expect(res.status).toBe(409);
    expect(t.itemRow(item.id).status).toBe('STORED');
  });

  test('신청 특징 설명이 비어 있으면 400', async () => {
    const { t, lee, item } = await prepare();
    const res = await t.claim(lee, item.id, '   ');
    expect(res.status).toBe(400);
    expect(res.body.message).toContain('특징 설명');
  });
});

describe('중복 처리 방지', () => {
  test('같은 물건에 두 번 신청하면 하나만 저장된다', async () => {
    const { t, lee, item } = await prepare();
    const first = await t.claim(lee, item.id);
    const second = await t.claim(lee, item.id);

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('ALREADY_CLAIMED');
    expect(t.db.prepare('SELECT COUNT(*) n FROM claims WHERE item_id = ?').get(item.id).n).toBe(1);
  });

  test('승인을 두 번 보내면 두 번째는 거절된다', async () => {
    const { t, lee, admin, item } = await prepare();
    const claim = await t.claim(lee, item.id);
    const url = `/api/admin/claims/${claim.body.id}/approve`;

    const first = await t.api().post(url).set('Authorization', admin.auth);
    const second = await t.api().post(url).set('Authorization', admin.auth);

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(t.itemRow(item.id).status).toBe('PENDING_HANDOVER');
  });

  test('한 물건의 신청 두 개를 차례로 승인하면 두 번째는 거절된다', async () => {
    const { t, lee, park, admin, item } = await prepare();
    const a = await t.claim(lee, item.id);
    const b = await t.claim(park, item.id, '검은 지갑이에요');

    await t.api().post(`/api/admin/claims/${a.body.id}/approve`).set('Authorization', admin.auth);
    const res = await t.api().post(`/api/admin/claims/${b.body.id}/approve`).set('Authorization', admin.auth);

    expect(res.status).toBe(409);
    expect(t.db.prepare("SELECT COUNT(*) n FROM claims WHERE status = 'APPROVED'").get().n).toBe(1);
  });
});

describe('트랜잭션', () => {
  test.each(['after-approve', 'after-reject-others'])(
    '승인 도중(%s) 오류가 나면 신청과 물건 모두 이전 상태 그대로',
    async (failAt) => {
      // 준비: 신청 두 개, 승인 도중 강제로 오류가 나도록 설정
      const { t, lee, park, admin, item } = await prepare();
      const a = await t.claim(lee, item.id);
      const b = await t.claim(park, item.id, '검은 지갑이에요');
      t.app.locals.failAt = failAt;
      const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

      // 수행
      const res = await t.api().post(`/api/admin/claims/${a.body.id}/approve`).set('Authorization', admin.auth);
      spy.mockRestore();

      // 예상: 500, 세 가지 변경 모두 롤백
      expect(res.status).toBe(500);
      expect(t.claimRow(a.body.id).status).toBe('REQUESTED');
      expect(t.claimRow(b.body.id).status).toBe('REQUESTED');
      expect(t.itemRow(item.id).status).toBe('STORED');

      // 오류가 사라지면 같은 승인이 정상 처리된다
      t.app.locals.failAt = undefined;
      const retry = await t.api().post(`/api/admin/claims/${a.body.id}/approve`).set('Authorization', admin.auth);
      expect(retry.status).toBe(200);
    },
  );
});

describe('관리자 신청 목록', () => {
  test('관리자는 물건별 신청 목록을 보고, 학생은 403', async () => {
    const { t, lee, admin, item } = await prepare();
    await t.claim(lee, item.id);
    const asAdmin = await t.api().get(`/api/admin/items/${item.id}/claims`).set('Authorization', admin.auth);
    expect(asAdmin.body).toHaveLength(1);
    expect(asAdmin.body[0].claimant_name).toBe('lee');
    expect((await t.api().get(`/api/admin/items/${item.id}/claims`).set('Authorization', lee.auth)).status).toBe(403);
  });
});
