// JSON API calls with the CSRF token. Sends people to the login page when needed.
import { t } from './i18n.js';

let csrfToken = null;
let me = null;

export async function session() {
  const res = await fetch('/api/auth/me', { headers: { Accept: 'application/json' } });
  const body = await res.json();
  csrfToken = body.csrfToken;
  me = body.user;
  return body;
}

export const currentUser = () => me;
export const setCsrf = (token) => { if (token) csrfToken = token; };

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || t('app.somethingWrong'));
    this.status = status;
    this.body = body ?? {};
  }
}

export async function api(method, url, body, { retry = true } = {}) {
  if (method !== 'GET' && !csrfToken) await session();
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { 'X-CSRF-Token': csrfToken } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: t('app.offline') });
  }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : {};
  if (res.ok) {
    setCsrf(data.csrfToken);
    return data;
  }
  if (res.status === 403 && data.code === 'csrf' && retry) {
    await session();
    return api(method, url, body, { retry: false });
  }
  if (res.status === 401 && data.code === 'login') {
    location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
    return new Promise(() => {});
  }
  throw new ApiError(res.status, data);
}
