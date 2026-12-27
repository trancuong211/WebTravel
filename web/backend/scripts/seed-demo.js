#!/usr/bin/env node
require('./load-env');

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');

const { getPool, closePool } = require('../src/db');
const { passwordError } = require('../src/password');
const { embedText } = require('../src/ai-client');

const DEMO_PATH = path.join(__dirname, '..', 'data', 'demo.json');
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'DemoMatKhau123';
const EMBED_DEMO = process.env.SEED_EMBEDDINGS !== '0';

function loadDemo() {
  const raw = fs.readFileSync(DEMO_PATH, 'utf8');
  const data = JSON.parse(raw);
  if (!Array.isArray(data.places) || !Array.isArray(data.reviews) || !Array.isArray(data.users)) {
    throw new Error('Dữ liệu demo không đúng cấu trúc');
  }
  return data;
}

function needsDemoPriceUpdate(existing, demoPlace) {
  if (!existing || !demoPlace) return false;
  if (existing.price_min !== null || existing.price_max !== null) return false;
  const hasDemoMin = demoPlace.price_min !== null && demoPlace.price_min !== undefined;
  const hasDemoMax = demoPlace.price_max !== null && demoPlace.price_max !== undefined;
  return hasDemoMin && hasDemoMax;
}

async function ensureUsers(client, users) {
  const ids = new Map();
  for (const user of users) {
    const existing = await client.query('SELECT id FROM users WHERE email = $1', [user.email]);
    if (existing.rows[0]) {
      ids.set(user.email, existing.rows[0].id);
      await client.query(
        'UPDATE users SET full_name = $2, role = $3, is_active = TRUE WHERE id = $1',
        [existing.rows[0].id, user.fullName, user.role],
      );
      continue;
    }
    const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const inserted = await client.query(
      `INSERT INTO users (email, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id`,
      [user.email, hash, user.fullName, user.role],
    );
    ids.set(user.email, inserted.rows[0].id);
  }
  return ids;
}

async function main() {
  const demo = loadDemo();
  const passwordIssue = passwordError(DEMO_PASSWORD);
  if (passwordIssue) throw new Error(`DEMO_PASSWORD không hợp lệ: ${passwordIssue}`);

  const pool = getPool();
  const client = await pool.connect();
  let createdPlaces = 0;
  let updatedPrices = 0;
  let createdReviews = 0;
  const placeIdByDemoId = new Map();
  let tagRows;
  let ownerId;
  let touristIds;
  try {
    await client.query('BEGIN');
    const userIds = await ensureUsers(client, demo.users);
    ownerId = userIds.get(demo.users.find((user) => user.role === 'owner').email);
    touristIds = demo.users
      .filter((user) => user.role === 'tourist')
      .map((user) => userIds.get(user.email));
    if (!ownerId || touristIds.length === 0) {
      throw new Error('Dữ liệu demo thiếu owner hoặc tourist');
    }

    const tags = await client.query('SELECT id, slug, name FROM tags');
    const tagBySlug = new Map(tags.rows.map((tag) => [tag.slug, tag]));
    tagRows = tags.rows;

    for (const place of demo.places) {
      const existing = await client.query(
        'SELECT id, price_min, price_max FROM places WHERE source = $1',
        [place.source],
      );
      if (existing.rows[0]) {
        const existingPlace = existing.rows[0];
        placeIdByDemoId.set(place.id, existingPlace.id);
        if (needsDemoPriceUpdate(existingPlace, place)) {
          await client.query(
            'UPDATE places SET price_min = $2, price_max = $3 WHERE id = $1',
            [existingPlace.id, place.price_min, place.price_max],
          );
          updatedPrices += 1;
        }
        continue;
      }

      for (const slug of place.tags) {
        if (!tagBySlug.has(slug)) throw new Error(`Thẻ "${slug}" không tồn tại trong bảng tags`);
      }

      const inserted = await client.query(
        `INSERT INTO places
           (owner_id, name, description, address, latitude, longitude,
            price_min, price_max, status, reject_reason, source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id`,
        [
          ownerId, place.name, place.description, place.address,
          place.lat, place.lng, place.price_min ?? null, place.price_max ?? null,
          place.status, place.rejectReason, place.source,
        ],
      );
      const placeId = inserted.rows[0].id;
      placeIdByDemoId.set(place.id, placeId);
      createdPlaces += 1;

      for (const url of place.images) {
        await client.query('INSERT INTO place_images (place_id, url) VALUES ($1, $2)', [placeId, url]);
      }
      for (const slug of place.tags) {
        await client.query(
          'INSERT INTO place_tags (place_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [placeId, tagBySlug.get(slug).id],
        );
      }
    }

    for (const review of demo.reviews) {
      const placeId = placeIdByDemoId.get(review.placeId);
      if (!placeId) continue;
      const userId = touristIds[review.userIndex % touristIds.length];
      const inserted = await client.query(
        `INSERT INTO reviews (place_id, user_id, rating, content)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (place_id, user_id) DO NOTHING
         RETURNING id`,
        [placeId, userId, review.rating, review.text],
      );
      if (inserted.rows[0]) createdReviews += 1;
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  let embedded = 0;
  let embedSkipped = 0;
  if (EMBED_DEMO) {
    const sources = demo.places.map((place) => place.source);
    const { rows } = await pool.query(
      `SELECT p.id, p.name, p.description,
              COALESCE((
                SELECT string_agg(t.name, ', ' ORDER BY t.id)
                FROM place_tags pt JOIN tags t ON t.id = pt.tag_id
                WHERE pt.place_id = p.id
              ), '') AS tag_names
       FROM places p
       WHERE p.source = ANY($1::text[]) AND p.embedding IS NULL`,
      [sources],
    );
    for (const place of rows) {
      const text = [place.name, place.description, place.tag_names].filter(Boolean).join('. ');
      const vector = await embedText(text, 'passage');
      if (!vector) {
        embedSkipped += 1;
        continue;
      }
      await pool.query('UPDATE places SET embedding = $2::vector WHERE id = $1', [
        place.id,
        `[${vector.join(',')}]`,
      ]);
      embedded += 1;
    }
  }

  console.log(
    `seed:demo hoàn tất: ${createdPlaces} địa điểm mới, ${updatedPrices} địa điểm cập nhật giá, `
    + `${createdReviews} đánh giá mới, `
    + `${embedded} embedding mới${embedSkipped ? `, ${embedSkipped} bỏ qua vì AI không sẵn sàng` : ''}.`,
  );
  console.log(`Tài khoản demo: ${demo.users.map((user) => user.email).join(', ')} (mật khẩu: DEMO_PASSWORD).`);
  await closePool();
}

if (require.main === module) {
  main().catch(async (error) => {
    console.error('seed:demo lỗi:', error.message);
    try { await closePool(); } catch { /* ignore */ }
    process.exit(1);
  });
}

module.exports = { needsDemoPriceUpdate };
