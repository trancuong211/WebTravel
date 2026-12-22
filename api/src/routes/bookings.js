const express = require('express');

const { requireAuth, requireRole } = require('../middleware/auth');
const { parseId, parsePagination } = require('../validation');
const { listMyBookings, cancelBooking } = require('../bookings');

const router = express.Router();

router.use(requireAuth, requireRole('tourist'));

router.get('/mine', async (req, res) => {
  const pagination = parsePagination(req.query);
  const result = await listMyBookings(req.user.id, pagination);
  res.json(result);
});

router.post('/:id/cancel', async (req, res) => {
  const id = parseId(req.params.id, 'ID đặt chỗ');
  const booking = await cancelBooking(id, req.user.id);
  res.json(booking);
});

module.exports = router;
