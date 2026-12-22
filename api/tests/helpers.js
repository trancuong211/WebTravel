require('../scripts/load-env');

const bcrypt = require('bcrypt');
const request = require('supertest');
const { Pool } = require('pg');
const { createApp } = require('../src/app');

const hasDatabase = Boolean(process.env.DATABASE_URL);
const TEST_PASSWORD = 'MatKhau123';

let counter = 0;

function uniqueEmail(prefix = 'user') {
  counter += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}.${Date.now()}.${counter}.${random}@test.local`;
}

function createPool() {
  return new Pool({ connectionString: process.env.DATABASE_URL });
}

function getApp() {
  return createApp();
}

function cookieFrom(response) {
  const setCookie = response.headers['set-cookie'];
  if (!setCookie) throw new Error('Phản hồi không có cookie');
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  return raw.split(';')[0];
}

async function insertAdmin(pool, { email, password = 'Admin12345', fullName = 'Quản trị thử' }) {
  const hash = await bcrypt.hash(password, 4);
  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, full_name, role, is_active)
     VALUES ($1, $2, $3, 'admin', TRUE)
     RETURNING id`,
    [email, hash, fullName],
  );
  return { id: rows[0].id, password };
}

async function register(app, { email, password = TEST_PASSWORD, fullName = 'Người dùng thử', role = 'owner' }) {
  return request(app).post('/api/auth/register').send({
    email,
    password,
    full_name: fullName,
    role,
  });
}

async function login(app, email, password = TEST_PASSWORD) {
  return request(app).post('/api/auth/login').send({ email, password });
}

async function createAndLogin(app, pool, role = 'owner') {
  const email = uniqueEmail(role);
  if (role === 'admin') {
    const admin = await insertAdmin(pool, { email });
    const loginRes = await login(app, email, admin.password);
    if (loginRes.status !== 200) throw new Error(`Không đăng nhập được admin: ${JSON.stringify(loginRes.body)}`);
    return { id: admin.id, email, password: admin.password, cookie: cookieFrom(loginRes) };
  }

  const registerRes = await register(app, { email, role });
  if (registerRes.status !== 201) {
    throw new Error(`Không đăng ký được ${role}: ${JSON.stringify(registerRes.body)}`);
  }
  const loginRes = await login(app, email);
  if (loginRes.status !== 200) throw new Error(`Không đăng nhập được ${role}: ${JSON.stringify(loginRes.body)}`);
  return { id: registerRes.body.id, email, password: TEST_PASSWORD, cookie: cookieFrom(loginRes) };
}

async function cleanupUsers(pool, userIds) {
  if (!userIds || userIds.length === 0) return;
  await pool.query(
    `DELETE FROM bookings
     WHERE user_id = ANY($1::int[])
        OR place_id IN (SELECT id FROM places WHERE owner_id = ANY($1::int[]))`,
    [userIds],
  );
  await pool.query(
    `DELETE FROM reviews
     WHERE user_id = ANY($1::int[])
        OR place_id IN (SELECT id FROM places WHERE owner_id = ANY($1::int[]))`,
    [userIds],
  );
  await pool.query('DELETE FROM places WHERE owner_id = ANY($1::int[])', [userIds]);
  await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]);
}

module.exports = {
  hasDatabase,
  TEST_PASSWORD,
  uniqueEmail,
  createPool,
  getApp,
  cookieFrom,
  insertAdmin,
  register,
  login,
  createAndLogin,
  cleanupUsers,
};
