// Express 앱: 라우트 정의. 처리 순서는 인증 → 권한 → (서비스 안에서) 상태·조건 → 저장
const express = require('express');
const path = require('path');
const { ApiError } = require('./errors');
const { createAuth } = require('./auth');
const { createItems, parseLocation, ITEM_STATUSES, CATEGORIES, CAMPUS } = require('./items');
const { createClaims } = require('./claims');
const { createPhotos } = require('./photos');
const { createMessages } = require('./messages');
const { createNotifications } = require('./notifications');
const { createReports } = require('./reports');
const { createStats } = require('./stats');
const { createTags } = require('./tags');
const { shareSvg } = require('./share');
const QRCode = require('qrcode');

// 회원가입을 허용하는 학교 이메일 도메인
const SIGNUP_DOMAIN = 'campus.ac.kr';

// 입력 검사: 필수값·길이·형식을 확인하고, 문제가 있으면 400 + 이유
function requireFields(body, rules) {
  const out = {};
  for (const [key, rule] of Object.entries(rules)) {
    const raw = body?.[key];
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (raw !== undefined && typeof raw !== 'string')
      throw new ApiError(400, 'INVALID_INPUT', `${rule.label}은(는) 문자열이어야 합니다.`);
    if (!value && !rule.optional) throw new ApiError(400, 'INVALID_INPUT', `${rule.label}을(를) 입력하세요.`);
    if (rule.min && value.length < rule.min)
      throw new ApiError(400, 'INVALID_INPUT', `${rule.label}은(는) ${rule.min}자 이상이어야 합니다.`);
    if (value.length > (rule.max || 200))
      throw new ApiError(400, 'INVALID_INPUT', `${rule.label}은(는) ${rule.max || 200}자 이하여야 합니다.`);
    if (value && rule.pattern && !rule.pattern.test(value))
      throw new ApiError(400, 'INVALID_INPUT', `${rule.label} 형식이 올바르지 않습니다.`);
    if (value && rule.oneOf && !rule.oneOf.includes(value))
      throw new ApiError(400, 'INVALID_INPUT', `${rule.label}은(는) ${rule.oneOf.join(', ')} 중 하나여야 합니다.`);
    out[key] = value;
  }
  return out;
}

// 실제로 있는 날짜인지까지 확인 (2026-02-30 같은 값은 거절)
function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

function idParam(req, name = 'id') {
  const id = Number(req.params[name]);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'INVALID_ID', '잘못된 번호입니다.');
  return id;
}

