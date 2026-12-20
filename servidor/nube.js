// @ts-check
/**
 * WHIDER · Conexión con Claude: la nube de WHIDER (Firebase), siempre con la sesión de la propia persona.
 *
 * El servidor no tiene una llave maestra de la base de datos: con la sesión que la persona abrió en /conectar/ (su
 * token de renovación de Firebase, que viaja cifrado dentro de los permisos de Claude) pide un token de identidad a
 * Google y con él lee y escribe SUS documentos por la API REST de Firestore: users/{uid}/state/app (las tareas) y
 * users/{uid}/conexiones/claude (las conexiones, servidor/conexion.js). Así se aplican las mismas reglas de seguridad
 * que a la app (firestore.rules): solo puede tocar los datos de esa cuenta.
 *
 * Errores (code): reconnect (la sesión ya no vale: hay que volver a conectar), permission (las reglas no lo dejan),
 * conflict (otro dispositivo guardó a la vez), size (más de 1 MB), quota, network, server.
 */
'use strict';
const { config } = require('./config.js');
const { resumen } = require('./claves.js');

const TIEMPO = 8000;
// Firestore admite hasta 1 MiB por documento; la app no pasa de 1 MB (js/core/sync.js) y aquí tampoco
const TAMANO_MAX = 1000 * 1000;

/**
 * @typedef {{ fetch?: typeof fetch, timeout?: number, env?: NodeJS.ProcessEnv,
 *   urls?: { securetoken?: string, firestore?: string } }} Deps
 * @typedef {{ idToken: string, uid: string, rt: string, exp: number, claims: Record<string, any> }} Sesion
 */

/**
 * @param {string} code
 * @param {string} [mensaje]
 */
function fallo(code, mensaje) {
  return Object.assign(new Error(mensaje || code), { code });
}

/**
 * Una petición con tiempo máximo; devuelve el estado y el JSON (si lo hay)
 * @param {Deps | undefined} deps
 * @param {string} url
 * @param {RequestInit} opts
 */
async function pedir(deps, url, opts) {
  const f = (deps && deps.fetch) || fetch;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), (deps && deps.timeout) || TIEMPO);
  try {
    const r = await f(url, Object.assign({}, opts, { signal: ac.signal }));
    const texto = await r.text();
    let json = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch (e) {
      json = null;
    }
    return { status: r.status, json };
  } catch (e) {
    throw fallo('network', 'Sin conexión con la nube de WHIDER');
  } finally {
    clearTimeout(t);
  }
}

/** @param {Deps | undefined} deps */
function urls(deps) {
  const c = config(deps && deps.env);
  const u = (deps && deps.urls) || {};
  return {
    securetoken:
      (u.securetoken || 'https://securetoken.googleapis.com/v1/token') + '?key=' + encodeURIComponent(c.apiKey),
    documentos:
      (u.firestore || 'https://firestore.googleapis.com/v1') +
      '/projects/' +
      c.projectId +
      '/databases/(default)/documents'
  };
}

/** Lo que dice el token de identidad (viene directamente de Google por HTTPS: no hace falta comprobar la firma) */
function datosToken(jwt) {
  try {
    return JSON.parse(Buffer.from(String(jwt).split('.')[1] || '', 'base64url').toString('utf8')) || {};
  } catch (e) {
    return {};
  }
}

/**
 * Las mismas condiciones que firestore.rules (signedIn): Google, Microsoft o Apple, o un correo verificado
 * @param {Record<string, any>} claims
 */
function permitido(claims) {
  const p = claims && claims.firebase && claims.firebase.sign_in_provider;
  return ['google.com', 'microsoft.com', 'apple.com'].indexOf(p) >= 0 || !!(claims && claims.email_verified === true);
}

/** @type {Map<string, Sesion>} */
const sesiones = new Map();

/**
 * Token de identidad de Firebase a partir del token de renovación (guardado unos minutos en esta instancia)
 * @param {unknown} rt
 * @param {Deps} [deps]
 * @param {{ nueva?: boolean }} [opts]
 * @returns {Promise<Sesion>}
 */
