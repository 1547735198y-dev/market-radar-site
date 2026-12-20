/* A股复盘雷达 PWA Service Worker — Network-First 确保每日数据实时更新，断网兜底缓存 */
const CACHE_NAME = 'market-radar-pwa-v1';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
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

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 跨域实时行情（东财等）直接走网络，不拦截
  if (url.origin !== self.location.origin) return;

  // 图标走 Cache-First
  if (url.pathname.includes('/icons/')) {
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

  // 页面与每日 JSON/JS 数据严格 Network-First（每次打开优先获取云端最新数据，断网再用缓存）
  event.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) {
        const cp = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(req, cp)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req))
  );
});
