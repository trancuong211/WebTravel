export function TagChips({ tags = [] }) {
  if (!tags || tags.length === 0) return null;
  return (
    <div className="chips">
      {tags.map((tag) => (
        <span className="chip" key={tag.id ?? tag.slug}>{tag.name || tag.slug}</span>
      ))}
    </div>
  );
}

export function Pagination({ page, limit, total, onChange }) {
  const totalPages = Math.max(1, Math.ceil((total || 0) / limit));
  if (total <= limit) return null;
  return (
    <nav className="pagination" aria-label="Phân trang">
      <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Trang trước
      </button>
      <span>Trang {page} / {totalPages}</span>
      <button type="button" className="btn btn-secondary" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Trang sau
      </button>
    </nav>
  );
}

export function Stars({ rating }) {
  const value = rating ? Math.round(Number(rating)) : 0;
  if (!rating) return <span className="muted">Chưa có đánh giá</span>;
  return (
    <span className="stars" aria-label={`Đánh giá ${rating} trên 5`}>
      {'★'.repeat(Math.max(0, Math.min(5, value)))}
      {'☆'.repeat(Math.max(0, 5 - Math.min(5, value)))}
      <span className="muted"> {Number(rating).toFixed(1)}</span>
    </span>
  );
}
