const express = require('express');

const { searchPlaces } = require('../ranking');

const router = express.Router();

router.get('/', async (req, res) => {
  const result = await searchPlaces(req.query.q, req.query);
  res.json(result);
});

module.exports = router;
