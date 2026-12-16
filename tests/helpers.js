// 테스트 공통 준비: 메모리 DB로 앱을 만들고, 사용자·분실물을 쉽게 만드는 함수들
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

const PASSWORD = 'password123';
const HASH = bcrypt.hashSync(PASSWORD, 4); // 테스트 속도를 위해 cost 4

function setup() {
  const db = openDb(':memory:');
  const app = createApp({ db, jwtSecret: 'x'.repeat(32), tokenExpiresIn: '1h' });

  // 사용자를 DB에 직접 넣고 로그인해서 토큰을 받는다 (관리자는 회원가입으로 못 만들기 때문)
  async function user(name, role = 'STUDENT') {
    const email = `${name}@test.ac.kr`;
    db.prepare('INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, ?)').run(email, HASH, name, role);
    const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
    return { ...res.body.user, token: res.body.token, auth: `Bearer ${res.body.token}` };
  }

  async function createItem(finder, overrides = {}) {
    const res = await request(app).post('/api/items').set('Authorization', finder.auth).send({
      title: '검은색 지갑', category: '지갑', found_place: '중앙도서관', found_at: '2026-12-10',
      description: '가죽 지갑', secret_detail: '안에 영화표 2장', ...overrides,
    });
    return res.body;
  }

  async function claim(claimant, itemId, proof_text = '안에 영화표가 있어요') {
    return request(app).post(`/api/items/${itemId}/claims`).set('Authorization', claimant.auth).send({ proof_text });
  }

  // 인계 완료: 코드를 따로 안 주면 DB에 저장된 승인 코드를 써서 보낸다
  async function handover(admin, itemId, code) {
    const row = db.prepare("SELECT handover_code FROM claims WHERE item_id = ? AND status = 'APPROVED'").get(itemId);
    return request(app).post(`/api/admin/items/${itemId}/handover`).set('Authorization', admin.auth)
      .send({ code: code ?? row?.handover_code ?? '000000' });
  }

  const itemRow = (id) => db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  const claimRow = (id) => db.prepare('SELECT * FROM claims WHERE id = ?').get(id);

  return { db, app, api: () => request(app), user, createItem, claim, handover, itemRow, claimRow };
}

module.exports = { setup, PASSWORD };
