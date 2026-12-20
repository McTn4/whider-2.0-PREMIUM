// @ts-check
/**
 * WHIDER · Conexión con Claude: la lógica de la propia app, en el servidor.
 *
 * Para que lo que haga Claude sea exactamente lo que haría la app (repeticiones, tareas de cada día, borrados que no
 * resucitan, historial de completadas, fusión con lo que cambien tus otros dispositivos…), aquí no se reescribe
 * nada: se cargan los mismos archivos de js/core/ que usa la app, cada vez en un contexto aislado de Node (vm) con lo
 * mínimo de una ventana, y el servidor trabaja como un dispositivo más:
 *
 *   1. lee tu copia de la nube (users/{uid}/state/app);
 *   2. la abre en la app (applySnapshot) y pone al día las tareas de cada día (rollRoutines), como al abrir la app;
 *   3. hace el cambio con las mismas funciones que la interfaz (addTask, updateTask, setDone, removeTask…);
 *   4. lo fusiona con la copia de la nube (Sync.merge, igual que al subir desde la app) y lo guarda solo si nadie lo
 *      ha cambiado entretanto; si otro dispositivo se adelantó, vuelve a empezar con lo nuevo.
 *
 * Tus dispositivos reciben el cambio al momento (escuchan ese documento) y lo fusionan como cualquier otro.
 *
 * Las fechas («hoy», «mañana», vencidas…) dependen de tu zona horaria, que se guarda al conectar. Node tiene una sola
 * zona para todo el proceso (process.env.TZ), así que cada uso de la app va entero, sin esperas, justo después de
 * fijarla (enZona).
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nube = require('./nube.js');
const { RAIZ } = require('./config.js');

const NUCLEO = ['js/core/util.js', 'js/core/schema.js', 'js/core/store.js', 'js/core/parse.js', 'js/core/sync.js'];
const IDIOMAS = 'js/core/i18n.js';
const CATALOGO = { en: 'js/i18n/en.js' };
const ZONA_POR_DEFECTO = 'Europe/Madrid';
const INTENTOS = 4;

/** @type {Record<string, vm.Script> | null} */
let compilados = null;
function scripts() {
  if (compilados) return compilados;
  /** @type {Record<string, vm.Script>} */
  const out = {};
  [IDIOMAS, CATALOGO.en].concat(NUCLEO).forEach((f) => {
    out[f] = new vm.Script(fs.readFileSync(path.join(RAIZ, f), 'utf8'), { filename: f });
  });
  compilados = out;
  return out;
}

/** ¿Es una zona horaria que conoce Node? */
function zonaValida(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch (e) {
    return false;
  }
}
/** @param {unknown} tz */
const zona = (tz) => (zonaValida(tz) ? String(tz) : ZONA_POR_DEFECTO);

/**
 * Ejecuta fn (síncrona) con la zona horaria de la persona
 * @template T
 * @param {unknown} tz
 * @param {() => T} fn
 * @returns {T}
 */
function enZona(tz, fn) {
  process.env.TZ = zona(tz);
  return fn();
}

