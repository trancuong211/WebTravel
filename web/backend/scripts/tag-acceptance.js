#!/usr/bin/env node
/**
 * Đo tỷ lệ chấp nhận thẻ AI từ bảng tag_suggestions.
 *
 * Cách dùng (đặt AI_MOCK=0):
 *   cd web/backend && npm run eval:tag-acceptance
 *
 * Ghi:
 *   ai/reports/tag_acceptance.json
 *   ai/reports/tag_acceptance.md
 *
 * Quy ước:
 * - Chỉ tính các bản ghi đã có quyết định (accepted IS NOT NULL) vào mẫu số.
 * - accepted = TRUE: chủ địa điểm chọn thẻ AI đã gợi ý; FALSE: không chọn.
 * - accepted IS NULL: chưa lưu/gửi duyệt sau lần gợi ý gần nhất, không tính vào tỷ lệ.
 * - Bản ghi trong DB có thể đến từ dữ liệu demo/kiểm thử; báo cáo ghi rõ nguồn và không
 *   đại diện cho người dùng thật nếu không có dữ liệu sản xuất.
 * - Dừng nếu AI_MOCK=1 (docs/decisions.md #9): không báo cáo số liệu từ mock.
 */
require('./load-env');

const fs = require('node:fs');
const path = require('node:path');
const { getPool, closePool } = require('../src/db');

function checkNotMock() {
  if (process.env.AI_MOCK === '1') {
    console.error('DỪNG: AI_MOCK=1. Không xuất báo cáo tỷ lệ chấp nhận thẻ khi đang bật mock.');
    process.exit(2);
  }
}

function formatRate(rate) {
  if (rate === null) return 'chưa có dữ liệu';
  return `${(rate * 100).toFixed(1)}%`;
}

async function main() {
  checkNotMock();
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT t.id, t.slug, t.name,
            COUNT(*)::int AS suggested,
            COUNT(*) FILTER (WHERE ts.accepted IS NOT NULL)::int AS decided,
            COUNT(*) FILTER (WHERE ts.accepted IS TRUE)::int AS accepted,
            COUNT(*) FILTER (WHERE ts.accepted IS FALSE)::int AS rejected,
            COUNT(*) FILTER (WHERE ts.accepted IS NULL)::int AS pending
     FROM tag_suggestions ts
     JOIN tags t ON t.id = ts.tag_id
     GROUP BY t.id, t.slug, t.name
     ORDER BY t.id ASC`,
  );

  const overall = rows.reduce(
    (accumulator, row) => ({
      suggested: accumulator.suggested + row.suggested,
      decided: accumulator.decided + row.decided,
      accepted: accumulator.accepted + row.accepted,
      rejected: accumulator.rejected + row.rejected,
      pending: accumulator.pending + row.pending,
    }),
    { suggested: 0, decided: 0, accepted: 0, rejected: 0, pending: 0 },
  );
  const overallRate = overall.decided > 0 ? overall.accepted / overall.decided : null;
  const perTag = rows.map((row) => ({
    tag_id: row.id,
    slug: row.slug,
    name: row.name,
    suggested: row.suggested,
    decided: row.decided,
    accepted: row.accepted,
    rejected: row.rejected,
    pending: row.pending,
    acceptance_rate: row.decided > 0 ? row.accepted / row.decided : null,
  }));

  const generatedAt = new Date().toISOString();
  const report = {
    generated_at: generatedAt,
    source: 'PostgreSQL tag_suggestions JOIN tags (live database at run time)',
    definition: 'acceptance_rate = accepted / decided; decided = accepted + rejected (accepted IS NOT NULL). pending excluded.',
    caveat: 'Bao gồm mọi bản ghi đang có trong DB (có thể từ demo/kiểm thử). Không đại diện người dùng thật nếu DB chưa có dữ liệu sản xuất.',
    overall: { ...overall, acceptance_rate: overallRate },
    by_tag: perTag,
  };

  const reportsDir = path.resolve(__dirname, '..', '..', '..', 'ai', 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(path.join(reportsDir, 'tag_acceptance.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  const lines = [
    '# Tỷ lệ chấp nhận thẻ AI',
    '',
    `Sinh lúc ${generatedAt} bởi \`web/backend/scripts/tag-acceptance.js\`.`,
    '',
    '## Nguồn và quy ước',
    '',
    '- Đọc trực tiếp bảng `tag_suggestions` trong PostgreSQL tại thời điểm chạy.',
    '- `accepted = TRUE`: chủ địa điểm chọn thẻ AI đã gợi ý; `FALSE`: không chọn; '
      + '`NULL`: chưa lưu/gửi duyệt sau lần gợi ý gần nhất (không tính vào mẫu số).',
    '- Tỷ lệ chấp nhận = `accepted / (accepted + rejected)`; tính chung và theo từng thẻ.',
    '- **Lưu ý dữ liệu:** mọi bản ghi hiện có trong DB đều được tính, kể cả dữ liệu demo/kiểm thử. '
      + 'Chỉ diễn giải là hành vi người dùng thật khi DB chứa dữ liệu sản xuất thực tế.',
    '',
    '## Tổng hợp',
    '',
    '| Chỉ số | Giá trị |',
    '|---|---|',
    `| Tổng số gợi ý đã ghi | ${overall.suggested} |`,
    `| Đã có quyết định (chọn + không chọn) | ${overall.decided} |`,
    `| Chọn (accepted = TRUE) | ${overall.accepted} |`,
    `| Không chọn (accepted = FALSE) | ${overall.rejected} |`,
    `| Chưa có quyết định (accepted IS NULL) | ${overall.pending} |`,
    `| **Tỷ lệ chấp nhận chung** | **${formatRate(overallRate)}** |`,
    '',
    '## Theo từng thẻ',
    '',
  ];

  if (perTag.length === 0) {
    lines.push('Chưa có bản ghi `tag_suggestions` nào trong cơ sở dữ liệu.');
  } else {
    lines.push('| Thẻ | Slug | Đã gợi ý | Đã quyết định | Chọn | Không chọn | Chưa quyết định | Tỷ lệ chấp nhận |');
    lines.push('|---|---|---|---|---|---|---|---|');
    for (const tag of perTag) {
      lines.push(
        `| ${tag.name} | ${tag.slug} | ${tag.suggested} | ${tag.decided} | ${tag.accepted} | `
        + `${tag.rejected} | ${tag.pending} | ${formatRate(tag.acceptance_rate)} |`,
      );
    }
  }
  lines.push('');

  if (overall.decided === 0) {
    lines.push('**Chưa có tỷ lệ chấp nhận** vì chưa có bản ghi nào được chủ địa điểm lưu/gửi duyệt sau khi gợi ý thẻ.');
    lines.push('');
  }

  fs.writeFileSync(path.join(reportsDir, 'tag_acceptance.md'), `${lines.join('\n')}\n`, 'utf8');

  console.log(
    `tag_acceptance: suggested=${overall.suggested}, decided=${overall.decided}, accepted=${overall.accepted}, `
    + `rejected=${overall.rejected}, pending=${overall.pending}, rate=${formatRate(overallRate)}`,
  );
  console.log('Đã ghi: ai/reports/tag_acceptance.md, ai/reports/tag_acceptance.json');
  await closePool();
}

main().catch(async (error) => {
  console.error('Lỗi tính tỷ lệ chấp nhận thẻ:', error.message);
  try { await closePool(); } catch { /* ignore */ }
  process.exit(1);
});
