const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeDemoData } = require('../scripts/generate-demo-data');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const header = rows.shift();
  return {
    header,
    rows: rows.map((values) => Object.fromEntries(header.map((key, index) => [key, values[index] ?? '']))),
  };
}

describe('generate-demo-data provenance', () => {
  let output;

  beforeAll(() => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hanoi-demo-provenance-'));
    output = {
      root: tempRoot,
      apiDataDir: path.join(tempRoot, 'api-data'),
      aiDataDir: path.join(tempRoot, 'ai-data'),
    };
    writeDemoData({
      apiDataDir: output.apiDataDir,
      aiDataDir: output.aiDataDir,
      now: new Date('2026-12-20T01:02:03Z'),
    });
  });

  afterAll(() => {
    fs.rmSync(output.root, { recursive: true, force: true });
  });

  it('demo.json có origin, generated_at và nguồn/ngày tạo trên từng place/review', () => {
    const demo = JSON.parse(fs.readFileSync(path.join(output.apiDataDir, 'demo.json'), 'utf8'));

    expect(demo.origin).toBe('synthetic');
    expect(demo.generated_at).toBe('2026-12-20T01:02:03.000Z');
    expect(demo.places.length).toBe(44);
    expect(demo.reviews.length).toBe(240);
    for (const item of [...demo.places, ...demo.reviews]) {
      expect(item.origin).toBe('synthetic');
      expect(item.created_at).toBe('2026-12-20');
    }
  });

  it('mọi CSV sinh ra có cột origin, created_at và mọi dòng origin=synthetic', () => {
    const files = {
      'places.csv': [44, ['id', 'name', 'description', 'tags', 'source', 'license', 'origin', 'created_at']],
      'reviews.csv': [240, ['id', 'place_id', 'text', 'label', 'source', 'license', 'annotator', 'origin', 'created_at']],
      'queries.csv': [60, ['id', 'text', 'lat', 'lng', 'origin', 'created_at']],
      'annotation/reviews_to_label.csv': [200, ['id', 'text', 'label_annotator_a', 'label_annotator_b', 'note', 'origin', 'created_at']],
    };
    for (const [rel, [count, fields]] of Object.entries(files)) {
      const csv = parseCsv(fs.readFileSync(path.join(output.aiDataDir, rel), 'utf8'));
      expect(csv.header).toEqual(fields);
      expect(csv.rows.length).toBe(count);
      for (const row of csv.rows) {
        expect(row.origin).toBe('synthetic');
        expect(row.created_at).toBe('2026-12-20');
      }
    }
  });
});
