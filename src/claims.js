// 소유 신청: 신청, 취소, 승인(트랜잭션), 거절
const { ApiError } = require('./errors');

function createClaims(db, items) {
  function findRow(id) {
    const row = db.prepare('SELECT * FROM claims WHERE id = ?').get(id);
    if (!row) throw new ApiError(404, 'CLAIM_NOT_FOUND', '신청을 찾을 수 없습니다.');
    return row;
  }

  function create(user, itemId, proofText) {
    const item = items.findRow(itemId); // 없으면 404
    // 규칙 2: 자기가 등록한 물건에는 신청 불가
    if (item.finder_id === user.id)
      throw new ApiError(403, 'OWN_ITEM', '자신이 등록한 분실물에는 소유 신청을 할 수 없습니다.');
    // 규칙 4: 보관 중일 때만 신청 가능
    if (item.status !== 'STORED')
      throw new ApiError(409, 'ITEM_NOT_STORED', '보관 중인 분실물에만 소유 신청을 할 수 있습니다.');
    try {
      const id = db.prepare('INSERT INTO claims (item_id, claimant_id, proof_text) VALUES (?, ?, ?)')
        .run(itemId, user.id, proofText).lastInsertRowid;
      return findRow(id);
    } catch (e) {
      // 규칙 3: UNIQUE(item_id, claimant_id) 위반 → 친절한 메시지로 바꿔서 응답
      if (e.code === 'SQLITE_CONSTRAINT_UNIQUE')
        throw new ApiError(409, 'ALREADY_CLAIMED', '이미 이 분실물에 소유 신청을 했습니다.');
      throw e;
    }
  }

  function listMine(user) {
    return db.prepare(`SELECT c.*, i.title AS item_title, i.status AS item_status, i.found_place, i.category,
             i.updated_at AS item_updated_at, EXISTS (SELECT 1 FROM item_photos p WHERE p.item_id = i.id) AS has_photo
      FROM claims c JOIN items i ON i.id = c.item_id WHERE c.claimant_id = ? ORDER BY c.id DESC`).all(user.id);
  }

  function listForItem(itemId) {
    items.findRow(itemId);
    return db.prepare(`SELECT c.*, u.name AS claimant_name, u.email AS claimant_email
      FROM claims c JOIN users u ON u.id = c.claimant_id WHERE c.item_id = ? ORDER BY c.id`).all(itemId);
  }

  // 습득자도 자기 물건에 온 신청은 볼 수 있다 (메시지를 주고받으려고). 승인·거절은 여전히 관리자만.
  function listForFinder(user, itemId) {
    const item = items.findRow(itemId);
    if (user.role !== 'ADMIN' && user.id !== item.finder_id)
      throw new ApiError(403, 'NOT_YOUR_ITEM', '등록자 본인과 관리자만 신청 목록을 볼 수 있습니다.');
    return listForItem(itemId).map(({ claimant_email, ...c }) => (user.role === 'ADMIN' ? { ...c, claimant_email } : c));
  }

  // 규칙 5: 취소는 신청자 본인만, REQUESTED 일 때만
  function cancel(user, claimId) {
    const claim = findRow(claimId);
    if (claim.claimant_id !== user.id)
      throw new ApiError(403, 'NOT_YOUR_CLAIM', '본인의 신청만 취소할 수 있습니다.');
    const result = db.prepare("UPDATE claims SET status = 'CANCELED', decided_at = datetime('now') WHERE id = ? AND status = 'REQUESTED'")
      .run(claimId);
    if (result.changes === 0)
      throw new ApiError(409, 'INVALID_CLAIM_STATUS', '신청 중(REQUESTED)인 신청만 취소할 수 있습니다.');
    return findRow(claimId);
  }

  // 규칙 6·7: 승인. 세 가지 변경을 하나의 트랜잭션으로 묶는다.
  // failAt 은 테스트 전용: 중간에 일부러 오류를 내서 롤백되는지 확인할 때 쓴다.
  function approve(admin, claimId, { failAt } = {}) {
    const run = db.transaction(() => {
      const claim = findRow(claimId);
      if (claim.status !== 'REQUESTED')
        throw new ApiError(409, 'INVALID_CLAIM_STATUS', '신청 중(REQUESTED)인 신청만 승인할 수 있습니다.');
      const item = items.findRow(claim.item_id);
      if (item.status !== 'STORED')
        throw new ApiError(409, 'ITEM_NOT_STORED', '보관 중인 분실물의 신청만 승인할 수 있습니다.');

      // ① 이 신청 → APPROVED
      db.prepare("UPDATE claims SET status = 'APPROVED', decided_at = datetime('now'), decided_by = ? WHERE id = ?")
        .run(admin.id, claimId);
      if (failAt === 'after-approve') throw new Error('테스트용 강제 오류');

      // ② 같은 물건의 나머지 REQUESTED 신청 → REJECTED
      db.prepare(`UPDATE claims SET status = 'REJECTED', decided_at = datetime('now'), decided_by = ?
        WHERE item_id = ? AND id <> ? AND status = 'REQUESTED'`).run(admin.id, claim.item_id, claimId);
      if (failAt === 'after-reject-others') throw new Error('테스트용 강제 오류');

      // ③ 물건 → PENDING_HANDOVER
      db.prepare("UPDATE items SET status = 'PENDING_HANDOVER', updated_at = datetime('now') WHERE id = ?")
        .run(claim.item_id);
    });
    run(); // 안에서 오류가 나면 better-sqlite3 가 자동으로 ROLLBACK 한다
    return findRow(claimId);
  }

  // 거절: 관리자만, REQUESTED 일 때만
  function reject(admin, claimId) {
    findRow(claimId);
    const result = db.prepare(`UPDATE claims SET status = 'REJECTED', decided_at = datetime('now'), decided_by = ?
      WHERE id = ? AND status = 'REQUESTED'`).run(admin.id, claimId);
    if (result.changes === 0)
      throw new ApiError(409, 'INVALID_CLAIM_STATUS', '신청 중(REQUESTED)인 신청만 거절할 수 있습니다.');
    return findRow(claimId);
  }

  return { create, listMine, listForItem, listForFinder, cancel, approve, reject };
}

module.exports = { createClaims };
