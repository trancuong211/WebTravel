const { getPool } = require('./db');
const { HttpError } = require('./http-error');
const { parseOptionalNumber, parseOptionalNonNegativeInt, parsePositiveInt } = require('./validation');
const { SUMMARY_FIELDS, SENTIMENT_SQL, serializePlaceSummary } = require('./places');
const { embedText, predictTags } = require('./ai-client');

const RANKING_DEFAULT_LIMIT = 10;
const RANKING_MAX_LIMIT = 10;

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

function parseLocation(query) {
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
  return { lat, lng };
}

function parseRankingPagination(query) {
  const page = parsePositiveInt(query.page, 1, 'page');
  const limit = parsePositiveInt(query.limit, RANKING_DEFAULT_LIMIT, 'limit');
  if (limit > RANKING_MAX_LIMIT) {
    throw new HttpError(400, `limit phải từ 1 đến ${RANKING_MAX_LIMIT}`);
  }
  return { page, limit, offset: (page - 1) * limit };
}

function parseSearchPriceFilters(query) {
  const priceMin = parseOptionalNonNegativeInt(query.price_min, 'price_min');
  const priceMax = parseOptionalNonNegativeInt(query.price_max, 'price_max');
  if (priceMin !== null && priceMax !== null && priceMin > priceMax) {
    throw new HttpError(400, 'price_min không được lớn hơn price_max');
  }
  return { priceMin, priceMax };
}

function appendPriceFilterSql(params, priceMin, priceMax) {
  if (priceMin === null && priceMax === null) return '';
  const clauses = ['p.price_min IS NOT NULL', 'p.price_max IS NOT NULL'];
  if (priceMin !== null) {
    params.push(priceMin);
    clauses.push(`p.price_max >= $${params.length}::int`);
  }
  if (priceMax !== null) {
    params.push(priceMax);
    clauses.push(`p.price_min <= $${params.length}::int`);
  }
  return ` AND ${clauses.join(' AND ')}`;
}

function tagOverlap(candidateSlugs, querySlugs) {
  const querySet = new Set(querySlugs);
  const shared = candidateSlugs.filter((slug) => querySet.has(slug));
  const union = new Set([...candidateSlugs, ...querySlugs]);
  return {
    shared,
    jaccard: union.size > 0 ? shared.length / union.size : 0,
  };
}

function buildRankedItem(row, { queryTagSlugs, lat, lng, similarity, score, fallback }) {
  const candidateSlugs = Array.isArray(row.tag_slugs) ? row.tag_slugs : [];
  const overlap = tagOverlap(candidateSlugs, queryTagSlugs);
  const distance = lat !== null && lng !== null
    ? haversineKm(lat, lng, row.latitude, row.longitude)
    : null;
  const sentiment = clamp01(Number(row.sentiment_value));
  const explain = {
    similarity: fallback ? null : similarity,
    tag_overlap: fallback && queryTagSlugs.length === 0 ? null : overlap.jaccard,
    shared_tags: overlap.shared,
    sentiment,
    distance_km: distance,
    score: fallback ? null : score,
  };
  const summary = serializePlaceSummary({ ...row, distance_km: distance });
  return { ...summary, explain };
}

function scoreCandidate({ similarity, tagOverlapValue, sentiment, distance }) {
  const base = 0.5 * similarity + 0.2 * tagOverlapValue + 0.2 * sentiment;
  if (distance === null) return base / 0.9;
  const near = 1 / (1 + distance / 5);
  return base + 0.1 * near;
}

async function fetchScoredCandidates({
  vectorLiteral, excludePlaceId, queryTagSlugs, lat, lng, priceMin = null, priceMax = null,
}) {
  const params = [vectorLiteral];
  let excludeSql = '';
  if (excludePlaceId) {
    params.push(excludePlaceId);
    excludeSql = `AND p.id <> $${params.length}`;
  }
  const priceSql = appendPriceFilterSql(params, priceMin, priceMax);
  const { rows } = await getPool().query(
    `SELECT ${SUMMARY_FIELDS},
            (1 - (p.embedding <=> $1::vector))::float8 AS raw_similarity,
            COALESCE((
              SELECT json_agg(t.slug ORDER BY t.id)
              FROM place_tags pt JOIN tags t ON t.id = pt.tag_id
              WHERE pt.place_id = p.id
            ), '[]'::json) AS tag_slugs,
            ${SENTIMENT_SQL}::float8 AS sentiment_value
     FROM places p
     WHERE p.status = 'approved' AND p.embedding IS NOT NULL ${excludeSql}${priceSql}`,
    params,
  );

  return rows.map((row) => {
    const similarity = clamp01(Number(row.raw_similarity));
    const candidateSlugs = Array.isArray(row.tag_slugs) ? row.tag_slugs : [];
    const overlap = tagOverlap(candidateSlugs, queryTagSlugs);
    const sentiment = clamp01(Number(row.sentiment_value));
    const distance = lat !== null && lng !== null
      ? haversineKm(lat, lng, row.latitude, row.longitude)
      : null;
    const score = scoreCandidate({
      similarity,
      tagOverlapValue: overlap.jaccard,
      sentiment,
      distance,
    });
    return buildRankedItem(row, {
      queryTagSlugs,
      lat,
      lng,
      similarity,
      score,
      fallback: false,
    });
  }).sort((a, b) => b.explain.score - a.explain.score || a.id - b.id);
}

