// @ts-check
/**
 * WHIDER · Lo que estrena la versión 2.0, y cómo verlo antes de que salga.
 *
 * La 1.0 está terminada: lo nuevo se hace para la 2.0. Está en la misma app, apagado, para que la 1.0 siga igual hasta que
 * salga. W.Next.on() dice si se enseña:
 *  - con la versión pública 2.0 (también sus versiones de prueba, «2.0 beta 1») o posterior, siempre;
 *  - antes, solo en el navegador en el que se abra …/app?v=2 (queda puesto hasta abrir …/app?v=1 o quitarlo en Ajustes);
 *  - WHIDER_CONFIG.next la enseña (true) o la quita (false) en cualquier versión: es lo que usan las pruebas.
 *
 * Qué trae, qué sustituye de la 1.0 y qué hay que hacer el día que salga: docs/VERSION-2.0.md.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var KEY = 'whider.next.v1';
  /** La primera versión que lo trae */
  var SINCE = 2;

  function config() { return /** @type {any} */ (window.WHIDER_CONFIG || {}).next; }
  function released() { return (parseInt(/** @type {any} */ (W).PUBLIC_VERSION, 10) || 0) >= SINCE; }
  function saved() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function save(on) { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { /* sin almacenamiento */ } }

  // …/app?v=2 y …/app?v=1. Se quita de la dirección: lo elegido queda en este navegador
  var asked = /[?&]v=([12])(?=&|$)/.exec((window.location && location.search) || '');
  if (asked) {
    save(asked[1] === '2');
    try {
      var rest = location.search.replace(/([?&])v=[12](?=&|$)/, '$1').replace(/^\?&/, '?').replace(/[?&]$/, '').replace('&&', '&');
      history.replaceState(history.state, '', location.pathname + rest + location.hash);
    } catch (e) { /* sin historial */ }
  }
  var chosen = saved();

  var Next = {
    /** ¿Se enseña lo nuevo? */
    on: function () { var c = config(); return c === true || (c !== false && (released() || chosen)); },
    /** ¿Se está viendo antes de que salga? */
    preview: function () { return Next.on() && !released(); },
    /** Volver a la versión de siempre en este navegador */
    leave: function () { save(false); location.reload(); }
  };
  W.Next = Next;
  // Para lo poco de los estilos que cambia según la versión
  if (Next.on() && document.documentElement) document.documentElement.setAttribute('data-next', '2');
})(window.Whider);
