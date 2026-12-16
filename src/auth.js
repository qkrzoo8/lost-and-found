// 회원가입·로그인과 JWT 검사
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { ApiError } = require('./errors');

function toPublicUser(row) {
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

function createAuth(db, { secret, expiresIn = '2h' }) {
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET은 32자 이상이어야 합니다.');

  function signup({ email, password, name }) {
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(email))
      throw new ApiError(409, 'EMAIL_TAKEN', '이미 가입된 이메일입니다.');
    // 회원가입으로는 항상 STUDENT. ADMIN은 시드로만 만든다.
    const hash = bcrypt.hashSync(password, 10);
    const id = db.prepare("INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, 'STUDENT')")
      .run(email, hash, name).lastInsertRowid;
    return toPublicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  }

  function login({ email, password }) {
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    // 이메일이 없을 때와 비밀번호가 틀릴 때 같은 메시지 (어느 쪽인지 알려주지 않음)
    if (!row || !bcrypt.compareSync(password, row.password_hash))
      throw new ApiError(401, 'LOGIN_FAILED', '이메일 또는 비밀번호가 맞지 않습니다.');
    const user = toPublicUser(row);
    const token = jwt.sign({ sub: String(user.id) }, secret, { expiresIn });
    return { token, user };
  }

  // 미들웨어: Authorization: Bearer <토큰> 을 검사하고 req.user 에 사용자 정보를 넣는다
  function requireLogin(req, _res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return next(new ApiError(401, 'LOGIN_REQUIRED', '로그인이 필요합니다.'));
    try {
      const payload = jwt.verify(token, secret);
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(payload.sub));
      if (!row) throw new Error('no user');
      req.user = toPublicUser(row);
      next();
    } catch {
      next(new ApiError(401, 'INVALID_TOKEN', '로그인이 만료되었거나 올바르지 않습니다. 다시 로그인하세요.'));
    }
  }

  // 로그인은 선택: 토큰이 있으면 검사하고, 없으면 req.user = null
  function optionalLogin(req, res, next) {
    if (!req.headers.authorization) {
      req.user = null;
      return next();
    }
    requireLogin(req, res, next);
  }

  // 미들웨어: 관리자만 통과 (requireLogin 다음에 사용)
  function requireAdmin(req, _res, next) {
    if (req.user.role !== 'ADMIN') return next(new ApiError(403, 'ADMIN_ONLY', '관리자만 할 수 있습니다.'));
    next();
  }

  return { signup, login, requireLogin, optionalLogin, requireAdmin };
}

module.exports = { createAuth };