function createApp({ db, jwtSecret, tokenExpiresIn, storageDays = 60 }) {
  const auth = createAuth(db, { secret: jwtSecret, expiresIn: tokenExpiresIn });
  const photos = createPhotos(db);
  const notes = createNotifications(db);
  const reports = createReports(db, notes);
  const tags = createTags(db, notes);
  const items = createItems(db, photos, { storageDays, onCreate: (item) => { reports.notifyMatches(item); tags.notifyMatches(item); } });
  const claims = createClaims(db, items, notes);
  const messages = createMessages(db, notes);
  const stats = createStats(db);

  const app = express();
  app.disable('x-powered-by');
  // 사진이 들어오는 두 경로만 큰 본문(3MB)을 허용하고, 나머지는 20KB로 제한
  app.post('/api/items', express.json({ limit: '3mb' }));
  app.put('/api/items/:id/photo', express.json({ limit: '3mb' }));
  app.use(express.json({ limit: '20kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));
  // 지도 라이브러리(Leaflet)는 외부 CDN 대신 설치된 파일을 직접 제공
  app.use('/vendor/leaflet', express.static(path.join(__dirname, '..', 'node_modules', 'leaflet', 'dist')));
  // 벡터 지도(MapLibre)와 Leaflet 연결 플러그인도 같은 방식
  app.use('/vendor/maplibre', express.static(path.join(__dirname, '..', 'node_modules', 'maplibre-gl', 'dist')));
  app.use('/vendor/maplibre-leaflet', express.static(path.join(__dirname, '..', 'node_modules', '@maplibre', 'maplibre-gl-leaflet')));

  const api = express.Router();
  const { requireLogin, optionalLogin, requireAdmin } = auth;

  api.get('/campus', (_req, res) => res.json(CAMPUS)); // 지도 중심과 허용 반경

  api.get('/health', (_req, res) => res.json({ status: 'ok' }));

  // ---------- 인증 ----------
  api.post('/auth/signup', (req, res) => {
    const input = requireFields(req.body, {
      email: { label: '이메일', max: 100, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
      password: { label: '비밀번호', min: 8, max: 72 },
      name: { label: '이름', max: 30 },
    });
    input.email = input.email.toLowerCase();
    // 학교 이메일로만 가입 (로그인은 시드로 만든 계정도 되도록 막지 않는다)
    if (!input.email.endsWith(`@${SIGNUP_DOMAIN}`))
      throw new ApiError(400, 'EMAIL_DOMAIN', `학교 이메일(@${SIGNUP_DOMAIN})로만 가입할 수 있어요.`);
    res.status(201).json(auth.signup(input));
  });

  api.post('/auth/login', (req, res) => {
    const input = requireFields(req.body, { email: { label: '이메일' }, password: { label: '비밀번호' } });
    input.email = input.email.toLowerCase();
    res.json(auth.login(input));
  });

  api.get('/me', requireLogin, (req, res) => res.json(req.user));

  // ---------- 분실물 ----------
  api.get('/items', optionalLogin, (req, res) => {
    const status = req.query.status || '';
    if (status && !ITEM_STATUSES.includes(status))
      throw new ApiError(400, 'INVALID_STATUS', `상태는 ${ITEM_STATUSES.join(', ')} 중 하나여야 합니다.`);
    const category = req.query.category || '';
    if (category && !CATEGORIES.includes(category))
      throw new ApiError(400, 'INVALID_CATEGORY', `종류는 ${CATEGORIES.join(', ')} 중 하나여야 합니다.`);
    const q = String(req.query.q || '').trim().slice(0, 50);
    const posted = req.query.posted || '';
    if (posted && !isDate(posted)) throw new ApiError(400, 'INVALID_DATE', '등록일은 YYYY-MM-DD 형식이어야 합니다.');
    res.json(items.list({ status, category, q, posted }, req.user));
  });

  // 달력: ?month=YYYY-MM 의 날짜별 등록 수 (/items/:id 보다 먼저 등록해야 함)
  api.get('/items/calendar', (req, res) => {
    const month = String(req.query.month || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ApiError(400, 'INVALID_MONTH', '달은 YYYY-MM 형식이어야 합니다.');
    res.json(items.calendar(month));
  });

  // 히트맵: ?days=30 처럼 최근 기간만 (1~365일), 없으면 전체
  api.get('/items/heatmap', (req, res) => {
    const days = req.query.days === undefined || req.query.days === '' ? null : Number(req.query.days);
    if (days !== null && (!Number.isInteger(days) || days < 1 || days > 365))
      throw new ApiError(400, 'INVALID_DAYS', '기간은 1~365일 사이의 정수여야 합니다.');
    res.json(items.heatmap(days));
  });
  // 이동 경로로 찾기: points 2~50개(전북대 3km 안), radius_m 30~300 (기본 100), status 생략하면 보관 중만
  api.post('/items/route-search', (req, res) => {
    const raw = req.body?.points;
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 50)
      throw new ApiError(400, 'INVALID_ROUTE', '경로는 점 2~50개로 그려 주세요.');
    const points = raw.map((p) => parseLocation(p?.lat, p?.lng) || (() => { throw new ApiError(400, 'INVALID_ROUTE', '경로 좌표가 비어 있습니다.'); })());
    const radius = req.body.radius_m === undefined ? 100 : Number(req.body.radius_m);
    if (!Number.isInteger(radius) || radius < 30 || radius > 300)
      throw new ApiError(400, 'INVALID_RADIUS', '찾는 거리는 30~300m 사이의 정수여야 합니다.');
    const status = req.body.status === 'ALL' ? null : (req.body.status || 'STORED');
    if (status && !ITEM_STATUSES.includes(status)) throw new ApiError(400, 'INVALID_STATUS', '잘못된 상태입니다.');
    res.json(items.nearRoute(points, radius, status));
  });
  // 공유 이미지(SVG): 사진·이름·장소·날짜와 상세 화면 QR. 숨긴 특징은 넣지 않는다
  api.get('/items/:id/share.svg', async (req, res, next) => {
    try {
      const item = items.findRow(idParam(req));
      const photo = db.prepare('SELECT mime, data FROM item_photos WHERE item_id = ?').get(item.id);
      res.type('image/svg+xml').send(await shareSvg(item, photo, `${req.protocol}://${req.get('host')}/#/items/${item.id}`));
    } catch (err) { next(err); }
  });
  api.get('/items/:id', optionalLogin, (req, res) => res.json(items.get(idParam(req), req.user)));

  api.post('/items', requireLogin, (req, res) => {
    const input = requireFields(req.body, {
      title: { label: '물건 이름', max: 60 },
      category: { label: '종류', oneOf: CATEGORIES },
      found_place: { label: '습득 장소', max: 100 },
      found_at: { label: '습득 날짜', pattern: /^\d{4}-\d{2}-\d{2}$/ },
      description: { label: '공개 설명', optional: true, max: 500 },
      secret_detail: { label: '숨긴 특징', max: 300 },
    });
    const photo = req.body.photo || null; // 사진은 선택
    const location = parseLocation(req.body.found_lat, req.body.found_lng); // 지도 위치도 선택
    res.status(201).json(items.create(req.user, input, photo, location));
  });

  // 글 수정 (등록자·관리자, 보관 중일 때만). 종류·날짜·숨긴 특징은 신청 판단 기준이라 고치지 않는다.
  api.patch('/items/:id', requireLogin, (req, res) => {
    const input = requireFields(req.body, {
      title: { label: '물건 이름', max: 60 },
      found_place: { label: '습득 장소', max: 100 },
      description: { label: '공개 설명', optional: true, max: 500 },
    });
    res.json(items.update(req.user, idParam(req), input));
  });

  api.get('/items/:id/photo', (req, res) => {
    const photo = photos.get(idParam(req));
    res.set({ 'Content-Type': photo.mime, 'Cache-Control': 'no-cache', 'Last-Modified': new Date(`${photo.updated_at}Z`).toUTCString() });
    res.send(photo.data);
  });

  api.put('/items/:id/photo', requireLogin, (req, res) => {
    const id = idParam(req);
    if (!req.body?.photo) throw new ApiError(400, 'INVALID_INPUT', '사진을 골라 주세요.');
    res.json(items.setPhoto(req.user, id, req.body.photo));
  });

  // ---------- 소유 신청 ----------
  api.post('/items/:id/claims', requireLogin, (req, res) => {
    const itemId = idParam(req);
    const { proof_text } = requireFields(req.body, { proof_text: { label: '특징 설명', min: 5, max: 500 } });
    res.status(201).json(claims.create(req.user, itemId, proof_text));
  });

  api.get('/my/claims', requireLogin, (req, res) => res.json(claims.listMine(req.user)));
  api.get('/my/items', requireLogin, (req, res) => res.json(items.listMine(req.user)));

  api.get('/items/:id/claims', requireLogin, (req, res) => res.json(claims.listForFinder(req.user, idParam(req))));

  // ---------- 메시지 ----------
  api.get('/messages', requireLogin, (req, res) => res.json(messages.rooms(req.user)));
  api.get('/messages/unread', requireLogin, (req, res) => res.json({ count: messages.unreadCount(req.user) }));
  api.get('/claims/:id/messages', requireLogin, (req, res) => res.json(messages.list(req.user, idParam(req))));
  api.post('/claims/:id/messages', requireLogin, (req, res) => {
    const claimId = idParam(req);
    const { body } = requireFields(req.body, { body: { label: '메시지', max: 1000 } });
    res.status(201).json(messages.send(req.user, claimId, body));
  });

  api.post('/claims/:id/cancel', requireLogin, (req, res) => res.json(claims.cancel(req.user, idParam(req))));
  // 허위 신청 신고 (습득자)
  api.post('/claims/:id/report', requireLogin, (req, res) => {
    const claimId = idParam(req);
    const { reason } = requireFields(req.body, { reason: { label: '신고 이유', min: 5, max: 300 } });
    res.status(201).json(claims.report(req.user, claimId, reason));
  });

  // ---------- 분실 신고 ----------
  api.get('/reports', (_req, res) => res.json(reports.listOpen()));
  api.get('/my/reports', requireLogin, (req, res) => res.json(reports.listMine(req.user)));
  api.post('/reports', requireLogin, (req, res) => {
    const input = requireFields(req.body, {
      title: { label: '물건 이름', max: 60 },
      category: { label: '종류', oneOf: CATEGORIES },
      lost_place: { label: '잃어버린 장소', max: 100 },
      lost_at: { label: '잃어버린 날짜', pattern: /^\d{4}-\d{2}-\d{2}$/ },
      description: { label: '설명', optional: true, max: 500 },
    });
    const location = parseLocation(req.body.lost_lat, req.body.lost_lng);
    res.status(201).json(reports.create(req.user, input, location));
  });
  // 목격자 제보
  api.post('/reports/:id/sightings', requireLogin, (req, res) => {
    const input = requireFields(req.body, {
      place: { label: '본 곳', max: 100 },
      seen_at: { label: '본 날짜', pattern: /^\d{4}-\d{2}-\d{2}$/ },
      note: { label: '제보 내용', min: 5, max: 300 },
    });
    if (!isDate(input.seen_at)) throw new ApiError(400, 'INVALID_INPUT', '본 날짜가 올바르지 않습니다.');
    const location = parseLocation(req.body.lat, req.body.lng);
    res.status(201).json(reports.addSighting(req.user, idParam(req), input, location));
  });
  api.get('/reports/:id/sightings', requireLogin, (req, res) => res.json(reports.listSightings(req.user, idParam(req))));
  api.post('/reports/:id/close', requireLogin, (req, res) => res.json(reports.close(req.user, idParam(req))));

  // ---------- QR 분실 예방 스티커 ----------
  api.get('/my/tags', requireLogin, (req, res) => res.json(tags.listMine(req.user)));
  api.post('/tags', requireLogin, (req, res) => {
    const input = requireFields(req.body, {
      label: { label: '물건 이름', max: 40 },
      category: { label: '종류', optional: true, oneOf: CATEGORIES },
      features: { label: '나만 아는 특징', optional: true, max: 200 },
    });
    res.status(201).json(tags.create(req.user, input.label, input));
  });
  api.post('/tags/:id/deactivate', requireLogin, (req, res) => res.json(tags.deactivate(req.user, idParam(req))));
  // QR을 찍은 사람: 로그인 없이 물건 이름만 보고, 알리기는 로그인 후
  api.get('/t/:code', optionalLogin, (req, res) => res.json(tags.publicView(req.params.code, req.user)));
  api.post('/t/:code/found', requireLogin, (req, res) => {
    const input = requireFields(req.body, {
      place: { label: '주운 곳', optional: true, max: 100 },
      message: { label: '남길 말', min: 5, max: 300 },
    });
    res.status(201).json(tags.reportFound(req.user, req.params.code, input));
  });
  // QR 그림(SVG): 이 서비스 주소 + #/t/코드
  api.get('/t/:code/qr.svg', async (req, res, next) => {
    try {
      const tag = tags.findByCode(req.params.code);
      const svg = await QRCode.toString(`${req.protocol}://${req.get('host')}/#/t/${tag.code}`, { type: 'svg', margin: 1, color: { dark: '#344c4b' } });
      res.type('image/svg+xml').send(svg);
    } catch (err) { next(err); }
  });

  // ---------- 알림 ----------
  api.get('/notifications', requireLogin, (req, res) => res.json(notes.list(req.user)));
  api.post('/notifications/read', requireLogin, (req, res) => res.json(notes.readAll(req.user)));
  api.post('/notifications/:id/read', requireLogin, (req, res) => res.json(notes.read(req.user, idParam(req))));

  // ---------- 관리자 ----------
  api.get('/admin/stats', requireLogin, requireAdmin, (_req, res) => res.json(stats.summary()));
  api.get('/admin/items/:id/claims', requireLogin, requireAdmin, (req, res) =>
    res.json(claims.listForItem(idParam(req))));
  api.post('/admin/claims/:id/approve', requireLogin, requireAdmin, (req, res) =>
    res.json(claims.approve(req.user, idParam(req), { failAt: app.locals.failAt })));
  api.post('/admin/claims/:id/reject', requireLogin, requireAdmin, (req, res) =>
    res.json(claims.reject(req.user, idParam(req))));
  api.post('/admin/items/:id/handover', requireLogin, requireAdmin, (req, res) =>
    res.json(claims.handOver(req.user, idParam(req), req.body?.code)));
  api.get('/admin/claim-reports', requireLogin, requireAdmin, (_req, res) => res.json(claims.listReports()));
  api.post('/admin/claim-reports/:id/resolve', requireLogin, requireAdmin, (req, res) => {
    const id = idParam(req);
    const { action } = requireFields(req.body, { action: { label: '처리 방법', oneOf: ['confirm', 'dismiss'] } });
    res.json(claims.resolveReport(req.user, id, action));
  });
  // 스마트 보관소: 보관 장소와 보관함 번호
  api.put('/admin/items/:id/storage', requireLogin, requireAdmin, (req, res) => {
    const input = requireFields(req.body, {
      place: { label: '보관 장소', max: 60 },
      slot: { label: '보관함 번호', optional: true, max: 10, pattern: /^[A-Za-z0-9가-힣-]+$/ },
    });
    res.json(items.setStorage(req.user, idParam(req), input));
  });
  api.post('/admin/items/:id/dispose', requireLogin, requireAdmin, (req, res) =>
    res.json(items.dispose(req.user, idParam(req))));

  app.use('/api', api);
  app.use('/api', (_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', '없는 API입니다.')));

  // 오류 처리: 모든 실패를 { code, message } 로 응답
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof ApiError) return res.status(err.status).json({ code: err.code, message: err.message });
    if (err.type === 'entity.too.large')
      return res.status(413).json({ code: 'TOO_LARGE', message: '보낸 데이터가 너무 큽니다. 사진 크기를 줄여 주세요.' });
    if (err.type === 'entity.parse.failed')
      return res.status(400).json({ code: 'INVALID_JSON', message: '요청 형식(JSON)이 올바르지 않습니다.' });
    console.error(err);
    res.status(500).json({ code: 'SERVER_ERROR', message: '서버 오류가 발생했습니다. 잠시 후 다시 시도하세요.' });
  });

  return app;
}

module.exports = { createApp };
