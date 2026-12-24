import { useState } from 'react';
import { api } from '../api.js';
import Notice from '../components/Notice.jsx';

export default function AuthPage({ mode, onSwitch, onLogin }) {
  const isLogin = mode === 'login';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('tourist');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (isLogin) {
      if (!email.trim() || !password) {
        setError('Vui lòng nhập email và mật khẩu.');
        return;
      }
    } else {
      if (!fullName.trim()) {
        setError('Vui lòng nhập họ tên.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError('Email không hợp lệ.');
        return;
      }
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        setError('Mật khẩu cần tối thiểu 8 ký tự, có cả chữ và số.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isLogin) {
        const user = await api('/auth/login', {
          method: 'POST',
          body: { email: email.trim(), password },
        });
        onLogin(user);
      } else {
        await api('/auth/register', {
          method: 'POST',
          body: {
            email: email.trim(),
            password,
            full_name: fullName.trim(),
            role,
          },
        });
        // Đăng ký xong tự đăng nhập để vào ngay giao diện theo vai trò.
        try {
          const user = await api('/auth/login', {
            method: 'POST',
            body: { email: email.trim(), password },
          });
          onLogin(user);
        } catch {
          onSwitch('login');
        }
      }
    } catch (err) {
      setError(err.message || 'Có lỗi xảy ra, vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card auth-card">
      <h2>{isLogin ? 'Đăng nhập' : 'Đăng ký tài khoản'}</h2>
      <p className="muted">
        {isLogin
          ? 'Đăng nhập để đánh giá, đặt chỗ hoặc quản lý địa điểm.'
          : 'Chọn vai trò du khách hoặc chủ địa điểm. Tài khoản quản trị do hệ thống tạo.'}
      </p>
      <form onSubmit={handleSubmit} className="form" noValidate>
        {!isLogin && (
          <>
            <label className="field">
              <span>Họ tên</span>
              <input
                type="text"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                placeholder="Nguyễn Văn A"
              />
            </label>
            <label className="field">
              <span>Vai trò</span>
              <select value={role} onChange={(event) => setRole(event.target.value)}>
                <option value="tourist">Du khách</option>
                <option value="owner">Chủ địa điểm</option>
              </select>
            </label>
          </>
        )}
        <label className="field">
          <span>Email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            placeholder="ban@example.com"
          />
        </label>
        <label className="field">
          <span>Mật khẩu</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            placeholder={isLogin ? 'Nhập mật khẩu' : 'Tối thiểu 8 ký tự, có chữ và số'}
          />
        </label>
        {error && <Notice type="error">{error}</Notice>}
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Đang xử lý...' : (isLogin ? 'Đăng nhập' : 'Đăng ký')}
        </button>
      </form>
      <p className="switch-line">
        {isLogin ? 'Chưa có tài khoản?' : 'Đã có tài khoản?'}{' '}
        <button type="button" className="link-btn" onClick={() => onSwitch(isLogin ? 'register' : 'login')}>
          {isLogin ? 'Đăng ký ngay' : 'Đăng nhập'}
        </button>
      </p>
    </section>
  );
}
