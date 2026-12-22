require('./load-env');

const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { passwordError } = require('../src/password');

const BCRYPT_ROUNDS = 12;

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const fullName = (process.env.ADMIN_FULL_NAME || 'Quản trị viên').trim() || 'Quản trị viên';
  const databaseUrl = process.env.DATABASE_URL;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('ADMIN_EMAIL không hợp lệ');
  }
  const pwdError = passwordError(password);
  if (pwdError) {
    throw new Error(`ADMIN_PASSWORD không hợp lệ: ${pwdError}`);
  }
  if (!databaseUrl) {
    throw new Error('Thiếu DATABASE_URL. Hãy sao chép .env.example thành .env ở thư mục gốc.');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const pool = new Pool({ connectionString: databaseUrl });

  try {
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, 'admin', TRUE)
       ON CONFLICT (email) DO UPDATE
         SET password_hash = EXCLUDED.password_hash,
             full_name = EXCLUDED.full_name,
             role = 'admin',
             is_active = TRUE
       RETURNING id, email`,
      [email, passwordHash, fullName],
    );
    console.log(`Đã tạo/cập nhật tài khoản admin: ${result.rows[0].email} (id ${result.rows[0].id})`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('seed:admin thất bại:', error.message);
  process.exitCode = 1;
});
