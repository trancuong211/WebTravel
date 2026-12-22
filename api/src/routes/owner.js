const express = require('express');

const { HttpError } = require('../http-error');
const { requireAuth, requireRole } = require('../middleware/auth');
const { parseId, parsePagination } = require('../validation');
const { getPlaceDetail, serializePlaceDetail, listOwnerPlaces } = require('../places');
const { listOwnerBookings, updateOwnerBooking } = require('../bookings');

const router = express.Router();

router.use(requireAuth, requireRole('owner'));

router.get('/places', async (req, res) => {
  const pagination = parsePagination(req.query);
  const result = await listOwnerPlaces(req.user.id, pagination);
  res.json(result);
});

router.get('/places/:id', async (req, res) => {
  const id = parseId(req.params.id, 'ID địa điểm');
  const place = await getPlaceDetail(id);
  if (!place) throw new HttpError(404, 'Không tìm thấy địa điểm');
  if (place.owner_id !== req.user.id) {
    throw new HttpError(403, 'Không có quyền xem địa điểm này');
  }
  res.json(serializePlaceDetail(place));
});

router.get('/bookings', async (req, res) => {
  const pagination = parsePagination(req.query);
  const result = await listOwnerBookings(req.user.id, pagination);
  res.json(result);
});

router.patch('/bookings/:id', async (req, res) => {
  const id = parseId(req.params.id, 'ID đặt chỗ');
  const booking = await updateOwnerBooking(id, req.user.id, req.body);
  res.json(booking);
});

module.exports = router;
