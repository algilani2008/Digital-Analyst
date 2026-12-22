/* العالم الرقمي: Service Worker
   يُخزَّن فقط: أصول ثابتة من نفس الأصل (صفحات/تنسيق/سكربت/صور/خطوط محلية/مانيفست)
   لتعمل الصفحات الأساسية دون اتصال. كل ما عداه شبكة فقط ولا يدخل الكاش أبدًا:
   غير GET، و/api/، ومسارات auth والدخول والبوابة والإدارة، والطلبات عبر الأصول،
   والطلبات المرسلة باعتماد (Authorization)، وردود no-store/private. */
var CACHE = 'digital-world-v3';
var CORE = ['./', './index.html', './operations.html', './app.html', './assets/saas.css', './assets/saas.js', './assets/workflow.css', './assets/workflow.js', './pricing.html', './about.html', './support.html', './tools.html', './services.html', './manifest.webmanifest', './assets/brand/icon.svg', './assets/brand/mark.svg', './office.html', './assets/people.css', './assets/office.css', './assets/office-company.js'];
var STATIC_EXT = /\.(?:html?|css|js|svg|png|jpe?g|webp|gif|ico|avif|woff2?|ttf|otf|webmanifest)$/i;
var SENSITIVE = /(?:^|\/)(?:api|auth)(?:\/|$)|(?:^|\/)(?:login|portal|admin)(?:\/|\.|$)/i;

function cacheable(req, res) {
  if (!res || !res.ok || res.status !== 200) return false;
  if (res.type !== 'basic' && res.type !== 'default') return false;
  var cc = (res.headers.get('Cache-Control') || '').toLowerCase();
  if (cc.indexOf('no-store') >= 0 || cc.indexOf('private') >= 0) return false;
  if (res.headers.has('Set-Cookie')) return false;
  if ((res.headers.get('Vary') || '').trim() === '*') return false;
  return true;
}
function isStatic(url, req) {
  if (url.pathname.slice(-1) === '/') return true;
  if (STATIC_EXT.test(url.pathname)) return true;
  return ['document', 'style', 'script', 'image', 'font', 'manifest'].indexOf(req.destination) >= 0;
}

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    /* كل أصل لوحده: فشل واحد ما يمنع تثبيت الباقي، ولا يُخزَّن رد no-store/private */
    return Promise.all(CORE.map(function (u) {
      return fetch(u, { credentials: 'same-origin' }).then(function (res) {
        return cacheable(new Request(u), res) ? c.put(u, res) : undefined;
      }).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return; /* POST وغيره: شبكة فقط */
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return; /* عبر الأصول: شبكة فقط */
  if (SENSITIVE.test(url.pathname)) return; /* /api/ وauth والدخول والبوابة والإدارة: شبكة فقط */
  if (req.headers.has('Authorization')) return;
  if (!isStatic(url, req)) return; /* بيانات/وسائط/غير ثابت: شبكة فقط */
  e.respondWith(fetch(req).then(function (res) {
    if (cacheable(req, res)) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { return c.put(req, copy); }).catch(function () {});
    }
    return res;
  }).catch(function () {
    return caches.match(req).then(function (hit) {
      if (hit) return hit;
      return caches.match(req, { ignoreSearch: true }).then(function (hit2) {
        if (hit2) return hit2;
        if (req.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      });
    });
  }));
});
