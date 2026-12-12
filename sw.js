/* ============================================================
   샤론미용실 예약 — 서비스 워커
   · 화면 파일만 캐시합니다. 예약 데이터(API)는 캐시하지 않습니다.
   · 같은 파일에 OneSignal 웹 푸시 워커를 합쳐 씁니다.
     (사이트에 서비스 워커는 하나만 둘 수 있기 때문입니다)
   ============================================================ */
try {
  importScripts('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js');
} catch (e) {
  /* 광고 차단·오프라인 등으로 못 불러와도 앱 설치와 예약은 그대로 동작합니다. */
}

var CACHE_NAME = 'sharon-salon-v10';

var ASSETS = [
  './',
  './index.html',
  './manage.html',
  './poster.html',
  './styles.css',
  './poster.css',
  './config.js',
  './push.js',
  './demo.js',
  './app.js',
  './manage.js',
  './poster.js',
  './vendor/qrcode.min.js',
  './manifest.json',
  './manifest-manage.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-admin-192.png',
  './icons/icon-admin-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) {
        return Promise.all(ASSETS.map(function (url) {
          /* cache:'reload' — 브라우저 HTTP 캐시에 남은 예전 파일을 쓰지 않고
             서버에서 새로 받아 설치합니다. */
          return cache.add(new Request(url, { cache: 'reload' })).catch(function () { /* 한 파일이 없어도 설치는 계속 */ });
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE_NAME) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;

  if (req.method !== 'GET') return;

  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; /* 서버 API·외부 요청은 그대로 */

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match('./index.html');
        });
      })
    );
    return;
  }

  /* config.js 는 항상 네트워크를 먼저 확인합니다.
     설정을 바꿨는데 예전 파일이 계속 쓰여 알림 버튼이 안 켜지는 일을 막습니다.
     (오프라인이거나 요청이 실패할 때만 캐시를 씁니다) */
  /* 화면 코드(js·css·config.js)는 네트워크를 먼저 확인합니다.
     파일을 고쳤는데 브라우저가 예전 코드를 계속 쓰는 일(특히 알림 버튼·로그인 유지)을 막습니다.
     오프라인이거나 요청이 실패할 때만 캐시를 씁니다. */
  if (/(^|\/)config\.js$/.test(url.pathname) || /\.(js|css)$/.test(url.pathname)) {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) { return hit || Response.error(); });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (hit) {
      var fetching = fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || fetching;
    })
  );
});
