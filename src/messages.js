// 메시지: 소유 신청 하나마다 대화방. 신청자·습득자·관리자만 읽고 쓸 수 있다.
const { ApiError } = require('./errors');

// 대화를 이어갈 수 있는 상태: 신청 중이거나 승인됐고, 물건이 아직 인계·폐기되지 않았을 때
const OPEN_CLAIM = ['REQUESTED', 'APPROVED'];
const OPEN_ITEM = ['STORED', 'PENDING_HANDOVER'];

// notes: 알림 모듈 (상대에게 새 메시지 알림)
function createMessages(db, notes = { add() {} }) {
  // 대화방 정보 = 신청 + 물건 (없으면 404)
  function findRoom(claimId) {
    const room = db.prepare(`SELECT c.id, c.status, c.claimant_id, i.id AS item_id, i.finder_id, i.status AS item_status
      FROM claims c JOIN items i ON i.id = c.item_id WHERE c.id = ?`).get(claimId);
    if (!room) throw new ApiError(404, 'CLAIM_NOT_FOUND', '대화방을 찾을 수 없습니다.');
    return room;
  }

  // 권한: 관리자, 신청자 본인, 물건 습득자만
  function checkAccess(user, room) {
    const ok = user.role === 'ADMIN' || user.id === room.claimant_id || user.id === room.finder_id;
    if (!ok) throw new ApiError(403, 'NOT_PARTICIPANT', '이 대화에 참여한 사람만 볼 수 있습니다.');
  }

  function roleOf(room, userRow) {
    if (userRow.role === 'ADMIN') return '관리자';
    if (userRow.id === room.claimant_id) return '신청자';
    if (userRow.id === room.finder_id) return '습득자';
    return '';
  }

  // 대화 읽기: 읽음 기록도 함께 갱신
  function list(user, claimId) {
    const room = findRoom(claimId);
    checkAccess(user, room);
    const rows = db.prepare(`SELECT m.id, m.body, m.created_at, m.sender_id, u.name AS sender_name, u.role AS sender_role
      FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.claim_id = ? ORDER BY m.id`).all(claimId);
    const lastId = rows.length ? rows[rows.length - 1].id : 0;
    db.prepare(`INSERT INTO message_reads (claim_id, user_id, last_read_id) VALUES (?, ?, ?)
      ON CONFLICT(claim_id, user_id) DO UPDATE SET last_read_id = MAX(last_read_id, excluded.last_read_id)`)
      .run(claimId, user.id, lastId);
    return {
      open: OPEN_CLAIM.includes(room.status) && OPEN_ITEM.includes(room.item_status),
      messages: rows.map((m) => ({
        id: m.id, body: m.body, created_at: m.created_at, sender_id: m.sender_id, sender_name: m.sender_name,
        sender_label: roleOf(room, { id: m.sender_id, role: m.sender_role }), mine: m.sender_id === user.id,
      })),
    };
  }

  // 보내기: 인증 → 참여자인지 → 대화가 열려 있는지 → 저장
  function send(user, claimId, body) {
    const room = findRoom(claimId);
    checkAccess(user, room);
    if (!OPEN_CLAIM.includes(room.status))
      throw new ApiError(409, 'ROOM_CLOSED', '취소되거나 거절된 신청에는 메시지를 보낼 수 없습니다.');
    if (!OPEN_ITEM.includes(room.item_status))
      throw new ApiError(409, 'ROOM_CLOSED', '인계 완료되거나 폐기된 물건의 대화는 끝났습니다.');
    const id = db.prepare('INSERT INTO messages (claim_id, sender_id, body) VALUES (?, ?, ?)').run(claimId, user.id, body).lastInsertRowid;
    // 신청자·습득자 가운데 보낸 사람이 아닌 쪽에 알림 (같은 방 알림은 하나로 합쳐짐)
    for (const to of new Set([room.claimant_id, room.finder_id]))
      if (to !== user.id) notes.add(to, 'MESSAGE', `${user.name}님의 새 메시지`, body.slice(0, 80), `#/messages/${claimId}`);
    // 내가 보낸 메시지는 읽은 것으로
    db.prepare(`INSERT INTO message_reads (claim_id, user_id, last_read_id) VALUES (?, ?, ?)
      ON CONFLICT(claim_id, user_id) DO UPDATE SET last_read_id = excluded.last_read_id`).run(claimId, user.id, id);
    return { id, body, sender_id: user.id, mine: true };
  }

  // 대화 목록: 내가 참여한 대화방들 (관리자는 메시지가 하나라도 있는 모든 방)
  function rooms(user) {
    const who = user.role === 'ADMIN'
      ? 'EXISTS (SELECT 1 FROM messages m WHERE m.claim_id = c.id)'
      : '(c.claimant_id = @me OR i.finder_id = @me)';
    return db.prepare(`
      SELECT c.id AS claim_id, c.status, i.id AS item_id, i.title AS item_title, i.status AS item_status, i.category,
             i.updated_at AS item_updated_at, EXISTS (SELECT 1 FROM item_photos p WHERE p.item_id = i.id) AS has_photo,
             cu.name AS claimant_name, fu.name AS finder_name,
             CASE WHEN c.claimant_id = @me THEN '내 신청' WHEN i.finder_id = @me THEN '내가 주운 물건' ELSE '관리' END AS relation,
             lm.body AS last_body, lm.created_at AS last_at,
             (SELECT COUNT(*) FROM messages m WHERE m.claim_id = c.id AND m.sender_id <> @me
                AND m.id > COALESCE((SELECT last_read_id FROM message_reads r WHERE r.claim_id = c.id AND r.user_id = @me), 0)) AS unread
      FROM claims c
      JOIN items i ON i.id = c.item_id
      JOIN users cu ON cu.id = c.claimant_id
      JOIN users fu ON fu.id = i.finder_id
      LEFT JOIN messages lm ON lm.id = (SELECT MAX(id) FROM messages WHERE claim_id = c.id)
      WHERE ${who}
      ORDER BY COALESCE(lm.id, 0) DESC, c.id DESC`).all({ me: user.id })
      .map((r) => ({ ...r, has_photo: Boolean(r.has_photo) }));
  }

  function unreadCount(user) {
    return rooms(user).reduce((sum, r) => sum + r.unread, 0);
  }

  return { list, send, rooms, unreadCount };
}

module.exports = { createMessages };
