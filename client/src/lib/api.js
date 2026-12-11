// Single place for talking to the backend. In development Vite proxies /api to the local server.
const BASE = import.meta.env.VITE_API_URL || '';
const NO_REFRESH = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

async function send(path, { method = 'GET', body, headers } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const response = await fetch(`${BASE}/api${path}`, {
    method,
    credentials: 'include',
    headers: { ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || 'Request failed. Please try again.');
    error.status = response.status;
    error.details = data.details;
    throw error;
  }
  return data;
}

// Only one refresh runs at a time. Parallel requests that all hit an expired token share the same refresh.
let refreshing = null;
const refreshOnce = () => {
  if (!refreshing) refreshing = send('/auth/refresh', { method: 'POST' }).finally(() => { refreshing = null; });
  return refreshing;
};

// On an expired access token, refresh the session once and retry the request.
export async function api(path, options = {}) {
  try {
    return await send(path, options);
  } catch (error) {
    if (error.status === 401 && !NO_REFRESH.includes(path)) {
      try {
        await refreshOnce();
        return await send(path, options);
      } catch {
        throw error;
      }
    }
    throw error;
  }
}

export const imageSrc = (url) => (url && url.startsWith('/') ? `${BASE}${url}` : url);
