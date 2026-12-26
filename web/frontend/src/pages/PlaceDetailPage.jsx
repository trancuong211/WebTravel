import { useCallback, useEffect, useState } from 'react';
import { api, buildQuery } from '../api.js';
import {
  SENTIMENT_LABELS,
  explainSentence,
  formatDateTime,
  formatNumber,
  formatPriceRange,
  todayInVietnam,
} from '../format.js';
import { requestLocation } from '../location.js';
import Notice from '../components/Notice.jsx';
import { Stars, TagChips } from '../components/Widgets.jsx';

export default function PlaceDetailPage({ placeId, user, tags, onOpenPlace, onBack }) {
  const [place, setPlace] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [reviewsTotal, setReviewsTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reviewError, setReviewError] = useState('');

  const [similar, setSimilar] = useState({ items: [], fallback: false });
  const [similarLoading, setSimilarLoading] = useState(false);
  const [similarError, setSimilarError] = useState('');
  const [coords, setCoords] = useState(null);
  const [locationMessage, setLocationMessage] = useState('');

  const [rating, setRating] = useState('5');
  const [content, setContent] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const [visitDate, setVisitDate] = useState('');
  const [guests, setGuests] = useState('2');
  const [note, setNote] = useState('');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingNotice, setBookingNotice] = useState('');

  const loadReviews = useCallback(async () => {
    try {
      const data = await api(`/places/${placeId}/reviews?limit=50`);
      setReviews(data.items || []);
      setReviewsTotal(data.total || 0);
    } catch (err) {
      setReviewError(err.message);
    }
  }, [placeId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setPlace(null);
    setReviews([]);
    setNotice('');
    setReviewError('');
    setSimilar({ items: [], fallback: false });
    setCoords(null);
    setLocationMessage('');

    api(`/places/${placeId}`)
      .then((data) => {
        if (active) setPlace(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    loadReviews();

    return () => {
      active = false;
    };
  }, [placeId, loadReviews]);

  useEffect(() => {
    let active = true;
    setSimilarLoading(true);
    setSimilarError('');
    const query = buildQuery({
      lat: coords?.lat,
      lng: coords?.lng,
      limit: 10,
    });
    api(`/places/${placeId}/similar${query}`)
      .then((data) => {
        if (active) setSimilar(data);
      })
      .catch((err) => {
        if (active) setSimilarError(err.message);
      })
      .finally(() => {
        if (active) setSimilarLoading(false);
      });
    return () => {
      active = false;
    };
  }, [placeId, coords]);

  async function handleReviewSubmit(event) {
    event.preventDefault();
    setReviewError('');
    setNotice('');
    if (!content.trim()) {
      setReviewError('Vui lòng nhập nội dung đánh giá.');
      return;
    }
    setReviewSubmitting(true);
    try {
      const created = await api(`/places/${placeId}/reviews`, {
        method: 'POST',
        body: {
          rating: Number(rating),
          content: content.trim(),
        },
      });
      setContent('');
      setRating('5');
      if (created.sentiment === null) {
        setNotice('Đã gửi đánh giá. Dịch vụ AI tạm thời không sẵn sàng nên cảm xúc sẽ được phân tích sau.');
      } else {
        setNotice('Đã gửi đánh giá của bạn.');
      }
      await loadReviews();
    } catch (err) {
      setReviewError(err.message);
    } finally {
      setReviewSubmitting(false);
    }
  }

  async function hideReview(reviewId) {
    setReviewError('');
    setNotice('');
    try {
      await api(`/admin/reviews/${reviewId}`, {
        method: 'PATCH',
        body: { is_hidden: true },
      });
      setReviews((prev) => prev.filter((item) => item.id !== reviewId));
      setReviewsTotal((prev) => Math.max(0, prev - 1));
      setNotice('Đã ẩn đánh giá khỏi trang công khai.');
    } catch (err) {
      setReviewError(err.message);
    }
  }

  async function handleBookingSubmit(event) {
    event.preventDefault();
    setBookingError('');
    setBookingNotice('');
    if (!visitDate) {
      setBookingError('Vui lòng chọn ngày đến.');
      return;
    }
    const guestsNumber = Number(guests);
    if (!Number.isInteger(guestsNumber) || guestsNumber < 1 || guestsNumber > 50) {
      setBookingError('Số khách phải là số nguyên từ 1 đến 50.');
      return;
    }
    setBookingSubmitting(true);
    try {
      await api(`/places/${placeId}/bookings`, {
        method: 'POST',
        body: {
          visit_date: visitDate,
          guests: guestsNumber,
          note: note.trim() || undefined,
        },
      });
      setBookingNotice('Đã gửi yêu cầu đặt chỗ. Bạn có thể theo dõi trong mục “Đặt chỗ của tôi”.');
      setVisitDate('');
      setGuests('2');
      setNote('');
    } catch (err) {
      setBookingError(err.message);
    } finally {
      setBookingSubmitting(false);
    }
  }

  async function useMyLocation() {
    setLocationMessage('');
    try {
      const position = await requestLocation();
      setCoords(position);
      setLocationMessage(`Đang tính khoảng cách từ vị trí của bạn (${position.lat}, ${position.lng}).`);
    } catch (err) {
      setLocationMessage(err.message);
    }
  }

  if (loading) return <p className="muted">Đang tải thông tin địa điểm...</p>;
  if (error) {
    return (
      <section className="stack">
        <button type="button" className="btn btn-secondary" onClick={onBack}>Quay lại</button>
        <Notice type="error">{error}</Notice>
      </section>
    );
  }
  if (!place) return null;

  const images = Array.isArray(place.images) ? place.images : [];
  const heroImage = images[0] || place.thumbnail || null;

  return (
    <section className="stack">
      <div className="row-between">
        <button type="button" className="btn btn-secondary" onClick={onBack}>← Quay lại</button>
      </div>

      {notice && <Notice type="success">{notice}</Notice>}

      <article className="card detail-card">
        {heroImage && <img className="detail-hero" src={heroImage} alt={`Ảnh ${place.name}`} />}
        {images.length > 1 && (
          <div className="gallery">
            {images.slice(1).map((url) => (
              <img key={url} src={url} alt={`Ảnh ${place.name}`} loading="lazy" />
            ))}
          </div>
        )}
        <div className="detail-body">
          <h2>{place.name}</h2>
          <p className="muted">{place.address}</p>
          <p><strong>Giá:</strong> {formatPriceRange(place.price_min, place.price_max)}</p>
          <div className="meta-row">
            <Stars rating={place.avg_rating} />
            <span className="muted small">{place.review_count} đánh giá</span>
          </div>
          <TagChips tags={place.tags} />
          <p className="description">{place.description}</p>
          <p className="muted small">
            Tọa độ: {formatNumber(place.latitude, 6)}, {formatNumber(place.longitude, 6)}
          </p>
        </div>
      </article>

      <section className="card">
        <h3>Đánh giá ({reviewsTotal})</h3>
        {reviewError && <Notice type="error">{reviewError}</Notice>}

        {user?.role === 'tourist' && (
          <form className="form" onSubmit={handleReviewSubmit}>
            <h4>Viết đánh giá của bạn</h4>
            <label className="field">
              <span>Số sao</span>
              <select value={rating} onChange={(event) => setRating(event.target.value)}>
                {[5, 4, 3, 2, 1].map((value) => (
                  <option key={value} value={value}>{value} sao</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Nội dung</span>
              <textarea
                rows="3"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="Chia sẻ trải nghiệm của bạn về địa điểm này"
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={reviewSubmitting}>
              {reviewSubmitting ? 'Đang gửi...' : 'Gửi đánh giá'}
            </button>
          </form>
        )}
        {!user && <p className="muted small">Đăng nhập tài khoản du khách để viết đánh giá và đặt chỗ.</p>}
        {user?.role === 'owner' && <p className="muted small">Chủ địa điểm không thể viết đánh giá.</p>}
        {user?.role === 'admin' && (
          <p className="muted small">Quản trị viên có thể ẩn đánh giá không phù hợp bên dưới.</p>
        )}

        {reviews.length === 0 ? (
          <p className="muted">Chưa có đánh giá nào.</p>
        ) : (
          <ul className="review-list">
            {reviews.map((review) => (
              <li key={review.id} className="review-item">
                <div className="row-between">
                  <strong>{review.user?.full_name || 'Người dùng'}</strong>
                  <span className="muted small">{formatDateTime(review.created_at)}</span>
                </div>
                <div className="meta-row">
                  <Stars rating={review.rating} />
                  <span className={`badge sentiment-${review.sentiment || 'unknown'}`}>
                    {review.sentiment ? SENTIMENT_LABELS[review.sentiment] : 'Chưa phân tích cảm xúc'}
                  </span>
                </div>
                <p>{review.content}</p>
                {user?.role === 'admin' && (
                  <button type="button" className="btn btn-danger btn-small" onClick={() => hideReview(review.id)}>
                    Ẩn đánh giá
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {user?.role === 'tourist' && (
        <section className="card">
          <h3>Đặt chỗ tham quan</h3>
          {bookingError && <Notice type="error">{bookingError}</Notice>}
          {bookingNotice && <Notice type="success">{bookingNotice}</Notice>}
          <form className="form" onSubmit={handleBookingSubmit}>
            <div className="field-row">
              <label className="field">
                <span>Ngày đến</span>
                <input
                  type="date"
                  min={todayInVietnam()}
                  value={visitDate}
                  onChange={(event) => setVisitDate(event.target.value)}
                />
              </label>
              <label className="field">
                <span>Số khách (1–50)</span>
                <input
                  type="number"
                  min="1"
                  max="50"
                  step="1"
                  value={guests}
                  onChange={(event) => setGuests(event.target.value)}
                />
              </label>
            </div>
            <label className="field">
              <span>Ghi chú (không bắt buộc)</span>
              <textarea
                rows="2"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Ví dụ: đi cùng gia đình có trẻ nhỏ"
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={bookingSubmitting}>
              {bookingSubmitting ? 'Đang gửi...' : 'Gửi yêu cầu đặt chỗ'}
            </button>
          </form>
        </section>
      )}

      <section className="card">
        <div className="row-between">
          <h3>Địa điểm tương tự</h3>
          <div className="inline-actions">
            <button type="button" className="btn btn-secondary btn-small" onClick={useMyLocation}>
              Dùng vị trí của tôi
            </button>
            {coords && (
              <button type="button" className="btn btn-secondary btn-small" onClick={() => setCoords(null)}>
                Bỏ vị trí
              </button>
            )}
          </div>
        </div>
        {locationMessage && <p className="muted small">{locationMessage}</p>}
        {similarError && <Notice type="error">{similarError}</Notice>}
        {similar.fallback && (
          <Notice type="warning">
            Địa điểm chưa có dữ liệu AI hoặc dịch vụ AI tạm thời không sẵn sàng; đang gợi ý theo thẻ chung.
          </Notice>
        )}
        {similarLoading && <p className="muted">Đang tải gợi ý...</p>}
        {!similarLoading && similar.items.length === 0 && (
          <p className="muted">Chưa có địa điểm tương tự để gợi ý.</p>
        )}
        <div className="stack">
          {similar.items.map((item) => (
            <article className="similar-item" key={item.id}>
              {item.thumbnail && <img className="result-thumb" src={item.thumbnail} alt={`Ảnh ${item.name}`} loading="lazy" />}
              <div className="result-body">
                <h4>{item.name}</h4>
                <p className="muted small">{item.address}</p>
                <p className="muted small">Giá: {formatPriceRange(item.price_min, item.price_max)}</p>
                <TagChips tags={item.tags} />
                <p className="explain">{explainSentence(item.explain, tags)}</p>
                <button type="button" className="btn btn-secondary btn-small" onClick={() => onOpenPlace(item.id)}>
                  Xem chi tiết
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
