// 시드 데이터: DB를 초기화한 뒤 관리자 1명, 학생 3명, 분실물·신청 예시를 넣는다.  npm run seed
require('dotenv').config({ quiet: true });
require('./init-db');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { openDb } = require('../src/db');

const password = process.env.SEED_PASSWORD;
if (!password || password.length < 8) {
  console.error('.env 에 SEED_PASSWORD(8자 이상)를 설정하세요.');
  process.exit(1);
}

const db = openDb();
const hash = bcrypt.hashSync(password, 10);
const addUser = db.prepare('INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, ?)');
const admin = addUser.run('admin@campus.ac.kr', hash, '학생지원팀', 'ADMIN').lastInsertRowid;
const kim = addUser.run('kim@campus.ac.kr', hash, '김민준', 'STUDENT').lastInsertRowid;
const lee = addUser.run('lee@campus.ac.kr', hash, '이서연', 'STUDENT').lastInsertRowid;
const park = addUser.run('park@campus.ac.kr', hash, '박지호', 'STUDENT').lastInsertRowid;

const addItem = db.prepare(`INSERT INTO items (finder_id, title, category, found_place, found_at, description, secret_detail, status)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
const wallet = addItem.run(kim, '검은색 반지갑', '지갑', '중앙도서관 3층 열람실', '2026-12-10',
  '검은색 가죽 반지갑, 안에 카드와 지폐가 조금 있어요.', '안쪽에 노란 포스트잇과 영화표 2장', 'STORED').lastInsertRowid;
const airpods = addItem.run(lee, '에어팟 프로', '전자기기', '공과대학 7호관 201호', '2026-12-12',
  '흰색 케이스와 이어폰 두 쪽이 다 있어요.', '뒷면에 고양이 스티커', 'PENDING_HANDOVER').lastInsertRowid;
const umbrella = addItem.run(park, '물방울 무늬 접이식 우산', '기타', '삼성문화회관 1층 입구', '2026-12-14',
  '흰 바탕에 파란 물방울 무늬, 접이식', '우산살 하나가 안쪽으로 휘어 있음', 'STORED').lastInsertRowid;
const book = addItem.run(kim, '전공책 "Electricity and Magnetism"', '책·문구', '자연과학대학 1호관 앞 벤치', '2026-11-20',
  '3개월 넘게 주인이 나타나지 않음', '첫 장에 연필로 이름 적힘', 'DISPOSED').lastInsertRowid;
const card = addItem.run(lee, '청록색 학생증', '카드·신분증', '후생관 학생식당', '2026-12-15',
  '사진이 붙은 학생증입니다.', '뒷면에 버스 카드 스티커', 'STORED').lastInsertRowid;

// 예시 사진 (scripts/seed-photos, 출처는 docs/photo-credits.md)
const addPhoto = db.prepare("INSERT INTO item_photos (item_id, mime, data) VALUES (?, 'image/jpeg', ?)");
const photo = (name) => fs.readFileSync(path.join(__dirname, 'seed-photos', `${name}.jpg`));
addPhoto.run(wallet, photo('wallet'));
addPhoto.run(airpods, photo('airpods'));
addPhoto.run(umbrella, photo('umbrella'));
addPhoto.run(book, photo('book'));
addPhoto.run(card, photo('card'));

const addClaim = db.prepare(`INSERT INTO claims (item_id, claimant_id, proof_text, status, decided_at, decided_by)
  VALUES (?, ?, ?, ?, ?, ?)`);
addClaim.run(wallet, lee, '안에 영화표가 들어 있었어요.', 'REQUESTED', null, null);
addClaim.run(wallet, park, '검은 지갑 잃어버렸어요.', 'REQUESTED', null, null);
addClaim.run(airpods, park, '고양이 스티커가 붙어 있어요.', 'APPROVED', "2026-12-13 10:00:00", admin);
addClaim.run(airpods, kim, '흰색 에어팟이에요.', 'REJECTED', "2026-12-13 10:00:00", admin);
// 승인된 에어팟 신청에는 인계 확인 코드가 있다 (박지호의 '내 신청' 화면에 보임)
db.prepare("UPDATE claims SET handover_code = '482915' WHERE item_id = ? AND status = 'APPROVED'").run(airpods);
// 허위 신청 신고 예시: 김민준이 지갑에 온 박지호의 신청을 신고 (특징 설명이 너무 막연함)
const vagueClaim = db.prepare('SELECT id FROM claims WHERE item_id = ? AND claimant_id = ?').get(wallet, park).id;
db.prepare('INSERT INTO claim_reports (claim_id, reporter_id, reason) VALUES (?, ?, ?)')
  .run(vagueClaim, kim, '숨긴 특징을 하나도 말하지 못하고 "검은 지갑"이라고만 했어요.');

// 습득 위치: 캠퍼스 안내도 건물 목록(public/places.json)의 좌표를 써서 장소 이름과 지도 핀이 맞게
const PLACES = require('../public/places.json');
const at = (name) => { const p = PLACES.find((x) => x.name === name); return [p.lat, p.lng]; };
const setLocation = db.prepare('UPDATE items SET found_lat = ?, found_lng = ? WHERE id = ?');
setLocation.run(...at('중앙도서관'), wallet);
setLocation.run(...at('공과대학 7호관'), airpods);
setLocation.run(...at('삼성문화회관'), umbrella);
setLocation.run(...at('자연과학대학 1호관'), book);
setLocation.run(...at('후생관'), card);

// 예시 메시지: 지갑 신청(이서연 ↔ 김민준), 에어팟 신청(박지호 ↔ 관리자)
const walletClaim = db.prepare('SELECT id FROM claims WHERE item_id = ? AND claimant_id = ?').get(wallet, lee).id;
const airpodsClaim = db.prepare('SELECT id FROM claims WHERE item_id = ? AND claimant_id = ?').get(airpods, park).id;
// 시각은 UTC 로 저장 (화면에서 한국 시간으로 보여 줌)
const addMessage = db.prepare('INSERT INTO messages (claim_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)');
addMessage.run(walletClaim, lee, '안녕하세요! 도서관 3층에서 잃어버린 지갑 같아요.', '2026-12-16 00:10:00');
addMessage.run(walletClaim, kim, '열람실 창가 자리에 있었어요. 안에 뭐가 들어 있었는지 기억나세요?', '2026-12-16 00:14:00');
addMessage.run(walletClaim, lee, '영화표 두 장이랑 노란 포스트잇이요.', '2026-12-16 00:15:00');
addMessage.run(airpodsClaim, admin, '승인되었습니다. 학생지원팀 사무실에서 평일 9~18시에 받아 가세요.', '2026-12-13 01:05:00');
addMessage.run(airpodsClaim, park, '감사합니다! 내일 오전에 갈게요.', '2026-12-13 01:20:00');

// 보관 기한(기본 60일)이 지난 물건 하나: 화면에 '폐기 예정'으로 보인다
const hoodie = addItem.run(kim, '회색 후드티', '의류', '건지광장 문회루 앞 벤치', '2026-09-20',
  '회색 무지 후드티, M 사이즈', '왼쪽 소매 안쪽에 이름 이니셜 K', 'STORED').lastInsertRowid;
setLocation.run(...at('건지광장 문회루'), hoodie);

// 인계 완료된 예시 하나 (반환율 통계용)
const charger = addItem.run(lee, '노트북 충전기', '전자기기', '공과대학 1호관 강의실', '2026-11-12',
  '흰색 65W 충전기', '케이블에 파란 스티커', 'HANDED_OVER').lastInsertRowid;
db.prepare("UPDATE items SET closed_at = '2026-11-14 06:00:00', closed_by = ? WHERE id = ?").run(admin, charger);
setLocation.run(...at('공과대학 1호관'), charger);

// 지난달까지 주인에게 돌아간 물건들 (히트맵·통계용): 도서관·식당·공대 쪽에서 많이 나온다
const past = [
  [kim, '흰색 무선 이어폰 한 쪽', '전자기기', '중앙도서관 1층 로비', '2026-10-08', '중앙도서관', 0.00012, -0.00008],
  [lee, '갈색 카드지갑', '지갑', '중앙도서관 2층 열람실', '2026-10-21', '중앙도서관', -0.0001, 0.00015],
  [park, '검정 텀블러', '기타', '후생관 학생식당', '2026-10-30', '후생관', 0.00008, 0.0001],
  [kim, '공학용 계산기', '책·문구', '공과대학 7호관 강의실', '2026-11-03', '공과대학 7호관', 0, -0.00012],
  [lee, '체크 셔츠', '의류', '진수당 앞 벤치', '2026-11-18', '진수당', 0.0001, 0],
  [park, '학생증', '카드·신분증', '중앙도서관 출입구', '2026-11-25', '중앙도서관', 0.00018, 0.00004],
];
for (const [finder, title, category, place, foundAt, near, dLat, dLng] of past) {
  const id = addItem.run(finder, title, category, place, foundAt, '주인에게 돌아간 물건', '확인 완료', 'HANDED_OVER').lastInsertRowid;
  const [lat, lng] = at(near);
  setLocation.run(lat + dLat, lng + dLng, id);
  db.prepare("UPDATE items SET closed_at = date(?, '+3 days') || ' 06:00:00', closed_by = ? WHERE id = ?").run(foundAt, admin, id);
}

// QR 분실 예방 스티커 예시: 이서연의 텀블러 QR을 김민준이 찍어 알렸다
const addTag = db.prepare('INSERT INTO tags (owner_id, code, label, category, features) VALUES (?, ?, ?, ?, ?)');
const tagId = addTag.run(lee, 'demoTumbler1', '민트색 텀블러', '기타', '바닥에 긁힌 자국').lastInsertRowid;
addTag.run(lee, 'demoLaptop01', '회색 노트북', '전자기기', '왼쪽 위에 스티커 세 개');
addTag.run(park, 'demoWallet01', '검은색 반지갑', '지갑', '안쪽에 영화표');
db.prepare('INSERT INTO tag_reports (tag_id, finder_id, place, message, created_at) VALUES (?, ?, ?, ?, ?)')
  .run(tagId, kim, '중앙도서관 1층 로비', '1층 안내 데스크에 맡겨 뒀어요!', '2026-12-16 02:30:00');

// 등록 시각을 주운 날로 맞춘다 (관리자 통계의 월별 그래프가 자연스럽게)
db.prepare("UPDATE items SET created_at = found_at || ' 09:00:00', updated_at = found_at || ' 09:00:00'").run();

// 분실 신고 예시: 박지호는 반지갑을, 이서연은 우산을 찾고 있다 (둘 다 비슷한 물건이 이미 등록됨)
const addReport = db.prepare(`INSERT INTO lost_reports (owner_id, title, category, lost_place, lost_at, description, lost_lat, lost_lng)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
addReport.run(park, '반지갑', '지갑', '중앙도서관', '2026-12-09', '검은색 가죽, 카드 몇 장', ...at('중앙도서관'));
addReport.run(lee, '접이식 우산', '기타', '삼성문화회관 근처', '2026-12-13', '파란색이 섞인 작은 우산', null, null);
addReport.run(kim, '무선 마우스', '전자기기', '공과대학 7호관', '2026-12-11', '회색 로지텍 마우스', null, null);

// 알림 예시
const addNote = db.prepare('INSERT INTO notifications (user_id, type, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?)');
addNote.run(kim, 'CLAIM_NEW', "'검은색 반지갑'에 소유 신청이 왔어요", '이서연님이 신청했어요.', `#/messages/${walletClaim}`, '2026-12-15 23:50:00');
addNote.run(park, 'CLAIM_APPROVED', "'에어팟 프로' 소유 신청이 승인됐어요", '학생지원팀에서 물건을 받아 가세요.', `#/messages/${airpodsClaim}`, '2026-12-13 01:00:00');
addNote.run(lee, 'MATCH', "'접이식 우산'과(와) 비슷한 물건이 등록됐어요", '물방울 무늬 접이식 우산 · 삼성문화회관 1층 입구', `#/items/${umbrella}`, '2026-12-14 05:00:00');
addNote.run(lee, 'TAG_FOUND', "'민트색 텀블러'을(를) 누군가 주웠어요", '중앙도서관 1층 로비 · 1층 안내 데스크에 맡겨 뒀어요!', '#/tags', '2026-12-16 02:30:00');
addNote.run(kim, 'SIGHTING', "'무선 마우스'을(를) 봤다는 제보가 왔어요", '공과대학 7호관 3층 복도 · 2026-12-12 · 복도 창틀에 회색 마우스가 놓여 있었어요.', '#/reports', '2026-12-12 07:00:00');
addNote.run(lee, 'MESSAGE', '김민준님의 새 메시지', '열람실 창가 자리에 있었어요. 안에 뭐가 들어 있었는지 기억나세요?', `#/messages/${walletClaim}`, '2026-12-16 00:14:00');

// 스마트 보관소: 보관 중·인계 대기 물건의 보관 장소
const setStorage = db.prepare('UPDATE items SET storage_place = ?, storage_slot = ? WHERE id = ?');
setStorage.run('학생지원팀 분실물 보관함', 'A-03', wallet);
setStorage.run('학생지원팀 분실물 보관함', 'B-11', airpods);
setStorage.run('중앙도서관 안내데스크', '', card);

// 목격자 제보: 김민준의 '무선 마우스' 신고에 이서연이 본 곳을 알려 줌
const mouseReport = db.prepare("SELECT id FROM lost_reports WHERE owner_id = ? AND title = '무선 마우스'").get(kim).id;
db.prepare('INSERT INTO report_sightings (report_id, witness_id, place, seen_at, note, lat, lng, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  .run(mouseReport, lee, '공과대학 7호관 3층 복도', '2026-12-12', '복도 창틀에 회색 마우스가 놓여 있었어요.', ...at('공과대학 7호관'), '2026-12-12 07:00:00');

// 처리된 신청은 처리 몇 시간 전에 들어온 것으로 (반환 진행 기록의 날짜 순서가 맞게)
db.prepare("UPDATE claims SET created_at = datetime(decided_at, '-6 hours') WHERE decided_at IS NOT NULL").run();

console.log('시드 완료: admin@campus.ac.kr / kim, lee, park@campus.ac.kr (비밀번호는 SEED_PASSWORD)');

// 폐기된 예시는 누가 언제 폐기했는지도 채워 둔다
db.prepare("UPDATE items SET closed_at = '2026-12-01 09:00:00', closed_by = ? WHERE status = 'DISPOSED'").run(admin);
