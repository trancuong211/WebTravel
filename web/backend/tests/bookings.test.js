const request = require('supertest');

const {
  hasDatabase,
  createPool,
  getApp,
  createAndLogin,
  cleanupUsers,
} = require('./helpers');

const describeDb = hasDatabase ? describe : describe.skip;

function placeBody(overrides = {}) {
  return {
    name: 'Địa điểm đặt chỗ thử',
    description: 'Mô tả địa điểm đặt chỗ',
    address: 'Hà Nội',
    latitude: 21.0285,
    longitude: 105.8542,
    ...overrides,
  };
}

describeDb('TASK-008: Đặt chỗ', () => {
  let app;
  let pool;
  let owner1;
  let owner2;
  let tourist1;
  let tourist2;
  let admin;
  const userIds = [];

  async function createApprovedPlace(owner, overrides = {}) {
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

  async function createDraftPlace(owner) {
    const created = await request(app)
      .post('/api/places')
      .set('Cookie', owner.cookie)
      .send(placeBody({ name: 'Địa điểm chưa duyệt đặt chỗ' }));
    expect(created.status).toBe(201);
    return created.body;
  }

  async function todayInVietnam() {
    const { rows } = await pool.query(
      `SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS today`,
    );
    return rows[0].today;
  }

  function shiftDate(dateString, days) {
    const [y, m, d] = dateString.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d + days));
    return date.toISOString().slice(0, 10);
  }

  async function postBooking(placeId, cookie, overrides = {}) {
    const visitDate = overrides.visit_date ?? shiftDate(await todayInVietnam(), 5);
    return request(app)
      .post(`/api/places/${placeId}/bookings`)
      .set('Cookie', cookie)
      .send({ visit_date: visitDate, guests: 2, note: 'Đến buổi sáng', ...overrides });
  }

  beforeAll(async () => {
    app = getApp();
    pool = createPool();
    owner1 = await createAndLogin(app, pool, 'owner');
    owner2 = await createAndLogin(app, pool, 'owner');
    tourist1 = await createAndLogin(app, pool, 'tourist');
    tourist2 = await createAndLogin(app, pool, 'tourist');
    admin = await createAndLogin(app, pool, 'admin');
    userIds.push(owner1.id, owner2.id, tourist1.id, tourist2.id, admin.id);
  });

  afterAll(async () => {
    await cleanupUsers(pool, userIds);
    await pool.end();
  });

  it('Ngày quá khứ nhận 400 và dữ liệu đặt chỗ được kiểm tra', async () => {
    const place = await createApprovedPlace(owner1);
    const today = await todayInVietnam();
    const yesterday = shiftDate(today, -1);

    const past = await postBooking(place.id, tourist1.cookie, { visit_date: yesterday });
    expect(past.status).toBe(400);
    expect(past.body.error).toMatch(/quá khứ/i);

    const invalidDate = await postBooking(place.id, tourist1.cookie, { visit_date: '2026-02-30' });
    expect(invalidDate.status).toBe(400);

    const badFormat = await postBooking(place.id, tourist1.cookie, { visit_date: '05/06/2027' });
    expect(badFormat.status).toBe(400);

    for (const guests of [0, 51, 1.5, '2']) {
      const badGuests = await postBooking(place.id, tourist1.cookie, { guests });
      expect(badGuests.status, `guests=${guests}`).toBe(400);
    }

    const todayRes = await postBooking(place.id, tourist1.cookie, { visit_date: today });
    expect(todayRes.status).toBe(201);
    expect(todayRes.body).toMatchObject({
      place: { id: place.id, name: place.name },
      user: { id: tourist1.id },
      visit_date: today,
      guests: 2,
      note: 'Đến buổi sáng',
      status: 'pending',
    });
    expect(todayRes.body.user).toHaveProperty('full_name');
    expect(todayRes.body).not.toHaveProperty('password_hash');
    expect(new Date(todayRes.body.created_at).toISOString()).toBe(todayRes.body.created_at);

    const notTourist = await postBooking(place.id, owner1.cookie);
    expect(notTourist.status).toBe(403);
    const anonymous = await postBooking(place.id, '');
    expect(anonymous.status).toBe(401);
  });

  it('Đặt chỗ cho địa điểm chưa duyệt nhận 400', async () => {
    const draft = await createDraftPlace(owner1);
    for (const place of [draft]) {
      const res = await postBooking(place.id, tourist1.cookie);
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/duyệt/i);
    }

    const pendingCreated = await request(app)
      .post('/api/places')
      .set('Cookie', owner1.cookie)
      .send(placeBody({ name: 'Địa điểm chờ duyệt đặt chỗ' }));
    await request(app)
      .post(`/api/places/${pendingCreated.body.id}/submit`)
      .set('Cookie', owner1.cookie)
      .send({});
    const pending = await postBooking(pendingCreated.body.id, tourist1.cookie);
    expect(pending.status).toBe(400);

    const missing = await postBooking(999999999, tourist1.cookie);
    expect(missing.status).toBe(404);
  });

  it('Chuyển trạng thái sai nhận 400; owner từ chối confirmed nhận 400', async () => {
    const place = await createApprovedPlace(owner1, { name: 'Địa điểm xử lý trạng thái' });
    const first = await postBooking(place.id, tourist1.cookie);
    expect(first.status).toBe(201);

    const invalidStatus = await request(app)
      .patch(`/api/owner/bookings/${first.body.id}`)
      .set('Cookie', owner1.cookie)
      .send({ status: 'completed' });
    expect(invalidStatus.status).toBe(400);

    const confirmed = await request(app)
      .patch(`/api/owner/bookings/${first.body.id}`)
      .set('Cookie', owner1.cookie)
      .send({ status: 'confirmed' });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.status).toBe('confirmed');

    const rejectConfirmed = await request(app)
      .patch(`/api/owner/bookings/${first.body.id}`)
      .set('Cookie', owner1.cookie)
      .send({ status: 'rejected' });
    expect(rejectConfirmed.status).toBe(400);
    expect(rejectConfirmed.body.error).toMatch(/đang chờ/i);

    const confirmAgain = await request(app)
      .patch(`/api/owner/bookings/${first.body.id}`)
      .set('Cookie', owner1.cookie)
      .send({ status: 'confirmed' });
    expect(confirmAgain.status).toBe(400);

    const second = await postBooking(place.id, tourist2.cookie);
    const rejected = await request(app)
      .patch(`/api/owner/bookings/${second.body.id}`)
      .set('Cookie', owner1.cookie)
      .send({ status: 'rejected' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.status).toBe('rejected');

    const touristPatch = await request(app)
      .patch(`/api/owner/bookings/${first.body.id}`)
      .set('Cookie', tourist1.cookie)
      .send({ status: 'rejected' });
    expect(touristPatch.status).toBe(403);
  });

  it('Owner chỉ thấy yêu cầu của địa điểm mình và không xử lý được yêu cầu chủ khác', async () => {
    const place1 = await createApprovedPlace(owner1, { name: 'Địa điểm chủ một' });
    const place2 = await createApprovedPlace(owner2, { name: 'Địa điểm chủ hai' });

    const booking1 = await postBooking(place1.id, tourist1.cookie);
    const booking2 = await postBooking(place2.id, tourist1.cookie);
    expect(booking1.status).toBe(201);
    expect(booking2.status).toBe(201);

    const list1 = await request(app)
      .get('/api/owner/bookings')
      .query({ limit: 50 })
      .set('Cookie', owner1.cookie);
    expect(list1.status).toBe(200);
    const ids1 = list1.body.items.map((item) => item.id);
    expect(ids1).toContain(booking1.body.id);
    expect(ids1).not.toContain(booking2.body.id);
    expect(list1.body.items.every((item) => item.place.name !== place2.name)).toBe(true);

    const list2 = await request(app)
      .get('/api/owner/bookings')
      .query({ limit: 50 })
      .set('Cookie', owner2.cookie);
    expect(list2.status).toBe(200);
    const ids2 = list2.body.items.map((item) => item.id);
    expect(ids2).toContain(booking2.body.id);
    expect(ids2).not.toContain(booking1.body.id);

    const forbidden = await request(app)
      .patch(`/api/owner/bookings/${booking2.body.id}`)
      .set('Cookie', owner1.cookie)
      .send({ status: 'confirmed' });
    expect(forbidden.status).toBe(403);
  });

  it('Tourist chỉ thấy yêu cầu của mình và hủy được khi pending hoặc confirmed', async () => {
    const place = await createApprovedPlace(owner1, { name: 'Địa điểm hủy đặt chỗ' });
    const booking = await postBooking(place.id, tourist1.cookie);
    expect(booking.status).toBe(201);

    const mine = await request(app)
      .get('/api/bookings/mine')
      .query({ limit: 50 })
      .set('Cookie', tourist1.cookie);
    expect(mine.status).toBe(200);
    expect(mine.body.items.map((item) => item.id)).toContain(booking.body.id);

    const otherMine = await request(app)
      .get('/api/bookings/mine')
      .query({ limit: 50 })
      .set('Cookie', tourist2.cookie);
    expect(otherMine.status).toBe(200);
    expect(otherMine.body.items.map((item) => item.id)).not.toContain(booking.body.id);

    const otherCancel = await request(app)
      .post(`/api/bookings/${booking.body.id}/cancel`)
      .set('Cookie', tourist2.cookie)
      .send({});
    expect(otherCancel.status).toBe(403);

    const cancelPending = await request(app)
      .post(`/api/bookings/${booking.body.id}/cancel`)
      .set('Cookie', tourist1.cookie)
      .send({});
    expect(cancelPending.status).toBe(200);
    expect(cancelPending.body.status).toBe('cancelled');

    const cancelAgain = await request(app)
      .post(`/api/bookings/${booking.body.id}/cancel`)
      .set('Cookie', tourist1.cookie)
      .send({});
    expect(cancelAgain.status).toBe(400);

    const second = await postBooking(place.id, tourist1.cookie);
    await request(app)
      .patch(`/api/owner/bookings/${second.body.id}`)
      .set('Cookie', owner1.cookie)
      .send({ status: 'confirmed' });
    const cancelConfirmed = await request(app)
      .post(`/api/bookings/${second.body.id}/cancel`)
      .set('Cookie', tourist1.cookie)
      .send({});
    expect(cancelConfirmed.status).toBe(200);
    expect(cancelConfirmed.body.status).toBe('cancelled');
  });

  it('Yêu cầu confirmed có ngày đến đã qua thành completed khi đọc danh sách', async () => {
    const place = await createApprovedPlace(owner1, { name: 'Địa điểm quá ngày đến' });
    const first = await postBooking(place.id, tourist1.cookie);
    expect(first.status).toBe(201);
    await request(app)
      .patch(`/api/owner/bookings/${first.body.id}`)
      .set('Cookie', owner1.cookie)
      .send({ status: 'confirmed' });

    const today = await todayInVietnam();
    const yesterday = shiftDate(today, -1);
    await pool.query('UPDATE bookings SET visit_date = $2::date WHERE id = $1', [first.body.id, yesterday]);

    const mine = await request(app)
      .get('/api/bookings/mine')
      .query({ limit: 50 })
      .set('Cookie', tourist1.cookie);
    expect(mine.status).toBe(200);
    const found = mine.body.items.find((item) => item.id === first.body.id);
    expect(found.status).toBe('completed');
    expect(found.visit_date).toBe(yesterday);

    const second = await postBooking(place.id, tourist2.cookie);
    expect(second.status).toBe(201);
    await request(app)
      .patch(`/api/owner/bookings/${second.body.id}`)
      .set('Cookie', owner1.cookie)
      .send({ status: 'confirmed' });
    await pool.query('UPDATE bookings SET visit_date = $2::date WHERE id = $1', [second.body.id, yesterday]);

    const ownerList = await request(app)
      .get('/api/owner/bookings')
      .query({ limit: 50 })
      .set('Cookie', owner1.cookie);
    expect(ownerList.status).toBe(200);
    const ownerFound = ownerList.body.items.find((item) => item.id === second.body.id);
    expect(ownerFound.status).toBe('completed');
  });
});
