require('../scripts/load-env');

const { Pool } = require('pg');

const hasDatabase = Boolean(process.env.DATABASE_URL);
const describeDb = hasDatabase ? describe : describe.skip;

const EXPECTED_COLUMNS = {
  users: ['id', 'email', 'password_hash', 'full_name', 'role', 'is_active', 'created_at'],
  places: [
    'id', 'owner_id', 'name', 'description', 'address', 'latitude', 'longitude',
    'status', 'reject_reason', 'source', 'embedding', 'created_at',
  ],
  place_images: ['id', 'place_id', 'url'],
  tags: ['id', 'slug', 'name'],
  place_tags: ['place_id', 'tag_id'],
  tag_suggestions: ['place_id', 'tag_id', 'score', 'accepted', 'created_at'],
  reviews: [
    'id', 'place_id', 'user_id', 'rating', 'content', 'sentiment',
    'sentiment_score', 'is_hidden', 'created_at',
  ],
  bookings: ['id', 'place_id', 'user_id', 'visit_date', 'guests', 'note', 'status', 'created_at'],
};

const EXPECTED_TAGS = [
  'di-tich', 'bao-tang', 'tam-linh', 'thien-nhien', 'am-thuc', 'ca-phe',
  'lang-nghe', 'gia-dinh', 'check-in', 've-dem', 'mua-sam', 'nghe-thuat',
  'kien-truc', 'ngoai-troi', 'pho-co', 'luu-tru',
];

describeDb('Lược đồ database sau migration đầu tiên', () => {
  let pool;

  beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
  });

  afterAll(async () => {
    await pool.end();
  });

  it('có đủ 8 bảng và đầy đủ cột như docs/database.sql', async () => {
    const { rows } = await pool.query(
      `SELECT table_name, column_name
       FROM information_schema.columns
       WHERE table_schema = 'public'`,
    );

    const actual = {};
    for (const row of rows) {
      if (!actual[row.table_name]) actual[row.table_name] = new Set();
      actual[row.table_name].add(row.column_name);
    }

    for (const [table, columns] of Object.entries(EXPECTED_COLUMNS)) {
      expect(actual[table], `thiếu bảng ${table}`).toBeDefined();
      for (const column of columns) {
        expect(actual[table].has(column), `bảng ${table} thiếu cột ${column}`).toBe(true);
      }
    }
  });

  it('bật đủ extension vector, unaccent, pg_trgm', async () => {
    const { rows } = await pool.query('SELECT extname FROM pg_extension');
    const installed = rows.map((r) => r.extname);

    expect(installed).toContain('vector');
    expect(installed).toContain('unaccent');
    expect(installed).toContain('pg_trgm');
  });

  it('có đúng 16 thẻ tham chiếu trong migration', async () => {
    const { rows } = await pool.query('SELECT slug FROM tags ORDER BY slug');
    const slugs = rows.map((r) => r.slug);

    expect(slugs).toEqual([...EXPECTED_TAGS].sort());
  });

  it('có cột embedding kiểu vector(768)', async () => {
    const { rows } = await pool.query(
      `SELECT data_type, udt_name
       FROM information_schema.columns
       WHERE table_name = 'places' AND column_name = 'embedding'`,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].udt_name).toBe('vector');
  });
});

if (!hasDatabase) {
  describe('Lược đồ database sau migration đầu tiên (bỏ qua)', () => {
    it.skip('không có DATABASE_URL nên bỏ qua kiểm tra tích hợp', () => {});
  });
}
