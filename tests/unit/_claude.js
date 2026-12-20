// @ts-check
// Utilidades de las pruebas de la conexión con Claude (claude-*.test.js): peticiones HTTP como las de Vercel, un reloj
// fijo y una nube de mentira (Google securetoken + Firestore) que se porta como la de verdad: mismas direcciones,
// mismas reglas (cada cuenta solo su documento; correo y contraseña, solo verificado) y la misma condición al guardar
// (currentDocument.updateTime). No sale nada a la red.
'use strict';
const nube = require('../../servidor/nube.js');

const CLAVE = 'clave-de-prueba-que-no-vale-en-produccion';
const ENV = Object.freeze({ WHIDER_MCP_CLAVE: CLAVE });

/**
 * Llama a un manejador (api/*.js) como lo haría Vercel
 * @param {(req: any, res: any) => any} handler
 * @param {{ method?: string, url?: string, headers?: Record<string, string>, body?: any }} [opts]
 * @returns {Promise<{ status: number, headers: Record<string, string>, text: string, json: any }>}
 */
function llamar(handler, opts) {
  const o = opts || {};
  /** @type {Record<string, string>} */
  const headers = {};
  Object.keys(o.headers || {}).forEach((k) => (headers[k.toLowerCase()] = /** @type {any} */ (o.headers)[k]));
  const req = { method: o.method || 'GET', url: o.url || '/', headers, body: o.body };
  return new Promise((resolve, reject) => {
    /** @type {Record<string, string>} */
    const cabeceras = {};
    const res = {
      statusCode: 200,
      /** @param {string} k @param {string} v */
      setHeader(k, v) {
        cabeceras[k.toLowerCase()] = v;
      },
      /** @param {any} [b] */
      end(b) {
        const text = b === undefined ? '' : String(b);
        let json;
        try {
          json = text ? JSON.parse(text) : undefined;
        } catch (e) {
          json = undefined;
        }
        resolve({ status: res.statusCode, headers: cabeceras, text, json });
      }
    };
    Promise.resolve()
      .then(() => handler(req, res))
      .catch(reject);
  });
}

/**
 * Un Date que siempre está en el mismo instante (las fechas relativas de las pruebas no dependen del día en que se
 * ejecutan). Las demás formas de crear fechas funcionan como siempre.
 * @param {string} iso
 * @returns {DateConstructor}
 */
function relojFijo(iso) {
  const ahora = Date.parse(iso);
  class Reloj extends Date {
    /** @param {any[]} a */
    constructor(...a) {
      if (a.length) super(.../** @type {[any]} */ (a));
      else super(ahora);
    }
    static now() {
      return ahora;
    }
  }
  return /** @type {any} */ (Reloj);
}

/**
 * @typedef {{ uid: string, email: string, provider?: string, verified?: boolean, rota?: string }} CuentaFalsa
 * @typedef {{ cuentas: Record<string, CuentaFalsa>, datos?: Record<string, any> }} OpcionesNube
 */

/**
 * La nube de mentira. cuentas: por token de renovación. datos: el documento de la app de cada uid.
 * @param {OpcionesNube} opciones
 */
