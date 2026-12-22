const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

// Bộ đếm trong bộ nhớ tiến trình; đủ cho một phiên bản API đơn lẻ.
const entries = new Map();

function prune(now) {
  for (const [key, entry] of entries) {
    if (now - entry.firstAt >= WINDOW_MS) entries.delete(key);
  }
}

function keyFor(ip, email) {
  return `${ip || ''}|${String(email || '').trim().toLowerCase()}`;
}

function isLoginBlocked(key) {
  const now = Date.now();
  prune(now);
  const entry = entries.get(key);
  return Boolean(entry && entry.count >= MAX_FAILURES);
}

function recordLoginFailure(key) {
  const now = Date.now();
  prune(now);
  const entry = entries.get(key);
  if (!entry || now - entry.firstAt >= WINDOW_MS) {
    entries.set(key, { count: 1, firstAt: now });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(key) {
  entries.delete(key);
}

// Dùng cho test để cô lập trạng thái giữa các ca.
function resetLoginRateLimit() {
  entries.clear();
}

module.exports = {
  WINDOW_MS,
  MAX_FAILURES,
  keyFor,
  isLoginBlocked,
  recordLoginFailure,
  clearLoginFailures,
  resetLoginRateLimit,
};
