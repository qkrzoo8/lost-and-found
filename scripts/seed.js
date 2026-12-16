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
  '가죽 반지갑입니다. 학생증은 없어요.', '안쪽에 노란 포스트잇과 영화표 2장', 'STORED').lastInsertRowid;
const airpods = addItem.run(lee, '에어팟 프로 케이스', '전자기기', '공학관 201호', '2026-12-12',
  '흰색 케이스만 있습니다.', '뒷면에 고양이 스티커', 'PENDING_HANDOVER').lastInsertRowid;
const umbrella = addItem.run(park, '남색 우산', '기타', '학생회관 1층 입구', '2026-12-14',
  '장우산, 손잡이 나무', '손잡이에 이니셜 J.H', 'STORED').lastInsertRowid;
const book = addItem.run(kim, '전공책 "자료구조"', '책·문구', '인문관 벤치', '2026-11-20',
  '3개월 넘게 주인이 나타나지 않음', '첫 장에 연필로 이름 적힘', 'DISPOSED').lastInsertRowid;
const card = addItem.run(lee, '파란색 학생증', '카드·신분증', '제2학생회관 식당', '2026-12-15',
  '사진이 붙은 학생증입니다.', '뒷면에 버스 카드 스티커', 'STORED').lastInsertRowid;

// 예시 사진 (scripts/seed-photos 의 그림 파일)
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

console.log('시드 완료: admin@campus.ac.kr / kim, lee, park@campus.ac.kr (비밀번호는 SEED_PASSWORD)');

// 폐기된 예시는 누가 언제 폐기했는지도 채워 둔다
db.prepare("UPDATE items SET closed_at = '2026-12-01 09:00:00', closed_by = ? WHERE status = 'DISPOSED'").run(admin);
