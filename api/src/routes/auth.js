const express = require('express');
const bcrypt = require('bcrypt');

const { getPool } = require('../db');
const { HttpError } = require('../http-error');
const { passwordError } = require('../password');
const { COOKIE_NAME, signToken, authCookieOptions, baseCookieOptions } = require('../auth/tokens');
const { requireAuth } = require('../middleware/auth');
const rateLimit = require('../middleware/rate-limit');

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_ROUNDS = 10;

function toUser(row) {
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    is_active: row.is_active,
  };
}

router.post('/register', async (req, res) => {
  const body = req.body || {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body.password;
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const role = body.role;

  if (!EMAIL_RE.test(email)) {
    throw new HttpError(400, 'Email không hợp lệ');
  }
  if (role === 'admin') {
    throw new HttpError(400, 'Không được đăng ký vai trò admin');
  }
  if (role !== 'tourist' && role !== 'owner') {
    throw new HttpError(400, 'Vai trò không hợp lệ');
  }
  const pwdError = passwordError(password);
  if (pwdError) {
    throw new HttpError(400, pwdError);
  }
  if (!fullName) {
    throw new HttpError(400, 'Họ tên không được để trống');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  try {
    const { rows } = await getPool().query(
      `INSERT INTO users (email, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id, email, full_name, role, is_active`,
      [email, passwordHash, fullName, role],
    );
    res.status(201).json(toUser(rows[0]));
  } catch (error) {
    if (error.code === '23505') {
      throw new HttpError(409, 'Email đã được đăng ký');
    }
    throw error;
  }
});

router.post('/login', async (req, res) => {
  const body = req.body || {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!EMAIL_RE.test(email) || !password) {
    throw new HttpError(400, 'Vui lòng nhập email và mật khẩu');
  }

  const key = rateLimit.keyFor(req.ip, email);
  if (rateLimit.isLoginBlocked(key)) {
    throw new HttpError(429, 'Đăng nhập sai quá nhiều lần, vui lòng thử lại sau ít phút');
  }

  const { rows } = await getPool().query(
    `SELECT id, email, password_hash, full_name, role, is_active
     FROM users WHERE email = $1`,
    [email],
  );
  const user = rows[0];
  const passwordMatches = user ? await bcrypt.compare(password, user.password_hash) : false;

  if (!passwordMatches) {
    rateLimit.recordLoginFailure(key);
    throw new HttpError(401, 'Email hoặc mật khẩu không đúng');
  }
  if (!user.is_active) {
    throw new HttpError(403, 'Tài khoản đã bị khóa');
  }

  rateLimit.clearLoginFailures(key);
  const token = signToken(user);
  res.cookie(COOKIE_NAME, token, authCookieOptions());
  res.json(toUser(user));
});

router.post('/logout', requireAuth, (req, res) => {
  res.clearCookie(COOKIE_NAME, baseCookieOptions());
  res.json({ message: 'Đăng xuất thành công' });
});

router.get('/me', requireAuth, (req, res) => {
  res.json(toUser(req.user));
});

module.exports = router;
