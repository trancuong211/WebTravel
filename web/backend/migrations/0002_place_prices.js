/**
 * Thêm khoảng giá VNĐ tùy chọn cho địa điểm.
 * Giá tối thiểu và tối đa phải đi cùng nhau, là số nguyên không âm và min <= max.
 */
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(`
ALTER TABLE places
  ADD COLUMN price_min INTEGER,
  ADD COLUMN price_max INTEGER,
  ADD CONSTRAINT places_price_pair_check
    CHECK ((price_min IS NULL) = (price_max IS NULL)),
  ADD CONSTRAINT places_price_nonnegative_check
    CHECK (
      (price_min IS NULL OR price_min >= 0)
      AND (price_max IS NULL OR price_max >= 0)
    ),
  ADD CONSTRAINT places_price_order_check
    CHECK (price_min IS NULL OR price_max IS NULL OR price_min <= price_max);
`);
};

exports.down = (pgm) => {
  pgm.sql(`
ALTER TABLE places
  DROP CONSTRAINT IF EXISTS places_price_order_check,
  DROP CONSTRAINT IF EXISTS places_price_nonnegative_check,
  DROP CONSTRAINT IF EXISTS places_price_pair_check,
  DROP COLUMN IF EXISTS price_max,
  DROP COLUMN IF EXISTS price_min;
`);
};
