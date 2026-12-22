const express = require('express');

const { getPool } = require('../db');
const { HttpError } = require('../http-error');
const { requireAuth, requireRole } = require('../middleware/auth');
const { parseId, parsePagination } = require('../validation');
const {
  PLACE_STATUSES,
  getPlaceDetail,
  serializePlaceDetail,
  listAdminPlaces,
  reviewPlace,
} = require('../places');
const { BOOKING_STATUSES } = require('../bookings');
const { setReviewHidden } = require('../reviews');

const router = express.Router();
const USER_ROLES = ['tourist', 'owner', 'admin'];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

router.use(requireAuth, requireRole('admin'));

function toUser(row) {
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    is_active: row.is_active,
  };
}

router.get('/places', async (req, res) => {
  const status = req.query.status === undefined || req.query.status === ''
    ? 'pending'
    : req.query.status;
  if (typeof status !== 'string' || !PLACE_STATUSES.includes(status)) {
    throw new HttpError(400, 'status không hợp lệ');
  }
  const pagination = parsePagination(req.query);
  const result = await listAdminPlaces(status, pagination);
  res.json(result);
});

router.get('/places/:id', async (req, res) => {
  const id = parseId(req.params.id, 'ID địa điểm');
  const place = await getPlaceDetail(id);
  if (!place) throw new HttpError(404, 'Không tìm thấy địa điểm');
  res.json(serializePlaceDetail(place));
});

router.patch('/places/:id', async (req, res) => {
  const id = parseId(req.params.id, 'ID địa điểm');
  const body = req.body || {};
  if (body.status !== 'approved' && body.status !== 'rejected') {
    throw new HttpError(400, 'Trạng thái phải là approved hoặc rejected');
  }
  let reason = null;
  if (body.status === 'rejected') {
    if (typeof body.reason !== 'string' || !body.reason.trim()) {
      throw new HttpError(400, 'Cần nêu lý do từ chối');
    }
    reason = body.reason.trim();
  }
  const place = await reviewPlace(id, body.status, reason);
  res.json(serializePlaceDetail(place));
});

router.get('/users', async (req, res) => {
  const role = req.query.role;
  if (role !== undefined && role !== '' && (typeof role !== 'string' || !USER_ROLES.includes(role))) {
    throw new HttpError(400, 'role không hợp lệ');
  }
  const pagination = parsePagination(req.query);
  const { page, limit, offset } = pagination;
  const filterRole = typeof role === 'string' && role !== '' ? role : null;

  const where = filterRole ? 'WHERE role = $1' : '';
  const baseParams = filterRole ? [filterRole] : [];
  const [countResult, listResult] = await Promise.all([
    getPool().query(`SELECT COUNT(*)::int AS total FROM users ${where}`, baseParams),
    getPool().query(
      `SELECT id, email, full_name, role, is_active
       FROM users ${where}
       ORDER BY id ASC
       LIMIT $${baseParams.length + 1} OFFSET $${baseParams.length + 2}`,
      [...baseParams, limit, offset],
    ),
  ]);
  res.json({
    items: listResult.rows.map(toUser),
    page,
    limit,
    total: countResult.rows[0].total,
  });
});

router.patch('/users/:id', async (req, res) => {
  const id = parseId(req.params.id, 'ID người dùng');
  const body = req.body || {};
  if (typeof body.is_active !== 'boolean') {
    throw new HttpError(400, 'is_active phải là true hoặc false');
  }
  const { rows } = await getPool().query(
    `UPDATE users SET is_active = $2 WHERE id = $1
     RETURNING id, email, full_name, role, is_active`,
    [id, body.is_active],
  );
  if (!rows[0]) throw new HttpError(404, 'Không tìm thấy người dùng');
  res.json(toUser(rows[0]));
});

router.post('/tags', async (req, res) => {
  const body = req.body || {};
  const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!SLUG_RE.test(slug)) {
    throw new HttpError(400, 'Slug chỉ gồm chữ thường, số và dấu gạch nối');
  }
  if (!name) {
    throw new HttpError(400, 'Tên thẻ không được để trống');
  }
  try {
    const { rows } = await getPool().query(
      'INSERT INTO tags (slug, name) VALUES ($1, $2) RETURNING id, slug, name',
      [slug, name],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    if (error.code === '23505') {
      throw new HttpError(409, 'Slug thẻ đã tồn tại');
    }
    throw error;
  }
});

router.delete('/tags/:id', async (req, res) => {
  const id = parseId(req.params.id, 'ID thẻ');
  const { rowCount } = await getPool().query('DELETE FROM tags WHERE id = $1', [id]);
  if (rowCount === 0) throw new HttpError(404, 'Không tìm thấy thẻ');
  res.json({ message: 'Đã xóa thẻ' });
});

router.patch('/reviews/:id', async (req, res) => {
  const id = parseId(req.params.id, 'ID đánh giá');
  const body = req.body || {};
  if (typeof body.is_hidden !== 'boolean') {
    throw new HttpError(400, 'is_hidden phải là true hoặc false');
  }
  const review = await setReviewHidden(id, body.is_hidden);
  res.json(review);
});

router.get('/stats', async (req, res) => {
  const [usersResult, placesResult, bookingsResult, reviewsResult] = await Promise.all([
    getPool().query('SELECT role, COUNT(*)::int AS count FROM users GROUP BY role'),
    getPool().query('SELECT status, COUNT(*)::int AS count FROM places GROUP BY status'),
    getPool().query('SELECT status, COUNT(*)::int AS count FROM bookings GROUP BY status'),
    getPool().query(
      `SELECT COALESCE(sentiment, 'unknown') AS sentiment, COUNT(*)::int AS count
       FROM reviews GROUP BY COALESCE(sentiment, 'unknown')`,
    ),
  ]);

  const usersByRole = Object.fromEntries(USER_ROLES.map((role) => [role, 0]));
  for (const row of usersResult.rows) usersByRole[row.role] = row.count;

  const placesByStatus = Object.fromEntries(PLACE_STATUSES.map((status) => [status, 0]));
  for (const row of placesResult.rows) placesByStatus[row.status] = row.count;

  const bookingsByStatus = Object.fromEntries(BOOKING_STATUSES.map((status) => [status, 0]));
  for (const row of bookingsResult.rows) bookingsByStatus[row.status] = row.count;

  const reviewsBySentiment = { positive: 0, neutral: 0, negative: 0, unknown: 0 };
  for (const row of reviewsResult.rows) reviewsBySentiment[row.sentiment] = row.count;

  res.json({
    users_by_role: usersByRole,
    places_by_status: placesByStatus,
    bookings_by_status: bookingsByStatus,
    reviews_by_sentiment: reviewsBySentiment,
  });
});

module.exports = router;
