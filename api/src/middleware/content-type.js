const { HttpError } = require('../http-error');

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function requireJson(req, res, next) {
  if (!MUTATING_METHODS.has(req.method)) return next();
  const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return next(new HttpError(400, 'Yêu cầu thay đổi dữ liệu phải có Content-Type: application/json'));
  }
  return next();
}

module.exports = { requireJson };
