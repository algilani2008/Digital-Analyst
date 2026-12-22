(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferred = e;
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'btn btn-primary pwa-install';
    btn.textContent = 'ثبّت تطبيق العالم الرقمي';
    btn.style.cssText = 'position:fixed;inset-inline:16px;bottom:16px;z-index:60;min-height:52px;border-radius:14px;box-shadow:0 12px 32px #0007';
    btn.addEventListener('click', function () {
      btn.remove();
      if (deferred) { deferred.prompt(); deferred = null; }
    });
    document.body.appendChild(btn);
  });
})();
