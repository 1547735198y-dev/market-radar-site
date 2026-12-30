/* A股复盘雷达 PWA Service Worker v33 — 分时/K线4级多源自动故障转移 + 防挂死超时锁 + 指标交叉回填 */
const CACHE_NAME = 'market-radar-pwa-v33';
const NETWORK_TIMEOUT_MS = 2500;
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/styles.css?v=33',
  './assets/live.js?v=33',
  './assets/features.js?v=33',
  './assets/vaults.js?v=33',
  './assets/ring2027.js?v=33',
  './assets/corpus_sy.js?v=33',
  './assets/chart_eye_pro.js?v=33',
  './assets/render.js?v=33',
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

  const timeoutPromise = new Promise(resolve => setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS));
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
