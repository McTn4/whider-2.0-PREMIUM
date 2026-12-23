// @ts-check
/**
 * WHIDER · Lo que se guarda llega al disco (apps de Android y de ordenador)
 *
 * La app guarda en localStorage, pero el navegador que llevan dentro estas apps lo escribe en el disco con retraso: a
 * los 5 segundos y, con varios cambios seguidos, hasta minutos después. Si la app se corta antes (en Android, al
 * deslizarla fuera de la pantalla o cuando el teléfono necesita memoria; en el ordenador, si se cierra a la fuerza), al
 * volver a abrir faltaría lo último que se escribió.
 *
 *  - Android: todo lo de WHIDER se copia además en el almacén propio de la app, que sí llega al disco enseguida
 *    (MainActivity, storeSetMany). Los cambios van numerados (whider.n). Al abrir, si el número de la app va por
 *    delante, localStorage se pone al día con ella antes de que nadie lo lea: por eso este archivo se carga el primero.
 *  - Ordenador: poco después de cada cambio se pide que se escriba ya (desktop/main.js, flushStorageData).
 *  - En el navegador no hace falta (él lo escribe al salir de la página) y la web publicada ni lo lleva
 *    (tools/web-build.js).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var A = window.WhiderAndroid, D = window.WhiderDesktop;
  // La página antigua de Android (file://) solo pasa sus datos a la nueva: js/app.js, migrateFromFileOrigin
  var phone = !!A && typeof A.storeGet === 'function' && typeof A.storeSetMany === 'function' && location.protocol !== 'file:';
  var computer = !!D && typeof D.flushStorage === 'function';
  if (!phone && !computer) return;

  // El número empieza tan alto para ocupar siempre lo mismo: con el almacén lleno, solo cabe otro igual de largo
  var N = 'whider.n', FIRST = 1e15, OURS = /^whider/, WAIT = 400;
  // Lo que ya copiaban en la app las versiones que no numeraban los cambios: ahí está más al día que en localStorage
  var COPIED = /^whider\.(v1|settings\.v[12]|(profile|lists|focus|meta|donelog|records|habits|notes|character|social|templates|rules|filters|sync|archive|pages)\.v1|page\..+)$/;
  var store = window.localStorage, set = Storage.prototype.setItem, del = Storage.prototype.removeItem;
  /** Lo que aún no está en la app: { clave: valor, o null si se borró } @type {Record<string, string | null>} */
  var queue = {};
  // n: el número del último cambio · saved: el último que ya está en el disco
  var timer = null, n = 0, saved = 0;

  /** Lo guardado en la app (null si no está) */
  function own(k) { var v = A.storeGet(k); return v == null ? null : String(v); }
  /**
   * Deja estas claves de localStorage como están en la app (lo que allí no está es que se borró). Primero se quita lo
   * viejo y entra antes lo más corto: si no cabe todo, lo que falte serán textos largos, y esos js/core/store.js los pide
   */
  function bring(keys) {
    keys.map(function (k) { return { k: k, v: own(k) }; }).filter(function (x) {
      if (x.v === store.getItem(x.k)) return false;
      del.call(store, x.k);
      return x.v !== null;
    }).sort(function (a, b) { return a.v.length - b.v.length; }).forEach(function (x) {
      try { set.call(store, x.k, x.v); } catch (e) { /* no cabe */ }
    });
  }
  function hereKeys() {
    var out = [];
    for (var i = 0; i < store.length; i++) { var k = store.key(i); if (k && k !== N && OURS.test(k)) out.push(k); }
    return out;
  }
  /** Lo que solo está en la app */
  function onlyOwn() {
    var keys = [];
    try { keys = JSON.parse(A.storeKeys()); } catch (e) { /* lo que falte se mira al pedirlo */ }
    return keys.filter(function (k) { return k !== N && OURS.test(k) && store.getItem(k) === null; });
  }

  /** Al abrir: de los dos almacenes, manda el que va por delante */
  function start() {
    var mark = String(store.getItem(N) || '').split('\n'), here = +mark[0] || 0, there = +(own(N) || 0) || 0;
    var first = !here && !there;
    n = Math.max(here, there, FIRST); saved = there;
    if (there && there === here) return;   // Lo normal: iguales
    if (there > here) {
      // La app se cortó antes de que localStorage llegara al disco
      bring(hereKeys().concat(onlyOwn()));
      set.call(store, N, String(there));
      return;
    }
    if (first) bring(hereKeys().filter(function (k) { return COPIED.test(k) && own(k) !== null; }).concat(onlyOwn()));
    // También si la página se cayó antes de copiar lo último en la app: se completa la copia
    hereKeys().forEach(function (k) { var v = store.getItem(k); if (v !== own(k)) queue[k] = v; });
    // Lo que solo está en la app es que aquí no cupo, salvo lo apuntado detrás del número: eso se borró
    mark.slice(1).forEach(function (k) { if (store.getItem(k) === null) queue[k] = null; });
    step();
    later();
  }

  /** Apunta el número y, detrás, lo borrado que la app aún no sabe */
  function note() {
    if (!phone) return;
    var gone = Object.keys(queue).filter(function (k) { return queue[k] === null; });
    try { set.call(store, N, [String(n)].concat(gone).join('\n')); } catch (e) { /* no cabe: al abrir mandará el de la app */ }
  }
  /** Sube el número. Va antes y después de cada cambio: si el disco se queda justo en medio, al abrir se nota */
  function step() { n++; note(); }
  function later() { if (!timer) timer = setTimeout(flush, WAIT); }
  /** Un cambio en localStorage (null: se borra), que va al disco enseguida junto con los demás que haya */
  function change(k, v) {
    if (v === null) queue[k] = null;
    step();
    if (v === null) del.call(store, k); else set.call(store, k, v);   // si no cabe, falla aquí, como siempre
    queue[k] = v;
    step();
    later();
  }
  function flush() {
    clearTimeout(timer); timer = null;
    if (n === saved) return;
    try {
      if (computer) D.flushStorage();
      else {
        queue[N] = String(n);
        if (A.storeSetMany(JSON.stringify(queue)) === false) return;
      }
      queue = {}; saved = n;
    } catch (e) { /* no se ha podido: sigue pendiente y sale con el próximo cambio */ }
  }

  if (phone) try { start(); } catch (e) { /* la app no contesta: se sigue con lo que hay en localStorage */ }

  // Todo lo que se guarda o se borra en localStorage, venga de donde venga
  function ours(st, k) { return st === store && k !== N && OURS.test(k); }
  Storage.prototype.setItem = function (k, v) {
    if (!ours(this, k)) set.apply(this, /** @type {any} */ (arguments));
    else if (this.getItem(k) !== String(v)) change(String(k), String(v));
  };
  Storage.prototype.removeItem = function (k) {
    if (!ours(this, k)) del.apply(this, /** @type {any} */ (arguments));
    // Puede estar solo en la app, si aquí no cupo
    else if (this.getItem(k) !== null || (phone && own(k) !== null)) change(String(k), null);
  };
  // Al salir de la app (o dejarla detrás), lo pendiente se guarda ya
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });
  window.addEventListener('pagehide', flush);

  W.Disk = {
    /** Lo que solo está en la app, porque en localStorage no cupo (y, si ya cabe, se trae) */
    read: function (k) { if (k in queue) return queue[k]; bring([k]); return own(k); },
    /** Guarda algo solo en la app, porque en localStorage no cabe: lo de aquí se quita, que ya es viejo */
    keep: function (k, v) { n++; queue[k] = v; flush(); del.call(store, k); note(); },
    flush: flush
  };
})(window.Whider);
