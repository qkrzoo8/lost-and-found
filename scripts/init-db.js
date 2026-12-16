// DB 초기화: 기존 파일을 지우고 빈 테이블을 새로 만든다.  npm run db:init
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');

const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'lost-and-found.db');
for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });

const { openDb } = require('../src/db');
openDb(file).close();
console.log(`DB 초기화 완료: ${file}`);
