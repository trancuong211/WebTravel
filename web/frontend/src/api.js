export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function buildQuery(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  if (body !== undefined || mutating) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.', 0);
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const fallback = response.status >= 500
      ? 'Máy chủ gặp lỗi, vui lòng thử lại sau.'
      : `Yêu cầu thất bại (mã ${response.status}).`;
    throw new ApiError(
      (data && typeof data.error === 'string' && data.error)
        || (data && typeof data.detail === 'string' && data.detail)
        || fallback,
      response.status,
    );
  }

  return data;
}
