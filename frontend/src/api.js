import axios from 'axios';
export const api = axios.create({ baseURL: '/api' });
api.interceptors.request.use(c => { const t = localStorage.getItem('at'); if (t) c.headers.Authorization = 'Bearer ' + t; return c; });
let refreshing = null;
api.interceptors.response.use(r => r, async e => {
  const o = e.config;
  if (e.response?.status === 401 && !o._r && localStorage.getItem('rt') && !o.url.includes('/auth/')) {
    o._r = 1;
    refreshing ??= axios.post('/api/auth/refresh', { refresh_token: localStorage.getItem('rt') })
      .then(r => { localStorage.setItem('at', r.data.access_token); localStorage.setItem('rt', r.data.refresh_token); })
      .catch(() => { localStorage.clear(); location.href = '/login'; }).finally(() => { refreshing = null; });
    await refreshing; return api(o);
  }
  return Promise.reject(e);
});
export const err = e => e.response?.data?.error || 'เกิดข้อผิดพลาด กรุณาลองใหม่';
export async function download(url, params, filename) {
  const r = await api.get(url, { params, responseType: 'blob' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(r.data); a.download = filename; a.click(); URL.revokeObjectURL(a.href);
}
