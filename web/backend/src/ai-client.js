function getAiConfig() {
  return {
    url: (process.env.AI_URL || 'http://localhost:8000').replace(/\/+$/, ''),
    internalKey: process.env.AI_INTERNAL_KEY || '',
    timeoutMs: Number(process.env.AI_TIMEOUT_MS) > 0 ? Number(process.env.AI_TIMEOUT_MS) : 5000,
  };
}

async function callAi(path, body) {
  const { url, internalKey, timeoutMs } = getAiConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${url}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Key': internalKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Dịch vụ AI trả mã ${response.status}`);
    }
    const data = await response.json();
    return { data, mock: response.headers.get('x-ai-mock') === '1' };
  } finally {
    clearTimeout(timer);
  }
}

async function predictSentiment(text) {
  try {
    const { data } = await callAi('/predict/sentiment', { text });
    const labels = ['positive', 'neutral', 'negative'];
    if (!labels.includes(data.label) || typeof data.score !== 'number' || !Number.isFinite(data.score)) {
      return null;
    }
    return { label: data.label, score: data.score };
  } catch {
    return null;
  }
}

async function predictTags(text) {
  try {
    const { data } = await callAi('/predict/tags', { text });
    if (!Array.isArray(data.tags)) return null;
    const tags = [];
    for (const item of data.tags) {
      if (!item || typeof item.slug !== 'string' || typeof item.score !== 'number' || !Number.isFinite(item.score)) {
        return null;
      }
      tags.push({ slug: item.slug.trim(), score: item.score });
    }
    return tags;
  } catch {
    return null;
  }
}

async function embedText(text, kind) {
  try {
    const { data } = await callAi('/embed', { text, kind });
    if (!Array.isArray(data.vector) || data.vector.length !== 768) return null;
    if (!data.vector.every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
    return data.vector;
  } catch {
    return null;
  }
}

module.exports = { callAi, predictSentiment, predictTags, embedText };
