// 시연·점검용: 물건 하나의 DB 상태(물건·신청)를 표로 보여 준다. 읽기만 한다.
//   npm run db:show -- 3
require('dotenv').config({ quiet: true });
const path = require('path');
const Database = require('better-sqlite3');

const id = Number(process.argv[2]);
if (!Number.isInteger(id)) { console.log('사용법: npm run db:show -- <물건 번호>'); process.exit(1); }
const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'lost-and-found.db');
const db = new Database(file, { readonly: true, fileMustExist: true });

console.log(`\n[items] id=${id}`);
console.table(db.prepare('SELECT id, title, status, storage_place, closed_at FROM items WHERE id = ?').all(id));
console.log(`[claims] item_id=${id}`);
console.table(db.prepare(`SELECT c.id, u.name AS claimant, c.status, c.handover_code, c.code_attempts, c.decided_at
  FROM claims c JOIN users u ON u.id = c.claimant_id WHERE c.item_id = ? ORDER BY c.id`).all(id));
