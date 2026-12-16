// 분실물: 등록, 목록, 상세, 인계 완료, 폐기
const { ApiError } = require('./errors');

const ITEM_STATUSES = ['STORED', 'PENDING_HANDOVER', 'HANDED_OVER', 'DISPOSED'];
const CATEGORIES = ['지갑', '전자기기', '카드·신분증', '가방', '열쇠', '의류', '책·문구', '기타'];

const SELECT_ITEM = `
  SELECT i.*, u.name AS finder_name,
         (SELECT COUNT(*) FROM claims c WHERE c.item_id = i.id AND c.status = 'REQUESTED') AS request_count
  FROM items i JOIN users u ON u.id = i.finder_id`;

// 규칙 9: 숨긴 특징(secret_detail)은 관리자와 등록자 본인에게만 응답에 포함한다
function toItemView(row, viewer) {
  const canSeeSecret = viewer && (viewer.role === 'ADMIN' || viewer.id === row.finder_id);
  const item = { ...row };
  if (!canSeeSecret) delete item.secret_detail;
  return item;
}

function createItems(db) {
  function findRow(id) {
    const row = db.prepare(`${SELECT_ITEM} WHERE i.id = ?`).get(id);
    if (!row) throw new ApiError(404, 'ITEM_NOT_FOUND', '분실물을 찾을 수 없습니다.');
    return row;
  }

  // 목록: 상태·종류·검색어 조건을 골라서 WHERE 절을 만든다 (값은 모두 ? 자리로 넘겨 SQL 인젝션 방지)
  function list({ status, category, q }, viewer) {
    const where = [];
    const params = [];
    if (status) { where.push('i.status = ?'); params.push(status); }
    if (category) { where.push('i.category = ?'); params.push(category); }
    if (q) {
      // 숨긴 특징은 검색 대상에서 뺀다 (검색 결과로 특징을 추측할 수 없게)
      where.push("(i.title LIKE ? ESCAPE '\\' OR i.found_place LIKE ? ESCAPE '\\' OR i.description LIKE ? ESCAPE '\\')");
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      params.push(like, like, like);
    }
    const sql = `${SELECT_ITEM} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY i.id DESC`;
    return db.prepare(sql).all(...params).map((row) => toItemView(row, viewer));
  }

  function get(id, viewer) {
    const item = toItemView(findRow(id), viewer);
    // 로그인한 사용자에게는 내 신청 상태도 알려 준다 (화면에서 신청 폼 대신 결과를 보여 주려고)
    if (viewer)
      item.my_claim = db.prepare('SELECT id, status FROM claims WHERE item_id = ? AND claimant_id = ?').get(id, viewer.id) || null;
    return item;
  }

  function create(user, input) {
    const id = db.prepare(`INSERT INTO items (finder_id, title, category, found_place, found_at, description, secret_detail)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(user.id, input.title, input.category, input.found_place, input.found_at, input.description, input.secret_detail)
      .lastInsertRowid;
    return get(id, user);
  }

  function listMine(user) {
    return db.prepare(`${SELECT_ITEM} WHERE i.finder_id = ? ORDER BY i.id DESC`).all(user.id)
      .map((row) => toItemView(row, user));
  }

  // 상태를 바꾸는 UPDATE 에 "WHERE status = 이전 상태"를 넣어서,
  // 같은 요청이 두 번 와도 두 번째는 바뀌는 행이 0개 → 상태 오류로 거절된다 (규칙 10)
  function closeItem(admin, id, fromStatus, toStatus, message) {
    findRow(id); // 없으면 404
    const result = db.prepare(`UPDATE items SET status = ?, closed_at = datetime('now'), closed_by = ?, updated_at = datetime('now')
      WHERE id = ? AND status = ?`).run(toStatus, admin.id, id, fromStatus);
    if (result.changes === 0) throw new ApiError(409, 'INVALID_ITEM_STATUS', message);
    return get(id, admin);
  }

  // 규칙 8: 인계 완료는 PENDING_HANDOVER 일 때만
  const handOver = (admin, id) =>
    closeItem(admin, id, 'PENDING_HANDOVER', 'HANDED_OVER', '인계 대기 상태인 물건만 인계 완료할 수 있습니다.');
  // 폐기는 보관 중(STORED)일 때만. 물리 삭제 없이 상태만 바꾼다.
  const dispose = (admin, id) =>
    closeItem(admin, id, 'STORED', 'DISPOSED', '보관 중인 물건만 폐기할 수 있습니다.');

  return { list, get, create, listMine, handOver, dispose, findRow };
}

module.exports = { createItems, ITEM_STATUSES, CATEGORIES };
