import test from 'node:test';
import assert from 'node:assert/strict';

import { explainSentence, searchExplainSentence } from '../src/format.js';

const TAGS = [
  { slug: 'di-tich', name: 'Di tích' },
  { slug: 'pho-co', name: 'Phố cổ' },
];

test('kết quả có đủ tín hiệu tạo câu giải thích tiếng Việt hoàn chỉnh', () => {
  const sentence = searchExplainSentence({
    score: 0.875,
    similarity: 0.9,
    tag_overlap: 0.5,
    shared_tags: ['di-tich'],
    sentiment: 0.75,
    distance_km: 1.234,
  }, TAGS);

  assert.equal(
    sentence,
    'Điểm phù hợp 0,875; tương đồng ngữ nghĩa 90%; cùng 1 thẻ (Di tích); điểm cảm xúc đánh giá 0,75; cách bạn 1,23 km.',
  );
  assert.match(sentence, /^Điểm phù hợp/);
  assert.ok(sentence.endsWith('.'));
});

test('kết quả fallback theo từ khóa vẫn có câu giải thích tiếng Việt', () => {
  const sentence = searchExplainSentence({
    score: null,
    similarity: null,
    tag_overlap: null,
    shared_tags: [],
    sentiment: 0.5,
    distance_km: null,
  }, TAGS);

  assert.equal(sentence, 'Kết quả theo từ khóa; điểm cảm xúc đánh giá 0,5.');
  assert.match(sentence, /kết quả theo từ khóa/i);
  assert.ok(sentence.endsWith('.'));
});

test('thiếu explain hoặc giải thích rỗng thì dùng câu dự phòng', () => {
  assert.equal(explainSentence(null, TAGS), '');
  assert.equal(searchExplainSentence(null, TAGS), 'Địa điểm phù hợp với tìm kiếm của bạn.');
  assert.equal(searchExplainSentence(undefined, TAGS), 'Địa điểm phù hợp với tìm kiếm của bạn.');
});
