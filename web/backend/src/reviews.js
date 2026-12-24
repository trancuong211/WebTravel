const { getPool } = require('./db');
const { HttpError } = require('./http-error');
const { predictSentiment } = require('./ai-client');

const REVIEW_FIELDS = `
  r.id, r.place_id, r.user_id, u.full_name AS user_full_name,
  r.rating, r.content, r.sentiment, r.sentiment_score, r.is_hidden, r.created_at
`;

function serializeReview(row, { includeHidden = false } = {}) {
  const review = {
    id: row.id,
    place_id: row.place_id,
    user: { id: row.user_id, full_name: row.user_full_name },
    rating: row.rating,
    content: row.content,
    sentiment: row.sentiment ?? null,
    created_at: new Date(row.created_at).toISOString(),
  };
  if (includeHidden) review.is_hidden = row.is_hidden;
  return review;
}

async function getReviewRow(reviewId) {
  const { rows } = await getPool().query(
    `SELECT ${REVIEW_FIELDS}
     FROM reviews r JOIN users u ON u.id = r.user_id
     WHERE r.id = $1`,
    [reviewId],
  );
  return rows[0] || null;
}

async function getPlaceStatus(placeId) {
  const { rows } = await getPool().query('SELECT id, status FROM places WHERE id = $1', [placeId]);
  return rows[0] || null;
}

async function listReviews(placeId, pagination) {
  const place = await getPlaceStatus(placeId);
  if (!place) throw new HttpError(404, 'Không tìm thấy địa điểm');
  if (place.status !== 'approved') {
    throw new HttpError(400, 'Địa điểm chưa được duyệt');
  }

  const { page, limit, offset } = pagination;
  const [countResult, listResult] = await Promise.all([
    getPool().query(
      'SELECT COUNT(*)::int AS total FROM reviews WHERE place_id = $1 AND is_hidden = FALSE',
      [placeId],
    ),
    getPool().query(
      `SELECT ${REVIEW_FIELDS}
       FROM reviews r JOIN users u ON u.id = r.user_id
       WHERE r.place_id = $1 AND r.is_hidden = FALSE
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT $2 OFFSET $3`,
      [placeId, limit, offset],
    ),
  ]);

  return {
    items: listResult.rows.map((row) => serializeReview(row)),
    page,
    limit,
    total: countResult.rows[0].total,
  };
}

async function createReview(placeId, userId, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Dữ liệu đánh giá không hợp lệ');
  }
  const rating = body.rating;
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new HttpError(400, 'Số sao phải là số nguyên từ 1 đến 5');
  }
  if (!content) {
    throw new HttpError(400, 'Nội dung đánh giá không được để trống');
  }
  if (content.length > 5000) {
    throw new HttpError(400, 'Nội dung đánh giá tối đa 5000 ký tự');
  }

  const place = await getPlaceStatus(placeId);
  if (!place) throw new HttpError(404, 'Không tìm thấy địa điểm');
  if (place.status !== 'approved') {
    throw new HttpError(400, 'Địa điểm chưa được duyệt');
  }

  let reviewId;
  try {
    const { rows } = await getPool().query(
      `INSERT INTO reviews (place_id, user_id, rating, content)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [placeId, userId, rating, content],
    );
    reviewId = rows[0].id;
  } catch (error) {
    if (error.code === '23505') {
      throw new HttpError(409, 'Bạn đã đánh giá địa điểm này');
    }
    throw error;
  }

  // Phân tích cảm xúc sau khi đã lưu; AI lỗi thì giữ sentiment NULL để tác vụ nền thử lại.
  const sentiment = await predictSentiment(content);
  if (sentiment) {
    await getPool().query(
      `UPDATE reviews SET sentiment = $2, sentiment_score = $3
       WHERE id = $1 AND sentiment IS NULL`,
      [reviewId, sentiment.label, sentiment.score],
    );
  }

  const row = await getReviewRow(reviewId);
  return serializeReview(row);
}

async function setReviewHidden(reviewId, isHidden) {
  if (typeof isHidden !== 'boolean') {
    throw new HttpError(400, 'is_hidden phải là true hoặc false');
  }
  const { rowCount } = await getPool().query(
    'UPDATE reviews SET is_hidden = $2 WHERE id = $1',
    [reviewId, isHidden],
  );
  if (rowCount === 0) throw new HttpError(404, 'Không tìm thấy đánh giá');
  const row = await getReviewRow(reviewId);
  return serializeReview(row, { includeHidden: true });
}

module.exports = {
  REVIEW_FIELDS,
  serializeReview,
  getReviewRow,
  listReviews,
  createReview,
  setReviewHidden,
};
