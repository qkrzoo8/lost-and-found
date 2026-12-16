// 알림: 다른 모듈이 add 로 만들고, 사용자는 자기 알림만 읽고 읽음 처리할 수 있다
const { ApiError } = require('./errors');

function createNotifications(db) {
  // 같은 링크의 안 읽은 알림이 이미 있으면 새로 쌓지 않고 내용·시각만 바꾼다 (메시지 알림이 수십 개 쌓이지 않게)
  function add(userId, type, title, body = '', link = '') {
    const same = db.prepare('SELECT id FROM notifications WHERE user_id = ? AND type = ? AND link = ? AND read_at IS NULL')
      .get(userId, type, link);
    if (same) {
      db.prepare("UPDATE notifications SET title = ?, body = ?, created_at = datetime('now') WHERE id = ?").run(title, body, same.id);
      return same.id;
    }
    return db.prepare('INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?)')
      .run(userId, type, title, body, link).lastInsertRowid;
  }

  function list(user) {
    const rows = db.prepare(`SELECT id, type, title, body, link, read_at, created_at FROM notifications
      WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 30`).all(user.id);
    return { unread: unreadCount(user), items: rows.map((n) => ({ ...n, read: Boolean(n.read_at) })) };
  }

  function unreadCount(user) {
    return db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL').get(user.id).n;
  }

  // 하나 읽음: 남의 알림이면 있는지조차 알려 주지 않도록 404
  function read(user, id) {
    const row = db.prepare('SELECT id FROM notifications WHERE id = ? AND user_id = ?').get(id, user.id);
    if (!row) throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', '알림을 찾을 수 없습니다.');
    db.prepare("UPDATE notifications SET read_at = COALESCE(read_at, datetime('now')) WHERE id = ?").run(id);
    return { id, read: true };
  }

  function readAll(user) {
    const { changes } = db.prepare("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL").run(user.id);
    return { updated: changes };
  }

  return { add, list, unreadCount, read, readAll };
}

module.exports = { createNotifications };
