const path = require('node:path');
const fs = require('node:fs');
const dotenv = require('dotenv');

// Thứ tự ưu tiên: biến môi trường của tiến trình > web/backend/.env > .env ở gốc dự án.
// Khi chạy trong Docker, biến môi trường đã được compose truyền sẵn nên không cần file .env.
const rootEnv = path.resolve(__dirname, '..', '..', '..', '.env');
const apiEnv = path.resolve(__dirname, '..', '.env');

if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv, override: false, quiet: true });
}
if (fs.existsSync(apiEnv)) {
  dotenv.config({ path: apiEnv, override: true, quiet: true });
}
