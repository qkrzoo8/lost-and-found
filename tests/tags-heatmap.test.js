// QR 분실 예방 스티커, 분실물 히트맵, 반환 진행 기록
const { setup } = require('./helpers');

describe('QR 분실 예방 스티커', () => {
  let t, kim, lee;
  beforeEach(async () => { t = setup(); kim = await t.user('kim'); lee = await t.user('lee'); });

  const make = (u, label = '파란 텀블러') => t.api().post('/api/tags').set('Authorization', u.auth).send({ label });

  test('스티커를 만들면 추측하기 어려운 코드가 생기고, 내 목록에만 보인다', async () => {
    const res = await make(kim);
    expect(res.status).toBe(201);
    expect(res.body.code).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect((await t.api().get('/api/my/tags').set('Authorization', kim.auth)).body).toHaveLength(1);
    expect((await t.api().get('/api/my/tags').set('Authorization', lee.auth)).body).toHaveLength(0);
    expect((await t.api().post('/api/tags').send({ label: 'x' })).status).toBe(401);
  });

  test('QR을 찍은 사람에게는 물건 이름만 보이고 주인 정보는 없다', async () => {
    const { code } = (await make(kim)).body;
    const res = await t.api().get(`/api/t/${code}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ label: '파란 텀블러', active: true, mine: false });
    expect((await t.api().get('/api/t/없는코드')).status).toBe(404);
    const svg = await t.api().get(`/api/t/${code}/qr.svg`);
    expect(svg.status).toBe(200);
    expect(svg.headers['content-type']).toMatch(/svg/);
  });

  test('주웠어요를 보내면 기록이 남고 주인에게 TAG_FOUND 알림이 간다', async () => {
    const { code } = (await make(kim)).body;
    const res = await t.api().post(`/api/t/${code}/found`).set('Authorization', lee.auth)
      .send({ place: '중앙도서관 1층', message: '안내 데스크에 맡겼어요' });
    expect(res.status).toBe(201);
    const mine = (await t.api().get('/api/my/tags').set('Authorization', kim.auth)).body;
    expect(mine[0].reports[0]).toMatchObject({ place: '중앙도서관 1층', finder_name: 'lee' });
    const notes = t.db.prepare("SELECT * FROM notifications WHERE user_id = ? AND type = 'TAG_FOUND'").all(kim.id);
    expect(notes).toHaveLength(1);
  });

  test('내 스티커에 알리기 403, 로그인 안 하면 401, 짧은 말은 400, 1시간 안에 다시 알리면 429', async () => {
    const { code } = (await make(kim)).body;
    const send = (u, message = '안내 데스크에 맡겼어요') => {
      const r = t.api().post(`/api/t/${code}/found`);
      return (u ? r.set('Authorization', u.auth) : r).send({ message });
    };
    expect((await send(kim)).status).toBe(403);
    expect((await send(null)).status).toBe(401);
    expect((await send(lee, '네')).status).toBe(400);
    expect((await send(lee)).status).toBe(201);
    expect((await send(lee)).status).toBe(429);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM tag_reports').get().n).toBe(1);
  });

  test('끈 스티커는 알릴 수 없고(409), 끄기는 주인만, 두 번 끄면 409', async () => {
    const tag = (await make(kim)).body;
    expect((await t.api().post(`/api/tags/${tag.id}/deactivate`).set('Authorization', lee.auth)).status).toBe(403);
    expect((await t.api().post(`/api/tags/${tag.id}/deactivate`).set('Authorization', kim.auth)).status).toBe(200);
    expect((await t.api().post(`/api/tags/${tag.id}/deactivate`).set('Authorization', kim.auth)).status).toBe(409);
    const res = await t.api().post(`/api/t/${tag.code}/found`).set('Authorization', lee.auth).send({ message: '안내 데스크에 맡겼어요' });
    expect(res.status).toBe(409);
  });

  test('켜진 스티커는 10개까지 (11번째 409)', async () => {
    for (let i = 0; i < 10; i++) expect((await make(kim, `물건 ${i}`)).status).toBe(201);
    expect((await make(kim, '하나 더')).status).toBe(409);
  });
});

describe('분실물 히트맵', () => {
  let t, kim;
  beforeEach(async () => { t = setup(); kim = await t.user('kim'); });

  test('위치가 있는 물건 좌표와 많이 주운 장소를 돌려주고, 물건 내용은 없다', async () => {
    await t.createItem(kim, { found_lat: 35.8483, found_lng: 127.1320 });
    await t.createItem(kim, { found_lat: 35.8482, found_lng: 127.1321 });
    await t.createItem(kim, { found_place: '공과대학 1호관' }); // 위치 없음
    const res = await t.api().get('/api/items/heatmap');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(Object.keys(res.body.points[0]).sort()).toEqual(['lat', 'lng']);
    // 좌표가 있는 두 개는 가까운 건물 이름으로, 위치 없는 하나는 적힌 장소로 센다
    expect(res.body.hotspots[0]).toEqual({ place: '중앙도서관', count: 2 });
    expect(res.body.hotspots[1]).toEqual({ place: '공과대학 1호관', count: 1 });
  });

  test('days 로 최근 기간만 보고, 잘못된 값은 400', async () => {
    const item = await t.createItem(kim, { found_lat: 35.8483, found_lng: 127.1320 });
    t.db.prepare("UPDATE items SET created_at = datetime('now', '-40 days') WHERE id = ?").run(item.id);
    await t.createItem(kim, { found_lat: 35.8482, found_lng: 127.1321 });
    expect((await t.api().get('/api/items/heatmap?days=30')).body.total).toBe(1);
    expect((await t.api().get('/api/items/heatmap')).body.total).toBe(2);
    for (const bad of ['0', '400', 'abc', '1.5']) expect((await t.api().get(`/api/items/heatmap?days=${bad}`)).status).toBe(400);
  });
});

describe('반환 진행 기록', () => {
  test('등록 → 신청 → 승인 → 인계 순서로 단계가 채워진다', async () => {
    const t = setup();
    const kim = await t.user('kim'); const lee = await t.user('lee'); const admin = await t.user('admin', 'ADMIN');
    const item = await t.createItem(kim);
    const steps = async () => (await t.api().get(`/api/items/${item.id}`)).body.timeline.filter((s) => s.done).map((s) => s.step);
    expect(await steps()).toEqual(['FOUND', 'POSTED']);
    const c = (await t.claim(lee, item.id)).body;
    expect(await steps()).toEqual(['FOUND', 'POSTED', 'CLAIMED']);
    await t.api().post(`/api/admin/claims/${c.id}/approve`).set('Authorization', admin.auth);
    expect(await steps()).toEqual(['FOUND', 'POSTED', 'CLAIMED', 'APPROVED']);
    await t.handover(admin, item.id);
    expect(await steps()).toEqual(['FOUND', 'POSTED', 'CLAIMED', 'APPROVED', 'HANDED_OVER']);
  });

  test('폐기된 물건은 마지막 단계가 폐기', async () => {
    const t = setup();
    const kim = await t.user('kim'); const admin = await t.user('admin', 'ADMIN');
    const item = await t.createItem(kim);
    await t.api().post(`/api/admin/items/${item.id}/dispose`).set('Authorization', admin.auth);
    const tl = (await t.api().get(`/api/items/${item.id}`)).body.timeline;
    expect(tl.map((s) => s.step)).toEqual(['FOUND', 'POSTED', 'CLAIMED', 'DISPOSED']);
    expect(tl.at(-1).done).toBe(true);
  });
});

describe('기존 DB 알림 표 옮기기', () => {
  test('예전 알림 표(TAG_FOUND 없음)를 새 CHECK 로 옮기고 데이터는 그대로', () => {
    const Database = require('better-sqlite3');
    const { migrate } = require('../src/db');
    const db = new Database(':memory:');
    db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY); INSERT INTO users VALUES (1);
      CREATE TABLE items (id INTEGER PRIMARY KEY, found_lat REAL, found_lng REAL);
      CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('CLAIM_NEW', 'CLAIM_APPROVED', 'CLAIM_REJECTED', 'MESSAGE', 'MATCH')),
        title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', read_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')));
      INSERT INTO notifications (user_id, type, title) VALUES (1, 'MATCH', '예전 알림');`);
    migrate(db);
    expect(db.prepare('SELECT title FROM notifications').get().title).toBe('예전 알림');
    db.prepare("INSERT INTO notifications (user_id, type, title) VALUES (1, 'TAG_FOUND', '새 알림')").run();
    expect(db.prepare('SELECT COUNT(*) AS n FROM notifications').get().n).toBe(2);
  });
});
