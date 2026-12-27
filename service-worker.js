/* WASHINGTON CAR WASH — iPhone & Cross-Platform PWA Service Worker (v43.1) */
'use strict';

const CACHE_VERSION = 'wcw-ios-pwa-v43.1.0';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './apple-touch-icon.png'
];

// Never cache live cloud database, Apps Script, Drive, or authentication traffic
const NEVER_CACHE_HOSTS = [
  'script.google.com',
  'script.googleusercontent.com',
  'googleapis.com',
  'drive.google.com',
  'docs.google.com',
  'accounts.google.com',
  'lh3.googleusercontent.com'
];

const INLINE_OFFLINE_HTML = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#030914"><title>Offline — WASHINGTON CAR WASH</title><style>*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:max(20px,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom));background:linear-gradient(180deg,#030914,#061224,#040b16);color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,sans-serif}.card{max-width:380px;width:100%;background:rgba(15,23,42,.92);border:1px solid rgba(56,189,248,.35);border-radius:22px;padding:26px 22px;text-align:center}h1{margin:0 0 10px;font-size:20px}p{margin:0 0 20px;font-size:14px;line-height:1.5;color:#cbd5e1}button{width:100%;padding:13px;border:none;border-radius:14px;background:#10b981;color:#030914;font-size:15px;font-weight:800;cursor:pointer}</style></head><body><main class="card"><h1>WASHINGTON CAR WASH</h1><p>You are currently offline. Your saved local records remain safe on this device. Reconnect and tap Try Again to open the app and sync with Google Drive.</p><button type="button" onclick="location.reload()">Try Again</button></main><script>window.addEventListener("online",function(){location.reload();});</script></body></html>';

function shouldBypassCache(request) {
  if (request.method !== 'GET') return true;
  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return true;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  const host = url.hostname.toLowerCase();
  if (NEVER_CACHE_HOSTS.some((h) => host === h || host.endsWith('.' + h))) return true;
  if (url.pathname.includes('/exec') || url.searchParams.has('action')) return true;
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (shouldBypassCache(request)) return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;

  // Network-first for HTML navigations so latest app & dynamic content load when online,
  // with cached index.html -> inline offline fallback when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && isSameOrigin) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_VERSION);
          const cachedIndex = await cache.match('./index.html');
          if (cachedIndex) return cachedIndex;
          return new Response(INLINE_OFFLINE_HTML, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          });
        })
    );
    return;
  }

  // Cache-first with background refresh for same-origin static files (manifest, apple-touch-icon)
  if (isSameOrigin) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => null);
        return cached || (await networkPromise) || new Response('', { status: 504 });
      })
    );
  }
});