function almacen(inicial) {
  const m = new Map(Object.entries(inicial || {}));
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

/** Una ventana mínima: lo que js/core/ necesita para cargarse fuera del navegador */
function ventana(lang, opciones) {
  const nodo = () => ({
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {},
    appendChild() {},
    addEventListener() {}
  });
  const nada = () => 0;
  /** @type {any} */
  const win = {
    console,
    // Sin temporizadores: aquí no hay nada que esperar (y nada debe ejecutarse después, con otra zona horaria)
    setTimeout: nada,
    clearTimeout: nada,
    setInterval: nada,
    clearInterval: nada,
    localStorage: almacen({ 'whider.lang': lang }),
    sessionStorage: almacen(),
    navigator: {
      userAgent: 'WHIDER-Claude',
      platform: '',
      language: lang === 'en' ? 'en-US' : 'es-ES',
      maxTouchPoints: 0,
      onLine: true
    },
    location: {
      href: 'https://whider.app/app',
      origin: 'https://whider.app',
      protocol: 'https:',
      host: 'whider.app',
      hash: '',
      search: '',
      pathname: '/app'
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    document: {
      documentElement: nodo(),
      body: nodo(),
      head: nodo(),
      createElement: nodo,
      createElementNS: nodo,
      createTextNode: nodo,
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener() {},
      visibilityState: 'visible',
      hidden: false,
      readyState: 'complete'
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
    crypto: globalThis.crypto,
    Date: (opciones && opciones.Date) || Date
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;
  return win;
}

/**
 * La app recién cargada, con la copia de la nube abierta y las tareas de cada día al día (como al abrirla).
 * Llamar dentro de enZona.
 * @param {string} lang  'es' o 'en'
 * @param {Record<string, any> | null} datos  la copia de la nube (no se modifica)
 * @param {{ Date?: DateConstructor }} [opciones]
 */
function abrirApp(lang, datos, opciones) {
  const idioma = lang === 'en' ? 'en' : 'es';
  const win = ventana(idioma, opciones);
  const ctx = vm.createContext(win);
  const s = scripts();
  s[IDIOMAS].runInContext(ctx);
  if (CATALOGO[idioma]) s[CATALOGO[idioma]].runInContext(ctx);
  NUCLEO.forEach((f) => s[f].runInContext(ctx));
  const W = win.Whider;
  // El reloj de la app (en las pruebas, uno fijo): «ahora» tiene que ser el mismo instante que su «hoy»
  W.Reloj = win.Date;
  // Una copia: la app guarda referencias a partes del estado (historial, enfoque) y la fusión necesita el original
  if (datos) W.State.applySnapshot(JSON.parse(JSON.stringify(datos)), 'sync');
  W.State.rollRoutines();
  return W;
}

/** Tareas por id, como texto (para saber cuáles ha cambiado una operación) */
function porId(tareas) {
  /** @type {Record<string, any>} */
  const out = {};
  (tareas || []).forEach((t) => {
    if (t && t.id) out[t.id] = t;
  });
  return out;
}

/**
 * Lo que cambia aquí tiene que ganar a la copia que se acaba de leer aunque otro dispositivo tenga el reloj
 * adelantado: las horas de la edición (updatedAt, la de cada campo y la del borrado) quedan siempre por delante.
 */
function adelantar(W, antes, remoto) {
  const S = W.State;
  const rem = porId(remoto && remoto.tasks);
  S.tasks.forEach((t) => {
    const r = rem[t.id];
    const previa = antes[t.id];
    if (!r || (previa && previa.json === JSON.stringify(t))) return;
    const ru = r.updatedAt || r.createdAt || 0;
    if ((t.updatedAt || 0) <= ru) t.updatedAt = ru + 1;
    const ftAntes = (previa && previa.ft) || {};
    if (t.ft && r.ft)
      Object.keys(t.ft).forEach((k) => {
        if (t.ft[k] !== ftAntes[k] && t.ft[k] <= (r.ft[k] || 0)) t.ft[k] = r.ft[k] + 1;
      });
  });
  const borrados = S.syncMeta.deleted || {};
  Object.keys(rem).forEach((id) => {
    if (S.find(id) || !borrados[id]) return;
    const r = rem[id];
    const ru = r.updatedAt || r.createdAt || 0;
    if (borrados[id] <= ru) borrados[id] = ru + 1;
  });
}

/**
 * Aplica una operación y prepara el documento que se guardaría (sin los apuntes, que van en su propio documento)
 * @param {string} lang
 * @param {Record<string, any> | null} remoto
 * @param {(W: any) => any} fn
 * @param {{ Date?: DateConstructor }} [opciones]
 */
function aplicar(lang, remoto, fn, opciones) {
  const W = abrirApp(lang, remoto, opciones);
  const antes = {};
  W.State.tasks.forEach((t) => {
    antes[t.id] = { json: JSON.stringify(t), ft: Object.assign({}, t.ft || {}) };
  });
  const resultado = fn(W);
  adelantar(W, antes, remoto);
  const fusion = W.Sync.merge(W.State.snapshot(), remoto);
  const salida = JSON.parse(JSON.stringify(fusion));
  delete salida.notes;
  /** @type {Record<string, any> | null} */
  let previo = null;
  if (remoto) {
    previo = Object.assign({}, remoto);
    delete previo.notes;
    // Lo que una versión más nueva de la app guarde y esta no conozca, se conserva tal cual
    Object.keys(remoto).forEach((k) => {
      if (k !== 'notes' && !(k in salida)) salida[k] = remoto[k];
    });
  }
  const cambia = !previo || W.Sync.fingerprint(salida) !== W.Sync.fingerprint(previo);
  if (cambia) {
    salida.updatedAt = Math.max(Date.now(), ((remoto && remoto.updatedAt) || 0) + 1);
    salida.device = 'claude';
  }
  return { resultado, salida, cambia };
}

/**
 * @typedef {{ uid: string, rt: string, tz?: string, lang?: string }} Cuenta
 * @typedef {import('./nube.js').Deps & { Date?: DateConstructor }} Deps
 */

/**
 * Ejecuta fn con una sesión de Firebase; si la nube dice que el token ya no vale, se pide uno nuevo una vez
 * @template T
 * @param {Cuenta} cuenta
 * @param {Deps | undefined} deps
 * @param {(s: import('./nube.js').Sesion) => Promise<T>} fn
 * @returns {Promise<T>}
 */
async function conSesion(cuenta, deps, fn) {
  let s = await nube.sesion(cuenta.rt, deps);
  if (s.uid !== cuenta.uid) throw nube.fallo('reconnect', 'La sesión es de otra cuenta');
  try {
    return await fn(s);
  } catch (e) {
    if (!e || e.code !== 'reconnect') throw e;
    s = await nube.sesion(cuenta.rt, deps, { nueva: true });
    if (s.uid !== cuenta.uid) throw nube.fallo('reconnect', 'La sesión es de otra cuenta');
    return fn(s);
  }
}

/**
 * Consulta (no guarda nada). fn recibe la app abierta y { vacia, claims }.
 * @template T
 * @param {Cuenta} cuenta
 * @param {(W: any, info: { vacia: boolean, claims: Record<string, any> }) => T} fn
 * @param {Deps} [deps]
 * @returns {Promise<T>}
 */
function leer(cuenta, fn, deps) {
  return conSesion(cuenta, deps, async (s) => {
    const doc = await nube.leerApp(s, deps);
    return enZona(cuenta.tz, () => {
      const W = abrirApp(cuenta.lang === 'en' ? 'en' : 'es', doc ? doc.datos : null, deps);
      return fn(W, { vacia: !doc, claims: s.claims });
    });
  });
}

/**
 * Cambio: se aplica sobre la última copia de la nube y se guarda si nadie la cambió entretanto (si no, se repite).
 * Si la cuenta no tiene copia en la nube no se crea ninguna (error con code 'nodata'): seguramente se conectó con
 * otra cuenta que la de la app.
 * @template T
 * @param {Cuenta} cuenta
 * @param {(W: any) => T} fn
 * @param {Deps} [deps]
 * @returns {Promise<T>}
 */
function escribir(cuenta, fn, deps) {
  return conSesion(cuenta, deps, async (s) => {
    for (let intento = 0; intento < INTENTOS; intento++) {
      const doc = await nube.leerApp(s, deps);
      if (!doc) throw Object.assign(new Error('Sin datos en la nube'), { code: 'nodata', email: s.claims.email || '' });
      const r = enZona(cuenta.tz, () => aplicar(cuenta.lang === 'en' ? 'en' : 'es', doc.datos, fn, deps));
      if (!r.cambia) return r.resultado;
      try {
        await nube.guardarApp(s, r.salida, doc.updateTime, deps);
        return r.resultado;
      } catch (e) {
        if (!e || e.code !== 'conflict' || intento === INTENTOS - 1) throw e;
      }
    }
    throw nube.fallo('conflict', 'Otro dispositivo estaba guardando a la vez');
  });
}

module.exports = { leer, escribir, abrirApp, aplicar, enZona, zona, zonaValida };
