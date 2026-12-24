const { getPool } = require('../db');
const { predictSentiment } = require('../ai-client');

const DEFAULT_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_BATCH_SIZE = 50;

async function processPendingSentiments({ limit = DEFAULT_BATCH_SIZE } = {}) {
  const { rows } = await getPool().query(
    `SELECT id, content
     FROM reviews
     WHERE sentiment IS NULL
     ORDER BY id ASC
     LIMIT $1`,
    [limit],
  );
  let updated = 0;
  for (const review of rows) {
    const result = await predictSentiment(review.content);
    if (!result) continue;
    const update = await getPool().query(
      `UPDATE reviews
       SET sentiment = $2, sentiment_score = $3
       WHERE id = $1 AND sentiment IS NULL`,
      [review.id, result.label, result.score],
    );
    updated += update.rowCount;
  }
  return { candidates: rows.length, updated };
}

function startSentimentJob({ intervalMs = DEFAULT_INTERVAL_MS, limit = DEFAULT_BATCH_SIZE } = {}) {
  const run = () => {
    processPendingSentiments({ limit }).catch((error) => {
      console.error('Tác vụ nền cảm xúc lỗi:', error.message);
    });
  };
  run();
  const timer = setInterval(run, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  return () => clearInterval(timer);
}

module.exports = {
  DEFAULT_INTERVAL_MS,
  DEFAULT_BATCH_SIZE,
  processPendingSentiments,
  startSentimentJob,
};
