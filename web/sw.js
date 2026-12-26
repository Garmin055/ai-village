// For installing as an app. Page files are always fetched fresh first, and the stored copy is only used offline. Village data (/api, /f) is left alone
const C = 'village-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|f)\//.test(u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok && !u.pathname.startsWith('/av/')) { const c = r.clone(); e.waitUntil(caches.open(C).then(s => s.put(e.request, c))); } return r; }).catch(async x => (await caches.match(e.request)) || Promise.reject(x)));
});
