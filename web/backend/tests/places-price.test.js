const request = require('supertest');

const { HttpError } = require('../src/http-error');
const { parsePlaceBody, parseFilters, serializePlaceSummary } = require('../src/places');
const {
  hasDatabase,
  createPool,
  getApp,
  createAndLogin,
  cleanupUsers,
} = require('./helpers');

const describeDb = hasDatabase ? describe : describe.skip;

let tagSequence = 0;
function uniqueSlug(prefix = 'price') {
  tagSequence += 1;
  return `${prefix}-${Date.now()}-${tagSequence}-${Math.random().toString(36).slice(2, 7)}`;
}

function placeBody(overrides = {}) {
  return {
    name: 'Địa điểm giá thử',
    description: 'Mô tả địa điểm giá thử',
    address: 'Hà Nội',
    latitude: 21.0285,
    longitude: 105.8542,
    ...overrides,
  };
}

function expectBadBody(overrides, pattern) {
  let caught;
  try {
    parsePlaceBody(placeBody(overrides));
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(HttpError);
  expect(caught.status).toBe(400);
  expect(caught.message).toMatch(pattern);
}

function expectBadFilters(query, pattern) {
  let caught;
  try {
    parseFilters(query);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(HttpError);
  expect(caught.status).toBe(400);
  expect(caught.message).toMatch(pattern);
}

describe('Giá địa điểm - kiểm tra dữ liệu và bộ lọc', () => {
  it('bỏ cả hai trường giá khi tạo là hợp lệ và trả về null', () => {
    const parsed = parsePlaceBody(placeBody());
    expect(parsed.priceMin).toBeNull();
    expect(parsed.priceMax).toBeNull();
    expect(parsed.hasPrice).toBe(false);
  });

  it('nhận cặp giá hợp lệ, kể cả miễn phí 0 và cặp null để xóa giá', () => {
    expect(parsePlaceBody(placeBody({ price_min: 0, price_max: 0 }))).toMatchObject({
      priceMin: 0,
      priceMax: 0,
      hasPrice: true,
    });
    expect(parsePlaceBody(placeBody({ price_min: 50000, price_max: 120000 }))).toMatchObject({
      priceMin: 50000,
      priceMax: 120000,
      hasPrice: true,
    });
    expect(parsePlaceBody(placeBody({ price_min: null, price_max: null }))).toMatchObject({
      priceMin: null,
      priceMax: null,
      hasPrice: true,
    });
  });

  it('từ chối cặp giá thiếu một bên hoặc không cùng null', () => {
    const cases = [
      [{ price_min: 50000 }, /cả hai/i],
      [{ price_max: 50000 }, /cả hai/i],
      [{ price_min: 50000, price_max: null }, /cả hai/i],
      [{ price_min: null, price_max: 50000 }, /cả hai/i],
    ];
    for (const [overrides, pattern] of cases) {
      expectBadBody(overrides, pattern);
    }
  });

  it('từ chối giá âm, không nguyên, không phải số hoặc lớn hơn giá tối đa', () => {
    const cases = [
      [{ price_min: -1, price_max: 1000 }, /không âm|số nguyên/i],
      [{ price_min: 0, price_max: -1 }, /không âm|số nguyên/i],
      [{ price_min: 1000.5, price_max: 2000 }, /số nguyên/i],
      [{ price_min: 1000, price_max: 2000.5 }, /số nguyên/i],
      [{ price_min: '1000', price_max: 2000 }, /số nguyên/i],
      [{ price_min: 1000, price_max: '2000' }, /số nguyên/i],
      [{ price_min: 2000, price_max: 1000 }, /lớn hơn/i],
    ];
    for (const [overrides, pattern] of cases) {
      expectBadBody(overrides, pattern);
    }
  });

  it('parseFilters mặc định giá và sắp xếp là null', () => {
    expect(parseFilters({})).toMatchObject({
      priceMin: null,
      priceMax: null,
      sort: null,
    });
  });

  it('parseFilters nhận khoảng giá một phía hoặc hai phía và kiểu sắp xếp hợp lệ', () => {
    expect(parseFilters({ price_min: '50000', price_max: '150000' })).toMatchObject({
      priceMin: 50000,
      priceMax: 150000,
    });
    expect(parseFilters({ price_min: '50000' })).toMatchObject({
      priceMin: 50000,
      priceMax: null,
    });
    expect(parseFilters({ price_max: '150000' })).toMatchObject({
      priceMin: null,
      priceMax: 150000,
    });
    expect(parseFilters({ sort: 'price_asc' }).sort).toBe('price_asc');
    expect(parseFilters({ sort: 'price_desc' }).sort).toBe('price_desc');
    expect(parseFilters({ sort: '' }).sort).toBeNull();
  });

  it('parseFilters từ chối giá sai, khoảng giá ngược và kiểu sắp xếp lạ', () => {
    const cases = [
      [{ price_min: '-1' }, /không âm|số nguyên/i],
      [{ price_max: '-1' }, /không âm|số nguyên/i],
      [{ price_min: '1000.5' }, /số nguyên/i],
      [{ price_max: 'abc' }, /số nguyên/i],
      [{ price_min: '200000', price_max: '100000' }, /lớn hơn/i],
      [{ sort: 'cheap' }, /sort/i],
      [{ sort: ['price_asc'] }, /sort/i],
    ];
    for (const [query, pattern] of cases) {
      expectBadFilters(query, pattern);
    }
  });

  it('serializePlaceSummary luôn có price_min và price_max', () => {
    const base = {
      id: 1,
      name: 'A',
      address: 'Hà Nội',
      latitude: 21,
      longitude: 105,
      thumbnail: null,
      tags: [],
      avg_rating: null,
      review_count: 0,
      distance_km: null,
    };
    expect(serializePlaceSummary(base)).toMatchObject({ price_min: null, price_max: null });
    expect(serializePlaceSummary({ ...base, price_min: 0, price_max: 0 })).toMatchObject({
      price_min: 0,
      price_max: 0,
    });
    expect(serializePlaceSummary({ ...base, price_min: 40000, price_max: 90000 })).toMatchObject({
      price_min: 40000,
      price_max: 90000,
    });
  });
});

describeDb('Giá địa điểm - API và lọc/sắp xếp', () => {
  let app;
  let pool;
  let owner;
  let owner2;
  let admin;
  const userIds = [];
  const createdTagIds = [];

  async function createTag() {
    const slug = uniqueSlug();
    const { rows } = await pool.query(
      'INSERT INTO tags (slug, name) VALUES ($1, $2) RETURNING id',
      [slug, `Thẻ giá ${slug}`],
    );
    createdTagIds.push(rows[0].id);
    return { id: rows[0].id, slug };
  }

  async function createPlace(cookie, overrides = {}) {
    const res = await request(app)
      .post('/api/places')
      .set('Cookie', cookie)
      .send(placeBody(overrides));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body;
  }

  async function createApproved(overrides = {}, cookie = owner.cookie) {
    const place = await createPlace(cookie, overrides);
    const submit = await request(app)
      .post(`/api/places/${place.id}/submit`)
      .set('Cookie', cookie)
      .send({});
    expect(submit.status, JSON.stringify(submit.body)).toBe(200);
    const review = await request(app)
      .patch(`/api/admin/places/${place.id}`)
      .set('Cookie', admin.cookie)
      .send({ status: 'approved' });
    expect(review.status, JSON.stringify(review.body)).toBe(200);
    return review.body;
  }

  async function createPriceFixture() {
    const tag = await createTag();
    const base = {
      tag_ids: [tag.id],
      latitude: 21.0285,
      longitude: 105.8542,
    };
    const free = await createApproved({ ...base, name: 'Giá miễn phí', price_min: 0, price_max: 0 });
    const low = await createApproved({
      ...base,
      name: 'Giá thấp',
      latitude: 21.0286,
      longitude: 105.8543,
      price_min: 50000,
      price_max: 100000,
    });
    const mid = await createApproved({
      ...base,
      name: 'Giá trung bình',
      latitude: 21.2,
      longitude: 105.9,
      price_min: 100000,
      price_max: 200000,
    });
    const unknown = await createApproved({ ...base, name: 'Chưa có giá' });
    const high = await createApproved({
      ...base,
      name: 'Giá cao',
      latitude: 21.0287,
      longitude: 105.8544,
      price_min: 200000,
      price_max: 300000,
    });
    return { tag, free, low, mid, unknown, high };
  }

  beforeAll(async () => {
    app = getApp();
    pool = createPool();
    owner = await createAndLogin(app, pool, 'owner');
    owner2 = await createAndLogin(app, pool, 'owner');
    admin = await createAndLogin(app, pool, 'admin');
    userIds.push(owner.id, owner2.id, admin.id);
  });

  afterAll(async () => {
    await cleanupUsers(pool, userIds);
    if (createdTagIds.length > 0) {
      await pool.query('DELETE FROM tags WHERE id = ANY($1::int[])', [createdTagIds]);
    }
    await pool.end();
  });

  it('lưu giá khi tạo, sửa, giữ nguyên khi bỏ trường và xóa bằng cặp null', async () => {
    const created = await createPlace(owner.cookie, {
      name: 'Địa điểm lưu giá',
      price_min: 40000,
      price_max: 90000,
    });
    expect(created).toMatchObject({ price_min: 40000, price_max: 90000 });
    expect((await createPlace(owner.cookie, { name: 'Địa điểm không giá' }))).toMatchObject({
      price_min: null,
      price_max: null,
    });

    const ownerView = await request(app)
      .get(`/api/owner/places/${created.id}`)
      .set('Cookie', owner.cookie);
    expect(ownerView.status).toBe(200);
    expect(ownerView.body).toMatchObject({ price_min: 40000, price_max: 90000 });

    const updated = await request(app)
      .put(`/api/places/${created.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({ name: 'Địa điểm lưu giá', price_min: 60000, price_max: 120000 }));
    expect(updated.status, JSON.stringify(updated.body)).toBe(200);
    expect(updated.body).toMatchObject({ price_min: 60000, price_max: 120000 });

    const omitted = await request(app)
      .put(`/api/places/${created.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({ name: 'Đổi tên giữ giá' }));
    expect(omitted.status, JSON.stringify(omitted.body)).toBe(200);
    expect(omitted.body).toMatchObject({ price_min: 60000, price_max: 120000 });

    const cleared = await request(app)
      .put(`/api/places/${created.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({ name: 'Địa điểm xóa giá', price_min: null, price_max: null }));
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
    expect(cleared.body).toMatchObject({ price_min: null, price_max: null });

    const forbidden = await request(app)
      .put(`/api/places/${created.id}`)
      .set('Cookie', owner2.cookie)
      .send(placeBody({ price_min: 1000, price_max: 2000 }));
    expect(forbidden.status).toBe(403);

    const approved = await createApproved({
      name: 'Địa điểm công khai có giá',
      price_min: 0,
      price_max: 0,
    });
    const publicDetail = await request(app).get(`/api/places/${approved.id}`);
    expect(publicDetail.status).toBe(200);
    expect(publicDetail.body).toMatchObject({ price_min: 0, price_max: 0 });
  });

  it('API từ chối cặp giá sai khi tạo và sửa bằng lỗi tiếng Việt 400', async () => {
    const invalid = [
      [{ price_min: 50000 }, /cả hai/i],
      [{ price_max: 50000 }, /cả hai/i],
      [{ price_min: -1, price_max: 1000 }, /không âm|số nguyên/i],
      [{ price_min: 1000.5, price_max: 2000 }, /số nguyên/i],
      [{ price_min: '1000', price_max: 2000 }, /số nguyên/i],
      [{ price_min: 3000, price_max: 2000 }, /lớn hơn/i],
    ];
    for (const [overrides, pattern] of invalid) {
      const res = await request(app)
        .post('/api/places')
        .set('Cookie', owner.cookie)
        .send(placeBody(overrides));
      expect(res.status, JSON.stringify(overrides)).toBe(400);
      expect(res.body.error).toMatch(pattern);
    }

    const existing = await createPlace(owner.cookie, { name: 'Địa điểm sửa giá sai' });
    const badUpdate = await request(app)
      .put(`/api/places/${existing.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({ price_min: 5000, price_max: 1000 }));
    expect(badUpdate.status).toBe(400);
    expect(badUpdate.body.error).toMatch(/lớn hơn/i);
  });

  it('lược đồ database ràng buộc cặp giá, số không âm và thứ tự', async () => {
    const { rows } = await pool.query(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'places'
         AND column_name IN ('price_min', 'price_max')`,
    );
    expect(rows.map((row) => row.column_name).sort()).toEqual(['price_max', 'price_min']);

    const insertSql = `INSERT INTO places
      (owner_id, name, description, address, latitude, longitude, price_min, price_max)
      VALUES ($1, $2, 'Mô tả', 'Hà Nội', 21.0285, 105.8542, $3, $4)`;
    const invalidPairs = [
      [50000, null],
      [null, 50000],
      [-1, 1000],
      [1000, -1],
      [2000, 1000],
    ];
    for (const [min, max] of invalidPairs) {
      let caught;
      try {
        await pool.query(insertSql, [owner.id, `Vi phạm giá ${min}-${max}`, min, max]);
      } catch (error) {
        caught = error;
      }
      expect(caught, `${min}-${max}`).toBeDefined();
      expect(caught.code).toBe('23514');
    }
  });

  it('lọc theo khoảng giá giao nhau, hỗ trợ một phía và loại địa điểm chưa có giá', async () => {
    const { tag, free, low, mid, unknown, high } = await createPriceFixture();
    const query = (params) => request(app).get('/api/places').query({ tag: tag.slug, limit: 50, ...params });

    const all = await query({});
    expect(all.status).toBe(200);
    expect(all.body.items.map((item) => item.id)).toEqual([
      free.id, low.id, mid.id, unknown.id, high.id,
    ]);
    expect(all.body.items.find((item) => item.id === unknown.id)).toMatchObject({
      price_min: null,
      price_max: null,
    });

    const exactBoundary = await query({ price_min: 100000, price_max: 100000 });
    expect(exactBoundary.status).toBe(200);
    expect(exactBoundary.body.items.map((item) => item.id)).toEqual([low.id, mid.id]);
    expect(exactBoundary.body.total).toBe(2);

    const inside = await query({ price_min: 120000, price_max: 180000 });
    expect(inside.status).toBe(200);
    expect(inside.body.items.map((item) => item.id)).toEqual([mid.id]);

    const minOnly = await query({ price_min: 150000 });
    expect(minOnly.status).toBe(200);
    expect(minOnly.body.items.map((item) => item.id)).toEqual([mid.id, high.id]);

    const maxOnly = await query({ price_max: 50000 });
    expect(maxOnly.status).toBe(200);
    expect(maxOnly.body.items.map((item) => item.id)).toEqual([free.id, low.id]);

    const freeOnly = await query({ price_min: 0, price_max: 0 });
    expect(freeOnly.status).toBe(200);
    expect(freeOnly.body.items.map((item) => item.id)).toEqual([free.id]);

    const none = await query({ price_min: 301000, price_max: 400000 });
    expect(none.status).toBe(200);
    expect(none.body.items).toEqual([]);
    expect(none.body.total).toBe(0);
  });

  it('từ chối tham số lọc giá và sắp xếp không hợp lệ', async () => {
    const cases = [
      [{ price_min: '-1' }, /không âm|số nguyên/i],
      [{ price_max: '1000.5' }, /số nguyên/i],
      [{ price_min: 'abc' }, /số nguyên/i],
      [{ price_min: '200000', price_max: '100000' }, /lớn hơn/i],
      [{ sort: 'cheap' }, /sort/i],
    ];
    for (const [params, pattern] of cases) {
      const res = await request(app).get('/api/places').query(params);
      expect(res.status, JSON.stringify(params)).toBe(400);
      expect(res.body.error).toMatch(pattern);
    }
  });

  it('sắp xếp theo giá tăng lấy price_min, giảm lấy price_max, địa điểm chưa có giá xếp cuối', async () => {
    const { tag, free, low, mid, unknown, high } = await createPriceFixture();
    const query = (params) => request(app).get('/api/places').query({ tag: tag.slug, limit: 50, ...params });

    const asc = await query({ sort: 'price_asc' });
    expect(asc.status).toBe(200);
    expect(asc.body.items.map((item) => item.id)).toEqual([
      free.id, low.id, mid.id, high.id, unknown.id,
    ]);

    const desc = await query({ sort: 'price_desc' });
    expect(desc.status).toBe(200);
    expect(desc.body.items.map((item) => item.id)).toEqual([
      high.id, mid.id, low.id, free.id, unknown.id,
    ]);
  });

  it('sắp xếp theo giá được ưu tiên hơn khoảng cách, còn mặc định vẫn theo khoảng cách', async () => {
    const { tag, free, low, mid, unknown, high } = await createPriceFixture();
    const coords = { lat: 21.0285, lng: 105.8542 };
    const query = (params) => request(app).get('/api/places').query({
      tag: tag.slug,
      limit: 50,
      ...coords,
      ...params,
    });

    const byDistance = await query({});
    expect(byDistance.status).toBe(200);
    expect(byDistance.body.items[0].id).toBe(free.id);
    expect(byDistance.body.items[byDistance.body.items.length - 1].id).toBe(mid.id);

    const byPrice = await query({ sort: 'price_desc' });
    expect(byPrice.status).toBe(200);
    expect(byPrice.body.items.map((item) => item.id)).toEqual([
      high.id, mid.id, low.id, free.id, unknown.id,
    ]);
  });
});
