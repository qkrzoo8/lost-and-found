// SQLite 연결과 테이블 정의 (better-sqlite3: 동기 API라 코드가 단순하다)
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'STUDENT' CHECK (role IN ('STUDENT', 'ADMIN')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  finder_id     INTEGER NOT NULL REFERENCES users(id),
  title         TEXT NOT NULL,
  category      TEXT NOT NULL,
  found_place   TEXT NOT NULL,
  found_at      TEXT NOT NULL,              -- 습득 날짜 (YYYY-MM-DD)
  found_lat     REAL,                       -- 습득 위치 위도 (지도에서 찍은 곳, 선택)
  found_lng     REAL,                       -- 습득 위치 경도
  description   TEXT NOT NULL DEFAULT '',   -- 누구나 볼 수 있는 설명
  secret_detail TEXT NOT NULL,              -- 주인 확인용 숨긴 특징 (관리자·등록자만)
  status        TEXT NOT NULL DEFAULT 'STORED'
                CHECK (status IN ('STORED', 'PENDING_HANDOVER', 'HANDED_OVER', 'DISPOSED')),
  closed_at     TEXT,                       -- 인계 완료 또는 폐기 시각
  closed_by     INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS claims (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     INTEGER NOT NULL REFERENCES items(id),
  claimant_id INTEGER NOT NULL REFERENCES users(id),
  proof_text  TEXT NOT NULL,                -- 신청자가 적은 특징 설명
  status      TEXT NOT NULL DEFAULT 'REQUESTED'
              CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELED')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  decided_at  TEXT,
  decided_by  INTEGER REFERENCES users(id),
  handover_code TEXT,                       -- 승인 때 신청자에게만 주는 6자리 인계 확인 코드
  code_attempts INTEGER NOT NULL DEFAULT 0, -- 인계 코드를 틀린 횟수 (5번이면 잠김)
  UNIQUE (item_id, claimant_id)             -- 같은 사람은 같은 물건에 한 번만 신청
);

-- 분실물 사진: 목록 조회 때 큰 데이터를 같이 읽지 않도록 별도 테이블에 둔다 (물건당 1장)
CREATE TABLE IF NOT EXISTS item_photos (
  item_id    INTEGER PRIMARY KEY REFERENCES items(id),
  mime       TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data       BLOB NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 메시지: 소유 신청 하나마다 대화방 (신청자·습득자·관리자만)
CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id   INTEGER NOT NULL REFERENCES claims(id),
  sender_id  INTEGER NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 읽음 기록: 사용자가 대화방에서 마지막으로 읽은 메시지 번호
CREATE TABLE IF NOT EXISTS message_reads (
  claim_id     INTEGER NOT NULL REFERENCES claims(id),
  user_id      INTEGER NOT NULL REFERENCES users(id),
  last_read_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (claim_id, user_id)
);

-- 분실 신고: 물건을 잃어버린 사람이 "찾고 있어요" 글을 남긴다. 비슷한 물건이 등록되면 알림
CREATE TABLE IF NOT EXISTS lost_reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id    INTEGER NOT NULL REFERENCES users(id),
  title       TEXT NOT NULL,
  category    TEXT NOT NULL,
  lost_place  TEXT NOT NULL,
  lost_at     TEXT NOT NULL,              -- 잃어버린 날짜 (YYYY-MM-DD)
  lost_lat    REAL,
  lost_lng    REAL,
  description TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at   TEXT
);

-- 목격자 제보: 분실 신고를 보고 "여기서 봤어요"라고 알려 주는 글
CREATE TABLE IF NOT EXISTS report_sightings (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id  INTEGER NOT NULL REFERENCES lost_reports(id),
  witness_id INTEGER NOT NULL REFERENCES users(id),
  place      TEXT NOT NULL,
  seen_at    TEXT NOT NULL,               -- 본 날짜 (YYYY-MM-DD)
  note       TEXT NOT NULL CHECK (length(note) BETWEEN 5 AND 300),
  lat        REAL,
  lng        REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sightings_report ON report_sightings(report_id, id);

-- 허위 신청 신고: 습득자가 "내 물건에 온 신청이 수상해요"라고 알리면 관리자가 확인
CREATE TABLE IF NOT EXISTS claim_reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id    INTEGER NOT NULL REFERENCES claims(id),
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  reason      TEXT NOT NULL CHECK (length(reason) BETWEEN 5 AND 300),
  status      TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CONFIRMED', 'DISMISSED')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  resolved_by INTEGER REFERENCES users(id),
  UNIQUE (claim_id, reporter_id)            -- 같은 신청은 한 번만 신고
);
CREATE INDEX IF NOT EXISTS idx_claim_reports_status ON claim_reports(status);
-- 알림: 신청 승인·거절, 새 신청, 새 메시지, 분실 신고와 비슷한 물건 등록
CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  type       TEXT NOT NULL CHECK (type IN ('CLAIM_NEW', 'CLAIM_APPROVED', 'CLAIM_REJECTED', 'MESSAGE', 'MATCH', 'TAG_FOUND', 'SIGHTING')),
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  link       TEXT NOT NULL DEFAULT '',    -- 눌렀을 때 갈 화면 (#/items/3 등)
  read_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- QR 분실 예방 스티커: 내 물건에 붙이는 QR. 주운 사람이 찍으면 주인에게 알림이 간다
CREATE TABLE IF NOT EXISTS tags (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id   INTEGER NOT NULL REFERENCES users(id),
  code       TEXT NOT NULL UNIQUE,          -- QR 주소에 들어가는 추측하기 어려운 값
  label      TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 40),
  category   TEXT,                          -- 사전 등록: 종류 (같은 종류 물건이 등록되면 알림)
  features   TEXT NOT NULL DEFAULT '',      -- 사전 등록: 나만 아는 특징 (본인에게만 보임)
  status     TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- QR을 찍은 사람이 남긴 "주웠어요" 기록
CREATE TABLE IF NOT EXISTS tag_reports (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tag_id     INTEGER NOT NULL REFERENCES tags(id),
  finder_id  INTEGER NOT NULL REFERENCES users(id),
  place      TEXT NOT NULL DEFAULT '',
  message    TEXT NOT NULL CHECK (length(message) BETWEEN 5 AND 300),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tags_owner ON tags(owner_id);
CREATE INDEX IF NOT EXISTS idx_tag_reports_tag ON tag_reports(tag_id, id);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, id);
CREATE INDEX IF NOT EXISTS idx_reports_status ON lost_reports(status, category);
CREATE INDEX IF NOT EXISTS idx_messages_claim ON messages(claim_id, id);
CREATE INDEX IF NOT EXISTS idx_claims_item_status ON claims(item_id, status);
CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
`;

// file이 ':memory:'이면 테스트용 메모리 DB
function openDb(file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'lost-and-found.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON'); // 외래 키 검사 켜기 (SQLite는 기본이 꺼짐)
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

// 이미 만들어진 DB(배포 서버)에 새 컬럼이 없으면 추가한다
function migrate(db) {
  const columns = db.prepare('PRAGMA table_info(items)').all().map((c) => c.name);
  if (!columns.includes('found_lat')) db.exec('ALTER TABLE items ADD COLUMN found_lat REAL');
  if (!columns.includes('found_lng')) db.exec('ALTER TABLE items ADD COLUMN found_lng REAL');
  const claimColumns = db.prepare('PRAGMA table_info(claims)').all().map((c) => c.name);
  if (claimColumns.length && !claimColumns.includes('handover_code')) db.exec('ALTER TABLE claims ADD COLUMN handover_code TEXT');
  // 알림 종류 CHECK 에 TAG_FOUND 가 없으면 표를 새로 만들어 옮긴다 (SQLite 는 CHECK 를 고칠 수 없음)
  const noteSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'notifications'").get()?.sql;
  if (noteSql && !noteSql.includes("'SIGHTING'")) {
    db.transaction(() => {
      db.exec('ALTER TABLE notifications RENAME TO notifications_old');
      db.exec(SCHEMA.slice(SCHEMA.indexOf('CREATE TABLE IF NOT EXISTS notifications'), SCHEMA.indexOf(');', SCHEMA.indexOf('CREATE TABLE IF NOT EXISTS notifications')) + 2));
      db.exec('INSERT INTO notifications SELECT * FROM notifications_old; DROP TABLE notifications_old;');
      db.exec('CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, id)');
    })();
  }
  if (!columns.includes('storage_place')) db.exec("ALTER TABLE items ADD COLUMN storage_place TEXT NOT NULL DEFAULT ''");
  if (!columns.includes('storage_slot')) db.exec("ALTER TABLE items ADD COLUMN storage_slot TEXT NOT NULL DEFAULT ''");
  const tagColumns = db.prepare('PRAGMA table_info(tags)').all().map((c) => c.name);
  if (tagColumns.length && !tagColumns.includes('category')) db.exec('ALTER TABLE tags ADD COLUMN category TEXT');
  if (tagColumns.length && !tagColumns.includes('features')) db.exec("ALTER TABLE tags ADD COLUMN features TEXT NOT NULL DEFAULT ''");
  if (claimColumns.length && !claimColumns.includes('code_attempts')) db.exec('ALTER TABLE claims ADD COLUMN code_attempts INTEGER NOT NULL DEFAULT 0');
}

module.exports = { openDb, migrate };
