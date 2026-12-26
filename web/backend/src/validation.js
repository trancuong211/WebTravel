const { HttpError } = require('./http-error');

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const MAX_PRICE = 2147483647;

function parseId(raw, label = 'ID') {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) {
    throw new HttpError(400, `${label} không hợp lệ`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new HttpError(400, `${label} không hợp lệ`);
  }
  return value;
}

function parsePositiveInt(raw, fallback, name) {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw.trim())) {
    throw new HttpError(400, `${name} phải là số nguyên dương`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new HttpError(400, `${name} không hợp lệ`);
  }
  return value;
}

function parsePagination(query) {
  const page = parsePositiveInt(query.page, 1, 'page');
  const limit = parsePositiveInt(query.limit, DEFAULT_LIMIT, 'limit');
  if (limit > MAX_LIMIT) {
    throw new HttpError(400, `limit phải từ 1 đến ${MAX_LIMIT}`);
  }
  return { page, limit, offset: (page - 1) * limit };
}

function parseOptionalNumber(raw, name) {
  if (raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') {
    throw new HttpError(400, `${name} không hợp lệ`);
  }
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    throw new HttpError(400, `${name} không hợp lệ`);
  }
  return value;
}

function parseOptionalNonNegativeInt(raw, name) {
  if (raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') {
    throw new HttpError(400, `${name} phải là số nguyên không âm`);
  }
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) {
    throw new HttpError(400, `${name} phải là số nguyên không âm`);
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value > MAX_PRICE) {
    throw new HttpError(400, `${name} phải là số nguyên không âm`);
  }
  return value;
}

module.exports = {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  MAX_PRICE,
  parseId,
  parsePositiveInt,
  parsePagination,
  parseOptionalNumber,
  parseOptionalNonNegativeInt,
};
