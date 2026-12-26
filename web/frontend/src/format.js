export const ROLE_LABELS = {
  tourist: 'Du khách',
  owner: 'Chủ địa điểm',
  admin: 'Quản trị viên',
};

export const PLACE_STATUS_LABELS = {
  draft: 'Bản nháp',
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Bị từ chối',
};

export const BOOKING_STATUS_LABELS = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  rejected: 'Bị từ chối',
  cancelled: 'Đã hủy',
  completed: 'Hoàn thành',
};

export const SENTIMENT_LABELS = {
  positive: 'Tích cực',
  neutral: 'Trung tính',
  negative: 'Tiêu cực',
};

export function formatNumber(value, maximumFractionDigits = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return Number(value).toLocaleString('vi-VN', { maximumFractionDigits });
}

export const PRICE_UNKNOWN_TEXT = 'Chưa có thông tin giá';

function formatVndAmount(value) {
  return Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
}

export function formatVnd(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${formatVndAmount(value)} ₫`;
}

export function formatPriceRange(priceMin, priceMax) {
  if (
    priceMin === null || priceMin === undefined
    || priceMax === null || priceMax === undefined
  ) {
    return PRICE_UNKNOWN_TEXT;
  }
  const min = Number(priceMin);
  const max = Number(priceMax);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return PRICE_UNKNOWN_TEXT;
  if (min === 0 && max === 0) return 'Miễn phí';
  if (min === 0) return `Miễn phí – ${formatVnd(max)}`;
  if (min === max) return formatVnd(min);
  return `${formatVndAmount(min)} – ${formatVnd(max)}`;
}

export function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

export function todayInVietnam() {
  // Việt Nam là UTC+7, không có giờ mùa hè.
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

export function tagName(slug, tags = []) {
  const found = tags.find((tag) => tag.slug === slug);
  return found ? found.name : slug;
}

export function explainSentence(explain, tags = []) {
  if (!explain) return '';
  const parts = [];

  if (explain.score !== null && explain.score !== undefined) {
    parts.push(`điểm phù hợp ${formatNumber(explain.score, 3)}`);
  } else {
    parts.push('kết quả theo từ khóa');
  }

  if (explain.similarity !== null && explain.similarity !== undefined) {
    const percent = formatNumber(explain.similarity * 100, 1);
    parts.push(`tương đồng ngữ nghĩa ${percent}%`);
  }

  const shared = Array.isArray(explain.shared_tags) ? explain.shared_tags : [];
  if (shared.length > 0) {
    const names = shared.map((slug) => tagName(slug, tags)).join(', ');
    parts.push(`cùng ${shared.length} thẻ (${names})`);
  } else if (explain.tag_overlap !== null && explain.tag_overlap !== undefined) {
    parts.push('không trùng thẻ');
  }

  if (explain.sentiment !== null && explain.sentiment !== undefined) {
    parts.push(`điểm cảm xúc đánh giá ${formatNumber(explain.sentiment, 2)}`);
  }

  if (explain.distance_km !== null && explain.distance_km !== undefined) {
    parts.push(`cách bạn ${formatNumber(explain.distance_km, 2)} km`);
  }

  const sentence = parts.join('; ');
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}

export function searchExplainSentence(explain, tags = []) {
  return explainSentence(explain, tags) || 'Địa điểm phù hợp với tìm kiếm của bạn.';
}
