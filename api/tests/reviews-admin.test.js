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

function placeBody(overrides = {}) {
  return {
    name: 'Địa điểm đánh giá thử',
    description: 'Mô tả địa điểm đánh giá',
    address: 'Hà Nội',
    latitude: 21.0285,
    longitude: 105.8542,
    ...overrides,
  };
}

describeDb('TASK-009: Đánh giá và quản trị API', () => {
  let app;
  let pool;
  let ai;
  let owner;
  let tourist1;
  let tourist2;
  let admin;
  const userIds = [];
  const tagIds = [];

  async function createApprovedPlace(overrides = {}) {
    const created = await request(app)
      .post('/api/places')
      .set('Cookie', owner.cookie)
      .send(placeBody(overrides));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const submitted = await request(app)
      .post(`/api/places/${created.body.id}/submit`)
      .set('Cookie', owner.cookie)
      .send({});
    expect(submitted.status).toBe(200);
    const approved = await request(app)
      .patch(`/api/admin/places/${created.body.id}`)
      .set('Cookie', admin.cookie)
      .send({ status: 'approved' });
    expect(approved.status).toBe(200);
    return approved.body;
  }

  async function postReview(placeId, cookie, body = { rating: 5, content: 'Rất đẹp và đáng ghé thăm' }) {
    return request(app)
      .post(`/api/places/${placeId}/reviews`)
      .set('Cookie', cookie)
      .send(body);
  }

  beforeAll(async () => {
    ai = await startAiStub();
    app = getApp();
    pool = createPool();
    owner = await createAndLogin(app, pool, 'owner');
    tourist1 = await createAndLogin(app, pool, 'tourist');
    tourist2 = await createAndLogin(app, pool, 'tourist');
    admin = await createAndLogin(app, pool, 'admin');
    userIds.push(owner.id, tourist1.id, tourist2.id, admin.id);
  });

  afterAll(async () => {
    await cleanupUsers(pool, userIds);
    if (tagIds.length > 0) {
      await pool.query('DELETE FROM tags WHERE id = ANY($1::int[])', [tagIds]);
    }
    await ai.stop();
    await pool.end();
  });

  it('Đánh giá lần hai bị từ chối và chỉ tourist được đánh giá', async () => {
    const place = await createApprovedPlace({ name: 'Địa điểm đánh giá lần hai' });

    const first = await postReview(place.id, tourist1.cookie, {
      rating: 4,
      content: 'Không gian đẹp, nhân viên thân thiện',
    });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      place_id: place.id,
      rating: 4,
      content: 'Không gian đẹp, nhân viên thân thiện',
      sentiment: 'positive',
      user: { id: tourist1.id },
    });
    expect(first.body.user).toHaveProperty('full_name');
    expect(first.body).not.toHaveProperty('password_hash');
    expect(new Date(first.body.created_at).toISOString()).toBe(first.body.created_at);

    const second = await postReview(place.id, tourist1.cookie, {
      rating: 1,
      content: 'Đánh giá lần hai',
    });
    expect(second.status).toBe(409);
    expect(second.body.error).toMatch(/đã đánh giá/i);

    const other = await postReview(place.id, tourist2.cookie, {
      rating: 2,
      content: 'Hơi đông vào cuối tuần',
    });
    expect(other.status).toBe(201);

    const invalidRating = await postReview(place.id, tourist1.cookie, { rating: 6, content: 'Sai sao' });
    expect(invalidRating.status).toBe(400);
    const emptyContent = await postReview(place.id, tourist1.cookie, { rating: 5, content: '   ' });
    expect(emptyContent.status).toBe(400);

    const ownerPost = await postReview(place.id, owner.cookie);
    expect(ownerPost.status).toBe(403);
    const adminPost = await postReview(place.id, admin.cookie);
    expect(adminPost.status).toBe(403);
    const anonymous = await postReview(place.id, '');
    expect(anonymous.status).toBe(401);

    const list = await request(app).get(`/api/places/${place.id}/reviews`);
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ page: 1, limit: 20, total: 2 });
    expect(list.body.items.map((item) => item.id)).toEqual(
      expect.arrayContaining([first.body.id, other.body.id]),
    );

    const draft = await request(app)
      .post('/api/places')
      .set('Cookie', owner.cookie)
      .send(placeBody({ name: 'Địa điểm nháp đánh giá' }));
    const draftReview = await postReview(draft.body.id, tourist1.cookie);
    expect(draftReview.status).toBe(400);
    const draftList = await request(app).get(`/api/places/${draft.body.id}/reviews`);
    expect(draftList.status).toBe(400);
  });

  it('Đánh giá ẩn không hiện công khai và không tính vào điểm trung bình', async () => {
    const place = await createApprovedPlace({ name: 'Địa điểm đánh giá ẩn' });

    const hiddenCandidate = await postReview(place.id, tourist1.cookie, {
      rating: 1,
      content: 'Nội dung cần được ẩn',
    });
    expect(hiddenCandidate.status).toBe(201);
    const visible = await postReview(place.id, tourist2.cookie, {
      rating: 5,
      content: 'Trải nghiệm tuyệt vời',
    });
    expect(visible.status).toBe(201);

    const hide = await request(app)
      .patch(`/api/admin/reviews/${hiddenCandidate.body.id}`)
      .set('Cookie', admin.cookie)
      .send({ is_hidden: true });
    expect(hide.status).toBe(200);
    expect(hide.body).toMatchObject({ id: hiddenCandidate.body.id, is_hidden: true });

    const publicList = await request(app).get(`/api/places/${place.id}/reviews`);
    expect(publicList.status).toBe(200);
    expect(publicList.body.total).toBe(1);
    expect(publicList.body.items.map((item) => item.id)).toEqual([visible.body.id]);

    const detail = await request(app).get(`/api/places/${place.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.avg_rating).toBe(5);
    expect(detail.body.review_count).toBe(1);

    const publicListPlaces = await request(app)
      .get('/api/places')
      .query({ q: 'Địa điểm đánh giá ẩn', limit: 50 });
    const summary = publicListPlaces.body.items.find((item) => item.id === place.id);
    expect(summary).toMatchObject({ avg_rating: 5, review_count: 1 });

    const invalid = await request(app)
      .patch(`/api/admin/reviews/${hiddenCandidate.body.id}`)
      .set('Cookie', admin.cookie)
      .send({ is_hidden: 'yes' });
    expect(invalid.status).toBe(400);

    const forbidden = await request(app)
      .patch(`/api/admin/reviews/${hiddenCandidate.body.id}`)
      .set('Cookie', owner.cookie)
      .send({ is_hidden: false });
    expect(forbidden.status).toBe(403);

    const missing = await request(app)
      .patch('/api/admin/reviews/999999999')
      .set('Cookie', admin.cookie)
      .send({ is_hidden: true });
    expect(missing.status).toBe(404);

    const unhide = await request(app)
      .patch(`/api/admin/reviews/${hiddenCandidate.body.id}`)
      .set('Cookie', admin.cookie)
      .send({ is_hidden: false });
    expect(unhide.status).toBe(200);
    const afterUnhide = await request(app).get(`/api/places/${place.id}/reviews`);
    expect(afterUnhide.body.total).toBe(2);
  });

  it('Tắt dịch vụ AI thì đánh giá vẫn lưu được với sentiment NULL', async () => {
    ai.state.available = false;
    try {
      const place = await createApprovedPlace({ name: 'Địa điểm AI tắt đánh giá' });
      const review = await postReview(place.id, tourist1.cookie, {
        rating: 3,
        content: 'Trải nghiệm bình thường',
      });
      expect(review.status).toBe(201);
      expect(review.body.sentiment).toBeNull();

      const detail = await request(app).get(`/api/places/${place.id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.review_count).toBe(1);
      const reviews = await request(app).get(`/api/places/${place.id}/reviews`);
      expect(reviews.status).toBe(200);
      expect(reviews.body.items[0].sentiment).toBeNull();
    } finally {
      ai.state.available = true;
    }
  });

  it('Admin khóa tài khoản, lọc theo vai trò và quản lý thẻ', async () => {
    const users = await request(app)
      .get('/api/admin/users')
      .query({ role: 'tourist', limit: 50 })
      .set('Cookie', admin.cookie);
    expect(users.status).toBe(200);
    expect(users.body.items.length).toBeGreaterThanOrEqual(2);
    expect(users.body.items.every((item) => item.role === 'tourist')).toBe(true);
    expect(users.body.items.every((item) => !('password_hash' in item))).toBe(true);

    const invalidRole = await request(app)
      .get('/api/admin/users')
      .query({ role: 'khach' })
      .set('Cookie', admin.cookie);
    expect(invalidRole.status).toBe(400);

    const forbidden = await request(app)
      .get('/api/admin/users')
      .set('Cookie', tourist1.cookie);
    expect(forbidden.status).toBe(403);

    const lock = await request(app)
      .patch(`/api/admin/users/${tourist2.id}`)
      .set('Cookie', admin.cookie)
      .send({ is_active: false });
    expect(lock.status).toBe(200);
    expect(lock.body).toMatchObject({ id: tourist2.id, is_active: false });
    expect(lock.body).not.toHaveProperty('password_hash');

    const meLocked = await request(app).get('/api/auth/me').set('Cookie', tourist2.cookie);
    expect(meLocked.status).toBe(403);
    const reviewLocked = await postReview(1, tourist2.cookie);
    expect(reviewLocked.status).toBe(403);

    const unlock = await request(app)
      .patch(`/api/admin/users/${tourist2.id}`)
      .set('Cookie', admin.cookie)
      .send({ is_active: true });
    expect(unlock.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Cookie', tourist2.cookie)).status).toBe(200);

    const badActive = await request(app)
      .patch(`/api/admin/users/${tourist2.id}`)
      .set('Cookie', admin.cookie)
      .send({ is_active: 'false' });
    expect(badActive.status).toBe(400);

    const missingUser = await request(app)
      .patch('/api/admin/users/999999999')
      .set('Cookie', admin.cookie)
      .send({ is_active: false });
    expect(missingUser.status).toBe(404);

    const slug = `admin-tag-${Date.now()}`;
    const createdTag = await request(app)
      .post('/api/admin/tags')
      .set('Cookie', admin.cookie)
      .send({ slug, name: 'Thẻ do admin thêm' });
    expect(createdTag.status).toBe(201);
    expect(createdTag.body).toMatchObject({ slug, name: 'Thẻ do admin thêm' });
    tagIds.push(createdTag.body.id);

    const duplicate = await request(app)
      .post('/api/admin/tags')
      .set('Cookie', admin.cookie)
      .send({ slug, name: 'Trùng' });
    expect(duplicate.status).toBe(409);

    const badSlug = await request(app)
      .post('/api/admin/tags')
      .set('Cookie', admin.cookie)
      .send({ slug: 'Có Dấu!', name: 'Sai slug' });
    expect(badSlug.status).toBe(400);

    const emptyName = await request(app)
      .post('/api/admin/tags')
      .set('Cookie', admin.cookie)
      .send({ slug: 'thieu-ten', name: '   ' });
    expect(emptyName.status).toBe(400);

    const tags = await request(app).get('/api/tags').query({ limit: 50 });
    expect(tags.status).toBe(200);
    expect(tags.body.items.map((item) => item.slug)).toContain(slug);

    const deleted = await request(app)
      .delete(`/api/admin/tags/${createdTag.body.id}`)
      .set('Cookie', admin.cookie)
      .set('Content-Type', 'application/json');
    expect(deleted.status).toBe(200);

    const deleteAgain = await request(app)
      .delete(`/api/admin/tags/${createdTag.body.id}`)
      .set('Cookie', admin.cookie)
      .set('Content-Type', 'application/json');
    expect(deleteAgain.status).toBe(404);
  });

  it('Admin xem thống kê đủ bốn nhóm chỉ số', async () => {
    const res = await request(app)
      .get('/api/admin/stats')
      .set('Cookie', admin.cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(expect.objectContaining({
      users_by_role: expect.objectContaining({
        tourist: expect.any(Number),
        owner: expect.any(Number),
        admin: expect.any(Number),
      }),
      places_by_status: expect.objectContaining({
        draft: expect.any(Number),
        pending: expect.any(Number),
        approved: expect.any(Number),
        rejected: expect.any(Number),
      }),
      bookings_by_status: expect.objectContaining({
        pending: expect.any(Number),
        confirmed: expect.any(Number),
        rejected: expect.any(Number),
        cancelled: expect.any(Number),
        completed: expect.any(Number),
      }),
      reviews_by_sentiment: expect.objectContaining({
        positive: expect.any(Number),
        neutral: expect.any(Number),
        negative: expect.any(Number),
      }),
    }));
    expect(res.body.users_by_role.tourist).toBeGreaterThanOrEqual(2);
    expect(res.body.reviews_by_sentiment.positive).toBeGreaterThanOrEqual(1);

    const forbidden = await request(app).get('/api/admin/stats').set('Cookie', owner.cookie);
    expect(forbidden.status).toBe(403);
    const anonymous = await request(app).get('/api/admin/stats');
    expect(anonymous.status).toBe(401);
  });
});
