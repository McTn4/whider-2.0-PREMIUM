/**
 * WHIDER · Service Worker: funciona sin conexión y se actualiza solo.
 *  - La red primero, con respaldo en lo guardado: si no responde en 3 segundos (una wifi sin internet, un tren) o el
 *    servidor falla, se abre con lo último que se guardó y lo nuevo sigue llegando por detrás.
 *  - Los paquetes de la web publicada llevan su huella en el nombre (assets/app.<huella>.js) y no cambian nunca: se usan
 *    directamente los guardados.
 *  - Solo se guardan direcciones sin «?»: las que llevan datos (un texto compartido, un código de acceso) no se quedan
 *    aquí. Tampoco lo que el servidor marca como «no-store».
 *  - Lo pone y lo quita js/core/offline.js: en el iPhone y el iPad, solo está con la cuenta dentro.
 */
var CACHE_NAME = 'whider-v1.1-14';
var ASSETS = [
  './app',
  './entrar/',
  './i/',
  './privacidad/',
  './privacy/',
  './normas/',
  './terms/',
  './sitio/descargas.js',
  './sitio/volver.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/icon.svg',
  './fonts/funnel-display-latin-wght-normal.woff2',
  './fonts/funnel-sans-latin-wght-normal.woff2',
  './fonts/inter-latin-opsz-normal.woff2',
  './css/components.css',
  './css/cuaderno.css',
  './css/desktop.css',
  './css/layout.css',
  './css/screens.css',
  './css/social.css',
  './css/tokens.css',
  './css/trazo.css',
  './js/app.js',
  './js/config.js',
  './js/router.js',
  './js/core/audio.js',
  './js/core/auth.js',
  './js/core/backup.js',
  './js/core/chat.js',
  './js/core/claude.js',
  './js/core/community.js',
  './js/core/disk.js',
  './js/core/errors.js',
  './js/core/files.js',
  './js/core/i18n.js',
  './js/core/importer.js',
  './js/core/ical.js',
  './js/core/calendars.js',
  './js/core/invite.js',
  './js/core/live.js',
  './js/core/next.js',
  './js/core/notify.js',
  './js/core/offline.js',
  './js/core/pages.js',
  './js/core/pagesync.js',
  './js/core/parse.js',
  './js/core/routines.js',
  './js/core/schema.js',
  './js/core/store.js',
  './js/core/sync.js',
  './js/core/util.js',
  './js/core/vault.js',
  './js/core/version.js',
  './js/screens/auth.js',
  './js/screens/calendar.js',
  './js/screens/chats.js',
  './js/screens/people.js',
  './js/screens/friends.js',
  './js/screens/home.js',
  './js/screens/notes.js',
  './js/screens/onboarding.js',
  './js/screens/settings.js',
  './js/screens/tasks.js',
  './js/screens/routines.js',
  './js/ui/avatar.js',
  './js/ui/blocks-kinds.js',
  './js/ui/blocks-menus.js',
  './js/ui/blocks-clip.js',
  './js/ui/blocks.js',
  './js/ui/caret.js',
  './js/ui/controls.js',
  './js/ui/daycount.js',
  './js/ui/dbview.js',
  './js/ui/doing.js',
  './js/ui/editor.js',
  './js/ui/filters.js',
  './js/ui/help.js',
  './js/ui/calsubs.js',
  './js/ui/importwiz.js',
  './js/ui/install.js',
  './js/ui/keys.js',
  './js/ui/layout.js',
  './js/ui/mark.js',
  './js/ui/menu.js',
  './js/ui/palette.js',
  './js/ui/profile.js',
  './js/ui/account.js',
  './js/ui/quickadd.js',
  './js/ui/routines.js',
  './js/ui/select.js',
  './js/ui/sheet.js',
  './js/ui/tablecalc.js',
  './js/ui/timepicker.js',
  './js/ui/topbar.js',
  './js/ui/taskcard.js',
  './js/ui/toast.js',
  './js/ui/updates.js',
  './js/ui/whatsnew.js',
  './js/i18n/en.js',
  './js/vendor/firebase.js',
  './js/vendor/jsqr.js',
  './js/vendor/qrcode.js'
];

