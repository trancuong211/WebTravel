const { getPool } = require('./db');
const { HttpError } = require('./http-error');
const { parseOptionalNumber, parseOptionalNonNegativeInt, MAX_PRICE } = require('./validation');
const { embedText, predictTags } = require('./ai-client');

const PLACE_STATUSES = ['draft', 'pending', 'approved', 'rejected'];
const MAX_IMAGE_URLS = 10;
const MAX_IMAGE_URL_LENGTH = 500;

const TAG_JSON = `COALESCE((
  SELECT json_agg(json_build_object('slug', t.slug, 'name', t.name) ORDER BY t.id)
  FROM place_tags pt JOIN tags t ON t.id = pt.tag_id
  WHERE pt.place_id = p.id
), '[]'::json)`;

const AVG_RATING = `(
  SELECT ROUND(AVG(r.rating)::numeric, 2)::float
  FROM reviews r
  WHERE r.place_id = p.id AND r.is_hidden = FALSE
)`;

const REVIEW_COUNT = `(
  SELECT COUNT(*)::int
  FROM reviews r
  WHERE r.place_id = p.id AND r.is_hidden = FALSE
)`;

const THUMBNAIL = `(
  SELECT pi.url FROM place_images pi
  WHERE pi.place_id = p.id
  ORDER BY pi.id ASC
  LIMIT 1
)`;

const SUMMARY_FIELDS = `
  p.id, p.name, p.address, p.latitude, p.longitude,
  p.price_min, p.price_max,
  ${THUMBNAIL} AS thumbnail,
  ${TAG_JSON} AS tags,
  ${AVG_RATING} AS avg_rating,
  ${REVIEW_COUNT} AS review_count
`;

const DETAIL_FIELDS = `
  ${SUMMARY_FIELDS},
  p.owner_id, p.description, p.status, p.reject_reason,
  COALESCE((
    SELECT json_agg(pi.url ORDER BY pi.id)
    FROM place_images pi
    WHERE pi.place_id = p.id
  ), '[]'::json) AS images
`;

const SENTIMENT_SQL = `(
  SELECT (
    (COALESCE(SUM(CASE r.sentiment
      WHEN 'positive' THEN 1.0
      WHEN 'neutral' THEN 0.5
      ELSE 0.0 END), 0.0) + 5.0) / (COUNT(r.id) + 10.0)
  )
  FROM reviews r
  WHERE r.place_id = p.id AND r.is_hidden = FALSE AND r.sentiment IS NOT NULL
)`;

function serializePlaceSummary(row) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    latitude: row.latitude,
    longitude: row.longitude,
    thumbnail: row.thumbnail ?? null,
    tags: row.tags ?? [],
    price_min: row.price_min ?? null,
    price_max: row.price_max ?? null,
    avg_rating: row.avg_rating ?? null,
    review_count: row.review_count ?? 0,
    distance_km: row.distance_km ?? null,
  };
}

function serializePlaceDetail(row, { includeStatus = true } = {}) {
  const place = {
    ...serializePlaceSummary(row),
    description: row.description,
    images: row.images ?? [],
  };
  if (includeStatus) {
    place.status = row.status;
    place.reject_reason = row.reject_reason ?? null;
  }
  return place;
}

async function getPlaceDetail(id) {
  const { rows } = await getPool().query(
    `SELECT ${DETAIL_FIELDS}, NULL::float8 AS distance_km FROM places p WHERE p.id = $1`,
    [id],
  );
  return rows[0] || null;
}

async function getApprovedPlaceDetail(id) {
  const { rows } = await getPool().query(
    `SELECT ${DETAIL_FIELDS}, NULL::float8 AS distance_km
     FROM places p
     WHERE p.id = $1 AND p.status = 'approved'`,
    [id],
  );
  return rows[0] || null;
}

function parsePlaceBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Dữ liệu địa điểm không hợp lệ');
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  const { latitude, longitude } = body;

  if (!name) throw new HttpError(400, 'Tên địa điểm không được để trống');
  if (!description) throw new HttpError(400, 'Mô tả không được để trống');
  if (!address) throw new HttpError(400, 'Địa chỉ không được để trống');
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new HttpError(400, 'Vĩ độ phải là số từ -90 đến 90');
  }
  if (typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new HttpError(400, 'Kinh độ phải là số từ -180 đến 180');
  }

  const hasPriceMin = Object.prototype.hasOwnProperty.call(body, 'price_min');
  const hasPriceMax = Object.prototype.hasOwnProperty.call(body, 'price_max');
  let hasPrice = false;
  let priceMin = null;
  let priceMax = null;
  if (hasPriceMin || hasPriceMax) {
    if (!hasPriceMin || !hasPriceMax) {
      throw new HttpError(400, 'Cần cung cấp cả hai giá tối thiểu và giá tối đa');
    }
    hasPrice = true;
    if (body.price_min !== null || body.price_max !== null) {
      if (body.price_min === null || body.price_max === null) {
        throw new HttpError(400, 'Cần cung cấp cả hai giá tối thiểu và giá tối đa');
      }
      if (!Number.isSafeInteger(body.price_min) || body.price_min < 0 || body.price_min > MAX_PRICE) {
        throw new HttpError(400, 'Giá tối thiểu phải là số nguyên không âm');
      }
      if (!Number.isSafeInteger(body.price_max) || body.price_max < 0 || body.price_max > MAX_PRICE) {
        throw new HttpError(400, 'Giá tối đa phải là số nguyên không âm');
      }
      if (body.price_min > body.price_max) {
        throw new HttpError(400, 'Giá tối thiểu không được lớn hơn giá tối đa');
      }
      priceMin = body.price_min;
      priceMax = body.price_max;
    }
  }

  const result = {
    name,
    description,
    address,
    latitude,
    longitude,
    priceMin,
    priceMax,
    hasPrice,
  };

  if (Object.prototype.hasOwnProperty.call(body, 'tag_ids')) {
    if (!Array.isArray(body.tag_ids)) {
      throw new HttpError(400, 'tag_ids phải là mảng số nguyên');
    }
    const unique = [];
    for (const raw of body.tag_ids) {
      if (!Number.isInteger(raw) || raw <= 0) {
        throw new HttpError(400, 'tag_ids phải là mảng số nguyên dương');
      }
      if (!unique.includes(raw)) unique.push(raw);
    }
    result.tagIds = unique;
  } else {
    result.tagIds = [];
  }

  if (Object.prototype.hasOwnProperty.call(body, 'image_urls')) {
    if (!Array.isArray(body.image_urls)) {
      throw new HttpError(400, 'image_urls phải là mảng URL');
    }
    if (body.image_urls.length > MAX_IMAGE_URLS) {
      throw new HttpError(400, `Chỉ được gửi tối đa ${MAX_IMAGE_URLS} ảnh`);
    }
    const urls = [];
    for (const raw of body.image_urls) {
      if (typeof raw !== 'string') {
        throw new HttpError(400, 'URL ảnh không hợp lệ');
      }
      const url = raw.trim();
      if (!url || url.length > MAX_IMAGE_URL_LENGTH) {
        throw new HttpError(400, `Mỗi URL ảnh phải có từ 1 đến ${MAX_IMAGE_URL_LENGTH} ký tự`);
      }
      let parsed;
      try {
        parsed = new URL(url);
      } catch {
        throw new HttpError(400, 'URL ảnh không hợp lệ');
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new HttpError(400, 'URL ảnh chỉ chấp nhận http hoặc https');
      }
      urls.push(url);
    }
    result.imageUrls = urls;
  } else {
    result.imageUrls = [];
  }

  return result;
}

async function updateAcceptedSuggestions(client, placeId) {
  await client.query(
    `UPDATE tag_suggestions ts
     SET accepted = EXISTS (
       SELECT 1 FROM place_tags pt
       WHERE pt.place_id = ts.place_id AND pt.tag_id = ts.tag_id
     )
     WHERE ts.place_id = $1`,
    [placeId],
  );
}

