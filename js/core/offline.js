/**
 * WHIDER · Abrirse sin conexión: cuándo se pone el service worker (sw.js) y cuándo se quita.
 *
 * En todas partes, al abrir WHIDER. En el iPhone y el iPad, solo con la cuenta dentro. Allí vive en una de las páginas de WHIDER
 * que haya abiertas: en Safari puede ser la de otra pestaña, y desde el icono, la de entrar (entrar/). Cuando esa página queda
 * tapada o se cierra, el iPhone la duerme con él dentro, y nada de lo que piden las demás, tampoco a Firebase, llega a la red: se
 * ha elegido la cuenta de Google y no se entra (tests/mac/iphone, test0Vuelta y test0VueltaIcono). Para entrar hace falta internet
 * de todos modos: mientras se pide la cuenta, sin él.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, CFG = window.WHIDER_CONFIG || {}, TRIED = 'whider.sw.off', LATER = 3000, going = false;

  function can() {
    // En el APK la app ya se sirve desde el propio teléfono
    return !window.WhiderAndroid && 'serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol);
  }
  /** ¿Hay que esperar a que se entre con la cuenta? */
  function waits() { return U.ios() && W.Auth.configured() && CFG.requireAccount !== false; }
  function add() {
    navigator.serviceWorker.register('./sw.js').catch(function (err) { console.warn('Service Worker no registrado:', err); });
  }
  /** La página se ha cargado otra vez para quitarlo (una sola: si aun así siguiera, no se repite) */
  function tried(set) {
    try {
      var was = !!sessionStorage.getItem(TRIED);
      if (set) sessionStorage.setItem(TRIED, '1'); else sessionStorage.removeItem(TRIED);
      return was;
    } catch (e) { return true; }
  }

  W.Offline = {
    /** Al abrir WHIDER */
    start: function () {
      if (window.WhiderAndroid) return;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* opcional */ });
      if (can() && !waits()) add();
    },
    /** Con la cuenta dentro. Un momento después: lo primero es traer lo de la nube */
    on: function () {
      if (can() && waits()) setTimeout(function () { if (W.Auth.user) add(); }, LATER);
    },
    /**
     * Se pide la cuenta: fuera el que hubiera (el de la sesión que se ha cerrado, o el de una versión anterior). La página que ya
     * pasa por él sigue haciéndolo hasta que se carga otra vez. Solo con internet, que sin él no se abriría, y si nadie está entrando
     */
    off: function () {
      if (going || !can() || !waits() || W.Auth.redirecting()) return;
      going = true;
      var sw = navigator.serviceWorker, end = function () { going = false; };
      // (al cerrar la sesión, cuando ya no queda nada de ella en el dispositivo)
      Promise.all([sw.getRegistrations(), W.State.cleared]).then(function (r) {
        if (!r[0].length && !sw.controller) { tried(false); return null; }
        // Lo que no es un GET no pasa por el service worker: si contesta, hay internet
        return fetch('./sw.js', { method: 'HEAD', cache: 'no-store' }).then(function (res) {
          if (!res.ok) return null;
          return Promise.all(r[0].map(function (reg) { return reg.unregister(); })).then(function () {
            if (!sw.controller || !W.AuthScreen.isIdle() || tried(true)) return;
            W.Toast.keep();
            // Lo que se pulse mientras la página se va no abre nada: la ventana de Google se quedaría sin ella
            document.documentElement.style.pointerEvents = 'none';
            location.reload();
          });
        });
      }).then(end, end);
    }
  };
})(window.Whider);