function nubeFalsa(opciones) {
  /** @type {Record<string, { fields: any, updateTime: string }>} */
  const docs = {};
  let n = 0;
  const marca = () => '2026-12-20T10:00:00.' + String(++n).padStart(6, '0') + 'Z';
  const estado = {
    lecturas: 0,
    escrituras: 0,
    conflictos: 0,
    renovaciones: 0,
    /** @type {null | ((uid: string) => void)} justo antes de la próxima escritura (otro dispositivo que se adelanta) */
    antesDeGuardar: null,
    /** @type {null | number} la próxima respuesta de Firestore con este estado HTTP */
    fallarFirestore: null
  };
  Object.keys(opciones.datos || {}).forEach((uid) => {
    docs[uid] = { fields: nube.aCampos(/** @type {any} */ (opciones.datos)[uid]), updateTime: marca() };
  });
  /** @param {number} status @param {any} [body] */
  const responder = (status, body) => ({ status, text: async () => (body === undefined ? '' : JSON.stringify(body)) });

  /** @param {string} url @param {any} [opts] */
  async function fetch(url, opts) {
    const o = opts || {};
    const u = new URL(url);
    if (u.hostname === 'securetoken.googleapis.com') {
      estado.renovaciones++;
      const rt = new URLSearchParams(String(o.body)).get('refresh_token') || '';
      const c = opciones.cuentas[rt];
      if (!c)
        return responder(400, { error: { code: 400, message: 'INVALID_REFRESH_TOKEN', status: 'INVALID_ARGUMENT' } });
      const claims = {
        user_id: c.uid,
        sub: c.uid,
        email: c.email,
        email_verified: !!c.verified,
        firebase: { sign_in_provider: c.provider || 'google.com' }
      };
      const idToken = 'cabecera.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.firma';
      return responder(200, { id_token: idToken, user_id: c.uid, refresh_token: c.rota || rt, expires_in: '3600' });
    }
    if (u.hostname === 'firestore.googleapis.com') {
      const m = /\/documents\/users\/([^/]+)\/state\/app$/.exec(u.pathname);
      if (!m) return responder(404, { error: { code: 404, status: 'NOT_FOUND', message: 'No such document' } });
      const uid = decodeURIComponent(m[1]);
      if (estado.fallarFirestore) {
        const s = estado.fallarFirestore;
        estado.fallarFirestore = null;
        return responder(s, {
          error: { code: s, status: s === 429 ? 'RESOURCE_EXHAUSTED' : 'INTERNAL', message: 'HTTP ' + s }
        });
      }
      // Las reglas: solo la propia cuenta, y con correo y contraseña solo si está verificado
      const token = String((o.headers && o.headers.Authorization) || '').replace(/^Bearer /, '');
      const claims = nube.datosToken(token);
      const proveedor = claims.firebase && claims.firebase.sign_in_provider;
      const vale =
        ['google.com', 'microsoft.com', 'apple.com'].indexOf(proveedor) >= 0 || claims.email_verified === true;
      if (claims.user_id !== uid || !vale)
        return responder(403, {
          error: { code: 403, status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' }
        });
      if (!o.method || o.method === 'GET') {
        estado.lecturas++;
        const d = docs[uid];
        return d
          ? responder(200, { fields: d.fields, updateTime: d.updateTime })
          : responder(404, { error: { code: 404, status: 'NOT_FOUND' } });
      }
      if (o.method === 'PATCH') {
        if (estado.antesDeGuardar) {
          const f = estado.antesDeGuardar;
          estado.antesDeGuardar = null;
          f(uid);
        }
        const d = docs[uid];
        const pre = u.searchParams.get('currentDocument.updateTime');
        const noExiste = u.searchParams.get('currentDocument.exists') === 'false';
        if ((pre && (!d || d.updateTime !== pre)) || (noExiste && d)) {
          estado.conflictos++;
          return responder(400, {
            error: { code: 400, status: 'FAILED_PRECONDITION', message: 'the stored version does not match' }
          });
        }
        estado.escrituras++;
        docs[uid] = { fields: JSON.parse(String(o.body)).fields, updateTime: marca() };
        return responder(200, { fields: docs[uid].fields, updateTime: docs[uid].updateTime });
      }
    }
    throw new Error('Red de prueba: dirección inesperada ' + url);
  }

  return {
    fetch,
    estado,
    /** El documento guardado (como objeto), o null @param {string} uid */
    datos: (uid) => (docs[uid] ? nube.deCampos(docs[uid].fields) : null),
    /** Otro dispositivo guarda su versión @param {string} uid @param {(d: any) => void} cambio */
    otroDispositivo(uid, cambio) {
      const d = nube.deCampos(docs[uid].fields);
      cambio(d);
      docs[uid] = { fields: nube.aCampos(d), updateTime: marca() };
    }
  };
}

/** Lo que pide la app a una tarea guardada (lo justo para las pruebas) */
function tarea(campos) {
  return Object.assign({ mine: true, createdAt: 1000, updatedAt: 1000, done: false }, campos);
}

module.exports = { CLAVE, ENV, llamar, relojFijo, nubeFalsa, tarea };
