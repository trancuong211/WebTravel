const request = require('supertest');

const {
  hasDatabase,
  createPool,
  getApp,
  createAndLogin,
  cleanupUsers,
} = require('./helpers');
const { startAiStub, basisVector } = require('./ai-stub');
const { processPendingSentiments } = require('../src/jobs/sentiment');

const describeDb = hasDatabase ? describe : describe.skip;

function placeBody(overrides = {}) {
  return {
    name: 'Địa điểm AI thử',
    description: 'Mô tả địa điểm AI',
    address: 'Hà Nội',
    latitude: 21.0285,
    longitude: 105.8542,
    ...overrides,
  };
}

describeDb('TASK-010 và TASK-011: AI, gợi ý và tìm kiếm ngữ nghĩa', () => {
  let app;
  let pool;
  let ai;
  let owner;
  let owner2;
  let tourist;
  let admin;
  const userIds = [];
  const testTagIds = [];
  let tagIds = {};

  async function createPlace(ownerCookie, overrides = {}) {
    const res = await request(app)
      .post('/api/places')
      .set('Cookie', ownerCookie)
      .send(placeBody(overrides));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body;
  }

  async function submitAndApprove(placeId, ownerCookie = owner.cookie) {
    const submitted = await request(app)
      .post(`/api/places/${placeId}/submit`)
      .set('Cookie', ownerCookie)
      .send({});
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    const approved = await request(app)
      .patch(`/api/admin/places/${placeId}`)
      .set('Cookie', admin.cookie)
      .send({ status: 'approved' });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    return approved.body;
  }

  async function createApproved(overrides = {}, ownerCookie = owner.cookie) {
    const place = await createPlace(ownerCookie, overrides);
    return submitAndApprove(place.id, ownerCookie);
  }

  async function postReview(placeId, cookie, content) {
    const res = await request(app)
      .post(`/api/places/${placeId}/reviews`)
      .set('Cookie', cookie)
      .send({ rating: 5, content });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body;
  }

  beforeAll(async () => {
    ai = await startAiStub();
    app = getApp();
    pool = createPool();
    owner = await createAndLogin(app, pool, 'owner');
    owner2 = await createAndLogin(app, pool, 'owner');
    tourist = await createAndLogin(app, pool, 'tourist');
    admin = await createAndLogin(app, pool, 'admin');
    userIds.push(owner.id, owner2.id, tourist.id, admin.id);

    const { rows } = await pool.query(
      `SELECT slug, id FROM tags WHERE slug = ANY($1::text[])`,
      [['di-tich', 'pho-co', 'bao-tang']],
    );
    tagIds = Object.fromEntries(rows.map((row) => [row.slug, row.id]));
  });

  afterAll(async () => {
    await cleanupUsers(pool, userIds);
    if (testTagIds.length > 0) {
      await pool.query('DELETE FROM tags WHERE id = ANY($1::int[])', [testTagIds]);
    }
    await ai.stop();
    await pool.end();
  });

  it('Gợi ý thẻ ghi tag_suggestions, cập nhật accepted và bỏ qua thẻ AI không có trong bảng tags', async () => {
    ai.state.available = true;
    ai.state.tags = [
      { slug: 'di-tich', score: 0.9 },
      { slug: 'pho-co', score: 0.4 },
      { slug: 'khong-co-trong-db', score: 0.95 },
    ];
    const place = await createPlace(owner.cookie, {
      name: 'Địa điểm gợi ý thẻ',
      description: 'Mô tả để gợi ý thẻ',
    });

    const firstSuggest = await request(app)
      .post('/api/places/suggest-tags')
      .set('Cookie', owner.cookie)
      .send({ place_id: place.id, description: place.description });
    expect(firstSuggest.status).toBe(200);
    expect(firstSuggest.body.fallback).toBe(false);
    expect(firstSuggest.body.tags.map((tag) => tag.slug)).toEqual(['di-tich', 'pho-co']);
    expect(firstSuggest.body.tags.map((tag) => tag.slug)).not.toContain('khong-co-trong-db');

    const suggestionRows = await pool.query(
      `SELECT t.slug, ts.score, ts.accepted
       FROM tag_suggestions ts JOIN tags t ON t.id = ts.tag_id
       WHERE ts.place_id = $1 ORDER BY t.slug`,
      [place.id],
    );
    expect(suggestionRows.rows).toEqual([
      { slug: 'di-tich', score: expect.closeTo(0.9, 5), accepted: null },
      { slug: 'pho-co', score: expect.closeTo(0.4, 5), accepted: null },
    ]);
    const unknownRows = await pool.query('SELECT COUNT(*)::int AS count FROM tags WHERE slug = $1', ['khong-co-trong-db']);
    expect(unknownRows.rows[0].count).toBe(0);

    const saved = await request(app)
      .put(`/api/places/${place.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({
        name: place.name,
        description: place.description,
        tag_ids: [tagIds['di-tich']],
      }));
    expect(saved.status).toBe(200);
    const afterSave = await pool.query(
      `SELECT t.slug, ts.accepted FROM tag_suggestions ts JOIN tags t ON t.id = ts.tag_id
       WHERE ts.place_id = $1 ORDER BY t.slug`,
      [place.id],
    );
    expect(afterSave.rows).toEqual([
      { slug: 'di-tich', accepted: true },
      { slug: 'pho-co', accepted: false },
    ]);

    ai.state.tags = [
      { slug: 'di-tich', score: 0.7 },
      { slug: 'pho-co', score: 0.95 },
    ];
    const secondSuggest = await request(app)
      .post('/api/places/suggest-tags')
      .set('Cookie', owner.cookie)
      .send({ place_id: place.id, description: 'Mô tả mới' });
    expect(secondSuggest.status).toBe(200);
    const afterSecond = await pool.query(
      `SELECT t.slug, ts.score, ts.accepted FROM tag_suggestions ts JOIN tags t ON t.id = ts.tag_id
       WHERE ts.place_id = $1 ORDER BY t.slug`,
      [place.id],
    );
    expect(afterSecond.rows).toEqual([
      { slug: 'di-tich', score: expect.closeTo(0.7, 5), accepted: null },
      { slug: 'pho-co', score: expect.closeTo(0.95, 5), accepted: null },
    ]);

    const changeTags = await request(app)
      .put(`/api/places/${place.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({
        name: place.name,
        description: 'Mô tả mới',
        tag_ids: [tagIds['pho-co']],
      }));
    expect(changeTags.status).toBe(200);
    const afterChange = await pool.query(
      `SELECT t.slug, ts.accepted FROM tag_suggestions ts JOIN tags t ON t.id = ts.tag_id
       WHERE ts.place_id = $1 ORDER BY t.slug`,
      [place.id],
    );
    expect(afterChange.rows).toEqual([
      { slug: 'di-tich', accepted: false },
      { slug: 'pho-co', accepted: true },
    ]);

    ai.state.tags = [{ slug: 'pho-co', score: 0.88 }];
    const thirdSuggest = await request(app)
      .post('/api/places/suggest-tags')
      .set('Cookie', owner.cookie)
      .send({ place_id: place.id, description: 'Mô tả mới lần ba' });
    expect(thirdSuggest.status).toBe(200);
    const afterThird = await pool.query(
      `SELECT t.slug, ts.accepted FROM tag_suggestions ts JOIN tags t ON t.id = ts.tag_id
       WHERE ts.place_id = $1`,
      [place.id],
    );
    expect(afterThird.rows).toEqual([{ slug: 'pho-co', accepted: null }]);

    const submitRes = await request(app)
      .post(`/api/places/${place.id}/submit`)
      .set('Cookie', owner.cookie)
      .send({});
    expect(submitRes.status).toBe(200);
    const afterSubmit = await pool.query(
      `SELECT t.slug, ts.accepted FROM tag_suggestions ts JOIN tags t ON t.id = ts.tag_id
       WHERE ts.place_id = $1`,
      [place.id],
    );
    expect(afterSubmit.rows).toEqual([{ slug: 'pho-co', accepted: true }]);

    const otherOwner = await request(app)
      .post('/api/places/suggest-tags')
      .set('Cookie', owner2.cookie)
      .send({ place_id: place.id, description: 'Không phải địa điểm của tôi' });
    expect(otherOwner.status).toBe(403);

    const missing = await request(app)
      .post('/api/places/suggest-tags')
      .set('Cookie', owner.cookie)
      .send({ place_id: 999999999, description: 'Không tồn tại' });
    expect(missing.status).toBe(404);

    const badBody = await request(app)
      .post('/api/places/suggest-tags')
      .set('Cookie', owner.cookie)
      .send({ place_id: place.id, description: '   ' });
    expect(badBody.status).toBe(400);

    ai.state.available = false;
    const fallback = await request(app)
      .post('/api/places/suggest-tags')
      .set('Cookie', owner.cookie)
      .send({ place_id: place.id, description: 'Khi AI tắt' });
    expect(fallback.status).toBe(200);
    expect(fallback.body.fallback).toBe(true);
    expect(fallback.body.tags).toEqual([]);
    expect(fallback.body.message).toMatch(/AI/i);
    ai.state.available = true;
  });

  it('Tắt AI vẫn lưu được đánh giá; tác vụ nền xử lý lại sentiment NULL kể cả đánh giá ẩn', async () => {
    ai.state.available = true;
    const place = await createApproved({ name: 'Địa điểm bù cảm xúc' });
    ai.state.available = false;
    ai.state.sentiment = { label: 'positive', score: 0.86 };

    const visible = await postReview(place.id, tourist.cookie, 'Lần đầu AI tắt nhưng vẫn lưu');
    expect(visible.sentiment).toBeNull();
    const adminReview = await request(app)
      .post(`/api/places/${place.id}/reviews`)
      .set('Cookie', admin.cookie)
      .send({ rating: 5, content: 'Admin không được đánh giá' });
    expect(adminReview.status).toBe(403);

    const otherTourist = await createAndLogin(app, pool, 'tourist');
    userIds.push(otherTourist.id);
    const toHide = await postReview(place.id, otherTourist.cookie, 'Đánh giá sẽ bị ẩn trước khi bù');
    expect(toHide.sentiment).toBeNull();
    const hidden = await request(app)
      .patch(`/api/admin/reviews/${toHide.id}`)
      .set('Cookie', admin.cookie)
      .send({ is_hidden: true });
    expect(hidden.status).toBe(200);

    const before = await pool.query('SELECT id, sentiment FROM reviews WHERE id = ANY($1::int[])', [[visible.id, toHide.id]]);
    expect(before.rows.every((row) => row.sentiment === null)).toBe(true);

    ai.state.available = true;
    let job;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      job = await processPendingSentiments({ limit: 50 });
      const check = await pool.query(
        'SELECT COUNT(*)::int AS count FROM reviews WHERE id = ANY($1::int[]) AND sentiment IS NOT NULL',
        [[visible.id, toHide.id]],
      );
      if (check.rows[0].count === 2) break;
    }
    expect(job.candidates).toBeGreaterThanOrEqual(1);

    const after = await pool.query(
      'SELECT id, sentiment, sentiment_score FROM reviews WHERE id = ANY($1::int[]) ORDER BY id',
      [[visible.id, toHide.id]],
    );
    expect(after.rows[0]).toMatchObject({ sentiment: 'positive' });
    expect(after.rows[0].sentiment_score).toBeCloseTo(0.86, 5);
    expect(after.rows[1]).toMatchObject({ sentiment: 'positive', sentiment_score: 0.86 });

    // Chạy tới khi hàng đợi NULL rỗng để kiểm tra idempotent (dữ liệu demo có thể còn chờ).
    let remaining = 1;
    for (let attempt = 0; attempt < 20 && remaining > 0; attempt += 1) {
      const run = await processPendingSentiments({ limit: 50 });
      remaining = run.updated;
    }
    const secondRun = await processPendingSentiments({ limit: 50 });
    expect(secondRun.updated).toBe(0);
  });

  it('Embedding được tạo khi lưu và tạo lại khi nội dung đổi; AI lỗi không chặn lưu địa điểm', async () => {
    ai.state.available = true;
    ai.state.onEmbed = (text, kind) => {
      if (kind === 'passage' && text.includes('Phiên bản 1')) return basisVector(2);
      if (kind === 'passage' && text.includes('Phiên bản 2')) return basisVector(3);
      return basisVector(4);
    };

    const created = await createPlace(owner.cookie, {
      name: 'Địa điểm kiểm tra embedding',
      description: 'Phiên bản 1',
    });
    const first = await pool.query('SELECT embedding::text AS emb FROM places WHERE id = $1', [created.id]);
    expect(first.rows[0].emb).not.toBeNull();
    const firstEmbed = first.rows[0].emb;

    const updated = await request(app)
      .put(`/api/places/${created.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({
        name: 'Địa điểm kiểm tra embedding',
        description: 'Phiên bản 2',
      }));
    expect(updated.status).toBe(200);
    const second = await pool.query('SELECT embedding::text AS emb FROM places WHERE id = $1', [created.id]);
    expect(second.rows[0].emb).not.toBeNull();
    expect(second.rows[0].emb).not.toBe(firstEmbed);

    ai.state.available = false;
    const updatedWhenDown = await request(app)
      .put(`/api/places/${created.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({
        name: 'Địa điểm kiểm tra embedding',
        description: 'Phiên bản 3',
      }));
    expect(updatedWhenDown.status).toBe(200);
    expect(updatedWhenDown.body.description).toBe('Phiên bản 3');
    const cleared = await pool.query('SELECT embedding::text AS emb FROM places WHERE id = $1', [created.id]);
    expect(cleared.rows[0].emb).toBeNull();

    const createdWhenDown = await createPlace(owner.cookie, {
      name: 'Địa điểm tạo khi AI tắt',
      description: 'Vẫn lưu được',
    });
    expect(createdWhenDown.description).toBe('Vẫn lưu được');
    const savedWithoutEmbedding = await pool.query('SELECT embedding::text AS emb FROM places WHERE id = $1', [createdWhenDown.id]);
    expect(savedWithoutEmbedding.rows[0].emb).toBeNull();

    ai.state.onEmbed = null;
    ai.state.available = true;
  });

  it('/similar không gọi AI, dùng embedding lưu sẵn, tính explain đúng công thức và có fallback thiếu embedding', async () => {
    ai.state.available = true;
    // Dùng thẻ tạm riêng để fallback không bị dữ liệu demo hoặc test khác lấp đầy top 10.
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    const uniqueTags = [];
    for (const label of ['A', 'B', 'C']) {
      const slug = `test-sim-${label.toLowerCase()}-${suffix}`;
      const tag = await pool.query(
        'INSERT INTO tags (slug, name) VALUES ($1, $2) RETURNING id, slug',
        [slug, `Thẻ tương tự ${label}`],
      );
      testTagIds.push(tag.rows[0].id);
      uniqueTags.push(tag.rows[0]);
    }
    const [tagOne, tagTwo, tagThree] = uniqueTags;

    ai.state.onEmbed = (text) => {
      if (text.includes('Nguồn tương tự')) return basisVector(0);
      if (text.includes('Ứng viên A')) return basisVector(0);
      if (text.includes('Ứng viên B')) return basisVector(1);
      if (text.includes('Ứng viên C')) return basisVector(2);
      return basisVector(3);
    };

    const source = await createApproved({
      name: 'Nguồn tương tự',
      latitude: 21.0285,
      longitude: 105.8542,
      tag_ids: [tagOne.id, tagTwo.id],
    });
    const candidateA = await createApproved({
      name: 'Ứng viên A',
      latitude: 21.0285,
      longitude: 105.8542,
      tag_ids: [tagOne.id, tagTwo.id],
    });
    const candidateB = await createApproved({
      name: 'Ứng viên B',
      latitude: 21.2,
      longitude: 105.9,
      tag_ids: [tagThree.id],
    });
    const candidateC = await createApproved({
      name: 'Ứng viên C',
      latitude: 21.03,
      longitude: 105.86,
      tag_ids: [tagOne.id],
    });
    const pendingSource = await createPlace(owner.cookie, { name: 'Nguồn chưa duyệt' });
    expect(pendingSource.status).toBe('draft');

    const review = await postReview(candidateA.id, tourist.cookie, 'Tuyệt đẹp');
    expect(review.sentiment).toBe('positive');

    ai.state.calls = [];
    const res = await request(app)
      .get(`/api/places/${source.id}/similar`)
      .query({ lat: 21.0285, lng: 105.8542 });
    expect(res.status).toBe(200);
    expect(res.body.fallback).toBe(false);
    expect(ai.state.calls).toHaveLength(0);
    expect(res.body.items.length).toBeGreaterThanOrEqual(3);
    expect(res.body.items[0].id).toBe(candidateA.id);

    const itemA = res.body.items.find((item) => item.id === candidateA.id);
    const expectedSentimentA = (1 + 5) / (1 + 10);
    const expectedScoreA = 0.5 * 1 + 0.2 * 1 + 0.2 * expectedSentimentA + 0.1 * 1;
    expect(itemA.explain).toMatchObject({
      shared_tags: [tagOne.slug, tagTwo.slug],
    });
    expect(itemA.explain.similarity).toBeCloseTo(1, 5);
    expect(itemA.explain.tag_overlap).toBeCloseTo(1, 5);
    expect(itemA.explain.sentiment).toBeCloseTo(expectedSentimentA, 5);
    expect(itemA.explain.distance_km).toBeCloseTo(0, 4);
    expect(itemA.explain.score).toBeCloseTo(expectedScoreA, 5);
    expect(itemA.distance_km).toBeCloseTo(0, 4);
    expect(itemA).not.toHaveProperty('embedding');
    expect(itemA).not.toHaveProperty('status');

    ai.state.calls = [];
    const noLocation = await request(app)
      .get(`/api/places/${source.id}/similar`)
      .query({ limit: 10 });
    expect(noLocation.status).toBe(200);
    expect(ai.state.calls).toHaveLength(0);
    const noLocA = noLocation.body.items.find((item) => item.id === candidateA.id);
    expect(noLocA.explain.distance_km).toBeNull();
    const expectedNoLocScore = (0.5 * 1 + 0.2 * 1 + 0.2 * expectedSentimentA) / 0.9;
    expect(noLocA.explain.score).toBeCloseTo(expectedNoLocScore, 5);

    const pendingSimilar = await request(app).get(`/api/places/${pendingSource.id}/similar`);
    expect(pendingSimilar.status).toBe(404);

    await pool.query('UPDATE places SET embedding = NULL WHERE id = $1', [source.id]);
    ai.state.calls = [];
    const fallback = await request(app)
      .get(`/api/places/${source.id}/similar`)
      .query({ lat: 21.0285, lng: 105.8542 });
    expect(fallback.status).toBe(200);
    expect(fallback.body.fallback).toBe(true);
    expect(ai.state.calls).toHaveLength(0);
    const ids = fallback.body.items.map((item) => item.id);
    expect(ids).toContain(candidateA.id);
    expect(ids).toContain(candidateC.id);
    expect(ids).not.toContain(candidateB.id);
    expect(ids.indexOf(candidateA.id)).toBeLessThan(ids.indexOf(candidateC.id));

    const fallbackA = fallback.body.items.find((item) => item.id === candidateA.id);
    expect(fallbackA.explain.similarity).toBeNull();
    expect(fallbackA.explain.score).toBeNull();
    expect(fallbackA.explain.tag_overlap).toBeCloseTo(1, 5);
    expect(fallbackA.explain.shared_tags).toEqual([tagOne.slug, tagTwo.slug]);
    expect(fallbackA.explain.sentiment).toBeCloseTo(expectedSentimentA, 5);
    expect(fallbackA.explain.distance_km).toBeCloseTo(0, 4);
    expect(fallbackA).not.toHaveProperty('embedding');

    ai.state.onEmbed = null;
  });

  it('/search trả explain đúng công thức, bỏ qua thẻ AI không tồn tại và từ chối q rỗng', async () => {
    ai.state.available = true;
    ai.state.onEmbed = (text, kind) => {
      if (kind === 'query') return basisVector(0);
      if (text.includes('Điểm tìm kiếm A')) return basisVector(0);
      if (text.includes('Điểm tìm kiếm B')) return basisVector(1);
      return basisVector(2);
    };
    ai.state.tags = [
      { slug: 'di-tich', score: 0.9 },
      { slug: 'pho-co', score: 0.8 },
      { slug: 'khong-ton-tai', score: 0.99 },
    ];

    const placeA = await createApproved({
      name: 'Điểm tìm kiếm A',
      latitude: 21.0285,
      longitude: 105.8542,
      tag_ids: [tagIds['di-tich'], tagIds['pho-co']],
    });
    await createApproved({
      name: 'Điểm tìm kiếm B',
      latitude: 21.2,
      longitude: 105.9,
      tag_ids: [tagIds['di-tich']],
    });

    const res = await request(app)
      .get('/api/search')
      .query({ q: 'tìm nơi đẹp', lat: 21.0285, lng: 105.8542 });
    expect(res.status).toBe(200);
    expect(res.body.fallback).toBe(false);
    expect(res.body.page).toBe(1);
    expect(res.body.limit).toBe(10);
    const itemA = res.body.items.find((item) => item.id === placeA.id);
    expect(itemA, 'phải có địa điểm A trong kết quả').toBeDefined();

    const explain = itemA.explain;
    expect(explain.shared_tags).toEqual(['di-tich', 'pho-co']);
    expect(explain.shared_tags).not.toContain('khong-ton-tai');
    expect(explain.similarity).toBeCloseTo(1, 5);
    expect(explain.tag_overlap).toBeCloseTo(1, 5);
    expect(explain.sentiment).toBeCloseTo(0.5, 5);
    expect(explain.distance_km).toBeCloseTo(0, 4);

    const near = 1 / (1 + explain.distance_km / 5);
    const expectedScore = 0.5 * explain.similarity
      + 0.2 * explain.tag_overlap
      + 0.2 * explain.sentiment
      + 0.1 * near;
    expect(explain.score).toBeCloseTo(expectedScore, 6);
    expect(itemA.score).toBeUndefined();
    expect(itemA).not.toHaveProperty('embedding');

    for (const query of [{}, { q: '' }, { q: '   ' }]) {
      const bad = await request(app).get('/api/search').query(query);
      expect(bad.status, JSON.stringify(query)).toBe(400);
      expect(typeof bad.body.error).toBe('string');
    }
    const missingPair = await request(app).get('/api/search').query({ q: 'hồ', lat: 21 });
    expect(missingPair.status).toBe(400);
    const tooLarge = await request(app).get('/api/search').query({ q: 'hồ', limit: 11 });
    expect(tooLarge.status).toBe(400);

    ai.state.onEmbed = null;
  });

  it('AI lỗi thì /search trả fallback theo từ khóa, chỉ gồm địa điểm approved', async () => {
    ai.state.available = true;
    const approved = await createApproved({ name: 'Hồ Gươm' });
    const museum = await createApproved({ name: 'Bảo tàng Hà Nội' });
    const pendingPlace = await createPlace(owner.cookie, { name: 'Hồ Gươm chờ duyệt' });

    ai.state.available = false;
    const res = await request(app)
      .get('/api/search')
      .query({ q: 'ho guom' });
    expect(res.status).toBe(200);
    expect(res.body.fallback).toBe(true);
    const ids = res.body.items.map((item) => item.id);
    expect(ids).toContain(approved.id);
    expect(ids).not.toContain(museum.id);
    expect(ids).not.toContain(pendingPlace.id);

    const item = res.body.items.find((entry) => entry.id === approved.id);
    expect(item.explain).toEqual({
      similarity: null,
      tag_overlap: null,
      shared_tags: [],
      sentiment: 0.5,
      distance_km: null,
      score: null,
    });
    expect(item).not.toHaveProperty('embedding');

    const withLocation = await request(app)
      .get('/api/search')
      .query({ q: 'ho guom', lat: 21.0285, lng: 105.8542 });
    expect(withLocation.status).toBe(200);
    expect(withLocation.body.fallback).toBe(true);
    const located = withLocation.body.items.find((entry) => entry.id === approved.id);
    expect(located.explain.similarity).toBeNull();
    expect(located.explain.score).toBeNull();
    expect(located.explain.distance_km).toBeCloseTo(0, 4);

    ai.state.available = true;
  });

  it('Tìm kiếm với 500 địa điểm phản hồi dưới 2 giây', async () => {
    ai.state.available = true;
    ai.state.tags = [{ slug: 'di-tich', score: 0.9 }];
    ai.state.onEmbed = () => basisVector(0);

    const literal = `[1,${Array(767).fill(0).join(',')}]`;
    await pool.query(
      `INSERT INTO places (owner_id, name, description, address, latitude, longitude, status, embedding, source)
       SELECT $1, 'Benchmark ' || g, 'Mô tả benchmark ' || g, 'Hà Nội',
              21.0 + (g % 100) / 1000.0, 105.8, 'approved', $2::vector, 'bench-' || g
       FROM generate_series(1, 500) AS g`,
      [owner.id, literal],
    );
    try {
      const started = Date.now();
      const res = await request(app)
        .get('/api/search')
        .query({ q: 'benchmark', lat: 21.05, lng: 105.8 });
      const elapsed = Date.now() - started;
      expect(res.status).toBe(200);
      expect(res.body.fallback).toBe(false);
      expect(res.body.items).toHaveLength(10);
      expect(res.body.items.every((item) => item.explain)).toBe(true);
      expect(elapsed, `thời gian phản hồi ${elapsed}ms`).toBeLessThan(2000);
    } finally {
      await pool.query("DELETE FROM places WHERE source LIKE 'bench-%'");
      ai.state.onEmbed = null;
    }
  });
});
