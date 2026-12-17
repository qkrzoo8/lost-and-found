// 분실물: 등록, 목록, 상세, 인계 완료, 폐기
const { ApiError } = require('./errors');

const ITEM_STATUSES = ['STORED', 'PENDING_HANDOVER', 'HANDED_OVER', 'DISPOSED'];
const CATEGORIES = ['지갑', '전자기기', '카드·신분증', '가방', '열쇠', '의류', '책·문구', '기타'];

// 지도 중심: 전북대학교. 습득 위치는 여기서 3km 안쪽만 받는다.
const CAMPUS = { lat: 35.8468, lng: 127.1294, radiusKm: 3 };

// 두 좌표 사이 거리(km) - 하버사인 공식
function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// 위치 검사: 둘 다 없으면 null(선택 항목), 하나만 있거나 범위 밖이면 400
function parseLocation(lat, lng) {
  const empty = (v) => v === undefined || v === null || v === '';
  if (empty(lat) && empty(lng)) return null;
  const point = { lat: Number(lat), lng: Number(lng) };
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng))
    throw new ApiError(400, 'INVALID_LOCATION', '습득 위치 좌표가 올바르지 않습니다.');
  if (distanceKm(CAMPUS, point) > CAMPUS.radiusKm)
    throw new ApiError(400, 'LOCATION_OUT_OF_RANGE', `습득 위치는 전북대학교에서 ${CAMPUS.radiusKm}km 안쪽만 고를 수 있습니다.`);
  return point;
}

const SELECT_ITEM = `
  SELECT i.*, u.name AS finder_name,
         (SELECT COUNT(*) FROM claims c WHERE c.item_id = i.id AND c.status = 'REQUESTED') AS request_count,
         EXISTS (SELECT 1 FROM item_photos p WHERE p.item_id = i.id) AS has_photo
  FROM items i JOIN users u ON u.id = i.finder_id`;

// 학교 캠퍼스 안내도 건물 목록 (화면 지도와 같은 파일)
const CAMPUS_PLACES = require('../public/places.json');
function nearestPlace(p, maxKm = 0.15) {
  let best = null;
  for (const c of CAMPUS_PLACES) {
    const d = distanceKm(p, c);
    if (d <= maxKm && (!best || d < best.d)) best = { name: c.name, d };
  }
  return best?.name ?? null;
}

