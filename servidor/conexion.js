// @ts-check
/**
 * WHIDER · Conexión con Claude: cada conexión queda apuntada en tu cuenta, para verla y quitarla desde la propia app
 * (Ajustes → Claude, js/core/claude.js).
 *
 *   users/{uid}/conexiones/claude   { clientes: { c<16 cifras hex>: { nombre, tipo, desde, uso } } }
 *     nombre  el que da el programa al registrarse («Claude», «Claude Code»…) o null
 *     tipo    'claude' (Claude en la web, el ordenador o el móvil), 'local' (un programa de tu ordenador) u 'otro'
 *     desde   cuándo pulsaste «Permitir» y Claude recibió sus permisos (milisegundos, hora del servidor)
 *     uso     la última vez que Claude miró o cambió tus tareas (se anota como mucho cada 10 minutos)
 *
 * Al cambiar el código por los primeros tokens (/oauth/token) se apunta una conexión nueva y sus tokens llevan su
 * identificador (k). Cada renovación y cada herramienta comprueban que sigue apuntada: si la quitas en la app (o
 * todas, «Desconectar Claude», que borra el documento), Claude deja de poder usar tus tareas al momento y te pide
 * volver a conectar. El servidor solo añade conexiones y anota su último uso, sin deshacer nunca una desconexión que
 * llegue a la vez (la anotación exige que el documento no haya cambiado desde que se leyó). Las que llevan 90 días sin
 * usarse (sus tokens ya caducaron) se borran al apuntar otra, y nunca hay más de 10.
 */
'use strict';
const crypto = require('node:crypto');
const nube = require('./nube.js');

const RUTA = 'conexiones/claude';
const MAX = 10;
const USO_CADA = 10 * 60 * 1000;
const CADUCA = 90 * 24 * 3600 * 1000;
const TIPOS = ['claude', 'local', 'otro'];

/** Identificador de una conexión: una letra y 16 cifras hexadecimales (vale tal cual como nombre de campo) */
const nuevoId = () => 'c' + crypto.randomBytes(8).toString('hex');
/** @param {unknown} k */
const valido = (k) => typeof k === 'string' && /^c[0-9a-f]{16}$/.test(k);

/**
 * Las conexiones apuntadas en el documento (solo las de este servidor)
 * @param {{ datos: Record<string, any> } | null} doc
 * @returns {Record<string, Record<string, any>>}
 */
function clientes(doc) {
  const c = doc && doc.datos && doc.datos.clientes;
  /** @type {Record<string, Record<string, any>>} */
  const out = {};
  if (!c || typeof c !== 'object' || Array.isArray(c)) return out;
  Object.keys(c).forEach((k) => {
    if (valido(k) && c[k] && typeof c[k] === 'object' && !Array.isArray(c[k])) out[k] = c[k];
  });
  return out;
}
/** @param {Record<string, any>} c */
const ultimoUso = (c) => Number(c.uso) || Number(c.desde) || 0;

/**
 * Apunta una conexión nueva (al dar los primeros tokens) y devuelve su identificador
 * @param {import('./nube.js').Sesion} s
 * @param {{ nombre?: string | null, tipo: string }} info
 * @param {import('./nube.js').Deps} [deps]
 */
async function apuntar(s, info, deps) {
  const ahora = Date.now();
  const k = nuevoId();
  const hay = clientes(await nube.leerDoc(s, RUTA, deps));
  const ids = Object.keys(hay);
  // Fuera las que llevan 90 días sin usarse y, si aun así no cabe la nueva, las que menos se han usado
  const fuera = ids.filter((id) => ahora - ultimoUso(hay[id]) > CADUCA);
  ids
    .filter((id) => fuera.indexOf(id) < 0)
    .sort((a, b) => ultimoUso(hay[b]) - ultimoUso(hay[a]))
    .slice(MAX - 1)
    .forEach((id) => fuera.push(id));
  const nombre = typeof info.nombre === 'string' && info.nombre.trim() ? info.nombre.trim().slice(0, 80) : null;
  await nube.cambiarDoc(
    s,
    RUTA,
    { clientes: { [k]: { nombre, tipo: TIPOS.indexOf(info.tipo) >= 0 ? info.tipo : 'otro', desde: ahora } } },
    { campos: ['clientes.' + k].concat(fuera.map((id) => 'clientes.' + id)) },
    deps
  );
  return k;
}

/**
 * ¿Sigue apuntada esta conexión? (al renovar los tokens, con la sesión que ya se ha abierto)
 * @param {import('./nube.js').Sesion} s
 * @param {unknown} k
 * @param {import('./nube.js').Deps} [deps]
 */
async function sigue(s, k, deps) {
  if (!valido(k)) return false;
  return !!clientes(await nube.leerDoc(s, RUTA, deps))[/** @type {string} */ (k)];
}

/**
 * Antes de cada herramienta: la conexión del token tiene que seguir apuntada (si no, error reconnect: Claude intenta
 * renovar, no puede y te pide volver a conectar). De paso se anota su último uso.
 * @param {{ uid: string, rt: string, k?: string }} cuenta
 * @param {import('./nube.js').Deps} [deps]
 */
async function comprobar(cuenta, deps) {
  const k = cuenta.k;
  if (!valido(k)) throw nube.fallo('reconnect', 'Conexión sin identificador');
  const r = await nube.conSesion(cuenta, deps, async (s) => ({ s, doc: await nube.leerDoc(s, RUTA, deps) }));
  const c = clientes(r.doc)[/** @type {string} */ (k)];
  if (!c || !r.doc) throw nube.fallo('reconnect', 'Conexión quitada desde WHIDER');
  const ahora = Date.now();
  if (!(ahora - (Number(c.uso) || 0) < USO_CADA)) {
    try {
      await nube.cambiarDoc(
        r.s,
        RUTA,
        { clientes: { [/** @type {string} */ (k)]: { uso: ahora } } },
        { campos: ['clientes.' + k + '.uso'], updateTime: r.doc.updateTime },
        deps
      );
    } catch (e) {
      // Si alguien lo cambió a la vez (quizá una desconexión) o la nube no responde, ya se anotará la próxima vez
    }
  }
  return c;
}

module.exports = { apuntar, sigue, comprobar, valido, RUTA, MAX, USO_CADA, CADUCA };
