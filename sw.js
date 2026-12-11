// Service worker: deixa o app abrir e funcionar sem internet (academia com sinal ruim).
// Estratégia: serve do cache na hora e atualiza em segundo plano (a versão nova vale na próxima abertura).
const CACHE = 'rt-v4';
const CORE = ['/', '/index.html', '/app.js', '/coach.js', '/shell.js', '/foods.js', '/loader.js', '/models.js', '/pose.js',
  '/pose_solution_packed_assets_loader.js', '/pose_solution_simd_wasm_bin.js', '/pose_solution_simd_wasm_bin.wasm',
  '/pose_solution_wasm_bin.js', '/pose_solution_wasm_bin.wasm', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/apple-touch-icon.png',
  '/fonts/inter-latin-wght-normal.woff2', '/fonts/inter-latin-ext-wght-normal.woff2', '/fonts/barlow-condensed-latin-600-normal.woff2', '/fonts/barlow-condensed-latin-700-normal.woff2', '/fonts/barlow-condensed-latin-ext-700-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())) });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const key = u.pathname === '/' ? '/index.html' : u.pathname;
    const hit = await c.match(key);
    const net = fetch(e.request).then(r => { if (r.ok) c.put(key, r.clone()); return r }).catch(() => hit);
    return hit || net;
  }));
});
