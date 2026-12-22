const http = require('http');

const DIM = 768;

function constantVector() {
  const value = 1 / Math.sqrt(DIM);
  return Array(DIM).fill(value);
}

function basisVector(index = 0) {
  const vector = Array(DIM).fill(0);
  vector[index] = 1;
  return vector;
}

function normalize(vector) {
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (!norm) return basisVector(0);
  return vector.map((value) => value / norm);
}

async function startAiStub(initial = {}) {
  const state = {
    available: true,
    failPaths: new Set(),
    tags: [{ slug: 'di-tich', score: 0.9 }, { slug: 'pho-co', score: 0.8 }],
    sentiment: { label: 'positive', score: 0.9 },
    onEmbed: null,
    calls: [],
    ...initial,
  };

  function vectorFor(text, kind) {
    if (state.onEmbed) return state.onEmbed(text, kind);
    return constantVector();
  }

  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      let body = null;
      try { body = raw ? JSON.parse(raw) : null; } catch { body = null; }
      state.calls.push({
        path: req.url,
        method: req.method,
        key: req.headers['x-internal-key'],
        body,
      });
      res.setHeader('Content-Type', 'application/json');
      if (!state.available || state.failPaths.has(req.url)) {
        res.statusCode = 503;
        res.end(JSON.stringify({ detail: 'AI tạm thời không sẵn sàng' }));
        return;
      }
      if (req.url === '/predict/tags') {
        res.end(JSON.stringify({ tags: state.tags }));
        return;
      }
      if (req.url === '/predict/sentiment') {
        res.end(JSON.stringify(state.sentiment));
        return;
      }
      if (req.url === '/embed') {
        const vector = vectorFor(body?.text || '', body?.kind || '');
        res.end(JSON.stringify({ vector }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ detail: 'not found' }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const previous = {
    AI_URL: process.env.AI_URL,
    AI_INTERNAL_KEY: process.env.AI_INTERNAL_KEY,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
  };
  process.env.AI_URL = `http://127.0.0.1:${port}`;
  process.env.AI_INTERNAL_KEY = 'test-internal-key';
  process.env.AI_TIMEOUT_MS = '1000';

  async function stop() {
    await new Promise((resolve) => server.close(resolve));
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }

  return { state, port, stop };
}

module.exports = { DIM, constantVector, basisVector, normalize, startAiStub };
