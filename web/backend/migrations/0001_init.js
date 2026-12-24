/**
 * Migration khởi tạo lược đồ, tạo từ docs/database.sql.
 * Gồm đủ extension, 8 bảng và 15 thẻ tham chiếu.
 */
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(`
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('tourist','owner','admin')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE places (
  id SERIAL PRIMARY KEY,
  owner_id INT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  address TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','approved','rejected')),
  reject_reason TEXT,
  source TEXT,
  embedding vector(768),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE place_images (
  id SERIAL PRIMARY KEY,
  place_id INT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  url TEXT NOT NULL
);
CREATE TABLE tags (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);
CREATE TABLE place_tags (
  place_id INT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  tag_id INT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (place_id, tag_id)
);
-- Thẻ AI gợi ý và việc chủ địa điểm có chọn hay không (để đo tỷ lệ chấp nhận)
CREATE TABLE tag_suggestions (
  place_id INT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  tag_id INT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  score REAL NOT NULL,
  accepted BOOLEAN,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (place_id, tag_id)
);
CREATE TABLE reviews (
  id SERIAL PRIMARY KEY,
  place_id INT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id),
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  content TEXT NOT NULL,
  sentiment TEXT CHECK (sentiment IN ('positive','neutral','negative')),
  sentiment_score REAL,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (place_id, user_id)
);
CREATE TABLE bookings (
  id SERIAL PRIMARY KEY,
  place_id INT NOT NULL REFERENCES places(id),
  user_id INT NOT NULL REFERENCES users(id),
  visit_date DATE NOT NULL,
  guests INT NOT NULL CHECK (guests BETWEEN 1 AND 50),
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','confirmed','rejected','cancelled','completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO tags (slug, name) VALUES
 ('di-tich','Di tích'),('bao-tang','Bảo tàng'),('tam-linh','Tâm linh'),('thien-nhien','Thiên nhiên'),
 ('am-thuc','Ẩm thực'),('ca-phe','Cà phê'),('lang-nghe','Làng nghề'),('gia-dinh','Vui chơi gia đình'),
 ('check-in','Check-in'),('ve-dem','Về đêm'),('mua-sam','Mua sắm'),('nghe-thuat','Nghệ thuật'),
 ('kien-truc','Kiến trúc'),('ngoai-troi','Hoạt động ngoài trời'),('pho-co','Phố cổ');
`);
};

exports.down = (pgm) => {
  pgm.sql(`
DROP TABLE IF EXISTS bookings CASCADE;
DROP TABLE IF EXISTS reviews CASCADE;
DROP TABLE IF EXISTS tag_suggestions CASCADE;
DROP TABLE IF EXISTS place_tags CASCADE;
DROP TABLE IF EXISTS tags CASCADE;
DROP TABLE IF EXISTS place_images CASCADE;
DROP TABLE IF EXISTS places CASCADE;
DROP TABLE IF EXISTS users CASCADE;
`);
};
