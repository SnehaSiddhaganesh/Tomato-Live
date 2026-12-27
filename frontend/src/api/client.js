const LOCAL_API_BASE_URL = 'http://localhost:3000/api';
const PRODUCTION_API_BASE_URL = 'https://tomato-live-backend-nsou.onrender.com/api';
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.PROD ? PRODUCTION_API_BASE_URL : LOCAL_API_BASE_URL);

export const getStoredSession = () => {
  try {
    return JSON.parse(localStorage.getItem('tomato-live-session')) || null;
  } catch {
    return null;
  }
};

export const storeSession = (session) => {
  localStorage.setItem('tomato-live-session', JSON.stringify(session));
};

export const clearSession = () => {
  localStorage.removeItem('tomato-live-session');
};

export async function apiRequest(path, { method = 'GET', body, token, headers = {} } = {}) {
  const requestHeaders = { Accept: 'application/json', ...headers };
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
  if (token) requestHeaders.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { message: text };
    }
  }
  if (!response.ok) {
    const error = new Error(payload?.error?.message || payload?.message || `Request failed (${response.status})`);
    error.status = response.status;
    error.code = payload?.error?.code;
    error.details = payload?.error?.details;
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tomato-live:unauthorized'));
    }
    throw error;
  }
  return payload;
}
