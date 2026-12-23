// @ts-check
// Carga los scripts clásicos de la app (los que cuelgan de window.Whider) en un contexto aislado de
// Node, con lo mínimo del navegador: así se prueba la lógica sin abrir Chromium.
//   const W = cargar(['js/core/util.js', 'js/core/parse.js'], { ahora: '2026-11-16T09:40:00' });
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..', '..');
// Zona horaria con cambio de hora (si no se elige otra) para que las pruebas de fechas lo cubran
if (!process.env.TZ) process.env.TZ = 'Europe/Madrid';

function almacen() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      m.set(k, String(v));
    },
    removeItem: (k) => {
      m.delete(k);
    },
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] || null,
    get length() {
      return m.size;
    }
  };
}

/** El almacén como lo da el navegador: con su clase Storage, propia de cada carga (js/core/disk.js cambia sus funciones) */
function navegador(base) {
  class Storage {
    getItem(k) {
      return base.getItem(k);
    }
    setItem(k, v) {
      base.setItem(k, v);
    }
    removeItem(k) {
      base.removeItem(k);
    }
    key(i) {
      return base.key(i);
    }
    get length() {
      return base.length;
    }
  }
  return { Storage, localStorage: new Storage() };
}

/** Date con el «ahora» fijo (el resto de constructores se comporta igual) */
function relojFijo(iso) {
  const fijo = new Date(iso).getTime();
  class FDate extends Date {
    constructor(...a) {
      if (a.length) super(.../** @type {[any]} */ (a));
      else super(fijo);
    }
    static now() {
      return fijo;
    }
  }
  return FDate;
}

/** Un <template> para textos sin etiquetas (lo justo para el Cuaderno: aquí no hay navegador que interprete HTML) */
function plantilla() {
  let texto = '';
  return {
    set innerHTML(v) {
      if (/</.test(v)) throw new Error('Este <template> de prueba no entiende etiquetas: ' + v);
      texto = String(v)
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
    },
    get content() {
      return {
        textContent: texto,
        childNodes: texto ? [{ nodeType: 3, nodeValue: texto, textContent: texto, childNodes: [] }] : [],
        querySelectorAll: () => []
      };
    }
  };
}

function cargar(archivos, opts = {}) {
  const ua =
    opts.ua || 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
  const nodo = () => ({
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {},
    appendChild() {},
    addEventListener() {}
  });
  // opts.localStorage: el mismo almacén para dos cargas (como dos pestañas del navegador)
  const { Storage, localStorage } = navegador(opts.localStorage || almacen());
  const win = {
    console,
    // Los temporizadores no deben retener el proceso de pruebas
    setTimeout: (f, ms, ...x) => {
      const t = setTimeout(f, ms, ...x);
      t.unref();
      return t;
    },
    setInterval: (f, ms, ...x) => {
      const t = setInterval(f, ms, ...x);
      t.unref();
      return t;
    },
    clearTimeout,
    clearInterval,
    Storage,
    localStorage,
    sessionStorage: almacen(),
    navigator: {
      userAgent: ua,
      platform: opts.platform || '',
      language: 'es-ES',
      maxTouchPoints: opts.touch || 0,
      onLine: true
    },
    location: {
      href: 'http://127.0.0.1/app',
      origin: 'http://127.0.0.1',
      protocol: 'http:',
      hash: '',
      search: '',
      pathname: '/app',
      reload() {}
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
    document: {
      documentElement: nodo(),
      body: nodo(),
      head: nodo(),
      createElement: (/** @type {string} */ e) => (e === 'template' ? plantilla() : nodo()),
      createElementNS: nodo,
      createTextNode: nodo,
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener() {},
      visibilityState: 'visible',
      hidden: false
    },
    Intl,
    JSON,
    Math,
    Promise,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    structuredClone,
    Uint8Array,
    crypto: opts.sinCrypto ? undefined : globalThis.crypto,
    Date: opts.ahora ? relojFijo(opts.ahora) : Date
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;
  // Lo que pone la app de Android o la de ordenador (WhiderAndroid, WhiderDesktop)
  Object.assign(win, opts.ventana || {});
  // Datos guardados antes de cargar (p. ej. { 'whider.lang': 'en' } para probar otro idioma)
  for (const [k, v] of Object.entries(opts.almacen || {})) win.localStorage.setItem(k, v);
  const ctx = vm.createContext(win);
  for (const f of archivos) {
    const codigo = fs.readFileSync(path.join(RAIZ, f), 'utf8');
    vm.runInContext(codigo, ctx, { filename: f });
  }
  // La ventana simulada queda a mano (localStorage, temporizadores…) sin estorbar al recorrer Whider
  if (win.Whider) Object.defineProperty(win.Whider, '__win', { value: win });
  return win.Whider || win;
}

module.exports = { cargar, almacen, RAIZ };
