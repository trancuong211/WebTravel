const { createApp } = require('./app');
const { port } = require('./config');
const { closePool } = require('./db');
const { startSentimentJob } = require('./jobs/sentiment');

const app = createApp();
const stopSentimentJob = startSentimentJob();

const server = app.listen(port, () => {
  console.log(`API đang chạy tại cổng ${port}`);
});

async function shutdown(signal) {
  console.log(`Nhận ${signal}, đang tắt API...`);
  stopSentimentJob();
  server.close(async () => {
    try {
      await closePool();
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
