// FortuneByte service worker（PWA，藍圖 C）
// - 網頁（導覽請求）：網路優先，離線時用快取，再沒有就顯示離線頁 → 內容更新會立即生效
// - /_astro/ 下帶雜湊的檔案與圖示：快取優先（檔名變了就是新檔，不會拿到舊版）
// - 不攔截其他網域（Firebase、Google、AdSense）與非 GET 請求
const VERSION = 'fb-v1';
const PRECACHE = ['/', '/offline.html', '/daily.html', '/fortune.html', '/gua/index.html', '/favicon.svg', '/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function cachePut(request, response) {
  if (response && response.ok) {
    const copy = response.clone();
    caches.open(VERSION).then((cache) => cache.put(request, copy));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => cachePut(req, res))
        .catch(() => caches.match(req).then((hit) => hit || caches.match('/offline.html'))),
    );
    return;
  }

  if (url.pathname.startsWith('/_astro/') || /\.(png|svg|ico|webp)$/.test(url.pathname)) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => cachePut(req, res))));
  }
});
