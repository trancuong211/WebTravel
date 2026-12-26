/**
 * Thêm thẻ "Lưu trú" cho địa điểm lưu trú (khách sạn, nhà nghỉ, homestay...).
 */
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(`
INSERT INTO tags (slug, name)
VALUES ('luu-tru', 'Lưu trú')
ON CONFLICT (slug) DO NOTHING;
`);
};

exports.down = (pgm) => {
  pgm.sql(`
DELETE FROM tags WHERE slug = 'luu-tru';
`);
};
