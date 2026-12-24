/**
 * The single place where the frontend talks to the backend.
 * - The API base URL comes from VITE_API_URL (see .env.example).
 * - The JWT saved at login is sent automatically in the Authorization header.
 * - Errors are thrown as ApiError with the message sent by the server.
 *
 * Waking up: the API runs on Render's free plan, which sleeps when idle and
 * needs up to a minute to start. While a request is slow or the server is not
 * up yet, a "waking up" banner is shown (event "api:waking") and the request
 * is retried automatically:
 *   - GET requests, and requests marked `idempotent` (placing an order, which
 *     carries a checkout id so the server never creates it twice), are retried
 *     on network errors and on 502/503/504;
 *   - other requests are retried only on 502/503/504, which Render returns
 *     before the request reaches the app, so nothing can run twice.
 */

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
export const TOKEN_KEY = 'veva_token';

const WAKE_STATUSES = new Set([502, 503, 504]);
const RETRY_FOR_MS = 90_000; // keep trying for 90 s (a cold start is usually 30-60 s)
const SLOW_AFTER_MS = 4_000; // show the banner when a request takes longer than this

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// ---------- "Waking up" banner state ----------
let slowRequests = 0;
const setWaking = (delta) => {
  const before = slowRequests > 0;
  slowRequests = Math.max(0, slowRequests + delta);
  const after = slowRequests > 0;
  if (before !== after) window.dispatchEvent(new CustomEvent('api:waking', { detail: after }));
};

// Requests waiting to retry. As soon as one request gets an answer, the
// server is awake, so the others retry immediately instead of finishing
// their back-off (this also hides the banner right away).
let waiting = [];
const waitBeforeRetry = (ms) =>
  new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      waiting = waiting.filter((fn) => fn !== done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    waiting.push(done);
  });
const serverAnswered = () => [...waiting].forEach((done) => done());

/** Start waking the API as soon as the site opens (no database involved). */
export const wakeServer = () => {
  fetch(`${API_URL}/health`, { cache: 'no-store' }).catch(() => {});
};

/** Low-level request helper used by every function below. */
async function request(path, { method = 'GET', body, params, idempotent = false } = {}) {
  const url = new URL(`${API_URL}/api${path}`);
  // Add query string parameters, skipping empty values.
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    });
  }

  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.Authorization = `Bearer ${token}`;

  const retryOnNetworkError = method === 'GET' || idempotent;
  const startedAt = Date.now();
  let markedSlow = false;
  const markSlow = () => {
    if (markedSlow) return; // count each request at most once
    markedSlow = true;
    setWaking(+1);
  };
  const slowTimer = setTimeout(markSlow, SLOW_AFTER_MS);

  try {
    for (let attempt = 0; ; attempt += 1) {
      let response;
      let networkError = false;
      try {
        response = await fetch(url, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch {
        networkError = true;
      }

      const wakeStatus = response && WAKE_STATUSES.has(response.status);
      const retryable = wakeStatus || (networkError && retryOnNetworkError);
      if (retryable && Date.now() - startedAt < RETRY_FOR_MS) {
        markSlow();
        await waitBeforeRetry(Math.min(2000 + attempt * 1000, 5000));
        continue;
      }
      if (response) serverAnswered();

      if (networkError) {
        throw new ApiError(
          'Cannot reach the store right now. Please check your connection and try again.',
          0
        );
      }

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        // Expired / invalid token: tell AuthContext to log the user out.
        if (response.status === 401 && token) {
          window.dispatchEvent(new Event('auth:expired'));
        }
        if (wakeStatus) {
          throw new ApiError('The store is taking longer than usual to start. Please try again in a minute.', response.status);
        }
        throw new ApiError(data.error || `Request failed (${response.status})`, response.status, data.details);
      }
      return data;
    }
  } finally {
    clearTimeout(slowTimer);
    if (markedSlow) setWaking(-1);
  }
}

// ---------- Auth ----------
export const authApi = {
  signup: (payload) => request('/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload }),
  me: () => request('/auth/me'),
  forgotPassword: (email) => request('/auth/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (token, password) => request('/auth/reset-password', { method: 'POST', body: { token, password } }),
};

// ---------- Products ----------
export const productsApi = {
  list: (params) => request('/products', { params }),
  get: (id) => request(`/products/${id}`),
  create: (payload) => request('/products', { method: 'POST', body: payload }),
  update: (id, payload) => request(`/products/${id}`, { method: 'PUT', body: payload }),
  archive: (id) => request(`/products/${id}/archive`, { method: 'PATCH' }),
  restore: (id) => request(`/products/${id}/restore`, { method: 'PATCH' }),
};

// ---------- Categories ----------
export const categoriesApi = {
  list: (params) => request('/categories', { params }),
  create: (payload) => request('/categories', { method: 'POST', body: payload }),
  update: (id, payload) => request(`/categories/${id}`, { method: 'PUT', body: payload }),
  archive: (id) => request(`/categories/${id}/archive`, { method: 'PATCH' }),
  restore: (id) => request(`/categories/${id}/restore`, { method: 'PATCH' }),
};

// ---------- Orders ----------
export const ordersApi = {
  // Carries client_request_id, so retrying can never create a second order.
  create: (payload) => request('/orders', { method: 'POST', body: payload, idempotent: true }),
  mine: () => request('/orders/my'),
  get: (id) => request(`/orders/${id}`),
  cancel: (id) => request(`/orders/${id}/cancel`, { method: 'PATCH' }),
  all: (params) => request('/orders', { params }),
  updateStatus: (id, status) => request(`/orders/${id}/status`, { method: 'PATCH', body: { status } }),
  archive: (id) => request(`/orders/${id}/archive`, { method: 'PATCH' }),
  restore: (id) => request(`/orders/${id}/restore`, { method: 'PATCH' }),
};

// ---------- Users ----------
export const usersApi = {
  updateMe: (payload) => request('/users/me', { method: 'PUT', body: payload }),
  list: (params) => request('/users', { params }),
  changeRole: (id, role) => request(`/users/${id}/role`, { method: 'PATCH', body: { role } }),
  archive: (id) => request(`/users/${id}/archive`, { method: 'PATCH' }),
  restore: (id) => request(`/users/${id}/restore`, { method: 'PATCH' }),
};

// ---------- Admin ----------
export const adminApi = {
  stats: () => request('/admin/stats'),
  emails: (params) => request('/admin/emails', { params }),
  resendEmail: (id) => request(`/admin/emails/${id}/resend`, { method: 'POST' }),
};

// ---------- Store details (footer) ----------
// Plain fetch without retries or the "Opening the store" banner: the footer
// simply shows the contact details once they are known (cached for next time).
const STORE_KEY = 'veva_store_info';
export const storeApi = {
  cached: () => {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY)) || null;
    } catch {
      return null;
    }
  },
  load: async () => {
    const res = await fetch(`${API_URL}/api/store`);
    if (!res.ok) throw new Error(`Store info ${res.status}`);
    const { store } = await res.json();
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
    return store;
  },
};
