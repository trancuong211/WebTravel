const { HttpError } = require('../http-error');
const { getPool } = require('../db');
const { COOKIE_NAME, verifyToken } = require('../auth/tokens');

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies ? req.cookies[COOKIE_NAME] : null;
    if (!token) throw new HttpError(401, 'Chưa đăng nhập');

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      throw new HttpError(401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
    }

    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new HttpError(401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
    }

    const { rows } = await getPool().query(
      'SELECT id, email, full_name, role, is_active FROM users WHERE id = $1',
      [userId],
    );
    const user = rows[0];
    if (!user) throw new HttpError(401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
    if (!user.is_active) throw new HttpError(403, 'Tài khoản đã bị khóa');

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

function optionalAuth(req, res, next) {
  (async () => {
    const token = req.cookies ? req.cookies[COOKIE_NAME] : null;
    if (!token) return next();
    try {
      const payload = verifyToken(token);
      const userId = Number(payload.sub);
      if (!Number.isInteger(userId) || userId <= 0) return next();
      const { rows } = await getPool().query(
        'SELECT id, email, full_name, role, is_active FROM users WHERE id = $1',
        [userId],
      );
      if (rows[0] && rows[0].is_active) req.user = rows[0];
    } catch {
      // Token lỗi trên endpoint công khai thì coi như khách.
    }
    return next();
  })().catch(next);
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Chưa đăng nhập'));
    if (!roles.includes(req.user.role)) {
      return next(new HttpError(403, 'Không có quyền truy cập'));
    }
    return next();
  };
}

module.exports = { requireAuth, optionalAuth, requireRole };
