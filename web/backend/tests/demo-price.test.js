const { buildDemoOutputs } = require('../scripts/generate-demo-data');

describe('Dữ liệu demo tổng hợp có khoảng giá', () => {
  const built = buildDemoOutputs({ now: new Date('2026-12-20T01:02:03Z') });

  it('mỗi địa điểm demo có đủ price_min, price_max và cặp giá hợp lệ', () => {
    expect(built.demo.places).toHaveLength(44);
    for (const place of built.demo.places) {
      expect(place, place.name).toHaveProperty('price_min');
      expect(place, place.name).toHaveProperty('price_max');
      const { price_min: min, price_max: max } = place;
      if (min === null || max === null) {
        expect(min, place.name).toBeNull();
        expect(max, place.name).toBeNull();
      } else {
        expect(Number.isInteger(min), place.name).toBe(true);
        expect(Number.isInteger(max), place.name).toBe(true);
        expect(min, place.name).toBeGreaterThanOrEqual(0);
        expect(max, place.name).toBeGreaterThanOrEqual(min);
      }
    }
  });

  it('demo có đủ ví dụ miễn phí, chưa có thông tin giá và khoảng giá', () => {
    const places = built.demo.places;
    expect(places.some((place) => place.price_min === 0 && place.price_max === 0)).toBe(true);
    expect(places.some((place) => place.price_min === null && place.price_max === null)).toBe(true);
    expect(places.some((place) => (
      Number.isInteger(place.price_min)
      && Number.isInteger(place.price_max)
      && place.price_min > 0
      && place.price_max > place.price_min
    ))).toBe(true);
  });

  it('CSV địa điểm demo giữ cột cũ để tương thích bộ dữ liệu AI tổng hợp', () => {
    expect(built.csv.places.split('\n')[0]).toBe(
      'id,name,description,tags,source,license,origin,created_at',
    );
  });
});
