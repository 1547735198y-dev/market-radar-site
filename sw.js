/* A股复盘雷达 PWA Service Worker v38 — 同步 2027 交易宪法 v4.0 双层纯进攻仪表盘 */
const CACHE_NAME = 'market-radar-pwa-v38';
const NETWORK_TIMEOUT_MS = 2500;
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/styles.css?v=38',
  './assets/live.js?v=38',
  './assets/features.js?v=38',
  './assets/vaults.js?v=38',
  './assets/ring2027.js?v=38',
  './assets/corpus_sy.js?v=38',
  './assets/chart_eye_pro.js?v=38',
  './assets/gjd_tracker.js?v=38',
  './assets/render.js?v=38',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

async function networkWithTimeoutFallback(req) {
  const cache = await caches.open(CACHE_NAME);
  const netPromise = fetch(req, { cache: 'no-cache' }).then(res => {
    if (res && res.ok) {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  });

  const timeoutMs = req.url.includes('/vault_') ? 15000 : NETWORK_TIMEOUT_MS;
  const timeoutPromise = new Promise(resolve => setTimeout(() => resolve(null), timeoutMs));
  try {
    const winner = await Promise.race([netPromise.catch(() => null), timeoutPromise]);
    if (winner && winner.ok) return winner;
    const cached = await cache.match(req, { ignoreSearch: req.url.includes('/data/') });
    if (cached) return cached;
    return await netPromise;
  } catch (_) {
    const cached = await cache.match(req, { ignoreSearch: req.url.includes('/data/') });
    if (cached) return cached;
    throw new Error('Network unavailable and no cached snapshot');
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/monitor') || url.pathname.startsWith('/api/') || url.pathname.startsWith('/radar') || url.pathname.startsWith('/hooks')) return;

  if (url.pathname.includes('/icons/') || url.pathname.includes('/assets/chart_eye/')) {
    event.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res && res.ok) {
          const cp = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, cp)).catch(() => {});
        }
        return res;
      }))
    );
    return;
  }

  event.respondWith(networkWithTimeoutFallback(req));
});