/** Cuánto se espera a la red cuando hay algo guardado que enseñar */
var WAIT = 3000;
/** Hasta cuándo se da la red por mala (si no ha contestado a tiempo, el resto de archivos ya no la esperan) */
var badUntil = 0;

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(ASSETS.map(function (url) {
        var add = cache.add(new Request(url, { cache: 'reload' }));
        // Sin un icono o la fuente, la app funciona. Si falla otra cosa, esta versión no se instala a medias: sigue la
        // anterior, entera, y se vuelve a intentar la próxima vez que se abra
        return /\.(js|css)$|\/app$/.test(url) ? add : add.catch(function () { /* opcional */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      var old = names.filter(function (n) { return n.indexOf('whider-') === 0 && n !== CACHE_NAME; });
      // Se conserva la de la versión anterior: una pestaña abierta con ella aún puede pedir alguno de sus paquetes
      old.pop();
      return Promise.all(old.map(function (n) { return caches.delete(n); }));
    }).then(function () { return self.clients.claim(); })
  );
});

/** Lo guardado: primero lo de esta versión; si no está, lo de la anterior */
function stored(req) {
  var opts = { ignoreSearch: true };
  return caches.open(CACHE_NAME).then(function (c) { return c.match(req, opts); }).then(function (hit) { return hit || caches.match(req, opts); });
}

/** Pide algo a la red y, si se puede, lo guarda para cuando no la haya */
function fromNetwork(req, url) {
  return fetch(req).then(function (res) {
    badUntil = 0;
    if (res.status === 200 && res.type === 'basic' && !url.search && !/no-store/.test(res.headers.get('Cache-Control') || '')) {
      var copy = res.clone();
      caches.open(CACHE_NAME).then(function (c) { return c.put(req, copy); }).catch(function () { /* sin sitio */ });
    }
    return res;
  });
}

/** Sin red y sin esa página guardada: la app. Si es de otra carpeta, en su dirección: en la otra no encontraría sus archivos */
function fallback(url) {
  return stored('./app').then(function (app) { return app && /\/.*\//.test(url.pathname) ? Response.redirect('./app') : app; });
}

function answer(req, url, net) {
  return new Promise(function (resolve) {
    // A tiempo, lo de la red. Si tarda y hay algo guardado, eso; si no lo hay, se sigue esperando a la red
    var late = setTimeout(function () {
      badUntil = Date.now() + 30000;
      stored(req).then(function (hit) { if (hit) resolve(hit); });
    }, Date.now() < badUntil ? 0 : WAIT);
    net.then(function (res) {
      clearTimeout(late);
      if (res.status < 500) { resolve(res); return; }
      stored(req).then(function (hit) { resolve(hit || res); });
    }, function () {
      clearTimeout(late);
      stored(req).then(function (hit) { return hit || (req.mode === 'navigate' ? fallback(url) : null); })
        .then(function (hit) { resolve(hit || Response.error()); });
    });
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // El acceso con Google, Microsoft o Apple (/__/auth/, /__/firebase/) va siempre directo a Firebase, y las funciones
  // del servidor (/api/), a él: sin caché
  if (/^\/(__|api)\//.test(url.pathname)) return;

  // Paquetes con huella: los guardados (también los de la versión anterior)
  if (/\/assets\/[^/]+\.[0-9a-f]{8,}\.(js|css)$/.test(url.pathname)) {
    event.respondWith(stored(req).then(function (hit) { return hit || fromNetwork(req, url); }));
    return;
  }
  var net = fromNetwork(req, url);
  // Aunque se responda con lo guardado, lo nuevo termina de llegar
  event.waitUntil(net.catch(function () { /* sin red */ }));
  event.respondWith(answer(req, url, net));
});

// Pulsar una notificación abre (o enfoca) la app en el centro de avisos
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var screen = (event.notification.data && event.notification.data.screen) || 'home';
  var target = new URL('./app#' + screen, self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].url.indexOf(self.registration.scope) === 0 && 'focus' in list[i]) {
          list[i].postMessage({ type: 'open-screen', screen: screen });
          return list[i].focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});
