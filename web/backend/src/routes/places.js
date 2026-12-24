const express = require('express');

const { HttpError } = require('../http-error');
const { requireAuth, requireRole } = require('../middleware/auth');
const { parseId, parsePagination } = require('../validation');
const { serializePlaceDetail, parseFilters, getApprovedPlaceDetail, createPlace, updatePlace, submitPlace, suggestTags, listApprovedPlaces } = require('../places');
const { similarPlaces } = require('../ranking');
const { createBooking } = require('../bookings');

const router = express.Router();

router.get('/', async (req, res) => {
  const filters = parseFilters(req.query);
  const pagination = parsePagination(req.query);
  const result = await listApprovedPlaces(filters, pagination);
  res.json(result);
});

router.post('/', requireAuth, requireRole('owner'), async (req, res) => {
  const place = await createPlace(req.user.id, req.body);
  res.status(201).json(serializePlaceDetail(place));
});

router.post('/suggest-tags', requireAuth, requireRole('owner'), async (req, res) => {
  const body = req.body || {};
  const placeId = body.place_id;
  if (!Number.isInteger(placeId) || placeId <= 0) {
    throw new HttpError(400, 'place_id phải là số nguyên dương');
  }
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (!description) {
    throw new HttpError(400, 'Mô tả không được để trống');
  }
  const result = await suggestTags(placeId, req.user.id, description);
  res.json(result);
});

router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id, 'ID địa điểm');
  const place = await getApprovedPlaceDetail(id);
  if (!place) throw new HttpError(404, 'Không tìm thấy địa điểm');
  res.json(serializePlaceDetail(place, { includeStatus: false }));
});

router.put('/:id', requireAuth, requireRole('owner'), async (req, res) => {
  const id = parseId(req.params.id, 'ID địa điểm');
  const place = await updatePlace(id, req.user.id, req.body);
  res.json(serializePlaceDetail(place));
});

router.post('/:id/submit', requireAuth, requireRole('owner'), async (req, res) => {
  const id = parseId(req.params.id, 'ID địa điểm');
  const place = await submitPlace(id, req.user.id);
  res.json(serializePlaceDetail(place));
});

router.get('/:id/similar', async (req, res) => {
  const id = parseId(req.params.id, 'ID địa điểm');
  const result = await similarPlaces(id, req.query);
  res.json(result);
});

router.post('/:id/bookings', requireAuth, requireRole('tourist'), async (req, res) => {
  const id = parseId(req.params.id, 'ID địa điểm');
  const booking = await createBooking(id, req.user.id, req.body);
  res.status(201).json(booking);
});

module.exports = router;
