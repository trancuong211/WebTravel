const request = require('supertest');
const jwt = require('jsonwebtoken');

const {
  hasDatabase,
  TEST_PASSWORD,
  uniqueEmail,
  createPool,
  getApp,
  cookieFrom,
  register,
  login,
  createAndLogin,
  cleanupUsers,
} = require('./helpers');
const { resetLoginRateLimit } = require('../src/middleware/rate-limit');

const describeDb = hasDatabase ? describe : describe.skip;

describeDb('TASK-002: Tài khoản và phân quyền', () => {
  let app;
  let pool;
  const userIds = [];

  beforeAll(() => {
    app = getApp();
    pool = createPool();
  });

  beforeEach(() => {
    resetLoginRateLimit();
  });

  afterAll(async () => {
    await cleanupUsers(pool, userIds);
    await pool.end();
  });

  it('Đăng ký role=admin nhận 400', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: uniqueEmail('fakeadmin'),
      password: TEST_PASSWORD,
      full_name: 'Admin giả',
      role: 'admin',
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/admin/i);
  });

  it('Sai vai trò nhận 403', async () => {
    const touristEmail = uniqueEmail('tourist');
    const registerRes = await register(app, { email: touristEmail, role: 'tourist' });
    userIds.push(registerRes.body.id);
    const loginRes = await login(app, touristEmail);
    const cookie = cookieFrom(loginRes);

    const createPlaceRes = await request(app)
      .post('/api/places')
      .set('Cookie', cookie)
      .send({
        name: 'Địa điểm thử',
        description: 'Mô tả thử',
        address: 'Hà Nội',
        latitude: 21.0285,
        longitude: 105.8542,
      });
    expect(createPlaceRes.status).toBe(403);

    const ownerListRes = await request(app).get('/api/owner/places').set('Cookie', cookie);
    expect(ownerListRes.status).toBe(403);

    const adminListRes = await request(app).get('/api/admin/places').set('Cookie', cookie);
    expect(adminListRes.status).toBe(403);
  });

  it('Tài khoản bị khóa không dùng được API', async () => {
    const owner = await createAndLogin(app, pool, 'owner');
    userIds.push(owner.id);

    await pool.query('UPDATE users SET is_active = FALSE WHERE id = $1', [owner.id]);

    const meRes = await request(app).get('/api/auth/me').set('Cookie', owner.cookie);
    expect(meRes.status).toBe(403);
    expect(meRes.body.error).toMatch(/khóa/i);

    const createRes = await request(app)
      .post('/api/places')
      .set('Cookie', owner.cookie)
      .send({
        name: 'Địa điểm thử',
        description: 'Mô tả thử',
        address: 'Hà Nội',
        latitude: 21.0285,
        longitude: 105.8542,
      });
    expect(createRes.status).toBe(403);

    const loginRes = await login(app, owner.email, owner.password);
    expect(loginRes.status).toBe(403);
    expect(loginRes.body.error).toMatch(/khóa/i);
  });

  it('Đăng nhập sai quá 10 lần trong 15 phút nhận 429', async () => {
    const email = uniqueEmail('ratelimit');
    const registerRes = await register(app, { email, role: 'tourist' });
    userIds.push(registerRes.body.id);

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const res = await login(app, email, 'SaiMatKhau123');
      expect(res.status, `lần sai thứ ${attempt}`).toBe(401);
    }

    const blockedWrong = await login(app, email, 'SaiMatKhau123');
    expect(blockedWrong.status).toBe(429);
    expect(blockedWrong.body.error).toMatch(/nhiều lần/i);

    const blockedRight = await login(app, email, TEST_PASSWORD);
    expect(blockedRight.status).toBe(429);
  });

  it('Mật khẩu dưới 8 ký tự hoặc thiếu chữ, số bị từ chối', async () => {
    const email = uniqueEmail('password');

    const tooShort = await register(app, { email, password: 'abc1234', role: 'tourist' });
    expect(tooShort.status).toBe(400);
    expect(tooShort.body.error).toMatch(/8 ký tự/i);

    const noDigit = await register(app, { email, password: 'abcdefgh', role: 'tourist' });
    expect(noDigit.status).toBe(400);
    expect(noDigit.body.error).toMatch(/chữ và số/i);

    const noLetter = await register(app, { email, password: '12345678', role: 'tourist' });
    expect(noLetter.status).toBe(400);
    expect(noLetter.body.error).toMatch(/chữ và số/i);

    const valid = await register(app, { email, password: 'abc12345', role: 'tourist' });
    expect(valid.status).toBe(201);
    userIds.push(valid.body.id);
    expect(valid.body).not.toHaveProperty('password_hash');
    expect(valid.body.email).toBe(email);
  });

  it('Yêu cầu thay đổi dữ liệu không phải JSON bị từ chối', async () => {
    const email = uniqueEmail('form');
    const registerRes = await register(app, { email, role: 'tourist' });
    userIds.push(registerRes.body.id);

    const formLogin = await request(app)
      .post('/api/auth/login')
      .type('form')
      .send({ email, password: TEST_PASSWORD });
    expect(formLogin.status).toBe(400);
    expect(formLogin.body.error).toMatch(/Content-Type/i);

    const textLogin = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'text/plain')
      .send(`email=${email}&password=${TEST_PASSWORD}`);
    expect(textLogin.status).toBe(400);
    expect(textLogin.body.error).toMatch(/Content-Type/i);

    const logoutWithoutJson = await request(app).post('/api/auth/logout');
    expect(logoutWithoutJson.status).toBe(400);
  });

  it('JWT hết hạn sau 7 ngày và cookie có HttpOnly, SameSite=Lax', async () => {
    const email = uniqueEmail('jwt');
    const registerRes = await register(app, { email, role: 'owner' });
    const userId = registerRes.body.id;
    userIds.push(userId);

    const loginRes = await login(app, email, TEST_PASSWORD);
    expect(loginRes.status).toBe(200);

    const rawSetCookie = loginRes.headers['set-cookie'][0];
    expect(rawSetCookie).toMatch(/HttpOnly/i);
    expect(rawSetCookie).toMatch(/SameSite=Lax/i);

    const token = cookieFrom(loginRes).replace(/^token=/, '');
    const decoded = jwt.decode(token);
    expect(decoded.sub).toBe(String(userId));
    expect(decoded.exp - decoded.iat).toBe(7 * 24 * 60 * 60);

    const expiredToken = jwt.sign({ role: 'owner' }, process.env.JWT_SECRET, {
      subject: String(userId),
      expiresIn: -1,
    });
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `token=${expiredToken}`);
    expect(expiredRes.status).toBe(401);
  });

  it('Luồng đăng ký, đăng nhập, xem tài khoản, đăng xuất và email trùng', async () => {
    const email = uniqueEmail('flow');
    const registerRes = await register(app, { email, role: 'owner', fullName: 'Chủ địa điểm' });
    expect(registerRes.status).toBe(201);
    expect(registerRes.body).toMatchObject({ email, full_name: 'Chủ địa điểm', role: 'owner', is_active: true });
    expect(registerRes.body).not.toHaveProperty('password_hash');
    userIds.push(registerRes.body.id);

    const duplicate = await register(app, { email, role: 'tourist' });
    expect(duplicate.status).toBe(409);

    const loginRes = await login(app, email, TEST_PASSWORD);
    expect(loginRes.status).toBe(200);
    expect(loginRes.body).not.toHaveProperty('password_hash');
    const cookie = cookieFrom(loginRes);

    const meRes = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(meRes.status).toBe(200);
    expect(meRes.body).toMatchObject({ id: registerRes.body.id, email, role: 'owner', is_active: true });
    expect(meRes.body).not.toHaveProperty('password_hash');

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookie)
      .send({});
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers['set-cookie'][0]).toMatch(/token=;/);
  });

  it('Chưa đăng nhập gọi API cần xác thực nhận 401', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/owner/places')).status).toBe(401);
    expect((await request(app).get('/api/admin/places')).status).toBe(401);
    expect((await request(app).post('/api/places').send({})).status).toBe(401);
  });
});
