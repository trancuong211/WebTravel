const request = require('supertest');
const { createApp } = require('../src/app');

describe('GET /api/health', () => {
  it('trả 200 JSON {status: "ok"}', async () => {
    const res = await request(createApp()).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('trả 404 JSON tiếng Việt cho đường dẫn không tồn tại', async () => {
    const res = await request(createApp()).get('/api/khong-ton-tai');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(typeof res.body.error).toBe('string');
    expect(res.body.error.length).toBeGreaterThan(0);
  });

  it('trả 400 JSON tiếng Việt khi body JSON không hợp lệ', async () => {
    const res = await request(createApp())
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{không-phải-json');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Dữ liệu JSON không hợp lệ');
  });
});