// 보관 기한: 주운 날부터 storageDays 일. 지나도 보관 중이면 '폐기 예정'으로 표시 (서버에서 계산)
function keepUntil(foundAt, storageDays) {
  const d = new Date(`${foundAt}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + storageDays);
  return d.toISOString().slice(0, 10);
}

// 규칙 9: 숨긴 특징(secret_detail)은 관리자와 등록자 본인에게만 응답에 포함한다
function toItemView(row, viewer, storageDays) {
  const canSeeSecret = viewer && (viewer.role === 'ADMIN' || viewer.id === row.finder_id);
  const item = { ...row, has_photo: Boolean(row.has_photo) };
  if (!canSeeSecret) delete item.secret_detail;
  // 보관함 번호는 관리자만 (승인된 신청자는 '내 신청'에서 따로 받음). 보관 장소 이름은 누구나
  if (!viewer || viewer.role !== 'ADMIN') delete item.storage_slot;
  item.keep_until = keepUntil(row.found_at, storageDays);
  item.dispose_soon = row.status === 'STORED' && new Date().toISOString().slice(0, 10) > item.keep_until;
  return item;
}

// storageDays: 보관 기한(일), onCreate: 등록 트랜잭션 안에서 부를 함수 (분실 신고 알림용)
function createItems(db, photos, { storageDays = 60, onCreate = () => {} } = {}) {
  const view = (row, viewer) => toItemView(row, viewer, storageDays);
  function findRow(id) {
    const row = db.prepare(`${SELECT_ITEM} WHERE i.id = ?`).get(id);
    if (!row) throw new ApiError(404, 'ITEM_NOT_FOUND', '분실물을 찾을 수 없습니다.');
    return row;
  }

  // 목록: 상태·종류·검색어 조건을 골라서 WHERE 절을 만든다 (값은 모두 ? 자리로 넘겨 SQL 인젝션 방지)
  function list({ status, category, q, posted }, viewer) {
    const where = [];
    const params = [];
    // 등록일(한국 시간 기준) 하나로 거르기: DB에는 UTC로 저장되므로 9시간을 더해서 날짜를 비교
    if (posted) { where.push("date(i.created_at, '+9 hours') = ?"); params.push(posted); }
    if (status) { where.push('i.status = ?'); params.push(status); }
    if (category) { where.push('i.category = ?'); params.push(category); }
    if (q) {
      // 숨긴 특징은 검색 대상에서 뺀다 (검색 결과로 특징을 추측할 수 없게)
      where.push("(i.title LIKE ? ESCAPE '\\' OR i.found_place LIKE ? ESCAPE '\\' OR i.description LIKE ? ESCAPE '\\')");
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      params.push(like, like, like);
    }
    const sql = `${SELECT_ITEM} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY i.id DESC`;
    return db.prepare(sql).all(...params).map((row) => view(row, viewer));
  }

  function get(id, viewer) {
    const item = view(findRow(id), viewer);
    // 로그인한 사용자에게는 내 신청 상태도 알려 준다 (화면에서 신청 폼 대신 결과를 보여 주려고)
    item.timeline = timeline(item);
    if (viewer)
      item.my_claim = db.prepare('SELECT id, status FROM claims WHERE item_id = ? AND claimant_id = ?').get(id, viewer.id) || null;
    return item;
  }

  // 등록: 글과 사진을 한 트랜잭션으로 저장 (사진이 잘못되면 글도 저장되지 않음)
  function create(user, input, photoDataUrl, location = null) {
    const insert = db.transaction(() => {
      const newId = db.prepare(`INSERT INTO items (finder_id, title, category, found_place, found_at, description, secret_detail, found_lat, found_lng)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(user.id, input.title, input.category, input.found_place, input.found_at, input.description, input.secret_detail,
          location?.lat ?? null, location?.lng ?? null)
        .lastInsertRowid;
      if (photoDataUrl) photos.save(newId, photoDataUrl);
      onCreate(findRow(newId)); // 비슷한 분실 신고가 있으면 알림
      return newId;
    });
    return get(insert(), user);
  }

  function listMine(user) {
    return db.prepare(`${SELECT_ITEM} WHERE i.finder_id = ? ORDER BY i.id DESC`).all(user.id)
      .map((row) => view(row, user));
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

  // 글 수정: 등록자 본인 또는 관리자, 보관 중(STORED)일 때만.
  // 주인이 확인된 뒤(인계 대기)에 내용이 바뀌면 신청자가 본 정보와 달라지므로 막는다.
  function update(user, id, input) {
    const item = findRow(id);
    if (user.role !== 'ADMIN' && user.id !== item.finder_id)
      throw new ApiError(403, 'NOT_YOUR_ITEM', '등록자 본인만 수정할 수 있습니다.');
    const result = db.prepare(`UPDATE items SET title = ?, found_place = ?, description = ?, updated_at = datetime('now')
      WHERE id = ? AND status = 'STORED'`).run(input.title, input.found_place, input.description ?? null, id);
    if (result.changes === 0) throw new ApiError(409, 'ITEM_NOT_EDITABLE', '보관 중인 물건만 수정할 수 있습니다.');
    return get(id, user);
  }

  // 사진 바꾸기: 등록자 본인 또는 관리자, 보관 중·인계 대기일 때만
  function setPhoto(user, id, photoDataUrl) {
    const item = findRow(id);
    if (user.role !== 'ADMIN' && user.id !== item.finder_id)
      throw new ApiError(403, 'NOT_YOUR_ITEM', '등록자 본인만 사진을 바꿀 수 있습니다.');
    if (item.status === 'HANDED_OVER' || item.status === 'DISPOSED')
      throw new ApiError(409, 'ITEM_CLOSED', '인계 완료되거나 폐기된 물건은 사진을 바꿀 수 없습니다.');
    photos.save(id, photoDataUrl);
    return get(id, user);
  }

  // 반환 진행 기록: 주움 → 등록 → 소유 신청 → 주인 확인 → 인계 완료(또는 폐기). 누구에게나 보이는 정보만 쓴다.
  function timeline(item) {
    const claim = db.prepare('SELECT MIN(created_at) AS at, COUNT(*) AS n FROM claims WHERE item_id = ?').get(item.id);
    const approved = db.prepare("SELECT decided_at FROM claims WHERE item_id = ? AND status = 'APPROVED'").get(item.id);
    const disposed = item.status === 'DISPOSED';
    return [
      { step: 'FOUND', label: '주움', at: item.found_at },
      { step: 'POSTED', label: '등록', at: item.created_at },
      { step: 'CLAIMED', label: claim.n ? `소유 신청 ${claim.n}건` : '소유 신청', at: claim.at },
      ...(disposed ? [] : [{ step: 'APPROVED', label: '주인 확인', at: approved?.decided_at ?? null }]),
      disposed ? { step: 'DISPOSED', label: '폐기', at: item.closed_at }
        : { step: 'HANDED_OVER', label: '주인에게 돌아감', at: item.status === 'HANDED_OVER' ? item.closed_at : null },
    ].map((t) => ({ ...t, done: t.at != null }));
  }

  // 히트맵: 위치가 있는 물건의 좌표와, 많이 주운 장소 순위. days 를 주면 최근 그 기간만.
  // 좌표와 장소 이름만 돌려주고 물건 내용은 넣지 않는다.
  function heatmap(days) {
    const since = days ? "AND created_at > datetime('now', ?)" : '';
    const args = days ? [`-${days} days`] : [];
    const points = db.prepare(`SELECT found_lat AS lat, found_lng AS lng FROM items
      WHERE found_lat IS NOT NULL ${since}`).all(...args);
    // 많이 주운 곳: 좌표가 있으면 가장 가까운 캠퍼스 건물(150m 안)로, 없으면 적힌 장소 이름으로 묶는다
    // ("중앙도서관 1층 로비"와 "중앙도서관 2층 열람실"을 같은 곳으로 세기 위해)
    const rows = db.prepare(`SELECT found_place, found_lat, found_lng FROM items WHERE 1 = 1 ${since}`).all(...args);
    const counts = new Map();
    for (const r of rows) {
      const place = (r.found_lat != null && nearestPlace({ lat: r.found_lat, lng: r.found_lng })) || r.found_place;
      counts.set(place, (counts.get(place) || 0) + 1);
    }
    const hotspots = [...counts].map(([place, count]) => ({ place, count }))
      .sort((a, b) => b.count - a.count || a.place.localeCompare(b.place)).slice(0, 5);
    return { days: days || null, total: points.length, points, hotspots };
  }

  // 스마트 보관소: 관리자가 물건을 어느 보관 장소·몇 번 보관함에 넣었는지 기록. 끝난 물건은 바꿀 수 없음
  function setStorage(admin, id, { place, slot }) {
    const item = findRow(id);
    if (item.status === 'HANDED_OVER' || item.status === 'DISPOSED')
      throw new ApiError(409, 'ITEM_CLOSED', '인계 완료되거나 폐기된 물건은 보관 장소를 바꿀 수 없습니다.');
    db.prepare("UPDATE items SET storage_place = ?, storage_slot = ?, updated_at = datetime('now') WHERE id = ?").run(place, slot || '', id);
    return get(id, admin);
  }

  // 이동 경로로 찾기: 지나온 길(점 여러 개를 이은 선)에서 radiusM 안에서 주운 물건
  // 짧은 거리라 위도·경도를 미터 평면으로 펴서 점과 선분 사이 거리를 잰다
  function nearRoute(points, radiusM, status) {
    const M_LAT = 111320;
    const M_LNG = 111320 * Math.cos((points[0].lat * Math.PI) / 180);
    const xy = (p) => ({ x: p.lng * M_LNG, y: p.lat * M_LAT });
    const segs = points.slice(1).map((p, i) => [xy(points[i]), xy(p)]);
    const segDist = (p, [a, b]) => {
      const dx = b.x - a.x; const dy = b.y - a.y;
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
      return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
    };
    const rows = db.prepare(`${SELECT_ITEM} WHERE i.found_lat IS NOT NULL ${status ? 'AND i.status = ?' : ''}`).all(...(status ? [status] : []));
    return rows.map((row) => {
      const p = xy({ lat: row.found_lat, lng: row.found_lng });
      return { row, d: Math.min(...segs.map((s) => segDist(p, s))) };
    }).filter(({ d }) => d <= radiusM).sort((a, b) => a.d - b.d)
      .map(({ row, d }) => ({ ...view(row, null), distance_m: Math.round(d) }));
  }

  // 달력: 한 달 동안 날짜별(한국 시간) 등록 수
  function calendar(month) {
    return db.prepare(`SELECT date(created_at, '+9 hours') AS date, COUNT(*) AS count FROM items
      WHERE strftime('%Y-%m', created_at, '+9 hours') = ? GROUP BY date ORDER BY date`).all(month);
  }

  return { list, calendar, heatmap, setStorage, nearRoute, get, create, update, listMine, handOver, dispose, findRow, setPhoto };
}

module.exports = { createItems, parseLocation, distanceKm, keepUntil, ITEM_STATUSES, CATEGORIES, CAMPUS };
