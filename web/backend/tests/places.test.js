const request = require('supertest');

const {
  hasDatabase,
  uniqueEmail,
  createPool,
  getApp,
  createAndLogin,
  cleanupUsers,
} = require('./helpers');

const describeDb = hasDatabase ? describe : describe.skip;

let tagSequence = 0;
function uniqueSlug(prefix = 'tag') {
  tagSequence += 1;
  return `${prefix}-${Date.now()}-${tagSequence}-${Math.random().toString(36).slice(2, 7)}`;
}

function placeBody(overrides = {}) {
  return {
    name: 'Địa điểm thử',
    description: 'Mô tả địa điểm thử',
    address: 'Hà Nội',
    latitude: 21.0285,
    longitude: 105.8542,
    ...overrides,
  };
}

describeDb('TASK-004: Địa điểm và duyệt', () => {
  let app;
  let pool;
  let owner;
  let owner2;
  let admin;
  let tourist;
  const userIds = [];
  const createdTagIds = [];

  async function createPlace(ownerCookie, overrides = {}) {
    const res = await request(app)
      .post('/api/places')
      .set('Cookie', ownerCookie)
      .send(placeBody(overrides));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body;
  }

  function submitPlace(id, cookie = owner.cookie) {
    return request(app)
      .post(`/api/places/${id}/submit`)
      .set('Cookie', cookie)
      .send({});
  }

  function reviewPlace(id, body, cookie = admin.cookie) {
    return request(app)
      .patch(`/api/admin/places/${id}`)
      .set('Cookie', cookie)
      .send(body);
  }

  async function createApproved(overrides = {}, ownerCookie = owner.cookie) {
    const place = await createPlace(ownerCookie, overrides);
    const submitRes = await submitPlace(place.id, ownerCookie);
    expect(submitRes.status).toBe(200);
    const reviewRes = await reviewPlace(place.id, { status: 'approved' });
    expect(reviewRes.status).toBe(200);
    return reviewRes.body;
  }

  beforeAll(async () => {
    app = getApp();
    pool = createPool();
    owner = await createAndLogin(app, pool, 'owner');
    owner2 = await createAndLogin(app, pool, 'owner');
    admin = await createAndLogin(app, pool, 'admin');
    tourist = await createAndLogin(app, pool, 'tourist');
    userIds.push(owner.id, owner2.id, admin.id, tourist.id);
  });

  afterAll(async () => {
    await cleanupUsers(pool, userIds);
    if (createdTagIds.length > 0) {
      await pool.query('DELETE FROM tags WHERE id = ANY($1::int[])', [createdTagIds]);
    }
    await pool.end();
  });

  it('Chỉ địa điểm approved hiện công khai', async () => {
    const draft = await createPlace(owner.cookie, { name: 'Địa điểm nháp công khai' });

    const pendingPlace = await createPlace(owner.cookie, { name: 'Địa điểm chờ duyệt công khai' });
    expect((await submitPlace(pendingPlace.id)).status).toBe(200);

    const rejectedPlace = await createPlace(owner.cookie, { name: 'Địa điểm bị từ chối công khai' });
    expect((await submitPlace(rejectedPlace.id)).status).toBe(200);
    expect((await reviewPlace(rejectedPlace.id, { status: 'rejected', reason: 'Thiếu thông tin' })).status).toBe(200);

    const approved = await createApproved({ name: 'Địa điểm đã duyệt công khai' });

    const listRes = await request(app).get('/api/places').query({ limit: 50 });
    expect(listRes.status).toBe(200);
    const ids = listRes.body.items.map((item) => item.id);

    expect(ids).toContain(approved.id);
    expect(ids).not.toContain(draft.id);
    expect(ids).not.toContain(pendingPlace.id);
    expect(ids).not.toContain(rejectedPlace.id);

    const approvedDetail = await request(app).get(`/api/places/${approved.id}`);
    expect(approvedDetail.status).toBe(200);
    expect(approvedDetail.body).toMatchObject({
      id: approved.id,
      name: 'Địa điểm đã duyệt công khai',
      description: 'Mô tả địa điểm thử',
      distance_km: null,
      avg_rating: null,
      review_count: 0,
    });
    expect(approvedDetail.body).not.toHaveProperty('status');
    expect(approvedDetail.body).not.toHaveProperty('reject_reason');
    expect(Array.isArray(approvedDetail.body.images)).toBe(true);
    expect(Array.isArray(approvedDetail.body.tags)).toBe(true);

    for (const place of [draft, pendingPlace, rejectedPlace]) {
      const publicDetail = await request(app).get(`/api/places/${place.id}`);
      expect(publicDetail.status).toBe(404);
    }
  });

  it('Owner không sửa được địa điểm người khác', async () => {
    const place = await createPlace(owner.cookie, { name: 'Địa điểm của chủ thứ nhất' });

    const updateRes = await request(app)
      .put(`/api/places/${place.id}`)
      .set('Cookie', owner2.cookie)
      .send(placeBody({ name: 'Tên bị sửa trộm' }));
    expect(updateRes.status).toBe(403);
    expect(updateRes.body.error).toMatch(/quyền/i);

    const submitRes = await submitPlace(place.id, owner2.cookie);
    expect(submitRes.status).toBe(403);

    const ownerDetail = await request(app)
      .get(`/api/owner/places/${place.id}`)
      .set('Cookie', owner.cookie);
    expect(ownerDetail.status).toBe(200);
    expect(ownerDetail.body.name).toBe('Địa điểm của chủ thứ nhất');

    const anonymousUpdate = await request(app)
      .put(`/api/places/${place.id}`)
      .send(placeBody({ name: 'Tên bị sửa bởi khách' }));
    expect(anonymousUpdate.status).toBe(401);

    const touristUpdate = await request(app)
      .put(`/api/places/${place.id}`)
      .set('Cookie', tourist.cookie)
      .send(placeBody({ name: 'Tên bị sửa bởi tourist' }));
    expect(touristUpdate.status).toBe(403);
  });

  it('Sửa mô tả thì về pending', async () => {
    const approved = await createApproved({
      name: 'Địa điểm sẽ sửa mô tả',
      description: 'Mô tả ban đầu',
    });
    expect(approved.status).toBe('approved');

    const updateRes = await request(app)
      .put(`/api/places/${approved.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({
        name: approved.name,
        description: 'Mô tả đã thay đổi',
        address: approved.address,
        latitude: approved.latitude,
        longitude: approved.longitude,
      }));
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.status).toBe('pending');
    expect(updateRes.body.reject_reason).toBeNull();
    expect(updateRes.body.description).toBe('Mô tả đã thay đổi');

    const publicDetail = await request(app).get(`/api/places/${approved.id}`);
    expect(publicDetail.status).toBe(404);

    const adminDetail = await request(app)
      .get(`/api/admin/places/${approved.id}`)
      .set('Cookie', admin.cookie);
    expect(adminDetail.status).toBe(200);
    expect(adminDetail.body.status).toBe('pending');

    const secondApproved = await createApproved({
      name: 'Địa điểm đổi tên',
      description: 'Giữ nguyên mô tả',
    });
    const renameRes = await request(app)
      .put(`/api/places/${secondApproved.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({
        name: 'Địa điểm đã đổi tên',
        description: 'Giữ nguyên mô tả',
      }));
    expect(renameRes.status).toBe(200);
    expect(renameRes.body.status).toBe('approved');
  });

  it('Tìm "ho guom" ra địa điểm có "Hồ Gươm"', async () => {
    const hoGuom = await createApproved({
      name: 'Hồ Gươm',
      description: 'Hồ nước nổi tiếng giữa trung tâm',
      address: 'Hoàn Kiếm, Hà Nội',
    });
    const museum = await createApproved({
      name: 'Bảo tàng Hà Nội',
      description: 'Không gian trưng bày hiện vật lịch sử',
      address: 'Phạm Hùng, Hà Nội',
    });
    const pendingHoGuom = await createPlace(owner.cookie, {
      name: 'Hồ Gươm chưa duyệt',
      description: 'Không được hiện công khai',
    });
    expect((await submitPlace(pendingHoGuom.id)).status).toBe(200);

    const res = await request(app).get('/api/places').query({ q: 'ho guom', limit: 50 });
    expect(res.status).toBe(200);
    const ids = res.body.items.map((item) => item.id);

    expect(ids).toContain(hoGuom.id);
    expect(ids).not.toContain(museum.id);
    expect(ids).not.toContain(pendingHoGuom.id);
  });

  it('Lọc theo thẻ và khoảng cách có tính distance_km', async () => {
    const { rows } = await pool.query(
      `INSERT INTO tags (slug, name) VALUES ($1, $2) RETURNING id`,
      [uniqueSlug('loc'), 'Thẻ lọc thử'],
    );
    const tagId = rows[0].id;
    createdTagIds.push(tagId);
    const slug = (await pool.query('SELECT slug FROM tags WHERE id = $1', [tagId])).rows[0].slug;

    const near = await createApproved({
      name: 'Điểm gần hồ',
      latitude: 21.0285,
      longitude: 105.8542,
      tag_ids: [tagId],
    });
    const far = await createApproved({
      name: 'Điểm xa hồ',
      latitude: 21.2,
      longitude: 105.9,
      tag_ids: [tagId],
    });

    const res = await request(app).get('/api/places').query({
      tag: slug,
      lat: 21.0285,
      lng: 105.8542,
      radius_km: 5,
      limit: 50,
    });
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].id).toBe(near.id);
    expect(res.body.items[0].distance_km).toBeCloseTo(0, 3);
    expect(res.body.items[0].tags).toEqual([expect.objectContaining({ slug })]);
    expect(res.body.items.map((item) => item.id)).not.toContain(far.id);

    const bad = await request(app).get('/api/places').query({ radius_km: 5 });
    expect(bad.status).toBe(400);
  });

  it('Địa điểm chưa duyệt chỉ owner và admin xem được qua endpoint riêng', async () => {
    const draft = await createPlace(owner.cookie, { name: 'Địa điểm nháp riêng tư' });

    expect((await request(app).get(`/api/places/${draft.id}`)).status).toBe(404);
    expect((await request(app).get(`/api/owner/places/${draft.id}`)).status).toBe(401);
    expect((await request(app).get(`/api/admin/places/${draft.id}`)).status).toBe(401);

    const ownerDetail = await request(app)
      .get(`/api/owner/places/${draft.id}`)
      .set('Cookie', owner.cookie);
    expect(ownerDetail.status).toBe(200);
    expect(ownerDetail.body).toMatchObject({
      id: draft.id,
      status: 'draft',
      reject_reason: null,
      description: 'Mô tả địa điểm thử',
    });

    const otherOwnerDetail = await request(app)
      .get(`/api/owner/places/${draft.id}`)
      .set('Cookie', owner2.cookie);
    expect(otherOwnerDetail.status).toBe(403);

    const touristDetail = await request(app)
      .get(`/api/owner/places/${draft.id}`)
      .set('Cookie', tourist.cookie);
    expect(touristDetail.status).toBe(403);

    const adminDetail = await request(app)
      .get(`/api/admin/places/${draft.id}`)
      .set('Cookie', admin.cookie);
    expect(adminDetail.status).toBe(200);
    expect(adminDetail.body.status).toBe('draft');

    const ownerOnAdmin = await request(app)
      .get(`/api/admin/places/${draft.id}`)
      .set('Cookie', owner.cookie);
    expect(ownerOnAdmin.status).toBe(403);

    const ownerList = await request(app)
      .get('/api/owner/places')
      .query({ limit: 50 })
      .set('Cookie', owner.cookie);
    expect(ownerList.status).toBe(200);
    expect(ownerList.body.items.map((item) => item.id)).toContain(draft.id);

    const otherOwnerList = await request(app)
      .get('/api/owner/places')
      .query({ limit: 50 })
      .set('Cookie', owner2.cookie);
    expect(otherOwnerList.status).toBe(200);
    expect(otherOwnerList.body.items.every((item) => item.id !== draft.id)).toBe(true);

    const adminDefaultBefore = await request(app)
      .get('/api/admin/places')
      .query({ limit: 50 })
      .set('Cookie', admin.cookie);
    expect(adminDefaultBefore.status).toBe(200);
    expect(adminDefaultBefore.body.items.every((item) => item.id !== draft.id)).toBe(true);

    expect((await submitPlace(draft.id)).status).toBe(200);
    const adminDefaultAfter = await request(app)
      .get('/api/admin/places')
      .query({ limit: 50 })
      .set('Cookie', admin.cookie);
    expect(adminDefaultAfter.status).toBe(200);
    expect(adminDefaultAfter.body.items.map((item) => item.id)).toContain(draft.id);
  });

  it('Danh sách có phân trang theo docs/api-conventions.md', async () => {
    const slug = uniqueSlug('paging');
    const { rows } = await pool.query(
      `INSERT INTO tags (slug, name) VALUES ($1, $2) RETURNING id`,
      [slug, 'Thẻ phân trang thử'],
    );
    const tagId = rows[0].id;
    createdTagIds.push(tagId);

    const created = [];
    for (let i = 1; i <= 3; i += 1) {
      created.push(await createApproved({ name: `Địa điểm phân trang ${i}`, tag_ids: [tagId] }));
    }

    const defaultPage = await request(app).get('/api/places').query({ tag: slug });
    expect(defaultPage.status).toBe(200);
    expect(defaultPage.body).toMatchObject({ page: 1, limit: 20, total: 3 });
    expect(defaultPage.body.items).toHaveLength(3);
    expect(defaultPage.body.items.map((item) => item.id)).toEqual(created.map((p) => p.id));

    const page1 = await request(app).get('/api/places').query({ tag: slug, page: 1, limit: 2 });
    expect(page1.status).toBe(200);
    expect(page1.body).toMatchObject({ page: 1, limit: 2, total: 3 });
    expect(page1.body.items.map((item) => item.id)).toEqual([created[0].id, created[1].id]);

    const page2 = await request(app).get('/api/places').query({ tag: slug, page: 2, limit: 2 });
    expect(page2.status).toBe(200);
    expect(page2.body).toMatchObject({ page: 2, limit: 2, total: 3 });
    expect(page2.body.items.map((item) => item.id)).toEqual([created[2].id]);

    for (const query of [{ page: 0 }, { page: -1 }, { limit: 51 }, { limit: 0 }, { limit: 'abc' }]) {
      const bad = await request(app).get('/api/places').query(query);
      expect(bad.status, JSON.stringify(query)).toBe(400);
      expect(typeof bad.body.error).toBe('string');
    }

    const tagsRes = await request(app).get('/api/tags');
    expect(tagsRes.status).toBe(200);
    expect(tagsRes.body.page).toBe(1);
    expect(tagsRes.body.limit).toBe(20);
    expect(tagsRes.body.total).toBeGreaterThanOrEqual(16);
    expect(tagsRes.body.items.map((tag) => tag.slug)).toContain(slug);
    expect(tagsRes.body.items[0]).toEqual(expect.objectContaining({
      id: expect.any(Number),
      slug: expect.any(String),
      name: expect.any(String),
    }));

    const ownerPage = await request(app)
      .get('/api/owner/places')
      .query({ page: 1, limit: 2 })
      .set('Cookie', owner.cookie);
    expect(ownerPage.status).toBe(200);
    expect(ownerPage.body).toMatchObject({ page: 1, limit: 2 });
    expect(ownerPage.body.items).toHaveLength(2);
    expect(ownerPage.body.total).toBeGreaterThanOrEqual(3);

    const adminPage = await request(app)
      .get('/api/admin/places')
      .query({ status: 'approved', page: 1, limit: 1 })
      .set('Cookie', admin.cookie);
    expect(adminPage.status).toBe(200);
    expect(adminPage.body).toMatchObject({ page: 1, limit: 1 });
    expect(adminPage.body.items).toHaveLength(1);
    expect(adminPage.body.total).toBeGreaterThanOrEqual(1);
  });

  it('Admin từ chối cần lý do, owner sửa rồi gửi lại được', async () => {
    const place = await createPlace(owner.cookie, { name: 'Địa điểm bị từ chối thử' });
    expect((await submitPlace(place.id)).status).toBe(200);

    const noReason = await reviewPlace(place.id, { status: 'rejected' });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error).toMatch(/lý do/i);

    const badStatus = await reviewPlace(place.id, { status: 'approvedd' });
    expect(badStatus.status).toBe(400);

    const nonAdmin = await reviewPlace(place.id, { status: 'approved' }, owner.cookie);
    expect(nonAdmin.status).toBe(403);

    const rejected = await reviewPlace(place.id, { status: 'rejected', reason: 'Thiếu ảnh thực tế' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.status).toBe('rejected');
    expect(rejected.body.reject_reason).toBe('Thiếu ảnh thực tế');

    const publicDetail = await request(app).get(`/api/places/${place.id}`);
    expect(publicDetail.status).toBe(404);

    const editRejected = await request(app)
      .put(`/api/places/${place.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({
        name: 'Địa điểm bị từ chối thử',
        description: 'Đã bổ sung thông tin',
        image_urls: ['https://example.com/anh.jpg'],
      }));
    expect(editRejected.status).toBe(200);
    expect(editRejected.body.images).toEqual(['https://example.com/anh.jpg']);

    const resubmit = await submitPlace(place.id);
    expect(resubmit.status).toBe(200);
    expect(resubmit.body.status).toBe('pending');
    expect(resubmit.body.reject_reason).toBeNull();

    const approved = await reviewPlace(place.id, { status: 'approved' });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('approved');
    expect(approved.body.reject_reason).toBeNull();

    const again = await reviewPlace(place.id, { status: 'rejected', reason: 'Lần hai' });
    expect(again.status).toBe(409);
  });

  it('Kiểm tra dữ liệu đầu vào, ảnh và thẻ khi tạo địa điểm', async () => {
    const invalidCases = [
      [{ name: '   ' }, /Tên địa điểm/],
      [{ description: '' }, /Mô tả/],
      [{ address: '' }, /Địa chỉ/],
      [{ latitude: 95 }, /Vĩ độ/],
      [{ longitude: '105.8' }, /Kinh độ/],
      [{ tag_ids: '1' }, /tag_ids/],
      [{ tag_ids: [999999999] }, /không tồn tại/i],
      [{ image_urls: Array.from({ length: 11 }, (_, i) => `https://example.com/${i}.jpg`) }, /tối đa 10/i],
      [{ image_urls: ['javascript:alert(1)'] }, /http/i],
      [{ image_urls: [`https://example.com/${'a'.repeat(500)}.jpg`] }, /500/],
    ];

    for (const [overrides, pattern] of invalidCases) {
      const res = await request(app)
        .post('/api/places')
        .set('Cookie', owner.cookie)
        .send(placeBody(overrides));
      expect(res.status, JSON.stringify(overrides)).toBe(400);
      expect(res.body.error).toMatch(pattern);
    }

    const tagsRes = await request(app).get('/api/tags');
    const firstTag = tagsRes.body.items[0];
    const valid = await createPlace(owner.cookie, {
      tag_ids: [firstTag.id],
      image_urls: ['https://example.com/a.jpg', 'http://example.com/b.jpg'],
    });
    expect(valid.tags).toEqual([{ slug: firstTag.slug, name: firstTag.name }]);
    expect(valid.images).toEqual(['https://example.com/a.jpg', 'http://example.com/b.jpg']);
    expect(valid.thumbnail).toBe('https://example.com/a.jpg');
    expect(valid.status).toBe('draft');

    const badTagUpdate = await request(app)
      .put(`/api/places/${valid.id}`)
      .set('Cookie', owner.cookie)
      .send(placeBody({ tag_ids: [999999999] }));
    expect(badTagUpdate.status).toBe(400);
  });

  it('Trả 404 cho ID không tồn tại và 400 cho ID không hợp lệ', async () => {
    const missing = await request(app)
      .get('/api/owner/places/999999999')
      .set('Cookie', owner.cookie);
    expect(missing.status).toBe(404);

    const adminMissing = await request(app)
      .get('/api/admin/places/999999999')
      .set('Cookie', admin.cookie);
    expect(adminMissing.status).toBe(404);

    const publicInvalid = await request(app).get('/api/places/abc');
    expect(publicInvalid.status).toBe(400);

    const publicMissing = await request(app).get('/api/places/999999999');
    expect(publicMissing.status).toBe(404);
  });
});
