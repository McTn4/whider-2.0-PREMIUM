// El teclado del iPhone, imitado en Chromium con lo que se ha medido en uno de verdad (tests/mac/iphone.js). Las dos funciones
// van dentro de la página, con addInitScript, antes que la app.

/**
 * Cuándo sale: si el cursor entra en un campo durante el propio toque (o si ya estaba fuera), y se va en cuanto ningún campo
 * tiene el cursor. window.teclado dice si estaría en la pantalla
 */
const NORMA = () => {
  const campo = () => { const a = /** @type {any} */ (document.activeElement); return !!a && (a.isContentEditable || a.matches('textarea, input:not([type="checkbox"]):not([type="radio"])')); };
  let toque = false;
  window.teclado = false;
  window.guardados = 0;
  const luego = new MessageChannel();
  luego.port1.onmessage = () => { toque = false; if (!campo()) window.teclado = false; };
  const mira = () => luego.port2.postMessage(0);
  ['touchstart', 'touchend', 'mousedown', 'mouseup', 'click'].forEach((e) => window.addEventListener(e, (x) => { if (x.isTrusted) { toque = true; mira(); } }, true));
  window.addEventListener('focusin', () => { if (campo() && (toque || window.teclado)) window.teclado = true; });
  window.addEventListener('focusout', mira);
  new MutationObserver((c) => { mira(); c.forEach((m) => m.addedNodes.forEach((n) => { if (/** @type {any} */ (n).className === 'kb-hold') window.guardados++; })); }).observe(document, { childList: true, subtree: true });
};

/**
 * Qué le hace a la página: tapa la parte de abajo sin encogerla y, para que se vea lo que se escribe, la sube entera, también
 * lo que está fijo. innerHeight encoge lo que ha subido, documentElement.clientHeight no, y getBoundingClientRect cuenta desde
 * lo que se ve. Lo cuenta (visualViewport) un momento después. Hace falta NORMA; window.iPhone tiene lo que tapa y lo que sube.
 * Si el cursor cambia de campo mientras el teclado está saliendo, a veces el iPhone no la sube: con iPhone.quieta, nunca
 */
const TECLADO = (alto) => {
  const T = window.iPhone = { tapa: 0, sube: 0, quieta: false }, vv = /** @type {any} */ (window.visualViewport);
  const entera = () => document.documentElement.clientHeight;
  const pon = (o, n, get) => Object.defineProperty(o, n, { configurable: true, get });
  pon(window, 'innerHeight', () => entera() - T.sube);
  ['scrollY', 'pageYOffset'].forEach((n) => pon(window, n, () => T.sube));
  pon(vv, 'height', () => entera() - T.tapa);
  ['offsetTop', 'pageTop'].forEach((n) => pon(vv, n, () => T.sube));
  const avisa = (que) => setTimeout(() => vv.dispatchEvent(new Event(que)), 90);
  const sube = (n) => {
    n = Math.round(Math.max(0, Math.min(T.tapa, n)));
    if (n === T.sube) return;
    T.sube = n;
    document.documentElement.style.transform = n ? 'translateY(' + -n + 'px)' : '';
    avisa('scroll');
  };
  window.scrollTo = /** @type {any} */ ((x, y) => sube(typeof x === 'object' ? x.top : y));
  // Dónde se escribe, contando desde lo que se ve
  const linea = () => {
    const a = document.activeElement, s = getSelection();
    if (!a || a === document.body || a.matches('.kb-hold')) return null;
    const r = /** @type {any} */ (a).isContentEditable && s.rangeCount && s.getRangeAt(0).getClientRects()[0];
    return r || a.getBoundingClientRect();
  };
  // Al tocar un campo, la línea queda en medio de lo que se ve; al escribir, no pasa de los dos primeros tercios
  let centra = false, espera = 0;
  const coloca = () => {
    const tapa = window.teclado ? alto : 0, ve = entera() - tapa;
    if (tapa !== T.tapa) { T.tapa = tapa; avisa('resize'); if (!tapa) sube(0); }
    const l = tapa && !T.quieta && linea();
    if (!l) return;
    if (centra) sube(T.sube + (l.top + l.bottom - ve) / 2);
    else if (l.bottom > (ve * 2) / 3) sube(T.sube + l.bottom - (ve * 2) / 3);
    else if (l.top < 0) sube(T.sube + l.top - 20);
    centra = false;
  };
  const mira = () => { clearTimeout(espera); espera = setTimeout(coloca, 60); };
  window.addEventListener('focusin', () => { centra = true; mira(); });
  window.addEventListener('input', mira, true);
  document.addEventListener('selectionchange', mira);
  setInterval(() => { if (document.body && (window.teclado ? alto : 0) !== T.tapa) mira(); }, 100);
};

module.exports = { NORMA, TECLADO };