async function sesion(rt, deps, opts) {
  if (typeof rt !== 'string' || rt.length < 20 || rt.length > 4096) throw fallo('reconnect', 'Sesión no válida');
  const clave = resumen(rt);
  const ahora = Date.now();
  const guardada = sesiones.get(clave);
  if (guardada && !(opts && opts.nueva) && guardada.exp - 120000 > ahora) return guardada;
  const r = await pedir(deps, urls(deps).securetoken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: rt }).toString()
  });
  const j = r.json || {};
  if (r.status === 200 && typeof j.id_token === 'string') {
    /** @type {Sesion} */
    const s = {
      idToken: j.id_token,
      uid: String(j.user_id || ''),
      rt: typeof j.refresh_token === 'string' && j.refresh_token ? j.refresh_token : rt,
      exp: ahora + (Number(j.expires_in) || 3600) * 1000,
      claims: datosToken(j.id_token)
    };
    if (!s.uid) s.uid = String(s.claims.user_id || s.claims.sub || '');
    if (!s.uid) throw fallo('reconnect', 'Sesión sin cuenta');
    if (sesiones.size > 500) sesiones.clear();
    sesiones.set(clave, s);
    return s;
  }
  sesiones.delete(clave);
  const msg = String((j.error && (j.error.message || j.error)) || '');
  // 400: el token caducó, se revocó o la cuenta ya no existe → hay que volver a conectar. 403: la clave de la API no
  // deja usar este servicio (un fallo de configuración, no de la persona).
  if (r.status === 400 || r.status === 401) throw fallo('reconnect', msg || 'La sesión ha caducado');
  if (r.status === 429) throw fallo('quota', msg);
  throw fallo('server', msg || 'HTTP ' + r.status);
}

/* ---------- Valores de Firestore (REST) ⇄ JavaScript ---------- */

/** @returns {any} */
function aValor(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aValor) } };
  if (typeof v === 'object') return { mapValue: { fields: aCampos(v) } };
  return { nullValue: null };
}
/** @param {Record<string, any>} o */
function aCampos(o) {
  /** @type {Record<string, any>} */
  const out = {};
  Object.keys(o).forEach((k) => {
    if (o[k] !== undefined) out[k] = aValor(o[k]);
  });
  return out;
}
/** @returns {any} */
function deValor(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return !!v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(deValor);
  if ('mapValue' in v) return deCampos((v.mapValue && v.mapValue.fields) || {});
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('bytesValue' in v) return String(v.bytesValue);
  if ('referenceValue' in v) return String(v.referenceValue);
  if ('geoPointValue' in v) return v.geoPointValue;
  return null;
}
/** @param {Record<string, any>} campos */
function deCampos(campos) {
  /** @type {Record<string, any>} */
  const out = {};
  Object.keys(campos || {}).forEach((k) => {
    if (k !== '__proto__') out[k] = deValor(campos[k]);
  });
  return out;
}

/**
 * Ejecuta fn con una sesión de Firebase de esa cuenta; si la nube dice que el token ya no vale, se pide uno nuevo una vez
 * @template T
 * @param {{ uid: string, rt: string }} cuenta
 * @param {Deps | undefined} deps
 * @param {(s: Sesion) => Promise<T>} fn
 * @returns {Promise<T>}
 */
async function conSesion(cuenta, deps, fn) {
  let s = await sesion(cuenta.rt, deps);
  if (s.uid !== cuenta.uid) throw fallo('reconnect', 'La sesión es de otra cuenta');
  try {
    return await fn(s);
  } catch (e) {
    if (!e || e.code !== 'reconnect') throw e;
    s = await sesion(cuenta.rt, deps, { nueva: true });
    if (s.uid !== cuenta.uid) throw fallo('reconnect', 'La sesión es de otra cuenta');
    return fn(s);
  }
}

/* ---------- Documentos de la cuenta (users/{uid}/…) ---------- */

/**
 * @param {Sesion} s
 * @param {string} ruta  dentro de users/{uid}/, p. ej. 'state/app'
 * @param {Deps | undefined} deps
 */
function rutaDoc(s, ruta, deps) {
  return urls(deps).documentos + '/users/' + encodeURIComponent(s.uid) + '/' + ruta;
}
/** @param {Sesion} s @param {Deps | undefined} deps */
const rutaApp = (s, deps) => rutaDoc(s, 'state/app', deps);

