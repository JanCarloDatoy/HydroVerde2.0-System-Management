// Replaces db.js. Talks to the Django backend.
// Override EXPO_PUBLIC_API_URL when the API is hosted somewhere other than the Pi.
const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://192.168.4.1/api';
const AUTH_REQUEST_TIMEOUT_MS = 90_000;

function firstError(data) {
  if (!data) return 'Something went wrong.';
  if (typeof data === 'string') return data;
  if (data.detail) return data.detail;
  const v = Object.values(data)[0];
  return Array.isArray(v) ? v[0] : String(v);
}

async function request(path, { method = 'GET', body, token, timeoutMs = 5000 } = {}) {
  let res;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Token ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The server took too long to respond. Please try again.');
    }
    throw new Error('Cannot reach the server. Check your connection.');
  } finally {
    clearTimeout(timeout);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(firstError(data));
    err.status = res.status;
    throw err;
  }
  return data;
}

export const registerUser = (details) => request('/auth/register/', {
  method: 'POST',
  body: details,
  timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
});
export const loginUser = (credentials) => request('/auth/login/', {
  method: 'POST',
  body: credentials,
  timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
});
export const requestPasswordReset = (email) => request('/auth/password-reset/request/', {
  method: 'POST',
  body: { email },
  timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
});
export const confirmPasswordReset = (details) => request('/auth/password-reset/confirm/', {
  method: 'POST',
  body: details,
  timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
});
export const getMe = (token) => request('/auth/me/', { token });
export const updateAccount = (token, details) => request('/auth/me/', { method: 'PATCH', body: details, token });
export const logoutUser = (token) => request('/auth/logout/', { method: 'POST', token });
export const getTelegramStatus = (token) => request('/auth/telegram/status/', { token });
export const createTelegramLink = (token) => request('/auth/telegram/link/', { method: 'POST', token });
export const disconnectTelegram = (token) => request('/auth/telegram/unlink/', { method: 'POST', token });

export const getLatestReading = (token) => request('/readings/latest/', { token });
export const getReadingHistory = (token, limit = 100) => request(`/readings/?limit=${limit}`, { token });

export const getRelayStates = (token) => request('/readings/relay/', { token });
export const setRelayStates = (token, states) => request('/readings/relay/', { method: 'POST', body: states, token });
export const getControlConfig = (token) => request('/readings/control/', { token });
export const setControlConfig = (token, config) => request('/readings/control/', { method: 'POST', body: config, token });
