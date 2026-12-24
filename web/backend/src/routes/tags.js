const express = require('express');

const { getPool } = require('../db');
const { parsePagination } = require('../validation');

const router = express.Router();

router.get('/', async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);

  const [countResult, listResult] = await Promise.all([
    getPool().query('SELECT COUNT(*)::int AS total FROM tags'),
    getPool().query(
      'SELECT id, slug, name FROM tags ORDER BY id ASC LIMIT $1 OFFSET $2',
      [limit, offset],
    ),
  ]);

  res.json({
    items: listResult.rows,
    page,
    limit,
    total: countResult.rows[0].total,
  });
});

module.exports = router;
