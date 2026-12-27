const { needsDemoPriceUpdate } = require('../scripts/seed-demo');

describe('seed-demo điền giá còn thiếu cho địa điểm demo', () => {
  it('điền khi DB đang trống cả hai giá và demo có cặp giá', () => {
    expect(needsDemoPriceUpdate(
      { price_min: null, price_max: null },
      { price_min: 50000, price_max: 200000 },
    )).toBe(true);
  });

  it('điền giá 0 (miễn phí) khi DB đang trống giá', () => {
    expect(needsDemoPriceUpdate(
      { price_min: null, price_max: null },
      { price_min: 0, price_max: 0 },
    )).toBe(true);
  });

  it('không ghi đè giá mà chủ địa điểm đã nhập', () => {
    expect(needsDemoPriceUpdate(
      { price_min: 100000, price_max: 150000 },
      { price_min: 50000, price_max: 200000 },
    )).toBe(false);
  });

  it('không điền khi dữ liệu demo không có thông tin giá', () => {
    expect(needsDemoPriceUpdate(
      { price_min: null, price_max: null },
      { price_min: null, price_max: null },
    )).toBe(false);
  });
});
