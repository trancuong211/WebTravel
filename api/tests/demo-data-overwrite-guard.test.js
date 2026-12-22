const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeDemoData } = require('../scripts/generate-demo-data');

function tempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hanoi-demo-guard-'));
  return {
    root,
    apiDataDir: path.join(root, 'api-data'),
    aiDataDir: path.join(root, 'ai-data'),
  };
}

describe('generate-demo-data không ghi đè dữ liệu thật', () => {
  it('dừng khi places.csv hiện có chứa origin=team và không ghi tệp nào', () => {
    const dirs = tempDirs();
    try {
      fs.mkdirSync(dirs.aiDataDir, { recursive: true });
      fs.mkdirSync(dirs.apiDataDir, { recursive: true });
      const teamPlaces = [
        'id,name,description,tags,source,license,origin,created_at',
        '1,Hồ Gươm,Mô tả thật,di-tich,team:place:1,unknown,team,2026-12-21',
        '',
      ].join('\n');
      fs.writeFileSync(path.join(dirs.aiDataDir, 'places.csv'), teamPlaces, 'utf8');
      const demoBefore = JSON.stringify({ origin: 'team', places: [] });
      fs.writeFileSync(path.join(dirs.apiDataDir, 'demo.json'), demoBefore, 'utf8');

      expect(() => writeDemoData({
        apiDataDir: dirs.apiDataDir,
        aiDataDir: dirs.aiDataDir,
        now: new Date('2026-12-21T01:00:00Z'),
      })).toThrow(/dữ liệu thật|origin=team|force/i);

      expect(fs.readFileSync(path.join(dirs.aiDataDir, 'places.csv'), 'utf8')).toBe(teamPlaces);
      expect(fs.readFileSync(path.join(dirs.apiDataDir, 'demo.json'), 'utf8')).toBe(demoBefore);
      expect(fs.existsSync(path.join(dirs.aiDataDir, 'reviews.csv'))).toBe(false);
    } finally {
      fs.rmSync(dirs.root, { recursive: true, force: true });
    }
  });

  it('cho phép ghi đè khi dữ liệu hiện có toàn origin=synthetic', () => {
    const dirs = tempDirs();
    try {
      const first = writeDemoData({
        apiDataDir: dirs.apiDataDir,
        aiDataDir: dirs.aiDataDir,
        now: new Date('2026-12-20T01:00:00Z'),
      });
      const second = writeDemoData({
        apiDataDir: dirs.apiDataDir,
        aiDataDir: dirs.aiDataDir,
        now: new Date('2026-12-21T01:00:00Z'),
      });

      expect(first.places).toBe(44);
      expect(second.reviews).toBe(240);
    } finally {
      fs.rmSync(dirs.root, { recursive: true, force: true });
    }
  });

  it('cho phép ghi đè khi truyền force và giữ nguyên hành vi mặc định', () => {
    const dirs = tempDirs();
    try {
      fs.mkdirSync(dirs.aiDataDir, { recursive: true });
      fs.writeFileSync(
        path.join(dirs.aiDataDir, 'places.csv'),
        'id,name,description,tags,source,license,origin,created_at\n1,A,B,t,s,unknown,team,2026-12-21\n',
        'utf8',
      );

      const counts = writeDemoData({
        apiDataDir: dirs.apiDataDir,
        aiDataDir: dirs.aiDataDir,
        force: true,
        now: new Date('2026-12-21T02:00:00Z'),
      });

      expect(counts.places).toBe(44);
    } finally {
      fs.rmSync(dirs.root, { recursive: true, force: true });
    }
  });
});
