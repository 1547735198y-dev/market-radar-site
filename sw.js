/* A股复盘雷达 PWA Service Worker v2 — 2.5秒弱网超时兜底（防止地铁/电梯假连接卡白屏，后台静默更新缓存） */
const CACHE_NAME = 'market-radar-pwa-v2';
const NETWORK_TIMEOUT_MS = 2500;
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

async function networkWithTimeoutFallback(req) {
  const cache = await caches.open(CACHE_NAME);
  const netPromise = fetch(req).then(res => {
    if (res && res.ok) {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  });

  // 弱网假连接保护：2.5 秒内网络未响应则立刻先出本地缓存，同时放任网络请求在后台刷新缓存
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

  // 页面与每日 JSON/JS 数据走 2.5s 超时竞速 Network-First + 缓存秒开兜底
  event.respondWith(networkWithTimeoutFallback(req));
});
