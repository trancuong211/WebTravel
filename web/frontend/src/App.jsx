import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { ROLE_LABELS } from './format.js';
import Notice from './components/Notice.jsx';
import AuthPage from './pages/AuthPage.jsx';
import PlacesPage from './pages/PlacesPage.jsx';
import SearchPage from './pages/SearchPage.jsx';
import PlaceDetailPage from './pages/PlaceDetailPage.jsx';
import MyBookingsPage from './pages/MyBookingsPage.jsx';
import OwnerPage from './pages/OwnerPage.jsx';
import AdminPage from './pages/AdminPage.jsx';

export default function App() {
  const [user, setUser] = useState(undefined);
  const [tags, setTags] = useState([]);
  const [tagsError, setTagsError] = useState('');
  const [view, setView] = useState({ name: 'places', id: null });

  const loadTags = useCallback(async () => {
    try {
      const data = await api('/tags?limit=50');
      setTags(data.items || []);
      setTagsError('');
    } catch (err) {
      setTagsError(err.message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api('/auth/me')
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        if (active) setUser(null);
      });
    loadTags();
    return () => {
      active = false;
    };
  }, [loadTags]);

  const go = useCallback((name, id = null) => {
    setView({ name, id });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  function handleLogin(loggedInUser) {
    setUser(loggedInUser);
    go('places');
  }

  async function handleLogout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // Phiên đã hết hạn thì vẫn đưa giao diện về trạng thái khách.
    }
    setUser(null);
    go('places');
  }

  if (user === undefined) {
    return (
      <div className="app">
        <p className="muted">Đang tải ứng dụng...</p>
      </div>
    );
  }

  const role = user?.role;
  const navItems = [
    { key: 'places', label: 'Địa điểm' },
    { key: 'search', label: 'Tìm kiếm' },
  ];
  if (role === 'tourist') navItems.push({ key: 'my-bookings', label: 'Đặt chỗ của tôi' });
  if (role === 'owner') navItems.push({ key: 'owner', label: 'Quản lý địa điểm' });
  if (role === 'admin') navItems.push({ key: 'admin', label: 'Quản trị' });

  let content = null;

  if (view.name === 'places') {
    content = <PlacesPage tags={tags} onOpenPlace={(id) => go('place', id)} />;
  } else if (view.name === 'search') {
    content = <SearchPage tags={tags} onOpenPlace={(id) => go('place', id)} />;
  } else if (view.name === 'login' || view.name === 'register') {
    content = (
      <AuthPage
        mode={view.name}
        onSwitch={(mode) => go(mode)}
        onLogin={handleLogin}
      />
    );
  } else if (view.name === 'place' && view.id) {
    content = (
      <PlaceDetailPage
        key={view.id}
        placeId={view.id}
        user={user}
        tags={tags}
        onOpenPlace={(id) => go('place', id)}
        onBack={() => go(role === 'admin' ? 'admin' : 'places')}
      />
    );
  } else if (view.name === 'my-bookings') {
    content = role === 'tourist' ? (
      <MyBookingsPage onOpenPlace={(id) => go('place', id)} />
    ) : (
      <section className="card">
        <Notice type="warning">Bạn cần đăng nhập tài khoản du khách để xem đặt chỗ.</Notice>
        <button type="button" className="btn btn-primary" onClick={() => go('login')}>Đăng nhập</button>
      </section>
    );
  } else if (view.name === 'owner') {
    content = role === 'owner' ? (
      <OwnerPage tags={tags} />
    ) : (
      <section className="card">
        <Notice type="warning">Bạn cần đăng nhập tài khoản chủ địa điểm để quản lý địa điểm.</Notice>
        <button type="button" className="btn btn-primary" onClick={() => go('login')}>Đăng nhập</button>
      </section>
    );
  } else if (view.name === 'admin') {
    content = role === 'admin' ? (
      <AdminPage
        currentUser={user}
        tags={tags}
        onTagsChanged={loadTags}
        onOpenPlace={(id) => go('place', id)}
      />
    ) : (
      <section className="card">
        <Notice type="warning">Bạn cần đăng nhập tài khoản quản trị viên để truy cập trang này.</Notice>
        <button type="button" className="btn btn-primary" onClick={() => go('login')}>Đăng nhập</button>
      </section>
    );
  } else {
    content = <PlacesPage tags={tags} onOpenPlace={(id) => go('place', id)} />;
  }

  const activeKey = view.name === 'place' ? 'places' : view.name;

  return (
    <div className="site">
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="brand" onClick={() => go('places')}>
            Du lịch Hà Nội
          </button>
          <nav className="main-nav" aria-label="Điều hướng chính">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`nav-btn ${activeKey === item.key ? 'active' : ''}`}
                aria-current={activeKey === item.key ? 'page' : undefined}
                onClick={() => go(item.key)}
              >
                {item.label}
              </button>
            ))}
            {!user && (
              <>
                <button
                  type="button"
                  className={`nav-btn ${activeKey === 'login' ? 'active' : ''}`}
                  onClick={() => go('login')}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  className={`nav-btn ${activeKey === 'register' ? 'active' : ''}`}
                  onClick={() => go('register')}
                >
                  Đăng ký
                </button>
              </>
            )}
          </nav>
          {user && (
            <div className="user-box">
              <span className="user-name">{user.full_name}</span>
              <span className="role-badge">{ROLE_LABELS[user.role] || user.role}</span>
              <button type="button" className="btn btn-secondary btn-small" onClick={handleLogout}>
                Đăng xuất
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="app">
        {tagsError && <Notice type="error">Không tải được danh sách thẻ: {tagsError}</Notice>}
        {content}
      </main>

      <footer className="footer">
        <p>Website du lịch Hà Nội · Giao diện tiếng Việt · Hoạt động bình thường khi dịch vụ AI tạm thời không sẵn sàng.</p>
      </footer>
    </div>
  );
}
