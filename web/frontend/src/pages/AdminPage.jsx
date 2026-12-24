import { useCallback, useEffect, useState } from 'react';
import { api, buildQuery } from '../api.js';
import { PLACE_STATUS_LABELS, ROLE_LABELS } from '../format.js';
import Notice from '../components/Notice.jsx';
import { Pagination, TagChips } from '../components/Widgets.jsx';

const PAGE_LIMIT = 20;

function AdminPlacesTab({ onOpenPlace }) {
  const [statusFilter, setStatusFilter] = useState('pending');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], page: 1, limit: PAGE_LIMIT, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reasons, setReasons] = useState({});
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = buildQuery({ status: statusFilter, page, limit: PAGE_LIMIT });
      const result = await api(`/admin/places${query}`);
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function decide(placeId, status) {
    setError('');
    setNotice('');
    const reason = (reasons[placeId] || '').trim();
    if (status === 'rejected' && !reason) {
      setError('Cần nêu lý do từ chối.');
      return;
    }
    setBusyId(placeId);
    try {
      await api(`/admin/places/${placeId}`, {
        method: 'PATCH',
        body: status === 'rejected' ? { status, reason } : { status },
      });
      setNotice(status === 'approved' ? 'Đã duyệt địa điểm.' : 'Đã từ chối địa điểm kèm lý do.');
      setReasons((prev) => ({ ...prev, [placeId]: '' }));
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="stack">
      <div className="card filter-form">
        <label className="field">
          <span>Lọc theo trạng thái</span>
          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
              setNotice('');
            }}
          >
            <option value="pending">Chờ duyệt</option>
            <option value="approved">Đã duyệt</option>
            <option value="rejected">Bị từ chối</option>
            <option value="draft">Bản nháp</option>
          </select>
        </label>
      </div>

      {error && <Notice type="error">{error}</Notice>}
      {notice && <Notice type="success">{notice}</Notice>}
      {loading && <p className="muted">Đang tải danh sách địa điểm...</p>}
      {!loading && !error && data.items.length === 0 && (
        <div className="card empty-state"><p>Không có địa điểm nào ở trạng thái này.</p></div>
      )}

      <div className="stack">
        {data.items.map((place) => (
          <article className="card" key={place.id}>
            <div className="row-between">
              <h3>{place.name}</h3>
              <span className={`badge status-${place.status}`}>
                {PLACE_STATUS_LABELS[place.status] || place.status}
              </span>
            </div>
            <p className="muted small">{place.address}</p>
            {place.images?.length > 0 && (
              <div className="gallery gallery-small">
                {place.images.slice(0, 4).map((url) => (
                  <img key={url} src={url} alt={`Ảnh ${place.name}`} loading="lazy" />
                ))}
              </div>
            )}
            <p className="description">{place.description}</p>
            <TagChips tags={place.tags} />
            {place.reject_reason && (
              <Notice type="error">Lý do bị từ chối: {place.reject_reason}</Notice>
            )}

            {place.status === 'pending' && (
              <div className="approval-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  disabled={busyId === place.id}
                  onClick={() => decide(place.id, 'approved')}
                >
                  Duyệt
                </button>
                <label className="field">
                  <span>Lý do từ chối</span>
                  <input
                    type="text"
                    value={reasons[place.id] || ''}
                    onChange={(event) => setReasons((prev) => ({ ...prev, [place.id]: event.target.value }))}
                    placeholder="Ví dụ: thiếu thông tin địa chỉ"
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-danger btn-small"
                  disabled={busyId === place.id}
                  onClick={() => decide(place.id, 'rejected')}
                >
                  Từ chối
                </button>
              </div>
            )}

            {place.status === 'approved' && (
              <button type="button" className="btn btn-secondary btn-small" onClick={() => onOpenPlace(place.id)}>
                Xem trang công khai &amp; ẩn đánh giá
              </button>
            )}
          </article>
        ))}
      </div>

      <Pagination
        page={data.page || 1}
        limit={data.limit || PAGE_LIMIT}
        total={data.total || 0}
        onChange={setPage}
      />
    </div>
  );
}

