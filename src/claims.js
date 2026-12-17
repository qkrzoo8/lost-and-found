// 소유 신청: 신청, 취소, 승인(트랜잭션), 거절
const crypto = require('crypto');
const { ApiError } = require('./errors');

const CODE_MAX_ATTEMPTS = 5;   // 인계 코드는 5번까지 틀릴 수 있다
const CLAIMS_PER_DAY = 3;      // 한 사람이 24시간 안에 할 수 있는 소유 신청 수
const BLOCK_AFTER_FALSE = 2;   // 허위 신청으로 확인된 게 2번이면 더 신청할 수 없다

// 인계 코드는 신청자 본인에게만 보인다. 다른 응답에서는 빼고 보낸다.
const hideCode = ({ handover_code, code_attempts, ...rest }) => rest;
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

// notes: 알림 모듈 (없으면 알림을 만들지 않음)
function createClaims(db, items, notes = { add() {} }) {
  function findRow(id) {
    const row = db.prepare('SELECT * FROM claims WHERE id = ?').get(id);
    if (!row) throw new ApiError(404, 'CLAIM_NOT_FOUND', '신청을 찾을 수 없습니다.');
    return row;
  }

  // 허위 신청 방지: 확인된 허위 신청이 쌓였거나, 하루에 너무 많이 신청하면 막는다
  function checkClaimLimits(user) {
    const falseCount = db.prepare(`SELECT COUNT(*) AS n FROM claim_reports r JOIN claims c ON c.id = r.claim_id
      WHERE c.claimant_id = ? AND r.status = 'CONFIRMED'`).get(user.id).n;
    if (falseCount >= BLOCK_AFTER_FALSE)
      throw new ApiError(403, 'CLAIM_BLOCKED', '허위 신청이 확인되어 소유 신청이 제한되었습니다. 학생지원팀에 문의하세요.');
    const today = db.prepare(`SELECT COUNT(*) AS n FROM claims WHERE claimant_id = ? AND created_at > datetime('now', '-1 day')`)
      .get(user.id).n;
    if (today >= CLAIMS_PER_DAY)
      throw new ApiError(429, 'TOO_MANY_CLAIMS', `소유 신청은 24시간에 ${CLAIMS_PER_DAY}번까지 할 수 있어요. 내일 다시 시도해 주세요.`);
  }

  function create(user, itemId, proofText) {
    const item = items.findRow(itemId); // 없으면 404
    // 규칙 2: 자기가 등록한 물건에는 신청 불가
    if (item.finder_id === user.id)
      throw new ApiError(403, 'OWN_ITEM', '자신이 등록한 분실물에는 소유 신청을 할 수 없습니다.');
    // 규칙 4: 보관 중일 때만 신청 가능
    if (item.status !== 'STORED')
      throw new ApiError(409, 'ITEM_NOT_STORED', '보관 중인 분실물에만 소유 신청을 할 수 있습니다.');
    checkClaimLimits(user);
    try {
      const id = db.transaction(() => {
        const newId = db.prepare('INSERT INTO claims (item_id, claimant_id, proof_text) VALUES (?, ?, ?)')
          .run(itemId, user.id, proofText).lastInsertRowid;
        notes.add(item.finder_id, 'CLAIM_NEW', `'${item.title}'에 소유 신청이 왔어요`, `${user.name}님이 신청했어요.`, `#/messages/${newId}`);
        return newId;
      })();
      return hideCode(findRow(id));
    } catch (e) {
      // 규칙 3: UNIQUE(item_id, claimant_id) 위반 → 친절한 메시지로 바꿔서 응답
      if (e.code === 'SQLITE_CONSTRAINT_UNIQUE')
        throw new ApiError(409, 'ALREADY_CLAIMED', '이미 이 분실물에 소유 신청을 했습니다.');
      throw e;
    }
  }

  function listMine(user) {
    return db.prepare(`SELECT c.*, i.title AS item_title, i.status AS item_status, i.found_place, i.category,
             i.updated_at AS item_updated_at, i.storage_place, i.storage_slot, EXISTS (SELECT 1 FROM item_photos p WHERE p.item_id = i.id) AS has_photo
      FROM claims c JOIN items i ON i.id = c.item_id WHERE c.claimant_id = ? ORDER BY c.id DESC`).all(user.id)
      // 인계 코드는 승인됐고 아직 인계 전일 때만 본인에게 보여 준다
      // 보관 장소·보관함 번호도 이때만 (받으러 갈 곳)
      .map((c) => {
        const ready = c.status === 'APPROVED' && c.item_status === 'PENDING_HANDOVER';
        const { storage_place: place, storage_slot: slot, ...rest } = c;
        return ready ? { ...hideCode(rest), handover_code: c.handover_code, storage_place: place, storage_slot: slot } : hideCode(rest);
      });
  }

  function listForItem(itemId) {
    items.findRow(itemId);
    return db.prepare(`SELECT c.*, u.name AS claimant_name, u.email AS claimant_email
      FROM claims c JOIN users u ON u.id = c.claimant_id WHERE c.item_id = ? ORDER BY c.id`).all(itemId).map(hideCode);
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
    return hideCode(findRow(claimId));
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

      // ① 이 신청 → APPROVED, 인계 확인 코드 발급 (신청자만 볼 수 있음)
      db.prepare("UPDATE claims SET status = 'APPROVED', decided_at = datetime('now'), decided_by = ?, handover_code = ?, code_attempts = 0 WHERE id = ?")
        .run(admin.id, newCode(), claimId);
      if (failAt === 'after-approve') throw new Error('테스트용 강제 오류');

      // ② 같은 물건의 나머지 REQUESTED 신청 → REJECTED
      const others = db.prepare("SELECT id, claimant_id FROM claims WHERE item_id = ? AND id <> ? AND status = 'REQUESTED'")
        .all(claim.item_id, claimId);
      db.prepare(`UPDATE claims SET status = 'REJECTED', decided_at = datetime('now'), decided_by = ?
        WHERE item_id = ? AND id <> ? AND status = 'REQUESTED'`).run(admin.id, claim.item_id, claimId);
      if (failAt === 'after-reject-others') throw new Error('테스트용 강제 오류');

      // ③ 물건 → PENDING_HANDOVER
      db.prepare("UPDATE items SET status = 'PENDING_HANDOVER', updated_at = datetime('now') WHERE id = ?")
        .run(claim.item_id);

      // ④ 알림도 같은 트랜잭션 안에서 (중간에 실패하면 알림도 남지 않음)
      notes.add(claim.claimant_id, 'CLAIM_APPROVED', `'${item.title}' 소유 신청이 승인됐어요`,
        '내 신청 화면의 인계 확인 코드를 가지고 학생지원팀에서 받아 가세요.', `#/my`);
      for (const o of others)
        notes.add(o.claimant_id, 'CLAIM_REJECTED', `'${item.title}' 소유 신청이 거절됐어요`,
          '다른 신청이 주인으로 확인됐어요.', `#/items/${claim.item_id}`);
    });
    run(); // 안에서 오류가 나면 better-sqlite3 가 자동으로 ROLLBACK 한다
    return hideCode(findRow(claimId));
  }

  // 거절: 관리자만, REQUESTED 일 때만
  function reject(admin, claimId) {
    const claim = findRow(claimId);
    const result = db.prepare(`UPDATE claims SET status = 'REJECTED', decided_at = datetime('now'), decided_by = ?
      WHERE id = ? AND status = 'REQUESTED'`).run(admin.id, claimId);
    if (result.changes === 0)
      throw new ApiError(409, 'INVALID_CLAIM_STATUS', '신청 중(REQUESTED)인 신청만 거절할 수 있습니다.');
    const item = items.findRow(claim.item_id);
    notes.add(claim.claimant_id, 'CLAIM_REJECTED', `'${item.title}' 소유 신청이 거절됐어요`,
      '적어 주신 특징이 맞지 않았어요.', `#/items/${claim.item_id}`);
    return hideCode(findRow(claimId));
  }

  // 인계 완료: 관리자가 신청자에게 받은 인계 확인 코드를 넣어야 한다 (대리 수령·착오 인계 방지)
  function handOver(admin, itemId, code) {
    const item = items.findRow(itemId);
    if (item.status !== 'PENDING_HANDOVER')
      throw new ApiError(409, 'INVALID_ITEM_STATUS', '인계 대기 상태인 물건만 인계 완료할 수 있습니다.');
    const claim = db.prepare("SELECT * FROM claims WHERE item_id = ? AND status = 'APPROVED'").get(itemId);
    if (!claim) throw new ApiError(409, 'NO_APPROVED_CLAIM', '승인된 신청이 없습니다.');
    if (claim.code_attempts >= CODE_MAX_ATTEMPTS)
      throw new ApiError(429, 'CODE_LOCKED', '인계 코드를 너무 많이 틀렸습니다. 신청자 본인 확인 후 관리자에게 문의하세요.');
    if (!/^\d{6}$/.test(String(code ?? '')))
      throw new ApiError(400, 'CODE_REQUIRED', '신청자에게 받은 6자리 인계 확인 코드를 입력하세요.');
    if (String(code) !== claim.handover_code) {
      // 틀린 횟수는 롤백되지 않게 따로 저장
      db.prepare('UPDATE claims SET code_attempts = code_attempts + 1 WHERE id = ?').run(claim.id);
      const left = CODE_MAX_ATTEMPTS - claim.code_attempts - 1;
      throw new ApiError(400, 'WRONG_CODE', `인계 확인 코드가 맞지 않습니다. (남은 기회 ${left}번)`);
    }
    return items.handOver(admin, itemId); // WHERE status = 'PENDING_HANDOVER' 로 두 번 처리 방지
  }

  // 허위 신청 신고: 그 물건을 주운 사람만, 아직 끝나지 않은(신청 중·승인) 신청만
  function report(user, claimId, reason) {
    const claim = findRow(claimId);
    const item = items.findRow(claim.item_id);
    if (item.finder_id !== user.id)
      throw new ApiError(403, 'NOT_YOUR_ITEM', '내가 등록한 물건에 온 신청만 신고할 수 있습니다.');
    if (!['REQUESTED', 'APPROVED'].includes(claim.status) || item.status === 'HANDED_OVER')
      throw new ApiError(409, 'CLAIM_CLOSED', '이미 끝난 신청은 신고할 수 없습니다.');
    try {
      const id = db.prepare('INSERT INTO claim_reports (claim_id, reporter_id, reason) VALUES (?, ?, ?)')
        .run(claimId, user.id, reason).lastInsertRowid;
      return db.prepare('SELECT * FROM claim_reports WHERE id = ?').get(id);
    } catch (e) {
      if (e.code === 'SQLITE_CONSTRAINT_UNIQUE')
        throw new ApiError(409, 'ALREADY_REPORTED', '이미 신고한 신청입니다.');
      throw e;
    }
  }

  // 관리자 신고함: 처리 안 된 것 먼저
  function listReports() {
    return db.prepare(`SELECT r.*, c.status AS claim_status, c.proof_text, c.item_id, i.title AS item_title,
             cu.name AS claimant_name, ru.name AS reporter_name,
             (SELECT COUNT(*) FROM claim_reports r2 JOIN claims c2 ON c2.id = r2.claim_id
                WHERE c2.claimant_id = c.claimant_id AND r2.status = 'CONFIRMED') AS claimant_false_count
      FROM claim_reports r JOIN claims c ON c.id = r.claim_id JOIN items i ON i.id = c.item_id
      JOIN users cu ON cu.id = c.claimant_id JOIN users ru ON ru.id = r.reporter_id
      ORDER BY r.status = 'OPEN' DESC, r.id DESC`).all();
  }

  // 신고 처리: confirm(허위 맞음) → 신청 거절, 승인돼 있었다면 물건을 다시 보관 중으로 / dismiss(문제없음)
  function resolveReport(admin, reportId, action) {
    const rep = db.prepare('SELECT * FROM claim_reports WHERE id = ?').get(reportId);
    if (!rep) throw new ApiError(404, 'REPORT_NOT_FOUND', '신고를 찾을 수 없습니다.');
    db.transaction(() => {
      const done = db.prepare(`UPDATE claim_reports SET status = ?, resolved_at = datetime('now'), resolved_by = ?
        WHERE id = ? AND status = 'OPEN'`).run(action === 'confirm' ? 'CONFIRMED' : 'DISMISSED', admin.id, reportId);
      if (done.changes === 0) throw new ApiError(409, 'REPORT_RESOLVED', '이미 처리된 신고입니다.');
      if (action !== 'confirm') return;
      const claim = findRow(rep.claim_id);
      const item = items.findRow(claim.item_id);
      if (claim.status === 'APPROVED' && item.status === 'PENDING_HANDOVER')
        db.prepare("UPDATE items SET status = 'STORED', updated_at = datetime('now') WHERE id = ? AND status = 'PENDING_HANDOVER'").run(item.id);
      if (['REQUESTED', 'APPROVED'].includes(claim.status)) {
        db.prepare("UPDATE claims SET status = 'REJECTED', decided_at = datetime('now'), decided_by = ?, handover_code = NULL WHERE id = ?")
          .run(admin.id, claim.id);
        notes.add(claim.claimant_id, 'CLAIM_REJECTED', `'${item.title}' 소유 신청이 거절됐어요`,
          '허위 신청으로 확인되었어요. 반복되면 소유 신청이 제한됩니다.', `#/items/${item.id}`);
      }
    })();
    return db.prepare('SELECT * FROM claim_reports WHERE id = ?').get(reportId);
  }

  return { create, listMine, listForItem, listForFinder, cancel, approve, reject, handOver, report, listReports, resolveReport };
}

module.exports = { createClaims };
