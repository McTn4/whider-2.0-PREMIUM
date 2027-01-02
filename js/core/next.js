// @ts-check
/**
 * WHIDER · La 1.0 definitiva, y cómo verla antes de encenderla para todo el mundo.
 *
 * Lo nuevo se construye en la misma app, apagado, para no dejar a medias la que ya se usa. W.Next.on() dice si se enseña:
 *  - desde la versión interna 2.3.20, siempre (el número público sigue siendo 1.0);
 *  - antes, solo en el navegador en el que se abra …/app?nuevo (queda puesto hasta abrir …/app?nuevo=0 o quitarlo en Ajustes).
 *    …/app?v=2 y …/app?v=1, las direcciones de antes, hacen lo mismo;
 *  - WHIDER_CONFIG.next lo enseña (true) o lo quita (false) en cualquier versión: es lo que usan las pruebas.
 *
 * Qué trae y por dónde va: docs/PLAN-1.0.md.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var KEY = 'whider.next.v1';
  /** La primera versión interna que lo trae encendido. Un parche de la 2.3: las apps instaladas lo anuncian como WHIDER 1.0 */
  var SINCE = [2, 3, 20];

  function config() { return /** @type {any} */ (window.WHIDER_CONFIG || {}).next; }
  function released() {
    var m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(/** @type {any} */ (W).VERSION || ''));
    if (!m) return false;
    for (var i = 0; i < SINCE.length; i++) if (+m[i + 1] !== SINCE[i]) return +m[i + 1] > SINCE[i];
    return true;
  }
  function saved() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function save(on) { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { /* sin almacenamiento */ } }

  // …/app?nuevo y …/app?nuevo=0. Se quita de la dirección: lo elegido queda en este navegador
  var ASK = /([?&])(?:nuevo(?:=([01]))?|v=([12]))(?=&|$)/;
  var asked = ASK.exec((window.location && location.search) || '');
  if (asked) {
    save(asked[2] !== '0' && asked[3] !== '1');
    try {
      var rest = location.search.replace(ASK, '$1').replace(/^\?&/, '?').replace(/[?&]$/, '').replace('&&', '&');
      history.replaceState(history.state, '', location.pathname + rest + location.hash);
    } catch (e) { /* sin historial */ }
  }
  var chosen = saved();

  var Next = {
    /** ¿Se enseña lo nuevo? */
    on: function () { var c = config(); return c === true || (c !== false && (released() || chosen)); },
    /** ¿Se está viendo antes de que esté para todo el mundo? */
    preview: function () { return Next.on() && !released(); },
    /** Volver a como estaba, en este navegador */
    leave: function () { save(false); location.reload(); }
  };
  W.Next = Next;
  // Para lo que cambia en los estilos
  if (Next.on() && document.documentElement) document.documentElement.setAttribute('data-next', '2');
})(window.Whider);
