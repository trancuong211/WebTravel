const path = require('node:path');

// Nạp .env ở gốc dự án (nếu có) khi chạy ngoài Docker.
require('../scripts/load-env');

const port = Number.parseInt(process.env.PORT || '3000', 10);

module.exports = {
  port: Number.isFinite(port) ? port : 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
};
