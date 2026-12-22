const request = require('supertest');

const {
  hasDatabase,
  createPool,
  getApp,
  createAndLogin,
  cleanupUsers,
} = require('./helpers');

const describeDb = hasDatabase ? describe : describe.skip;

function futureDate(days = 7) {
  const now = new Date();
  now.setUTCDate(now.getUTCDate() + days);
  return now.toISOString().slice(0, 10);
}

describeDb('TASK-012: Kịch bản đầu cuối ba vai trò', () => {
  let app;
  let pool;
  let owner;
  let tourist;
  let admin;
  const userIds = [];
  let place;
  let reviewId;

  beforeAll(async () => {
    app = getApp();
    pool = createPool();
    owner = await createAndLogin(app, pool, 'owner');
    tourist = await createAndLogin(app, pool, 'tourist');
    admin = await createAndLogin(app, pool, 'admin');
    userIds.push(owner.id, tourist.id, admin.id);
  });

  afterAll(async () => {
    await cleanupUsers(pool, userIds);
    await pool.end();
  });

  it('chủ địa điểm tạo → gửi duyệt, quản trị duyệt → hiển thị công khai', async () => {
    const tagsRes = await request(app).get('/api/tags').expect(200);
    expect(tagsRes.body.items.length).toBeGreaterThan(0);
    const referenceTag = tagsRes.body.items[0];

    const created = await request(app)
      .post('/api/places')
      .set('Cookie', owner.cookie)
      .send({
        name: `Hồ test E2E ${Date.now()}`,
        description: 'Một địa điểm thử nghiệm đầu cuối với mô tả đầy đủ cho khách du lịch.',
        address: 'Phường Hàng Trống, Hà Nội',
        latitude: 21.0285,
        longitude: 105.852,
        tag_ids: [referenceTag.id],
        image_urls: ['https://picsum.photos/seed/e2e-place/800/600'],
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body.status).toBe('draft');
    place = created.body;

    const submitted = await request(app)
      .post(`/api/places/${place.id}/submit`)
      .set('Cookie', owner.cookie)
      .send({});
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    expect(submitted.body.status).toBe('pending');

    const pendingList = await request(app)
      .get('/api/admin/places?status=pending&limit=50')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(pendingList.body.items.some((item) => item.id === place.id)).toBe(true);

    const approved = await request(app)
      .patch(`/api/admin/places/${place.id}`)
      .set('Cookie', admin.cookie)
      .send({ status: 'approved' });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body.status).toBe('approved');

    const publicList = await request(app)
      .get(`/api/places?q=${encodeURIComponent(place.name)}`)
      .expect(200);
    expect(publicList.body.items.some((item) => item.id === place.id)).toBe(true);

    const publicDetail = await request(app).get(`/api/places/${place.id}`).expect(200);
    expect(publicDetail.body.name).toBe(place.name);
    expect(publicDetail.body.images).toContain('https://picsum.photos/seed/e2e-place/800/600');
  });

  it('du khách tìm kiếm, đặt chỗ và viết đánh giá; chủ địa điểm xác nhận đặt chỗ', async () => {
    const search = await request(app)
      .get(`/api/search?q=${encodeURIComponent(place.name)}`)
      .expect(200);
    expect(Array.isArray(search.body.items)).toBe(true);
    expect(search.body.items.some((item) => item.id === place.id)).toBe(true);
    expect(search.body.items.find((item) => item.id === place.id)).toHaveProperty('explain');

    const visitDate = futureDate(7);
    const booking = await request(app)
      .post(`/api/places/${place.id}/bookings`)
      .set('Cookie', tourist.cookie)
      .send({ visit_date: visitDate, guests: 3, note: 'Đi cùng gia đình' });
    expect(booking.status, JSON.stringify(booking.body)).toBe(201);
    expect(booking.body.status).toBe('pending');

    const ownerBookings = await request(app)
      .get('/api/owner/bookings?limit=50')
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(ownerBookings.body.items.some((item) => item.id === booking.body.id)).toBe(true);

    const confirmed = await request(app)
      .patch(`/api/owner/bookings/${booking.body.id}`)
      .set('Cookie', owner.cookie)
      .send({ status: 'confirmed' });
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    expect(confirmed.body.status).toBe('confirmed');

    const myBookings = await request(app)
      .get('/api/bookings/mine?limit=50')
      .set('Cookie', tourist.cookie)
      .expect(200);
    expect(myBookings.body.items.some((item) => item.id === booking.body.id && item.status === 'confirmed')).toBe(true);

    const review = await request(app)
      .post(`/api/places/${place.id}/reviews`)
      .set('Cookie', tourist.cookie)
      .send({ rating: 5, content: 'Địa điểm đẹp và dễ tìm, rất đáng ghé thăm.' });
    expect(review.status, JSON.stringify(review.body)).toBe(201);
    reviewId = review.body.id;

    const reviews = await request(app).get(`/api/places/${place.id}/reviews`).expect(200);
    expect(reviews.body.items.some((item) => item.id === reviewId)).toBe(true);
    expect(reviews.body.total).toBe(1);
  });

  it('quản trị xem thống kê, ẩn đánh giá, khóa/mở khóa tài khoản và quản lý thẻ', async () => {
    const stats = await request(app)
      .get('/api/admin/stats')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(stats.body.users_by_role.tourist).toBeGreaterThanOrEqual(1);
    expect(stats.body).toHaveProperty('places_by_status');
    expect(stats.body).toHaveProperty('bookings_by_status');
    expect(stats.body).toHaveProperty('reviews_by_sentiment');

    const hidden = await request(app)
      .patch(`/api/admin/reviews/${reviewId}`)
      .set('Cookie', admin.cookie)
      .send({ is_hidden: true });
    expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
    const publicReviews = await request(app).get(`/api/places/${place.id}/reviews`).expect(200);
    expect(publicReviews.body.items.some((item) => item.id === reviewId)).toBe(false);

    const locked = await request(app)
      .patch(`/api/admin/users/${tourist.id}`)
      .set('Cookie', admin.cookie)
      .send({ is_active: false });
    expect(locked.status, JSON.stringify(locked.body)).toBe(200);
    expect(locked.body.is_active).toBe(false);

    const blockedLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: tourist.email, password: tourist.password });
    expect(blockedLogin.status).toBe(403);

    const unlocked = await request(app)
      .patch(`/api/admin/users/${tourist.id}`)
      .set('Cookie', admin.cookie)
      .send({ is_active: true });
    expect(unlocked.status).toBe(200);
    expect(unlocked.body.is_active).toBe(true);

    const newTag = await request(app)
      .post('/api/admin/tags')
      .set('Cookie', admin.cookie)
      .send({ slug: `e2e-${Date.now()}`, name: 'Thẻ kiểm thử đầu cuối' });
    expect(newTag.status, JSON.stringify(newTag.body)).toBe(201);
    const removed = await request(app)
      .delete(`/api/admin/tags/${newTag.body.id}`)
      .set('Cookie', admin.cookie)
      .set('Content-Type', 'application/json');
    expect(removed.status).toBe(200);
  });

  it('phân quyền giữa các vai trò được kiểm tra ở backend', async () => {
    await request(app)
      .post('/api/places')
      .set('Cookie', tourist.cookie)
      .send({
        name: 'Không được phép',
        description: 'Du khách không được tạo địa điểm',
        address: 'Hà Nội',
        latitude: 21.0285,
        longitude: 105.8542,
      })
      .expect(403);

    await request(app)
      .get('/api/admin/stats')
      .set('Cookie', owner.cookie)
      .expect(403);

    await request(app)
      .post(`/api/places/${place.id}/bookings`)
      .set('Cookie', owner.cookie)
      .send({ visit_date: futureDate(3), guests: 2 })
      .expect(403);
  });
});
