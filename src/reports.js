// 분실 신고: "이런 물건을 잃어버렸어요" 글. 비슷한 분실물이 등록되면 신고자에게 알림을 보낸다.
const { ApiError } = require('./errors');
const { distanceKm } = require('./items');

const NEAR_KM = 0.5; // 이 거리 안에서 주웠으면 위치가 가깝다고 본다

// 제목에서 2글자 이상 낱말만 뽑는다 ("검은색 반지갑" → ['검은색', '반지갑'])
const words = (text) => String(text || '').toLowerCase().split(/[\s,.·"'()/]+/).filter((w) => w.length >= 2);

// 비슷한지 판단: 종류가 같고, 잃어버린 날 이후에 주웠고, (제목 낱말이 겹치거나 위치가 가까움)
function isMatch(report, item) {
  if (report.category !== item.category) return false;
  if (item.found_at < report.lost_at) return false;
  const text = `${item.title} ${item.description || ''}`.toLowerCase();
  const wordHit = words(report.title).some((w) => text.includes(w));
  const near = report.lost_lat != null && item.found_lat != null
    && distanceKm({ lat: report.lost_lat, lng: report.lost_lng }, { lat: item.found_lat, lng: item.found_lng }) <= NEAR_KM;
  return wordHit || near;
}

// 유사도 점수(0~100): 종류가 같아야 시작(30점) + 제목 낱말이 겹친 비율(최대 35) + 위치가 가까움(최대 25) + 날짜가 가까움(최대 10)
// 화면에서 "유사도 85%"처럼 보여 주어, 여러 후보 중 무엇부터 확인할지 고를 수 있게 한다
function similarity(report, item) {
  if (report.category !== item.category || item.found_at < report.lost_at) return 0;
  let score = 30;
  const want = words(report.title);
  const text = `${item.title} ${item.description || ''}`.toLowerCase();
  if (want.length) score += Math.round((35 * want.filter((w) => text.includes(w)).length) / want.length);
  if (report.lost_lat != null && item.found_lat != null) {
    const km = distanceKm({ lat: report.lost_lat, lng: report.lost_lng }, { lat: item.found_lat, lng: item.found_lng });
    score += Math.round(25 * Math.max(0, 1 - km / 1)); // 0m 25점 → 1km 0점
  }
  const days = (Date.parse(item.found_at) - Date.parse(report.lost_at)) / 86400000;
  score += days <= 3 ? 10 : days <= 7 ? 5 : 0;
  return Math.min(100, score);
}

function createReports(db, notifications) {
  const SELECT = `SELECT r.*, u.name AS owner_name FROM lost_reports r JOIN users u ON u.id = r.owner_id`;

  function findRow(id) {
    const row = db.prepare(`${SELECT} WHERE r.id = ?`).get(id);
    if (!row) throw new ApiError(404, 'REPORT_NOT_FOUND', '분실 신고를 찾을 수 없습니다.');
    return row;
  }

  function create(user, input, location) {
    const id = db.prepare(`INSERT INTO lost_reports (owner_id, title, category, lost_place, lost_at, description, lost_lat, lost_lng)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(user.id, input.title, input.category, input.lost_place, input.lost_at,
      input.description, location?.lat ?? null, location?.lng ?? null).lastInsertRowid;
    return findRow(id);
  }

  // 모두가 보는 목록: 아직 찾고 있는(OPEN) 신고만
  const listOpen = () => db.prepare(`SELECT r.*, u.name AS owner_name, (SELECT COUNT(*) FROM report_sightings s WHERE s.report_id = r.id) AS sighting_count
    FROM lost_reports r JOIN users u ON u.id = r.owner_id WHERE r.status = 'OPEN' ORDER BY r.id DESC`).all();

  // 보관 중인 분실물 가운데 이 신고와 비슷한 것들
  function matchesFor(report) {
    return db.prepare(`SELECT id, title, category, found_place, found_at, found_lat, found_lng, description, status, finder_id,
        EXISTS (SELECT 1 FROM item_photos p WHERE p.item_id = items.id) AS has_photo
      FROM items WHERE status = 'STORED' AND category = ? AND finder_id <> ? ORDER BY id DESC`)
      .all(report.category, report.owner_id)
      .filter((item) => isMatch(report, item))
      .map(({ description, finder_id, ...item }) => ({ ...item, has_photo: Boolean(item.has_photo), score: similarity(report, { ...item, description }) }))
      .sort((a, b) => b.score - a.score || b.id - a.id);
  }

  // 내 신고 + 비슷한 분실물
  const listMine = (user) => db.prepare(`${SELECT} WHERE r.owner_id = ? ORDER BY r.id DESC`).all(user.id)
    .map((r) => ({ ...r, matches: r.status === 'OPEN' ? matchesFor(r) : [], sightings: sightingsFor(r.id) }));

  // ---------- 목격자 제보 ----------
  const sightingsFor = (reportId) => db.prepare(`SELECT s.id, s.place, s.seen_at, s.note, s.lat, s.lng, s.created_at, u.name AS witness_name
    FROM report_sightings s JOIN users u ON u.id = s.witness_id WHERE s.report_id = ? ORDER BY s.id DESC`).all(reportId);

  // 제보: 로그인한 다른 학생, 찾는 중(OPEN)인 신고에만, 같은 사람은 한 신고에 1시간에 한 번. 저장과 알림을 한 트랜잭션으로
  function addSighting(user, reportId, input, location) {
    const report = findRow(reportId);
    if (report.owner_id === user.id) throw new ApiError(403, 'OWN_REPORT', '내 분실 신고에는 제보할 수 없습니다.');
    if (report.status !== 'OPEN') throw new ApiError(409, 'REPORT_CLOSED', '이미 닫힌 분실 신고입니다.');
    const recent = db.prepare("SELECT COUNT(*) AS n FROM report_sightings WHERE report_id = ? AND witness_id = ? AND created_at > datetime('now', '-1 hour')")
      .get(reportId, user.id).n;
    if (recent) throw new ApiError(429, 'SIGHTING_TOO_SOON', '이미 제보했어요. 같은 신고에는 1시간 뒤에 다시 제보할 수 있어요.');
    return db.transaction(() => {
      const id = db.prepare('INSERT INTO report_sightings (report_id, witness_id, place, seen_at, note, lat, lng) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(reportId, user.id, input.place, input.seen_at, input.note, location?.lat ?? null, location?.lng ?? null).lastInsertRowid;
      notifications.add(report.owner_id, 'SIGHTING', `'${report.title}'을(를) 봤다는 제보가 왔어요`,
        `${input.place} · ${input.seen_at} · ${input.note}`, '#/reports');
      return db.prepare('SELECT * FROM report_sightings WHERE id = ?').get(id);
    })();
  }

  // 제보 보기: 신고자 본인과 관리자만 (제보자의 이름과 본 곳이 담겨 있어서)
  function listSightings(user, reportId) {
    const report = findRow(reportId);
    if (user.role !== 'ADMIN' && user.id !== report.owner_id)
      throw new ApiError(403, 'NOT_YOUR_REPORT', '신고자 본인만 제보를 볼 수 있습니다.');
    return sightingsFor(reportId);
  }

  // 찾았거나 그만 찾을 때 닫기: 신고자 본인(또는 관리자), OPEN 일 때만
  function close(user, id) {
    const report = findRow(id);
    if (user.role !== 'ADMIN' && user.id !== report.owner_id)
      throw new ApiError(403, 'NOT_YOUR_REPORT', '본인의 분실 신고만 닫을 수 있습니다.');
    const { changes } = db.prepare("UPDATE lost_reports SET status = 'CLOSED', closed_at = datetime('now') WHERE id = ? AND status = 'OPEN'").run(id);
    if (changes === 0) throw new ApiError(409, 'REPORT_CLOSED', '이미 닫힌 분실 신고입니다.');
    return findRow(id);
  }

  // 분실물이 새로 등록되면 열린 신고와 비교해서 신고자에게 알림 (등록 트랜잭션 안에서 호출됨)
  function notifyMatches(item) {
    const open = db.prepare("SELECT * FROM lost_reports WHERE status = 'OPEN' AND category = ? AND owner_id <> ?")
      .all(item.category, item.finder_id);
    for (const report of open.filter((r) => isMatch(r, item)))
      notifications.add(report.owner_id, 'MATCH', `'${report.title}'과(와) 비슷한 물건이 등록됐어요`,
        `유사도 ${similarity(report, item)}% · ${item.title} · ${item.found_place}`, `#/items/${item.id}`);
  }

  return { create, listOpen, listMine, close, matchesFor, notifyMatches, findRow, addSighting, listSightings };
}

module.exports = { createReports, isMatch, similarity, words };
