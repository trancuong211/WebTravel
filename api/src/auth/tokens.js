const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'token';
const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('Thiếu JWT_SECRET');
  }
  return secret;
}

function signToken(user) {
  return jwt.sign({ role: user.role }, getSecret(), {
    subject: String(user.id),
    expiresIn: TOKEN_TTL_SECONDS,
  });
}

function verifyToken(token) {
  return jwt.verify(token, getSecret());
}

function baseCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
  };
}

function authCookieOptions() {
  return { ...baseCookieOptions(), maxAge: TOKEN_TTL_SECONDS * 1000 };
}

module.exports = {
  COOKIE_NAME,
  TOKEN_TTL_SECONDS,
  signToken,
  verifyToken,
  baseCookieOptions,
  authCookieOptions,
};