function paginateRanked(ranked, { page, limit, offset }, fallback) {
  return {
    items: ranked.slice(offset, offset + limit),
    page,
    limit,
    total: ranked.length,
    fallback,
  };
}

async function keywordFallback(q, lat, lng, pagination, priceMin = null, priceMax = null) {
  const params = [q];
  const priceSql = appendPriceFilterSql(params, priceMin, priceMax);
  const { rows } = await getPool().query(
    `SELECT ${SUMMARY_FIELDS},
            ${SENTIMENT_SQL}::float8 AS sentiment_value
     FROM places p
     WHERE p.status = 'approved'${priceSql}
       AND (
         position(unaccent(lower($1::text)) in unaccent(lower(p.name || ' ' || p.description || ' ' || p.address))) > 0
         OR unaccent(lower(p.name || ' ' || p.description || ' ' || p.address)) % unaccent(lower($1::text))
       )
     ORDER BY p.id ASC`,
    params,
  );
  const ranked = rows.map((row) => buildRankedItem(row, {
    queryTagSlugs: [],
    lat,
    lng,
    similarity: null,
    score: null,
    fallback: true,
  }));
  return paginateRanked(ranked, pagination, true);
}

async function searchPlaces(q, query) {
  if (typeof q !== 'string' || !q.trim()) {
    throw new HttpError(400, 'Thiếu từ khóa tìm kiếm q');
  }
  const keyword = q.trim();
  const { lat, lng } = parseLocation(query);
  const { priceMin, priceMax } = parseSearchPriceFilters(query);
  const pagination = parseRankingPagination(query);

  const [vector, predicted] = await Promise.all([
    embedText(keyword, 'query'),
    predictTags(keyword),
  ]);
  if (!vector || !predicted) {
    return keywordFallback(keyword, lat, lng, pagination, priceMin, priceMax);
  }

  const predictedSlugs = [...new Set(predicted.map((item) => item.slug))];
  let queryTagSlugs = [];
  if (predictedSlugs.length > 0) {
    const { rows } = await getPool().query(
      'SELECT slug FROM tags WHERE slug = ANY($1::text[])',
      [predictedSlugs],
    );
    queryTagSlugs = rows.map((row) => row.slug);
  }

  const ranked = await fetchScoredCandidates({
    vectorLiteral: `[${vector.join(',')}]`,
    excludePlaceId: null,
    queryTagSlugs,
    lat,
    lng,
    priceMin,
    priceMax,
  });
  if (ranked.length === 0) {
    // Chưa có địa điểm nào được tạo embedding (hoặc không khớp giá): vẫn trả kết quả theo từ khóa.
    return keywordFallback(keyword, lat, lng, pagination, priceMin, priceMax);
  }
  return paginateRanked(ranked, pagination, false);
}

async function similarPlaces(placeId, query) {
  const { lat, lng } = parseLocation(query);
  const pagination = parseRankingPagination(query);

  const { rows } = await getPool().query(
    `SELECT p.id, p.status, p.embedding::text AS embedding_text,
            COALESCE((
              SELECT json_agg(t.slug ORDER BY t.id)
              FROM place_tags pt JOIN tags t ON t.id = pt.tag_id
              WHERE pt.place_id = p.id
            ), '[]'::json) AS tag_slugs
     FROM places p
     WHERE p.id = $1`,
    [placeId],
  );
  const source = rows[0];
  if (!source || source.status !== 'approved') {
    throw new HttpError(404, 'Không tìm thấy địa điểm');
  }
  const sourceTags = Array.isArray(source.tag_slugs) ? source.tag_slugs : [];

  if (source.embedding_text) {
    const ranked = await fetchScoredCandidates({
      vectorLiteral: source.embedding_text,
      excludePlaceId: placeId,
      queryTagSlugs: sourceTags,
      lat,
      lng,
    });
    return paginateRanked(ranked, pagination, false);
  }

  // Không gọi AI: thiếu embedding thì trả các địa điểm cùng thẻ nhiều nhất.
  const { rows: candidates } = await getPool().query(
    `SELECT ${SUMMARY_FIELDS},
            COALESCE((
              SELECT json_agg(t.slug ORDER BY t.id)
              FROM place_tags pt JOIN tags t ON t.id = pt.tag_id
              WHERE pt.place_id = p.id
            ), '[]'::json) AS tag_slugs,
            ${SENTIMENT_SQL}::float8 AS sentiment_value
     FROM places p
     WHERE p.status = 'approved' AND p.id <> $1`,
    [placeId],
  );
  const sourceSet = new Set(sourceTags);
  const scored = candidates
    .map((row) => {
      const candidateSlugs = Array.isArray(row.tag_slugs) ? row.tag_slugs : [];
      const sharedCount = candidateSlugs.filter((slug) => sourceSet.has(slug)).length;
      return { row, sharedCount };
    })
    .filter((item) => item.sharedCount > 0)
    .sort((a, b) => b.sharedCount - a.sharedCount || a.row.id - b.row.id);

  const ranked = scored.map(({ row }) => buildRankedItem(row, {
    queryTagSlugs: sourceTags,
    lat,
    lng,
    similarity: null,
    score: null,
    fallback: true,
  }));
  return paginateRanked(ranked, pagination, true);
}

module.exports = {
  RANKING_DEFAULT_LIMIT,
  RANKING_MAX_LIMIT,
  haversineKm,
  parseLocation,
  parseRankingPagination,
  parseSearchPriceFilters,
  scoreCandidate,
  tagOverlap,
  keywordFallback,
  searchPlaces,
  similarPlaces,
};
