// QR 분실 예방 스티커: 학생이 자기 물건에 QR을 붙여 두면, 주운 사람이 QR을 찍어 주인에게 바로 알릴 수 있다.
// 주인의 이름·연락처는 주운 사람에게 보여 주지 않고, 알림으로만 연결한다.
const crypto = require('crypto');
const { ApiError } = require('./errors');
const { words } = require('./reports');

const MAX_ACTIVE_TAGS = 10; // 한 사람이 동시에 쓸 수 있는 스티커 수

function createTags(db, notifications) {
  const newCode = () => crypto.randomBytes(9).toString('base64url'); // 12글자, 추측하기 어려움

  function findById(id) {
    const tag = db.prepare('SELECT * FROM tags WHERE id = ?').get(id);
    if (!tag) throw new ApiError(404, 'TAG_NOT_FOUND', 'QR 스티커를 찾을 수 없습니다.');
    return tag;
  }
  function findByCode(code) {
    const tag = db.prepare('SELECT * FROM tags WHERE code = ?').get(String(code));
    if (!tag) throw new ApiError(404, 'TAG_NOT_FOUND', '등록되지 않은 QR입니다.');
    return tag;
  }

  function create(user, label, { category = null, features = '' } = {}) {
    const active = db.prepare("SELECT COUNT(*) AS n FROM tags WHERE owner_id = ? AND status = 'ACTIVE'").get(user.id).n;
    if (active >= MAX_ACTIVE_TAGS)
      throw new ApiError(409, 'TOO_MANY_TAGS', `QR 스티커는 ${MAX_ACTIVE_TAGS}개까지 쓸 수 있어요. 안 쓰는 스티커를 먼저 끄세요.`);
    const id = db.prepare('INSERT INTO tags (owner_id, code, label, category, features) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, newCode(), label, category || null, features || '').lastInsertRowid;
    return findById(id);
  }

  // 내 스티커와 각 스티커에 남겨진 "주웠어요" 기록
  function listMine(user) {
    const tags = db.prepare('SELECT * FROM tags WHERE owner_id = ? ORDER BY status, id DESC').all(user.id);
    const reports = db.prepare(`SELECT r.id, r.place, r.message, r.created_at, u.name AS finder_name
      FROM tag_reports r JOIN users u ON u.id = r.finder_id WHERE r.tag_id = ? ORDER BY r.id DESC`);
    return tags.map((t) => ({ ...t, reports: reports.all(t.id) }));
  }

  // 끄기: 주인만, 켜져 있을 때만 (스티커를 잃어버렸거나 물건을 버렸을 때)
  function deactivate(user, id) {
    const tag = findById(id);
    if (tag.owner_id !== user.id) throw new ApiError(403, 'NOT_TAG_OWNER', '내 QR 스티커만 끌 수 있습니다.');
    const r = db.prepare("UPDATE tags SET status = 'INACTIVE' WHERE id = ? AND status = 'ACTIVE'").run(id);
    if (r.changes === 0) throw new ApiError(409, 'TAG_INACTIVE', '이미 꺼진 스티커입니다.');
    return findById(id);
  }

  // QR을 찍은 사람이 보는 정보: 물건 이름과 사용 여부만 (주인 정보는 숨김)
  function publicView(code, viewer) {
    const tag = findByCode(code);
    return { label: tag.label, active: tag.status === 'ACTIVE', mine: !!viewer && viewer.id === tag.owner_id };
  }

  // "주웠어요": 로그인한 다른 학생만, 켜진 스티커만. 기록 저장과 알림을 한 트랜잭션으로
  function reportFound(user, code, { place, message }) {
    const tag = findByCode(code);
    if (tag.owner_id === user.id) throw new ApiError(403, 'OWN_TAG', '내 스티커에는 알림을 보낼 수 없습니다.');
    if (tag.status !== 'ACTIVE') throw new ApiError(409, 'TAG_INACTIVE', '주인이 꺼 둔 QR입니다. 분실물로 등록해 주세요.');
    const recent = db.prepare("SELECT COUNT(*) AS n FROM tag_reports WHERE tag_id = ? AND finder_id = ? AND created_at > datetime('now', '-1 hour')")
      .get(tag.id, user.id).n;
    if (recent) throw new ApiError(429, 'TAG_REPORT_TOO_SOON', '이미 알렸어요. 같은 물건은 1시간 뒤에 다시 알릴 수 있어요.');
    return db.transaction(() => {
      const id = db.prepare('INSERT INTO tag_reports (tag_id, finder_id, place, message) VALUES (?, ?, ?, ?)')
        .run(tag.id, user.id, place || '', message).lastInsertRowid;
      notifications.add(tag.owner_id, 'TAG_FOUND', `'${tag.label}'을(를) 누군가 주웠어요`,
        `${place ? `${place} · ` : ''}${message}`, '#/tags');
      return { id, label: tag.label };
    })();
  }

  // 사전 등록한 내 물품과 비슷한 분실물이 등록되면 주인에게 알림 (분실물 등록 트랜잭션 안에서 호출)
  // 조건: 켜진 스티커, 종류가 같고, 물건 이름 낱말이 분실물 제목·설명에 들어 있음. 주운 사람 본인은 제외
  function notifyMatches(item) {
    const text = `${item.title} ${item.description || ''}`.toLowerCase();
    const rows = db.prepare("SELECT * FROM tags WHERE status = 'ACTIVE' AND category = ? AND owner_id <> ?").all(item.category, item.finder_id);
    for (const tag of rows.filter((t) => words(t.label).some((w) => text.includes(w))))
      notifications.add(tag.owner_id, 'MATCH', `사전 등록한 '${tag.label}'과(와) 비슷한 물건이 등록됐어요`,
        `${item.title} · ${item.found_place}`, `#/items/${item.id}`);
  }

  return { notifyMatches, create, listMine, deactivate, publicView, reportFound, findByCode, MAX_ACTIVE_TAGS };
}

module.exports = { createTags };