async function refreshEmbedding(placeId) {
  const { rows } = await getPool().query(
    `SELECT p.name, p.description,
            COALESCE((
              SELECT string_agg(t.name, ', ' ORDER BY t.id)
              FROM place_tags pt JOIN tags t ON t.id = pt.tag_id
              WHERE pt.place_id = p.id
            ), '') AS tag_names
     FROM places p WHERE p.id = $1`,
    [placeId],
  );
  const place = rows[0];
  if (!place) return null;
  const text = [place.name, place.description, place.tag_names].filter(Boolean).join('. ');
  const vector = await embedText(text, 'passage');
  if (!vector) {
    await getPool().query('UPDATE places SET embedding = NULL WHERE id = $1', [placeId]);
    return null;
  }
  const literal = `[${vector.join(',')}]`;
  await getPool().query('UPDATE places SET embedding = $2::vector WHERE id = $1', [placeId, literal]);
  return vector;
}

async function ensureTagsExist(client, tagIds) {
  if (tagIds.length === 0) return;
  const { rows } = await client.query('SELECT id FROM tags WHERE id = ANY($1::int[])', [tagIds]);
  if (rows.length !== tagIds.length) {
    throw new HttpError(400, 'Có thẻ không tồn tại');
  }
}

async function insertImages(client, placeId, urls) {
  for (const url of urls) {
    await client.query('INSERT INTO place_images (place_id, url) VALUES ($1, $2)', [placeId, url]);
  }
}

async function insertTags(client, placeId, tagIds) {
  if (tagIds.length === 0) return;
  await client.query(
    'INSERT INTO place_tags (place_id, tag_id) SELECT $1, unnest($2::int[])',
    [placeId, tagIds],
  );
}

