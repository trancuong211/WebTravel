import { useState } from 'react';
import { api, buildQuery } from '../api.js';
import { searchExplainSentence, formatNumber, formatPriceRange } from '../format.js';
import { requestLocation } from '../location.js';
import Notice from '../components/Notice.jsx';
import { Stars, TagChips } from '../components/Widgets.jsx';

export default function SearchPage({ tags, onOpenPlace }) {
  const [keyword, setKeyword] = useState('');
  const [priceMinInput, setPriceMinInput] = useState('');
  const [priceMaxInput, setPriceMaxInput] = useState('');
  const [coords, setCoords] = useState(null);
  const [locationMessage, setLocationMessage] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (!keyword.trim()) {
      setError('Vui lòng nhập câu mô tả hoặc từ khóa cần tìm.');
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
    setLoading(true);
    try {
      const query = buildQuery({
        q: keyword.trim(),
        price_min: minText,
        price_max: maxText,
        lat: coords?.lat,
        lng: coords?.lng,
        limit: 10,
      });
      const data = await api(`/search${query}`);
      setResult(data);
    } catch (err) {
      setError(err.message);
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  function clearPriceFilters() {
    setPriceMinInput('');
    setPriceMaxInput('');
  }

  async function useMyLocation() {
    setLocationMessage('');
    try {
      const position = await requestLocation();
      setCoords(position);
      setLocationMessage(`Đang dùng vị trí của bạn (${position.lat}, ${position.lng}) cho lần tìm kiếm tiếp theo.`);
    } catch (err) {
      setLocationMessage(err.message);
    }
  }

  function clearLocation() {
    setCoords(null);
    setLocationMessage('');
  }

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <h2>Tìm kiếm theo mô tả</h2>
          <p className="muted">
            Nhập câu mô tả tự nhiên như “quán cà phê yên tĩnh gần hồ”. Khi dịch vụ AI tạm thời không sẵn sàng,
            hệ thống tự chuyển sang tìm theo từ khóa.
          </p>
        </div>
      </div>

      <form className="card filter-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Từ khóa hoặc câu mô tả</span>
          <input
            type="search"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="Ví dụ: không gian ngoài trời cho gia đình"
          />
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
        <div className="filter-actions">
          <button type="button" className="btn btn-secondary" onClick={useMyLocation}>
            Dùng vị trí của tôi
          </button>
          {coords && (
            <button type="button" className="btn btn-secondary" onClick={clearLocation}>
              Bỏ vị trí
            </button>
          )}
          {(priceMinInput !== '' || priceMaxInput !== '') && (
            <button type="button" className="btn btn-secondary" onClick={clearPriceFilters}>
              Xóa khoảng giá
            </button>
          )}
        </div>
        {locationMessage && <p className="muted small">{locationMessage}</p>}
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Đang tìm...' : 'Tìm kiếm'}
        </button>
      </form>

      {error && <Notice type="error">{error}</Notice>}
      {result?.fallback && (
        <Notice type="warning">
          Dịch vụ AI tạm thời không sẵn sàng, kết quả đang được tìm theo từ khóa.
        </Notice>
      )}
      {result && result.items.length === 0 && (
        <div className="card empty-state">
          <p>Không tìm thấy địa điểm phù hợp với mô tả của bạn.</p>
        </div>
      )}

      <div className="stack">
        {result?.items.map((place) => (
          <article className="card result-card" key={place.id}>
            <div className="result-row">
              {place.thumbnail ? (
                <img className="result-thumb" src={place.thumbnail} alt={`Ảnh ${place.name}`} loading="lazy" />
              ) : (
                <div className="result-thumb placeholder-thumb">Chưa có ảnh</div>
              )}
              <div className="result-body">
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
              </div>
            </div>
            <p className="explain">{searchExplainSentence(place.explain, tags)}</p>
            <button type="button" className="btn btn-primary" onClick={() => onOpenPlace(place.id)}>
              Xem chi tiết
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
