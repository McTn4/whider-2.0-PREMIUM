// @ts-check
/**
 * WHIDER · Conexión con Claude: cifrado y firmas.
 *
 * El servidor no guarda nada: los permisos que recibe Claude (código, token de acceso y token de renovación) llevan
 * dentro, cifrado con AES-256-GCM, lo necesario para abrir tu cuenta en la nube de WHIDER. Solo este servidor puede
 * leerlos o fabricarlos, porque la clave está en una variable de entorno de Vercel (WHIDER_MCP_CLAVE, 32 caracteres
 * o más, nunca en el repositorio). Cambiarla desconecta a la vez todas las conexiones con Claude.
 *
 * De la clave salen dos: una para cifrar y otra para firmar (los identificadores de cliente del registro dinámico).
 * Cada tipo de permiso se cifra con su nombre como dato asociado, así uno nunca pasa por otro.
 */
'use strict';
const crypto = require('node:crypto');

const PREFIJOS = { code: 'whc1', access: 'wha1', refresh: 'whr1' };

/** @param {Buffer | Uint8Array | string} b */
const b64u = (b) => Buffer.from(b).toString('base64url');

/** @type {{ maestra: string, cifrar: Buffer, firmar: Buffer } | null} */
let cache = null;

/**
 * Las claves derivadas de WHIDER_MCP_CLAVE (error con code 'config' si falta o es corta)
 * @param {NodeJS.ProcessEnv} [env]
 */
function claves(env) {
  const maestra = String((env || process.env).WHIDER_MCP_CLAVE || '');
  if (maestra.length < 32)
    throw Object.assign(new Error('Falta WHIDER_MCP_CLAVE (32 caracteres o más)'), { code: 'config' });
  if (cache && cache.maestra === maestra) return cache;
  const ikm = Buffer.from(maestra, 'utf8');
  const sal = Buffer.from('whider-mcp');
  /** @param {string} info */
  const derivar = (info) => Buffer.from(crypto.hkdfSync('sha256', ikm, sal, Buffer.from(info), 32));
  cache = { maestra, cifrar: derivar('cifrar v1'), firmar: derivar('firmar v1') };
  return cache;
}

/**
 * Cifra un permiso: prefijo.base64url(iv | cifrado | etiqueta)
 * @param {'code' | 'access' | 'refresh'} tipo
 * @param {object} datos
 * @param {NodeJS.ProcessEnv} [env]
 */
function sellar(tipo, datos, env) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', claves(env).cifrar, iv);
  c.setAAD(Buffer.from(tipo));
  const cifrado = Buffer.concat([c.update(JSON.stringify(datos), 'utf8'), c.final()]);
  return PREFIJOS[tipo] + '.' + b64u(Buffer.concat([iv, cifrado, c.getAuthTag()]));
}

/**
 * Descifra un permiso del tipo indicado. null si no es de este servidor, está alterado, es de otro tipo o caducó
 * (exp, en milisegundos).
 * @param {'code' | 'access' | 'refresh'} tipo
 * @param {unknown} token
 * @param {NodeJS.ProcessEnv} [env]
 * @param {number} [ahora]
 * @returns {Record<string, any> | null}
 */
function abrir(tipo, token, env, ahora) {
  if (typeof token !== 'string' || token.length > 16384) return null;
  const punto = token.indexOf('.');
  if (punto < 0 || token.slice(0, punto) !== PREFIJOS[tipo]) return null;
  const crudo = Buffer.from(token.slice(punto + 1), 'base64url');
  if (crudo.length < 12 + 16 + 2) return null;
  const clave = claves(env).cifrar;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', clave, crudo.subarray(0, 12));
    d.setAAD(Buffer.from(tipo));
    d.setAuthTag(crudo.subarray(crudo.length - 16));
    const texto = Buffer.concat([d.update(crudo.subarray(12, crudo.length - 16)), d.final()]).toString('utf8');
    const o = JSON.parse(texto);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    if (typeof o.exp === 'number' && (ahora || Date.now()) >= o.exp) return null;
    return o;
  } catch (e) {
    return null;
  }
}

/**
 * Firma corta (HMAC-SHA256, 128 bits) de un texto
 * @param {string} texto
 * @param {NodeJS.ProcessEnv} [env]
 */
function firma(texto, env) {
  return b64u(crypto.createHmac('sha256', claves(env).firmar).update(texto).digest().subarray(0, 16));
}

/** Comparación en tiempo constante */
function iguales(a, b) {
  const x = Buffer.from(String(a)),
    y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/**
 * PKCE (S256): ¿el verificador corresponde al desafío que se presentó al pedir permiso?
 * @param {unknown} verificador
 * @param {unknown} desafio
 */
function pkce(verificador, desafio) {
  if (typeof verificador !== 'string' || !/^[A-Za-z0-9\-._~]{43,128}$/.test(verificador)) return false;
  if (typeof desafio !== 'string' || !desafio) return false;
  return iguales(b64u(crypto.createHash('sha256').update(verificador).digest()), desafio);
}

/** @param {number} [n] */
const aleatorio = (n) => b64u(crypto.randomBytes(n || 16));

/** @param {string} texto */
const resumen = (texto) => crypto.createHash('sha256').update(texto).digest('base64url');

module.exports = { sellar, abrir, firma, iguales, pkce, aleatorio, resumen, b64u, claves };
