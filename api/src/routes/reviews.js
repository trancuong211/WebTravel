const express = require('express');

const { requireAuth, requireRole } = require('../middleware/auth');
const { parseId, parsePagination } = require('../validation');
const { listReviews, createReview } = require('../reviews');

const router = express.Router({ mergeParams: true });

router.get('/', async (req, res) => {
  const placeId = parseId(req.params.id, 'ID địa điểm');
  const pagination = parsePagination(req.query);
  const result = await listReviews(placeId, pagination);
  res.json(result);
});

router.post('/', requireAuth, requireRole('tourist'), async (req, res) => {
  const placeId = parseId(req.params.id, 'ID địa điểm');
  const review = await createReview(placeId, req.user.id, req.body);
  res.status(201).json(review);
});

module.exports = router;
