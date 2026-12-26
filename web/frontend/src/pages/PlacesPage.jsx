import { useEffect, useState } from 'react';
import { api, buildQuery } from '../api.js';
import { formatNumber, formatPriceRange } from '../format.js';
import { requestLocation } from '../location.js';
import Notice from '../components/Notice.jsx';
import { Pagination, Stars, TagChips } from '../components/Widgets.jsx';

const PAGE_LIMIT = 20;

export default function PlacesPage({ tags, onOpenPlace }) {
  const [keywordInput, setKeywordInput] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [priceMinInput, setPriceMinInput] = useState('');
  const [priceMaxInput, setPriceMaxInput] = useState('');
  const [sortInput, setSortInput] = useState('');
  const [radiusInput, setRadiusInput] = useState('');
  const [appliedRadius, setAppliedRadius] = useState('');
  const [coords, setCoords] = useState(null);
  const [filters, setFilters] = useState({
    q: '', tag: '', priceMin: '', priceMax: '', sort: '', page: 1,
  });
  const [data, setData] = useState({ items: [], page: 1, limit: PAGE_LIMIT, total: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [locationMessage, setLocationMessage] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const query = buildQuery({
      q: filters.q,
      tag: filters.tag,
      price_min: filters.priceMin,
      price_max: filters.priceMax,
      sort: filters.sort,
      lat: coords?.lat,
      lng: coords?.lng,
      radius_km: coords && appliedRadius !== '' ? appliedRadius : undefined,
      page: filters.page,
      limit: PAGE_LIMIT,
    });
    api(`/places${query}`)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, coords, appliedRadius]);

  function applyFilters(event) {
    event.preventDefault();
    if (radiusInput.trim() !== '' && (!Number.isFinite(Number(radiusInput)) || Number(radiusInput) <= 0)) {
      setError('Bán kính phải là số lớn hơn 0.');
      return;
    }
    const minText = priceMinInput.trim();
    const maxText = priceMaxInput.trim();
    for (const [text, label] of [[minText, 'Giá tối thiểu'], [maxText, 'Giá tối đa']]) {
      if (text !== '' && (!/^\d+$/.test(text) || Number(text) > 2147483647)) {
        setError(`${label} phải là số nguyên không âm.`);
        return;
      }
    }
    if (minText !== '' && maxText !== '' && Number(minText) > Number(maxText)) {
      setError('Giá tối thiểu không được lớn hơn giá tối đa.');
      return;
    }
    setAppliedRadius(radiusInput.trim());
    setFilters({
      q: keywordInput.trim(),
      tag: tagInput,
      priceMin: minText,
      priceMax: maxText,
      sort: sortInput,
      page: 1,
    });
  }

  function resetFilters() {
    setKeywordInput('');
    setTagInput('');
    setPriceMinInput('');
    setPriceMaxInput('');
    setSortInput('');
    setRadiusInput('');
    setAppliedRadius('');
    setCoords(null);
    setLocationMessage('');
    setFilters({
      q: '', tag: '', priceMin: '', priceMax: '', sort: '', page: 1,
    });
  }

  async function useMyLocation() {
    setLocationMessage('');
    setError('');
    try {
      const position = await requestLocation();
      setCoords(position);
      setLocationMessage(`Đang dùng vị trí của bạn (${position.lat}, ${position.lng}).`);
    } catch (err) {
      setLocationMessage(err.message);
    }
  }

  function clearLocation() {
    setCoords(null);
    setRadiusInput('');
    setAppliedRadius('');
    setLocationMessage('');
  }

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <h2>Địa điểm du lịch Hà Nội</h2>
          <p className="muted">Khám phá các địa điểm đã được duyệt, lọc theo từ khóa, thẻ, khoảng cách, khoảng giá và sắp xếp.</p>
        </div>
      </div>

      <form className="card filter-form" onSubmit={applyFilters}>
        <label className="field">
          <span>Từ khóa</span>
          <input
            type="search"
            value={keywordInput}
            onChange={(event) => setKeywordInput(event.target.value)}
            placeholder="Ví dụ: hồ gươm, phố cổ..."
          />
        </label>
        <label className="field">
          <span>Thẻ</span>
          <select value={tagInput} onChange={(event) => setTagInput(event.target.value)}>
            <option value="">Tất cả thẻ</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.slug}>{tag.name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Giá tối thiểu (VNĐ)</span>
          <input
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={priceMinInput}
            onChange={(event) => setPriceMinInput(event.target.value)}
            placeholder="Ví dụ: 50000"
          />
        </label>
        <label className="field">
          <span>Giá tối đa (VNĐ)</span>
          <input
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={priceMaxInput}
            onChange={(event) => setPriceMaxInput(event.target.value)}
            placeholder="Ví dụ: 200000"
          />
        </label>
        <label className="field">
          <span>Sắp xếp</span>
          <select value={sortInput} onChange={(event) => setSortInput(event.target.value)}>
            <option value="">Mặc định</option>
            <option value="price_asc">Giá tăng dần</option>
            <option value="price_desc">Giá giảm dần</option>
          </select>
        </label>
        <div className="filter-actions">
          <button type="button" className="btn btn-secondary" onClick={useMyLocation}>
            Dùng vị trí của tôi
          </button>
          {coords && (
            <button type="button" className="btn btn-secondary" onClick={clearLocation}>
              Bỏ vị trí
            </button>
          )}
        </div>
        {coords && (
          <label className="field">
            <span>Bán kính tối đa (km, để trống nếu không giới hạn)</span>
            <input
              type="number"
              min="0.1"
              step="0.1"
              inputMode="decimal"
              value={radiusInput}
              onChange={(event) => setRadiusInput(event.target.value)}
              placeholder="Ví dụ: 3"
            />
          </label>
        )}
        {locationMessage && <p className="muted small">{locationMessage}</p>}
        <div className="filter-actions">
          <button type="submit" className="btn btn-primary">Lọc địa điểm</button>
          <button type="button" className="btn btn-secondary" onClick={resetFilters}>Xóa bộ lọc</button>
        </div>
      </form>

      {error && <Notice type="error">{error}</Notice>}
      {loading && <p className="muted">Đang tải danh sách địa điểm...</p>}
      {!loading && !error && data.items.length === 0 && (
        <div className="card empty-state">
          <p>Không tìm thấy địa điểm phù hợp. Hãy thử đổi từ khóa hoặc bỏ bớt bộ lọc.</p>
        </div>
      )}

      <div className="card-grid">
        {data.items.map((place) => (
          <article className="card place-card" key={place.id}>
            {place.thumbnail ? (
              <img className="place-thumb" src={place.thumbnail} alt={`Ảnh ${place.name}`} loading="lazy" />
            ) : (
              <div className="place-thumb placeholder-thumb">Chưa có ảnh</div>
            )}
            <div className="place-card-body">
              <h3>{place.name}</h3>
              <p className="muted small">{place.address}</p>
              <p className="muted small">Giá: {formatPriceRange(place.price_min, place.price_max)}</p>
              <TagChips tags={place.tags} />
              <div className="meta-row">
                <Stars rating={place.avg_rating} />
                <span className="muted small">{place.review_count} đánh giá</span>
                {place.distance_km !== null && place.distance_km !== undefined && (
                  <span className="distance">Cách bạn {formatNumber(place.distance_km, 2)} km</span>
                )}
              </div>
              <button type="button" className="btn btn-primary btn-block" onClick={() => onOpenPlace(place.id)}>
                Xem chi tiết
              </button>
            </div>
          </article>
        ))}
      </div>

      <Pagination
        page={data.page || 1}
        limit={data.limit || PAGE_LIMIT}
        total={data.total || 0}
        onChange={(page) => setFilters((prev) => ({ ...prev, page }))}
      />
    </section>
  );
}