/** @param {{ status: number, json: any }} r */
function falloFirestore(r) {
  const e = (r.json && r.json.error) || {};
  const estado = String(e.status || '');
  const msg = String(e.message || 'HTTP ' + r.status);
  if (r.status === 401 || estado === 'UNAUTHENTICATED') return fallo('reconnect', msg);
  if (r.status === 403 || estado === 'PERMISSION_DENIED') return fallo('permission', msg);
  if (estado === 'FAILED_PRECONDITION' || estado === 'ABORTED' || estado === 'ALREADY_EXISTS' || r.status === 409)
    return fallo('conflict', msg);
  if (r.status === 429 || estado === 'RESOURCE_EXHAUSTED') return fallo('quota', msg);
  if (estado === 'INVALID_ARGUMENT' && /size|bytes|too large|exceed/i.test(msg)) return fallo('size', msg);
  return fallo('server', msg);
}

/**
 * Lee un documento de la cuenta. null si no existe.
 * @param {Sesion} s
 * @param {string} ruta  dentro de users/{uid}/
 * @param {Deps} [deps]
 * @returns {Promise<{ datos: Record<string, any>, updateTime: string } | null>}
 */
async function leerDoc(s, ruta, deps) {
  const r = await pedir(deps, rutaDoc(s, ruta, deps), { headers: { Authorization: 'Bearer ' + s.idToken } });
  if (r.status === 200 && r.json)
    return { datos: deCampos(r.json.fields || {}), updateTime: String(r.json.updateTime || '') };
  if (r.status === 404) return null;
  throw falloFirestore(r);
}

/**
 * Cambia solo los campos indicados (campos: rutas como 'clientes.c1.uso'; los que estén en la lista y no en datos se
 * borran) y crea el documento si no existe. Con updateTime, solo si nadie lo ha cambiado desde que se leyó (si no,
 * error conflict). Devuelve el updateTime nuevo.
 * @param {Sesion} s
 * @param {string} ruta  dentro de users/{uid}/
 * @param {Record<string, any>} datos
 * @param {{ campos: string[], updateTime?: string }} opciones
 * @param {Deps} [deps]
 */
async function cambiarDoc(s, ruta, datos, opciones, deps) {
  const q = new URLSearchParams();
  opciones.campos.forEach((c) => q.append('updateMask.fieldPaths', c));
  if (opciones.updateTime) q.set('currentDocument.updateTime', opciones.updateTime);
  const r = await pedir(deps, rutaDoc(s, ruta, deps) + '?' + q.toString(), {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + s.idToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: aCampos(datos) })
  });
  if (r.status === 200) return String((r.json && r.json.updateTime) || '');
  throw falloFirestore(r);
}

/**
 * Lee users/{uid}/state/app. null si la cuenta todavía no ha guardado nada en la nube.
 * @param {Sesion} s
 * @param {Deps} [deps]
 */
const leerApp = (s, deps) => leerDoc(s, 'state/app', deps);

/**
 * Sustituye el documento entero (como tx.set en la app), solo si nadie lo ha cambiado desde que se leyó
 * @param {Sesion} s
 * @param {Record<string, any>} datos
 * @param {string} updateTime
 * @param {Deps} [deps]
 */
async function guardarApp(s, datos, updateTime, deps) {
  const limpio = JSON.parse(JSON.stringify(datos));
  if (Buffer.byteLength(JSON.stringify(limpio), 'utf8') > TAMANO_MAX) throw fallo('size', 'Más de 1 MB');
  const condicion = updateTime
    ? 'currentDocument.updateTime=' + encodeURIComponent(updateTime)
    : 'currentDocument.exists=false';
  const r = await pedir(deps, rutaApp(s, deps) + '?' + condicion, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + s.idToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: aCampos(limpio) })
  });
  if (r.status === 200) return String((r.json && r.json.updateTime) || '');
  throw falloFirestore(r);
}

module.exports = {
  sesion,
  conSesion,
  permitido,
  leerDoc,
  cambiarDoc,
  leerApp,
  guardarApp,
  aCampos,
  deCampos,
  datosToken,
  fallo,
  TAMANO_MAX,
  _sesiones: sesiones
};
