// 실행 진입점: .env 를 읽고 DB를 연 뒤 서버를 시작한다.  npm start
require('dotenv').config({ quiet: true });
const { openDb } = require('./db');
const { createApp } = require('./app');

const db = openDb();
const app = createApp({
  db,
  jwtSecret: process.env.JWT_SECRET,
  tokenExpiresIn: process.env.TOKEN_EXPIRES_IN || '2h',
  storageDays: Number(process.env.STORAGE_DAYS) || 60, // 보관 기한(일)
});

const port = Number(process.env.PORT || 8000);
const host = process.env.HOST || '127.0.0.1';
const server = app.listen(port, host, () => console.log(`대동분실지도 서버: http://${host}:${port}`));

// systemctl stop/restart 때 DB를 닫고 종료
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));