function AdminUsersTab({ currentUser }) {
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], page: 1, limit: PAGE_LIMIT, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = buildQuery({ role: roleFilter, page, limit: PAGE_LIMIT });
      const result = await api(`/admin/users${query}`);
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [roleFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleActive(item) {
    setError('');
    setNotice('');
    setBusyId(item.id);
    try {
      const updated = await api(`/admin/users/${item.id}`, {
        method: 'PATCH',
        body: { is_active: !item.is_active },
      });
      setData((prev) => ({
        ...prev,
        items: prev.items.map((user) => (user.id === item.id ? updated : user)),
      }));
      setNotice(updated.is_active ? 'Đã mở khóa tài khoản.' : 'Đã khóa tài khoản.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="stack">
      <div className="card filter-form">
        <label className="field">
          <span>Lọc theo vai trò</span>
          <select
            value={roleFilter}
            onChange={(event) => {
              setRoleFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả vai trò</option>
            <option value="tourist">Du khách</option>
            <option value="owner">Chủ địa điểm</option>
            <option value="admin">Quản trị viên</option>
          </select>
        </label>
      </div>

      {error && <Notice type="error">{error}</Notice>}
      {notice && <Notice type="success">{notice}</Notice>}
      {loading && <p className="muted">Đang tải người dùng...</p>}

      <div className="stack">
        {data.items.map((user) => (
          <article className="card" key={user.id}>
            <div className="row-between">
              <h3>{user.full_name} {user.id === currentUser?.id && <span className="muted small">(bạn)</span>}</h3>
              <span className={`badge ${user.is_active ? 'status-approved' : 'status-rejected'}`}>
                {user.is_active ? 'Đang hoạt động' : 'Đã khóa'}
              </span>
            </div>
            <p className="muted small">{user.email}</p>
            <p>Vai trò: <strong>{ROLE_LABELS[user.role] || user.role}</strong></p>
            <button
              type="button"
              className={`btn btn-small ${user.is_active ? 'btn-danger' : 'btn-primary'}`}
              disabled={busyId === user.id || user.id === currentUser?.id}
              onClick={() => toggleActive(user)}
            >
              {user.is_active ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
            </button>
          </article>
        ))}
      </div>

      <Pagination
        page={data.page || 1}
        limit={data.limit || PAGE_LIMIT}
        total={data.total || 0}
        onChange={setPage}
      />
    </div>
  );
}

function AdminTagsTab({ onTagsChanged }) {
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api('/tags?limit=50');
      setTags(data.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addTag(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim())) {
      setError('Slug chỉ gồm chữ thường, số và dấu gạch nối (ví dụ: di-tich).');
      return;
    }
    if (!name.trim()) {
      setError('Vui lòng nhập tên thẻ.');
      return;
    }
    setBusy(true);
    try {
      await api('/admin/tags', {
        method: 'POST',
        body: { slug: slug.trim(), name: name.trim() },
      });
      setSlug('');
      setName('');
      setNotice('Đã thêm thẻ mới. Lưu ý: AI không dự đoán thẻ mới do quản trị viên thêm.');
      await load();
      onTagsChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteTag(tag) {
    if (!window.confirm(`Xóa thẻ "${tag.name}"? Thẻ sẽ bị gỡ khỏi các địa điểm đang dùng.`)) return;
    setError('');
    setNotice('');
    try {
      await api(`/admin/tags/${tag.id}`, { method: 'DELETE' });
      setNotice('Đã xóa thẻ.');
      await load();
      onTagsChanged?.();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="stack">
      <form className="card form" onSubmit={addTag}>
        <h3>Thêm thẻ mới</h3>
        <div className="field-row">
          <label className="field">
            <span>Slug</span>
            <input type="text" value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="vi-du-the-moi" />
          </label>
          <label className="field">
            <span>Tên hiển thị</span>
            <input type="text" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ví dụ thẻ mới" />
          </label>
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Đang thêm...' : 'Thêm thẻ'}
        </button>
      </form>

      {error && <Notice type="error">{error}</Notice>}
      {notice && <Notice type="success">{notice}</Notice>}
      {loading && <p className="muted">Đang tải danh sách thẻ...</p>}
      <div className="card">
        <ul className="plain-list">
          {tags.map((tag) => (
            <li key={tag.id} className="row-between list-row">
              <span><strong>{tag.name}</strong> <span className="muted small">({tag.slug})</span></span>
              <button type="button" className="btn btn-danger btn-small" onClick={() => deleteTag(tag)}>
                Xóa
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function AdminStatsTab() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api('/admin/stats')
      .then((data) => {
        if (active) setStats(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) return <Notice type="error">{error}</Notice>;
  if (!stats) return <p className="muted">Đang tải thống kê...</p>;

  const groups = [
    ['Người dùng theo vai trò', stats.users_by_role, ROLE_LABELS],
    ['Địa điểm theo trạng thái', stats.places_by_status, PLACE_STATUS_LABELS],
    ['Đặt chỗ theo trạng thái', stats.bookings_by_status, {
      pending: 'Chờ xác nhận', confirmed: 'Đã xác nhận', rejected: 'Bị từ chối', cancelled: 'Đã hủy', completed: 'Hoàn thành',
    }],
    ['Đánh giá theo cảm xúc', stats.reviews_by_sentiment, {
      positive: 'Tích cực', neutral: 'Trung tính', negative: 'Tiêu cực', unknown: 'Chưa phân tích',
    }],
  ];

  return (
    <div className="stack">
      {groups.map(([title, values, labels]) => (
        <div className="card" key={title}>
          <h3>{title}</h3>
          <ul className="stats-list">
            {Object.entries(values || {}).map(([key, count]) => (
              <li key={key} className="row-between">
                <span>{labels[key] || key}</span>
                <strong>{count}</strong>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default function AdminPage({ currentUser, tags, onTagsChanged, onOpenPlace }) {
  const [tab, setTab] = useState('places');

  const tabs = [
    ['places', 'Duyệt địa điểm'],
    ['users', 'Người dùng'],
    ['tags', 'Thẻ'],
    ['stats', 'Thống kê'],
  ];

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <h2>Quản trị hệ thống</h2>
          <p className="muted">Duyệt địa điểm, khóa tài khoản, quản lý thẻ, ẩn đánh giá và xem thống kê.</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`tab ${tab === key ? 'active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'places' && <AdminPlacesTab onOpenPlace={onOpenPlace} />}
      {tab === 'users' && <AdminUsersTab currentUser={currentUser} />}
      {tab === 'tags' && <AdminTagsTab onTagsChanged={onTagsChanged} />}
      {tab === 'stats' && <AdminStatsTab />}
      {tab === 'places' && tags.length === 0 && null}
    </section>
  );
}
