import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { BOOKING_STATUS_LABELS, formatDateTime } from '../format.js';
import Notice from '../components/Notice.jsx';

export default function MyBookingsPage({ onOpenPlace }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api('/bookings/mine?limit=50');
      setItems(data.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function cancelBooking(bookingId) {
    setError('');
    setNotice('');
    setBusyId(bookingId);
    try {
      const updated = await api(`/bookings/${bookingId}/cancel`, { method: 'POST' });
      setItems((prev) => prev.map((item) => (item.id === bookingId ? updated : item)));
      setNotice('Đã hủy yêu cầu đặt chỗ.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <h2>Đặt chỗ của tôi</h2>
          <p className="muted">Theo dõi các yêu cầu đặt chỗ và hủy khi còn ở trạng thái chờ hoặc đã xác nhận.</p>
        </div>
      </div>

      {error && <Notice type="error">{error}</Notice>}
      {notice && <Notice type="success">{notice}</Notice>}
      {loading && <p className="muted">Đang tải yêu cầu đặt chỗ...</p>}
      {!loading && !error && items.length === 0 && (
        <div className="card empty-state">
          <p>Bạn chưa có yêu cầu đặt chỗ nào. Hãy mở chi tiết một địa điểm để đặt chỗ.</p>
        </div>
      )}

      <div className="stack">
        {items.map((booking) => (
          <article className="card" key={booking.id}>
            <div className="row-between">
              <h3>{booking.place?.name || `Địa điểm #${booking.place?.id}`}</h3>
              <span className={`badge status-${booking.status}`}>
                {BOOKING_STATUS_LABELS[booking.status] || booking.status}
              </span>
            </div>
            <p>Ngày đến: <strong>{booking.visit_date}</strong> · {booking.guests} khách</p>
            {booking.note && <p className="muted">Ghi chú: {booking.note}</p>}
            <p className="muted small">Gửi lúc {formatDateTime(booking.created_at)}</p>
            <div className="inline-actions">
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => onOpenPlace(booking.place.id)}
              >
                Xem địa điểm
              </button>
              {(booking.status === 'pending' || booking.status === 'confirmed') && (
                <button
                  type="button"
                  className="btn btn-danger btn-small"
                  disabled={busyId === booking.id}
                  onClick={() => cancelBooking(booking.id)}
                >
                  {busyId === booking.id ? 'Đang hủy...' : 'Hủy yêu cầu'}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
