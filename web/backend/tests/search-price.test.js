const request = require('supertest');

const {
  hasDatabase,
  createPool,
  getApp,
  createAndLogin,
  cleanupUsers,
} = require('./helpers');
const { startAiStub } = require('./ai-stub');

const describeDb = hasDatabase ? describe : describe.skip;
const BASE_PRICE = 1500000000 + Math.floor(Math.random() * 300000000);
const PRICE = {
  free: [BASE_PRICE, BASE_PRICE],
  low: [BASE_PRICE + 10000000, BASE_PRICE + 20000000],
  mid: [BASE_PRICE + 30000000, BASE_PRICE + 40000000],
  high: [BASE_PRICE + 50000000, BASE_PRICE + 60000000],
};

function placeBody(overrides = {}) {
  return {
    name: 'Địa điểm kiểm giá tìm kiếm',
    description: 'Mô tả địa điểm kiểm giá tìm kiếm',
    address: 'Hà Nội',
    latitude: 21.0285,
    longitude: 105.8542,
    ...overrides,
  };
}

describeDb('Tìm kiếm - lọc theo khoảng giá', () => {
  let app;
  let pool;
  let ai;
  let owner;
  let admin;
  const userIds = [];
  const token = `giakiem${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
  let free;
  let low;
  let mid;
  let high;
  let unknown;
  let pending;

  async function createPlace(overrides = {}) {
    const res = await request(app)
      .post('/api/places')
      .set('Cookie', owner.cookie)
      .send(placeBody(overrides));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body;
  }

  async function createApproved(overrides = {}) {
    const place = await createPlace(overrides);
    const submitted = await request(app)
      .post(`/api/places/${place.id}/submit`)
      .set('Cookie', owner.cookie)
      .send({});
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    const approved = await request(app)
      .patch(`/api/admin/places/${place.id}`)
      .set('Cookie', admin.cookie)
      .send({ status: 'approved' });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    return approved.body;
  }

  function search(params = {}) {
    return request(app).get('/api/search').query({ q: token, limit: 10, ...params });
  }

  function priceBody(label, [priceMin, priceMax]) {
    return {
      name: `Kiểm giá ${token} ${label}`,
      description: `Mô tả kiểm giá ${token} ${label}`,
      price_min: priceMin,
      price_max: priceMax,
    };
  }

  beforeAll(async () => {
    ai = await startAiStub();
    app = getApp();
    pool = createPool();
    owner = await createAndLogin(app, pool, 'owner');
    admin = await createAndLogin(app, pool, 'admin');
    userIds.push(owner.id, admin.id);

    free = await createApproved(priceBody('miễn phí', PRICE.free));
    low = await createApproved(priceBody('thấp', PRICE.low));
    mid = await createApproved(priceBody('trung bình', PRICE.mid));
    high = await createApproved(priceBody('cao', PRICE.high));
    unknown = await createApproved({
      name: `Kiểm giá ${token} chưa có giá`,
      description: `Mô tả kiểm giá ${token} chưa có giá`,
    });
    pending = await createPlace(priceBody('chờ duyệt', PRICE.mid));
    const submitted = await request(app)
      .post(`/api/places/${pending.id}/submit`)
      .set('Cookie', owner.cookie)
      .send({});
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
  });

  afterEach(() => {
    ai.state.available = true;
    ai.state.onEmbed = null;
  });

  afterAll(async () => {
    await cleanupUsers(pool, userIds);
    await ai.stop();
    await pool.end();
  });

  it('nhánh AI lọc theo khoảng giá giao nhau, loại địa điểm chưa có giá và chưa duyệt', async () => {
    ai.state.available = true;

    const minOnly = await search({ price_min: BASE_PRICE + 10000000 });
    expect(minOnly.status, JSON.stringify(minOnly.body)).toBe(200);
    expect(minOnly.body.fallback).toBe(false);
    expect(minOnly.body.items.map((item) => item.id).sort((a, b) => a - b))
      .toEqual([low.id, mid.id, high.id].sort((a, b) => a - b));
    expect(minOnly.body.total).toBe(3);
    for (const item of minOnly.body.items) {
      expect(item.explain).toEqual(expect.objectContaining({
        similarity: expect.any(Number),
        score: expect.any(Number),
      }));
      expect(item.price_min).not.toBeNull();
      expect(item.price_max).not.toBeNull();
    }

    const maxOnly = await search({ price_max: BASE_PRICE + 15000000 });
    expect(maxOnly.status, JSON.stringify(maxOnly.body)).toBe(200);
    expect(maxOnly.body.items.map((item) => item.id).sort((a, b) => a - b))
      .toEqual([free.id, low.id].sort((a, b) => a - b));
    expect(maxOnly.body.total).toBe(2);

    const boundary = await search({
      price_min: BASE_PRICE + 30000000,
      price_max: BASE_PRICE + 30000000,
    });
    expect(boundary.status, JSON.stringify(boundary.body)).toBe(200);
    expect(boundary.body.items.map((item) => item.id)).toEqual([mid.id]);
    expect(boundary.body.total).toBe(1);

    const freeOnly = await search({ price_min: BASE_PRICE, price_max: BASE_PRICE });
    expect(freeOnly.status, JSON.stringify(freeOnly.body)).toBe(200);
    expect(freeOnly.body.items.map((item) => item.id)).toEqual([free.id]);
    expect(freeOnly.body.items.map((item) => item.id)).not.toContain(unknown.id);
    expect(freeOnly.body.items.map((item) => item.id)).not.toContain(pending.id);

    const none = await search({
      price_min: BASE_PRICE + 21000000,
      price_max: BASE_PRICE + 29000000,
    });
    expect(none.status, JSON.stringify(none.body)).toBe(200);
    expect(none.body.items).toEqual([]);
    expect(none.body.total).toBe(0);

    const pageOne = await search({
      price_min: BASE_PRICE + 10000000,
      price_max: BASE_PRICE + 60000000,
      limit: 2,
      page: 1,
    });
    expect(pageOne.status, JSON.stringify(pageOne.body)).toBe(200);
    expect(pageOne.body.total).toBe(3);
    expect(pageOne.body.items).toHaveLength(2);

    const pageTwo = await search({
      price_min: BASE_PRICE + 10000000,
      price_max: BASE_PRICE + 60000000,
      limit: 2,
      page: 2,
    });
    expect(pageTwo.status, JSON.stringify(pageTwo.body)).toBe(200);
    expect(pageTwo.body.total).toBe(3);
    expect(pageTwo.body.items).toHaveLength(1);
    expect([...pageOne.body.items, ...pageTwo.body.items].map((item) => item.id).sort((a, b) => a - b))
      .toEqual([low.id, mid.id, high.id].sort((a, b) => a - b));
  });

  it('nhánh fallback theo từ khóa cũng lọc giá, đúng total và chỉ gồm địa điểm đã duyệt', async () => {
    ai.state.available = false;

    const all = await search();
    expect(all.status, JSON.stringify(all.body)).toBe(200);
    expect(all.body.fallback).toBe(true);
    expect(all.body.items.map((item) => item.id)).toEqual([
      free.id, low.id, mid.id, high.id, unknown.id,
    ]);
    expect(all.body.total).toBe(5);
    expect(all.body.items.map((item) => item.id)).not.toContain(pending.id);

    const priced = await search({
      price_min: BASE_PRICE + 10000000,
      price_max: BASE_PRICE + 60000000,
    });
    expect(priced.status, JSON.stringify(priced.body)).toBe(200);
    expect(priced.body.fallback).toBe(true);
    expect(priced.body.items.map((item) => item.id)).toEqual([low.id, mid.id, high.id]);
    expect(priced.body.total).toBe(3);

    const maxOnly = await search({ price_max: BASE_PRICE + 5000000 });
    expect(maxOnly.status, JSON.stringify(maxOnly.body)).toBe(200);
    expect(maxOnly.body.items.map((item) => item.id)).toEqual([free.id]);
    expect(maxOnly.body.total).toBe(1);
    expect(maxOnly.body.items.map((item) => item.id)).not.toContain(unknown.id);
  });

  it('mọi kết quả tìm kiếm đều có explain đầy đủ cho cả nhánh AI và fallback', async () => {
    const range = {
      price_min: BASE_PRICE + 10000000,
      price_max: BASE_PRICE + 60000000,
    };

    ai.state.available = true;
    const scored = await search(range);
    expect(scored.status, JSON.stringify(scored.body)).toBe(200);
    expect(scored.body.fallback).toBe(false);
    expect(scored.body.items.length).toBeGreaterThan(0);
    for (const item of scored.body.items) {
      expect(item.explain).toEqual({
        similarity: expect.any(Number),
        tag_overlap: expect.any(Number),
        shared_tags: expect.any(Array),
        sentiment: expect.any(Number),
        distance_km: null,
        score: expect.any(Number),
      });
    }

    ai.state.available = false;
    const fallback = await search(range);
    expect(fallback.status, JSON.stringify(fallback.body)).toBe(200);
    expect(fallback.body.fallback).toBe(true);
    expect(fallback.body.items.length).toBeGreaterThan(0);
    for (const item of fallback.body.items) {
      expect(item.explain).toEqual({
        similarity: null,
        tag_overlap: null,
        shared_tags: [],
        sentiment: expect.any(Number),
        distance_km: null,
        score: null,
      });
    }
  });

  it('từ chối tham số giá không hợp lệ bằng lỗi tiếng Việt 400', async () => {
    const cases = [
      [{ price_min: '-1' }, /không âm|số nguyên/i],
      [{ price_max: '1000.5' }, /số nguyên/i],
      [{ price_min: 'abc' }, /số nguyên/i],
      [{ price_min: '2147483648' }, /không âm|số nguyên/i],
      [{ price_min: '200000', price_max: '100000' }, /lớn hơn/i],
    ];
    for (const [params, pattern] of cases) {
      const res = await request(app).get('/api/search').query({ q: token, ...params });
      expect(res.status, JSON.stringify(params)).toBe(400);
      expect(res.body.error).toMatch(pattern);
    }

    const duplicate = await request(app)
      .get('/api/search')
      .query(`q=${encodeURIComponent(token)}&price_min=1000&price_min=2000`);
    expect(duplicate.status).toBe(400);
    expect(duplicate.body.error).toMatch(/không âm|số nguyên/i);
  });
});