async function createPlace(ownerId, body) {
  const input = parsePlaceBody(body);
  const hasTagIds = Object.prototype.hasOwnProperty.call(body, 'tag_ids');
  const hasImageUrls = Object.prototype.hasOwnProperty.call(body, 'image_urls');

  const client = await getPool().connect();
  let placeId;
  try {
    await client.query('BEGIN');
    if (hasTagIds) await ensureTagsExist(client, input.tagIds);

    const { rows } = await client.query(
      `INSERT INTO places
         (owner_id, name, description, address, latitude, longitude, price_min, price_max)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        ownerId, input.name, input.description, input.address,
        input.latitude, input.longitude, input.priceMin, input.priceMax,
      ],
    );
    placeId = rows[0].id;

    if (hasTagIds) await insertTags(client, placeId, input.tagIds);
    if (hasImageUrls) await insertImages(client, placeId, input.imageUrls);

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  await refreshEmbedding(placeId);
  return getPlaceDetail(placeId);
}

async function updatePlace(placeId, ownerId, body) {
  const input = parsePlaceBody(body);
  const hasTagIds = Object.prototype.hasOwnProperty.call(body, 'tag_ids');
  const hasImageUrls = Object.prototype.hasOwnProperty.call(body, 'image_urls');

  const client = await getPool().connect();
  let contentChanged = false;
  try {
    await client.query('BEGIN');
    const existingResult = await client.query('SELECT * FROM places WHERE id = $1 FOR UPDATE', [placeId]);
    const existing = existingResult.rows[0];
    if (!existing) throw new HttpError(404, 'Không tìm thấy địa điểm');
    if (existing.owner_id !== ownerId) {
      throw new HttpError(403, 'Không có quyền sửa địa điểm này');
    }
    if (hasTagIds) await ensureTagsExist(client, input.tagIds);

    let existingTagIds = [];
    if (hasTagIds) {
      const tagResult = await client.query('SELECT tag_id FROM place_tags WHERE place_id = $1 ORDER BY tag_id', [placeId]);
      existingTagIds = tagResult.rows.map((row) => row.tag_id);
      const nextSorted = [...input.tagIds].sort((a, b) => a - b);
      contentChanged = nextSorted.length !== existingTagIds.length
        || nextSorted.some((value, index) => value !== existingTagIds[index]);
    }
    if (input.name !== existing.name || input.description !== existing.description) {
      contentChanged = true;
    }

    let nextStatus = existing.status;
    let nextRejectReason = existing.reject_reason;
    if (existing.status === 'approved' && input.description !== existing.description) {
      nextStatus = 'pending';
      nextRejectReason = null;
    }
    const nextPriceMin = input.hasPrice ? input.priceMin : existing.price_min;
    const nextPriceMax = input.hasPrice ? input.priceMax : existing.price_max;

    await client.query(
      `UPDATE places
       SET name = $1, description = $2, address = $3,
           latitude = $4, longitude = $5, status = $6, reject_reason = $7,
           price_min = $8, price_max = $9
       WHERE id = $10`,
      [
        input.name, input.description, input.address,
        input.latitude, input.longitude, nextStatus, nextRejectReason,
        nextPriceMin, nextPriceMax, placeId,
      ],
    );

    if (hasTagIds) {
      await client.query('DELETE FROM place_tags WHERE place_id = $1', [placeId]);
      await insertTags(client, placeId, input.tagIds);
    }
    await updateAcceptedSuggestions(client, placeId);
    if (hasImageUrls) {
      await client.query('DELETE FROM place_images WHERE place_id = $1', [placeId]);
      await insertImages(client, placeId, input.imageUrls);
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  if (contentChanged) await refreshEmbedding(placeId);
  return getPlaceDetail(placeId);
}

async function submitPlace(placeId, ownerId) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT id, owner_id, status FROM places WHERE id = $1 FOR UPDATE', [placeId]);
    const place = rows[0];
    if (!place) throw new HttpError(404, 'Không tìm thấy địa điểm');
    if (place.owner_id !== ownerId) {
      throw new HttpError(403, 'Không có quyền gửi duyệt địa điểm này');
    }
    if (place.status !== 'draft' && place.status !== 'rejected') {
      throw new HttpError(400, 'Chỉ gửi duyệt được địa điểm nháp hoặc bị từ chối');
    }

    await client.query(
      `UPDATE places SET status = 'pending', reject_reason = NULL WHERE id = $1`,
      [placeId],
    );
    await updateAcceptedSuggestions(client, placeId);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return getPlaceDetail(placeId);
}

async function suggestTags(placeId, ownerId, description) {
  const { rows: placeRows } = await getPool().query(
    'SELECT id, owner_id FROM places WHERE id = $1',
    [placeId],
  );
  const place = placeRows[0];
  if (!place) throw new HttpError(404, 'Không tìm thấy địa điểm');
  if (place.owner_id !== ownerId) {
    throw new HttpError(403, 'Không có quyền gợi ý thẻ cho địa điểm này');
  }

  const predicted = await predictTags(description);
  if (!predicted) {
    return {
      tags: [],
      fallback: true,
      message: 'Dịch vụ AI tạm thời không sẵn sàng, vui lòng chọn thẻ thủ công',
    };
  }

  const { rows: tagRows } = await getPool().query(
    'SELECT id, slug, name FROM tags WHERE slug = ANY($1::text[])',
    [predicted.map((item) => item.slug)],
  );
  const bySlug = new Map(tagRows.map((row) => [row.slug, row]));
  const bestBySlug = new Map();
  for (const item of predicted) {
    const tag = bySlug.get(item.slug);
    if (!tag) continue;
    const score = Math.max(0, Math.min(1, item.score));
    const existing = bestBySlug.get(tag.id);
    if (!existing || score > existing.score) {
      bestBySlug.set(tag.id, { id: tag.id, slug: tag.slug, name: tag.name, score });
    }
  }
  const tags = [...bestBySlug.values()].sort((a, b) => b.score - a.score || a.id - b.id);

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM tag_suggestions WHERE place_id = $1', [placeId]);
    for (const tag of tags) {
      await client.query(
        `INSERT INTO tag_suggestions (place_id, tag_id, score, accepted)
         VALUES ($1, $2, $3, NULL)`,
        [placeId, tag.id, tag.score],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  return { tags, fallback: false };
}

async function reviewPlace(placeId, status, reason) {
  const { rows } = await getPool().query('SELECT id, status FROM places WHERE id = $1', [placeId]);
  const place = rows[0];
  if (!place) throw new HttpError(404, 'Không tìm thấy địa điểm');
  if (place.status !== 'pending') {
    throw new HttpError(409, 'Chỉ duyệt hoặc từ chối địa điểm đang chờ duyệt');
  }

  const rejectReason = status === 'rejected' ? reason : null;
  await getPool().query(
    'UPDATE places SET status = $2, reject_reason = $3 WHERE id = $1',
    [placeId, status, rejectReason],
  );
  return getPlaceDetail(placeId);
}

function parseFilters(query) {
  if (query.q !== undefined && typeof query.q !== 'string') {
    throw new HttpError(400, 'q không hợp lệ');
  }
  const q = typeof query.q === 'string' ? query.q.trim() : '';

  let tagSlugs = [];
  if (query.tag !== undefined) {
    if (typeof query.tag !== 'string') throw new HttpError(400, 'tag không hợp lệ');
    tagSlugs = [...new Set(
      query.tag.split(',').map((slug) => slug.trim()).filter(Boolean),
    )];
  }

  const lat = parseOptionalNumber(query.lat, 'lat');
  const lng = parseOptionalNumber(query.lng, 'lng');
  if ((lat === null) !== (lng === null)) {
    throw new HttpError(400, 'Cần cung cấp cả lat và lng');
  }
  if (lat !== null && (lat < -90 || lat > 90)) {
    throw new HttpError(400, 'lat phải từ -90 đến 90');
  }
  if (lng !== null && (lng < -180 || lng > 180)) {
    throw new HttpError(400, 'lng phải từ -180 đến 180');
  }

  const radiusKm = parseOptionalNumber(query.radius_km, 'radius_km');
  if (radiusKm !== null) {
    if (lat === null) throw new HttpError(400, 'Cần lat và lng khi dùng radius_km');
    if (radiusKm <= 0) throw new HttpError(400, 'radius_km phải lớn hơn 0');
  }

  const priceMin = parseOptionalNonNegativeInt(query.price_min, 'price_min');
  const priceMax = parseOptionalNonNegativeInt(query.price_max, 'price_max');
  if (priceMin !== null && priceMax !== null && priceMin > priceMax) {
    throw new HttpError(400, 'price_min không được lớn hơn price_max');
  }

  let sort = null;
  if (query.sort !== undefined) {
    if (typeof query.sort !== 'string') {
      throw new HttpError(400, 'sort không hợp lệ');
    }
    const trimmedSort = query.sort.trim();
    if (trimmedSort !== '') {
      if (trimmedSort !== 'price_asc' && trimmedSort !== 'price_desc') {
        throw new HttpError(400, 'sort không hợp lệ');
      }
      sort = trimmedSort;
    }
  }

  return { q, tagSlugs, lat, lng, radiusKm, priceMin, priceMax, sort };
}

async function listApprovedPlaces(filters, pagination) {
  const { q, tagSlugs, lat, lng, radiusKm, priceMin, priceMax, sort } = filters;
  const { page, limit, offset } = pagination;

  const filterParams = [];
  const where = ["p.status = 'approved'"];

  if (q) {
    filterParams.push(q);
    const n = filterParams.length;
    const haystack = "unaccent(lower(p.name || ' ' || p.description || ' ' || p.address))";
    where.push(`(
      position(unaccent(lower($${n}::text)) in ${haystack}) > 0
      OR ${haystack} % unaccent(lower($${n}::text))
    )`);
  }

  if (tagSlugs.length > 0) {
    filterParams.push(tagSlugs);
    where.push(`EXISTS (
      SELECT 1 FROM place_tags pt JOIN tags t ON t.id = pt.tag_id
      WHERE pt.place_id = p.id AND t.slug = ANY($${filterParams.length}::text[])
    )`);
  }

  if (priceMin !== null || priceMax !== null) {
    where.push('p.price_min IS NOT NULL AND p.price_max IS NOT NULL');
    if (priceMin !== null) {
      filterParams.push(priceMin);
      where.push(`p.price_max >= $${filterParams.length}::int`);
    }
    if (priceMax !== null) {
      filterParams.push(priceMax);
      where.push(`p.price_min <= $${filterParams.length}::int`);
    }
  }

  const baseParams = [...filterParams];
  let distanceSql = 'NULL::float8';
  if (lat !== null && lng !== null) {
    baseParams.push(lat, lng);
    const latIdx = baseParams.length - 1;
    const lngIdx = baseParams.length;
    distanceSql = `(
      6371 * 2 * asin(sqrt(
        power(sin(radians(($${latIdx}::float8 - p.latitude) / 2)), 2)
        + cos(radians($${latIdx}::float8)) * cos(radians(p.latitude))
        * power(sin(radians(($${lngIdx}::float8 - p.longitude) / 2)), 2)
      ))
    )`;
  }

  const baseFrom = `(
    SELECT p.*, ${distanceSql} AS distance_km
    FROM places p
    WHERE ${where.join(' AND ')}
  ) p`;

  const countParams = [...baseParams];
  let radiusSql = '';
  if (radiusKm !== null) {
    countParams.push(radiusKm);
    radiusSql = `WHERE p.distance_km <= $${countParams.length}::float8`;
  }

  const countResult = await getPool().query(
    `SELECT COUNT(*)::int AS total FROM ${baseFrom} ${radiusSql}`,
    countParams,
  );
  const total = countResult.rows[0].total;

  const dataParams = [...countParams, limit, offset];
  const limitIdx = dataParams.length - 1;
  const offsetIdx = dataParams.length;
  let orderSql = 'ORDER BY p.id ASC';
  if (sort === 'price_asc') {
    orderSql = 'ORDER BY p.price_min ASC NULLS LAST, p.id ASC';
  } else if (sort === 'price_desc') {
    orderSql = 'ORDER BY p.price_max DESC NULLS LAST, p.id ASC';
  } else if (lat !== null) {
    orderSql = 'ORDER BY p.distance_km ASC, p.id ASC';
  }

  const listResult = await getPool().query(
    `SELECT ${SUMMARY_FIELDS}, p.distance_km
     FROM ${baseFrom}
     ${radiusSql}
     ${orderSql}
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    dataParams,
  );

  return {
    items: listResult.rows.map(serializePlaceSummary),
    page,
    limit,
    total,
  };
}

async function listOwnerPlaces(ownerId, pagination) {
  const { page, limit, offset } = pagination;
  const [countResult, listResult] = await Promise.all([
    getPool().query('SELECT COUNT(*)::int AS total FROM places WHERE owner_id = $1', [ownerId]),
    getPool().query(
      `SELECT ${DETAIL_FIELDS}, NULL::float8 AS distance_km
       FROM places p
       WHERE p.owner_id = $1
       ORDER BY p.id ASC
       LIMIT $2 OFFSET $3`,
      [ownerId, limit, offset],
    ),
  ]);

  return {
    items: listResult.rows.map((row) => serializePlaceDetail(row, { includeStatus: true })),
    page,
    limit,
    total: countResult.rows[0].total,
  };
}

async function listAdminPlaces(status, pagination) {
  const { page, limit, offset } = pagination;
  const [countResult, listResult] = await Promise.all([
    getPool().query('SELECT COUNT(*)::int AS total FROM places WHERE status = $1', [status]),
    getPool().query(
      `SELECT ${DETAIL_FIELDS}, NULL::float8 AS distance_km
       FROM places p
       WHERE p.status = $1
       ORDER BY p.id ASC
       LIMIT $2 OFFSET $3`,
      [status, limit, offset],
    ),
  ]);

  return {
    items: listResult.rows.map((row) => serializePlaceDetail(row, { includeStatus: true })),
    page,
    limit,
    total: countResult.rows[0].total,
  };
}

module.exports = {
  PLACE_STATUSES,
  SUMMARY_FIELDS,
  SENTIMENT_SQL,
  serializePlaceSummary,
  serializePlaceDetail,
  parsePlaceBody,
  parseFilters,
  getPlaceDetail,
  getApprovedPlaceDetail,
  createPlace,
  updatePlace,
  submitPlace,
  suggestTags,
  refreshEmbedding,
  reviewPlace,
  listApprovedPlaces,
  listOwnerPlaces,
  listAdminPlaces,
};
