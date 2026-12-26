import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { BOOKING_STATUS_LABELS, PLACE_STATUS_LABELS, formatPriceRange } from '../format.js';
import Notice from '../components/Notice.jsx';
import { TagChips } from '../components/Widgets.jsx';

function PlaceForm({ tags, place, onSaved, onCancel }) {
  const [name, setName] = useState(place?.name || '');
  const [address, setAddress] = useState(place?.address || '');
  const [latitude, setLatitude] = useState(place ? String(place.latitude) : '21.0285');
  const [longitude, setLongitude] = useState(place ? String(place.longitude) : '105.8542');
  const [priceMin, setPriceMin] = useState(
    place?.price_min !== null && place?.price_min !== undefined ? String(place.price_min) : '',
  );
  const [priceMax, setPriceMax] = useState(
    place?.price_max !== null && place?.price_max !== undefined ? String(place.price_max) : '',
  );
  const [description, setDescription] = useState(place?.description || '');
  const [imageText, setImageText] = useState((place?.images || []).join('\n'));
  const [selectedTagIds, setSelectedTagIds] = useState(
    (place?.tags || [])
      .map((tag) => tags.find((item) => item.slug === tag.slug)?.id)
      .filter((id) => id !== undefined),
  );
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionNotice, setSuggestionNotice] = useState('');
  const [suggestionError, setSuggestionError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);

  const currentStatus = place?.status;

  function toggleTag(tagId) {
    setSelectedTagIds((prev) => (
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    ));
  }

  async function handleSuggest() {
    setSuggestionError('');
    setSuggestionNotice('');
    if (!place?.id) {
      setSuggestionError('Hãy lưu địa điểm thành bản nháp trước khi dùng gợi ý thẻ AI.');
      return;
    }
    if (!description.trim()) {
      setSuggestionError('Vui lòng nhập mô tả trước khi gợi ý thẻ.');
      return;
    }
    setSuggesting(true);
    try {
      const result = await api('/places/suggest-tags', {
        method: 'POST',
        body: { place_id: place.id, description: description.trim() },
      });
      if (result.fallback) {
        setSuggestions([]);
        setSuggestionNotice(result.message || 'Dịch vụ AI tạm thời không sẵn sàng, vui lòng chọn thẻ thủ công.');
      } else {
        setSuggestions(result.tags || []);
        setSuggestionNotice(
          result.tags?.length
            ? 'AI đã gợi ý các thẻ bên dưới. Chọn thẻ phù hợp rồi bấm Lưu địa điểm để ghi nhận lựa chọn.'
            : 'AI không gợi ý thẻ nào cho mô tả này. Bạn có thể tự chọn thẻ thủ công.',
        );
      }
    } catch (err) {
      setSuggestionError(err.message);
    } finally {
      setSuggesting(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setNotice('');

    if (!name.trim() || !address.trim() || !description.trim()) {
      setError('Vui lòng nhập đầy đủ tên, địa chỉ và mô tả địa điểm.');
      return;
    }
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setError('Vĩ độ phải là số từ -90 đến 90.');
      return;
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      setError('Kinh độ phải là số từ -180 đến 180.');
      return;
    }
    const priceMinText = priceMin.trim();
    const priceMaxText = priceMax.trim();
    if ((priceMinText === '') !== (priceMaxText === '')) {
      setError('Vui lòng nhập cả giá tối thiểu và giá tối đa, hoặc để trống cả hai.');
      return;
    }
    let parsedPriceMin = null;
    let parsedPriceMax = null;
    if (priceMinText !== '') {
      if (!/^\d+$/.test(priceMinText) || !/^\d+$/.test(priceMaxText)) {
        setError('Giá phải là số nguyên không âm (VNĐ).');
        return;
      }
      parsedPriceMin = Number(priceMinText);
      parsedPriceMax = Number(priceMaxText);
      if (
        !Number.isSafeInteger(parsedPriceMin)
        || !Number.isSafeInteger(parsedPriceMax)
        || parsedPriceMin > 2147483647
        || parsedPriceMax > 2147483647
      ) {
        setError('Giá vượt quá giới hạn cho phép.');
        return;
      }
      if (parsedPriceMin > parsedPriceMax) {
        setError('Giá tối thiểu không được lớn hơn giá tối đa.');
        return;
      }
    }
    const imageUrls = imageText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (imageUrls.length > 10) {
      setError('Chỉ được gửi tối đa 10 ảnh.');
      return;
    }

    const body = {
      name: name.trim(),
      address: address.trim(),
      description: description.trim(),
      latitude: lat,
      longitude: lng,
      price_min: parsedPriceMin,
      price_max: parsedPriceMax,
      tag_ids: selectedTagIds,
      image_urls: imageUrls,
    };

    setSaving(true);
    try {
      const saved = place?.id
        ? await api(`/places/${place.id}`, { method: 'PUT', body })
        : await api('/places', { method: 'POST', body });
      setNotice(
        place?.id
          ? `Đã lưu địa điểm. Trạng thái hiện tại: ${PLACE_STATUS_LABELS[saved.status] || saved.status}.`
          : `Đã tạo địa điểm ở trạng thái ${PLACE_STATUS_LABELS[saved.status] || saved.status}. Bạn có thể dùng gợi ý thẻ AI ngay bây giờ.`,
      );
      onSaved(saved, { created: !place?.id });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card">
      <div className="row-between">
        <h3>{place?.id ? 'Sửa địa điểm' : 'Tạo địa điểm mới'}</h3>
        {currentStatus && (
          <span className={`badge status-${currentStatus}`}>
            {PLACE_STATUS_LABELS[currentStatus] || currentStatus}
          </span>
        )}
      </div>
      {currentStatus === 'rejected' && place?.reject_reason && (
        <Notice type="error">Lý do bị từ chối: {place.reject_reason}</Notice>
      )}
      <form className="form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Tên địa điểm</span>
          <input type="text" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ví dụ: Hồ Hoàn Kiếm" />
        </label>
        <label className="field">
          <span>Địa chỉ</span>
          <input type="text" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Số nhà, đường, quận, Hà Nội" />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Vĩ độ</span>
            <input type="number" step="any" inputMode="decimal" value={latitude} onChange={(event) => setLatitude(event.target.value)} />
          </label>
          <label className="field">
            <span>Kinh độ</span>
            <input type="number" step="any" inputMode="decimal" value={longitude} onChange={(event) => setLongitude(event.target.value)} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Giá tối thiểu (VNĐ)</span>
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={priceMin}
              onChange={(event) => setPriceMin(event.target.value)}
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
              value={priceMax}
              onChange={(event) => setPriceMax(event.target.value)}
              placeholder="Ví dụ: 200000"
            />
          </label>
        </div>
        <p className="muted small">Nhập cả hai giá hoặc để trống cả hai. Nhập 0 nếu miễn phí.</p>
        <label className="field">
          <span>Mô tả</span>
          <textarea
            rows="5"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Mô tả đặc điểm, trải nghiệm và thông tin hữu ích cho du khách"
          />
        </label>
        <label className="field">
          <span>URL ảnh (mỗi dòng một URL http/https, tối đa 10 ảnh)</span>
          <textarea
            rows="3"
            value={imageText}
            onChange={(event) => setImageText(event.target.value)}
            placeholder="https://example.com/anh-1.jpg"
          />
        </label>

        <div className="tag-picker">
          <div className="row-between">
            <span className="field-label">Thẻ của địa điểm</span>
            <button type="button" className="btn btn-secondary btn-small" onClick={handleSuggest} disabled={suggesting}>
              {suggesting ? 'AI đang gợi ý...' : 'Gợi ý thẻ bằng AI'}
            </button>
          </div>
          {!place?.id && (
            <p className="muted small">Lưu địa điểm thành bản nháp trước để dùng tính năng gợi ý thẻ.</p>
          )}
          {suggestionNotice && <Notice type="info">{suggestionNotice}</Notice>}
          {suggestionError && <Notice type="error">{suggestionError}</Notice>}

          {suggestions.length > 0 && (
            <div className="suggestion-box">
              <p className="small"><strong>Thẻ AI gợi ý</strong> (tích để chọn, sau đó bấm Lưu địa điểm):</p>
              <div className="checkbox-grid">
                {suggestions.map((tag) => (
                  <label key={tag.id} className="checkbox-item">
                    <input
                      type="checkbox"
                      checked={selectedTagIds.includes(tag.id)}
                      onChange={() => toggleTag(tag.id)}
                    />
                    <span>{tag.name} <span className="muted">({Math.round((tag.score || 0) * 100)}%)</span></span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="checkbox-grid">
            {tags.map((tag) => (
              <label key={tag.id} className="checkbox-item">
                <input
                  type="checkbox"
                  checked={selectedTagIds.includes(tag.id)}
                  onChange={() => toggleTag(tag.id)}
                />
                <span>{tag.name}</span>
              </label>
            ))}
          </div>
        </div>

        {error && <Notice type="error">{error}</Notice>}
        {notice && <Notice type="success">{notice}</Notice>}
        <div className="inline-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Đang lưu...' : 'Lưu địa điểm'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>Quay lại danh sách</button>
        </div>
        {place?.id && place.status === 'draft' && currentStatus === 'draft' && (
          <p className="muted small">Sau khi lưu, bấm “Gửi duyệt” ở danh sách để gửi quản trị viên xem xét.</p>
        )}
      </form>
    </section>
  );
}

export default function OwnerPage({ tags }) {
  const [tab, setTab] = useState('places');
  const [places, setPlaces] = useState([]);
  const [placesLoading, setPlacesLoading] = useState(true);
  const [placesError, setPlacesError] = useState('');
  const [placesNotice, setPlacesNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);

  const [bookings, setBookings] = useState([]);
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingsError, setBookingsError] = useState('');
  const [bookingsNotice, setBookingsNotice] = useState('');
  const [bookingBusyId, setBookingBusyId] = useState(null);

  const loadPlaces = useCallback(async () => {
    setPlacesLoading(true);
    setPlacesError('');
    try {
      const data = await api('/owner/places?limit=50');
      setPlaces(data.items || []);
    } catch (err) {
      setPlacesError(err.message);
    } finally {
      setPlacesLoading(false);
    }
  }, []);

  const loadBookings = useCallback(async () => {
    setBookingsLoading(true);
    setBookingsError('');
    try {
      const data = await api('/owner/bookings?limit=50');
      setBookings(data.items || []);
    } catch (err) {
      setBookingsError(err.message);
    } finally {
      setBookingsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlaces();
  }, [loadPlaces]);

  useEffect(() => {
    if (tab === 'bookings') loadBookings();
  }, [tab, loadBookings]);

  async function handleSubmitForApproval(placeId) {
    setPlacesError('');
    setPlacesNotice('');
    try {
      const updated = await api(`/places/${placeId}/submit`, { method: 'POST' });
      setPlaces((prev) => prev.map((item) => (item.id === placeId ? updated : item)));
      setPlacesNotice('Đã gửi địa điểm cho quản trị viên duyệt.');
    } catch (err) {
      setPlacesError(err.message);
    }
  }

  function openCreate() {
    setEditing(null);
    setShowForm(true);
    setPlacesNotice('');
  }

  function openEdit(place) {
    setEditing(place);
    setShowForm(true);
    setPlacesNotice('');
  }

  async function handleSaved(saved, { created }) {
    await loadPlaces();
    if (created) {
      setEditing(saved);
      setShowForm(true);
    } else {
      setEditing(saved);
      setPlaces((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
    }
  }

  async function decideBooking(bookingId, status) {
    setBookingsError('');
    setBookingsNotice('');
    setBookingBusyId(bookingId);
    try {
      const updated = await api(`/owner/bookings/${bookingId}`, {
        method: 'PATCH',
        body: { status },
      });
      setBookings((prev) => prev.map((item) => (item.id === bookingId ? updated : item)));
      setBookingsNotice(status === 'confirmed' ? 'Đã xác nhận yêu cầu đặt chỗ.' : 'Đã từ chối yêu cầu đặt chỗ.');
    } catch (err) {
      setBookingsError(err.message);
    } finally {
      setBookingBusyId(null);
    }
  }

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <h2>Quản lý địa điểm</h2>
          <p className="muted">Tạo, sửa, gửi duyệt địa điểm và xử lý yêu cầu đặt chỗ của khách.</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'places'}
          className={`tab ${tab === 'places' ? 'active' : ''}`}
          onClick={() => setTab('places')}
        >
          Địa điểm của tôi
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'bookings'}
          className={`tab ${tab === 'bookings' ? 'active' : ''}`}
          onClick={() => setTab('bookings')}
        >
          Yêu cầu đặt chỗ
        </button>
      </div>

      {tab === 'places' && (
        <>
          {placesError && <Notice type="error">{placesError}</Notice>}
          {placesNotice && <Notice type="success">{placesNotice}</Notice>}

          {showForm ? (
            <PlaceForm
              key={editing?.id ?? 'new'}
              tags={tags}
              place={editing}
              onSaved={handleSaved}
              onCancel={() => {
                setShowForm(false);
                setEditing(null);
              }}
            />
          ) : (
            <>
              <button type="button" className="btn btn-primary" onClick={openCreate}>+ Tạo địa điểm mới</button>
              {placesLoading && <p className="muted">Đang tải địa điểm...</p>}
              {!placesLoading && places.length === 0 && (
                <div className="card empty-state"><p>Bạn chưa có địa điểm nào.</p></div>
              )}
              <div className="stack">
                {places.map((place) => (
                  <article className="card" key={place.id}>
                    <div className="row-between">
                      <h3>{place.name}</h3>
                      <span className={`badge status-${place.status}`}>
                        {PLACE_STATUS_LABELS[place.status] || place.status}
                      </span>
                    </div>
                    <p className="muted small">{place.address}</p>
                    <p className="muted small">Giá: {formatPriceRange(place.price_min, place.price_max)}</p>
                    <p className="description-clamp">{place.description}</p>
                    <TagChips tags={place.tags} />
                    {place.status === 'rejected' && place.reject_reason && (
                      <Notice type="error">Lý do bị từ chối: {place.reject_reason}</Notice>
                    )}
                    <div className="inline-actions">
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => openEdit(place)}>
                        Sửa
                      </button>
                      {(place.status === 'draft' || place.status === 'rejected') && (
                        <button
                          type="button"
                          className="btn btn-primary btn-small"
                          onClick={() => handleSubmitForApproval(place.id)}
                        >
                          Gửi duyệt
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {tab === 'bookings' && (
        <>
          {bookingsError && <Notice type="error">{bookingsError}</Notice>}
          {bookingsNotice && <Notice type="success">{bookingsNotice}</Notice>}
          {bookingsLoading && <p className="muted">Đang tải yêu cầu đặt chỗ...</p>}
          {!bookingsLoading && bookings.length === 0 && (
            <div className="card empty-state"><p>Chưa có yêu cầu đặt chỗ nào.</p></div>
          )}
          <div className="stack">
            {bookings.map((booking) => (
              <article className="card" key={booking.id}>
                <div className="row-between">
                  <h3>{booking.place?.name}</h3>
                  <span className={`badge status-${booking.status}`}>
                    {BOOKING_STATUS_LABELS[booking.status] || booking.status}
                  </span>
                </div>
                <p>Khách: <strong>{booking.user?.full_name}</strong> · {booking.guests} khách</p>
                <p>Ngày đến: <strong>{booking.visit_date}</strong></p>
                {booking.note && <p className="muted">Ghi chú: {booking.note}</p>}
                {booking.status === 'pending' && (
                  <div className="inline-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-small"
                      disabled={bookingBusyId === booking.id}
                      onClick={() => decideBooking(booking.id, 'confirmed')}
                    >
                      Xác nhận
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-small"
                      disabled={bookingBusyId === booking.id}
                      onClick={() => decideBooking(booking.id, 'rejected')}
                    >
                      Từ chối
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
