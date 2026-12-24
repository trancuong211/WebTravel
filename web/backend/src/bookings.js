const { getPool } = require('./db');
const { HttpError } = require('./http-error');

const BOOKING_STATUSES = ['pending', 'confirmed', 'rejected', 'cancelled', 'completed'];

const BOOKING_FIELDS = `
  b.id, b.place_id, p.name AS place_name, b.user_id, u.full_name AS user_full_name,
  b.visit_date::text AS visit_date, b.guests, b.note, b.status, b.created_at
`;

const BOOKING_FROM = `
  FROM bookings b
  JOIN places p ON p.id = b.place_id
  JOIN users u ON u.id = b.user_id
`;

function formatDateOnly(value) {
  if (typeof value === 'string') return value.slice(0, 10);
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function serializeBooking(row) {
  return {
    id: row.id,
    place: { id: row.place_id, name: row.place_name },
    user: { id: row.user_id, full_name: row.user_full_name },
    visit_date: formatDateOnly(row.visit_date),
    guests: row.guests,
    note: row.note ?? null,
    status: row.status,
    created_at: new Date(row.created_at).toISOString(),
  };
}

async function getBookingRow(id) {
  const { rows } = await getPool().query(
    `SELECT ${BOOKING_FIELDS} ${BOOKING_FROM} WHERE b.id = $1`,
    [id],
  );
  return rows[0] || null;
}

async function completePastBookings() {
  await getPool().query(
    `UPDATE bookings
     SET status = 'completed'
     WHERE status = 'confirmed'
       AND visit_date < (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`,
  );
}

function parseVisitDate(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new HttpError(400, 'Ngày đến phải có định dạng YYYY-MM-DD');
  }
  const [year, month, day] = raw.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    throw new HttpError(400, 'Ngày đến không hợp lệ');
  }
  return raw;
}

async function createBooking(placeId, userId, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Dữ liệu đặt chỗ không hợp lệ');
  }
  const visitDate = parseVisitDate(body.visit_date);
  const guests = body.guests;
  if (!Number.isInteger(guests) || guests < 1 || guests > 50) {
    throw new HttpError(400, 'Số khách phải là số nguyên từ 1 đến 50');
  }
  let note = null;
  if (body.note !== undefined && body.note !== null) {
    if (typeof body.note !== 'string') {
      throw new HttpError(400, 'Ghi chú phải là chuỗi');
    }
    note = body.note.trim() || null;
    if (note && note.length > 1000) {
      throw new HttpError(400, 'Ghi chú tối đa 1000 ký tự');
    }
  }

  const { rows: placeRows } = await getPool().query(
    'SELECT id, status FROM places WHERE id = $1',
    [placeId],
  );
  const place = placeRows[0];
  if (!place) throw new HttpError(404, 'Không tìm thấy địa điểm');
  if (place.status !== 'approved') {
    throw new HttpError(400, 'Địa điểm chưa được duyệt');
  }

  const { rows: todayRows } = await getPool().query(
    `SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS today`,
  );
  const today = todayRows[0].today;
  if (visitDate < today) {
    throw new HttpError(400, 'Ngày đến không được ở quá khứ');
  }

  const { rows } = await getPool().query(
    `INSERT INTO bookings (place_id, user_id, visit_date, guests, note)
     VALUES ($1, $2, $3::date, $4, $5)
     RETURNING id`,
    [placeId, userId, visitDate, guests, note],
  );
  const row = await getBookingRow(rows[0].id);
  return serializeBooking(row);
}

async function listMyBookings(userId, pagination) {
  await completePastBookings();
  const { page, limit, offset } = pagination;
  const [countResult, listResult] = await Promise.all([
    getPool().query('SELECT COUNT(*)::int AS total FROM bookings WHERE user_id = $1', [userId]),
    getPool().query(
      `SELECT ${BOOKING_FIELDS} ${BOOKING_FROM}
       WHERE b.user_id = $1
       ORDER BY b.created_at DESC, b.id DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset],
    ),
  ]);
  return {
    items: listResult.rows.map(serializeBooking),
    page,
    limit,
    total: countResult.rows[0].total,
  };
}

async function cancelBooking(bookingId, userId) {
  const booking = await getBookingRow(bookingId);
  if (!booking) throw new HttpError(404, 'Không tìm thấy yêu cầu đặt chỗ');
  if (booking.user_id !== userId) {
    throw new HttpError(403, 'Không có quyền hủy yêu cầu này');
  }
  if (booking.status !== 'pending' && booking.status !== 'confirmed') {
    throw new HttpError(400, 'Không thể hủy yêu cầu ở trạng thái hiện tại');
  }
  await getPool().query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [bookingId]);
  const updated = await getBookingRow(bookingId);
  return serializeBooking(updated);
}

async function listOwnerBookings(ownerId, pagination) {
  await completePastBookings();
  const { page, limit, offset } = pagination;
  const [countResult, listResult] = await Promise.all([
    getPool().query(
      `SELECT COUNT(*)::int AS total
       FROM bookings b JOIN places p ON p.id = b.place_id
       WHERE p.owner_id = $1`,
      [ownerId],
    ),
    getPool().query(
      `SELECT ${BOOKING_FIELDS} ${BOOKING_FROM}
       WHERE p.owner_id = $1
       ORDER BY b.created_at DESC, b.id DESC
       LIMIT $2 OFFSET $3`,
      [ownerId, limit, offset],
    ),
  ]);
  return {
    items: listResult.rows.map(serializeBooking),
    page,
    limit,
    total: countResult.rows[0].total,
  };
}

async function updateOwnerBooking(bookingId, ownerId, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Dữ liệu xử lý đặt chỗ không hợp lệ');
  }
  const status = body.status;
  if (status !== 'confirmed' && status !== 'rejected') {
    throw new HttpError(400, 'Trạng thái phải là confirmed hoặc rejected');
  }

  const { rows } = await getPool().query(
    `SELECT b.id, b.status, p.owner_id
     FROM bookings b JOIN places p ON p.id = b.place_id
     WHERE b.id = $1`,
    [bookingId],
  );
  const booking = rows[0];
  if (!booking) throw new HttpError(404, 'Không tìm thấy yêu cầu đặt chỗ');
  if (booking.owner_id !== ownerId) {
    throw new HttpError(403, 'Không có quyền xử lý yêu cầu này');
  }
  if (booking.status !== 'pending') {
    throw new HttpError(400, 'Chỉ xử lý được yêu cầu đang chờ');
  }

  await getPool().query('UPDATE bookings SET status = $2 WHERE id = $1', [bookingId, status]);
  return serializeBooking(await getBookingRow(bookingId));
}

module.exports = {
  BOOKING_STATUSES,
  parseVisitDate,
  serializeBooking,
  completePastBookings,
  createBooking,
  listMyBookings,
  cancelBooking,
  listOwnerBookings,
  updateOwnerBooking,
};
