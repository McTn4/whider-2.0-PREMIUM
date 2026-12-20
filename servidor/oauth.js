// @ts-check
/**
 * WHIDER · Conexión con Claude: el inicio de sesión (OAuth 2.1 con PKCE), sin guardar nada en el servidor.
 *
 * Cómo se conecta Claude (lo que pide la especificación de autorización de MCP):
 *   1. Claude llama a /mcp sin permiso y recibe 401 con la dirección de los metadatos del recurso
 *      (/.well-known/oauth-protected-resource/mcp), que señalan a este mismo dominio como servidor de autorización
 *      (/.well-known/oauth-authorization-server).
 *   2. Claude se registra (/oauth/register, registro dinámico) o se identifica con la dirección de su ficha
 *      (client_id_metadata_document_supported), y abre /conectar/ en el navegador con su desafío PKCE.
 *   3. En /conectar/ entras con tu cuenta de WHIDER (la misma sesión que la web, si ya la tenías abierta) y pulsas
 *      «Permitir». La página manda aquí tu sesión de Firebase (/oauth/code); se comprueba con Google y vuelves a
 *      Claude con un código de un solo uso que caduca a los 5 minutos.
 *   4. Claude cambia el código por un token de acceso (1 hora) y uno de renovación (90 días desde el último uso)
 *      en /oauth/token, demostrando que es quien empezó (PKCE S256).
 *
 * Código y tokens van cifrados (servidor/claves.js) y llevan dentro tu sesión de Firebase, tu zona horaria, tu idioma
 * y el identificador de la conexión: no hay base de datos de sesiones. Al dar los primeros tokens, la conexión queda
 * apuntada en tu cuenta (servidor/conexion.js) y cada renovación comprueba que sigue ahí: para desconectar, quítala en
 * WHIDER (Ajustes → Claude) o quita el conector en Claude. Solo se aceptan redirecciones a Claude (claude.ai y
 * claude.com) y a programas de tu propio ordenador (http://localhost…, como Claude Code); se pueden añadir otras
 * exactas con WHIDER_MCP_REDIRECCIONES.
 */
'use strict';
const { config } = require('./config.js');
const claves = require('./claves.js');
const nube = require('./nube.js');
const nucleo = require('./nucleo.js');
const conexion = require('./conexion.js');

const VIDA = { code: 5 * 60 * 1000, access: 60 * 60 * 1000, refresh: 90 * 24 * 3600 * 1000 };
const ALCANCES = ['tareas', 'offline_access'];
const CALLBACKS = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'];
const LOCALES = ['localhost', '127.0.0.1', '[::1]'];
const METODOS = ['none', 'client_secret_post', 'client_secret_basic'];
const HOSTS_CLAUDE = /(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/;

/** @param {NodeJS.ProcessEnv} [env] */
function extra(env) {
  return String((env || process.env).WHIDER_MCP_REDIRECCIONES || '')
    .split(/[\s,]+/)
    .filter(Boolean);
}

/**
 * ¿Se puede volver a esta dirección con un código?
 * @param {unknown} uri
 * @param {NodeJS.ProcessEnv} [env]
 */
function redireccionValida(uri, env) {
  if (typeof uri !== 'string' || !uri || uri.length > 512) return false;
  let u;
  try {
    u = new URL(uri);
  } catch (e) {
    return false;
  }
  if (u.hash || u.username || u.password) return false;
  if (CALLBACKS.indexOf(uri) >= 0 || extra(env).indexOf(uri) >= 0) return true;
  // Programas de tu propio ordenador (Claude Code, el inspector de MCP): http a la propia máquina, cualquier puerto
  return u.protocol === 'http:' && LOCALES.indexOf(u.hostname) >= 0;
}

/** ¿El código va a Claude (claude.ai / claude.com)? */
function vaAClaude(uri) {
  try {
    return HOSTS_CLAUDE.test(new URL(uri).hostname) && new URL(uri).protocol === 'https:';
  } catch (e) {
    return false;
  }
}

/** Qué se conecta, por adónde vuelve el código: Claude, un programa de tu ordenador u otro */
function tipoDe(uri) {
  if (vaAClaude(uri)) return 'claude';
  try {
    const u = new URL(uri);
    return u.protocol === 'http:' && LOCALES.indexOf(u.hostname) >= 0 ? 'local' : 'otro';
  } catch (e) {
    return 'otro';
  }
}

/* ---------- Clientes ---------- */

/**
 * Identificador de un cliente del registro dinámico: lleva sus datos firmados, así no hay que guardarlos. Cada
 * registro es distinto (j), aunque dos clientes pidan lo mismo en el mismo segundo: cada uno con su secreto.
 * @param {{ r: string[], n?: string, m: string }} datos
 * @param {NodeJS.ProcessEnv} [env]
 */
function nuevoCliente(datos, env) {
  const cuerpo = claves.b64u(
    JSON.stringify(Object.assign({ i: Math.floor(Date.now() / 1000), j: claves.aleatorio(9) }, datos))
  );
  return 'wcl_' + cuerpo + '.' + claves.firma('cliente:' + cuerpo, env);
}

/**
 * @typedef {{ id: string, tipo: 'dcr' | 'url', nombre: string | null, metodo: string, redirecciones: string[] | null }} Cliente
 * @param {unknown} id
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {Cliente | null}
 */
function leerCliente(id, env) {
  if (typeof id !== 'string' || !id || id.length > 4096) return null;
  if (/^https:\/\//i.test(id)) {
    // Ficha del cliente publicada en su propia dirección (Client ID Metadata Document): lo que importa, adónde
    // vuelve el código, se comprueba con la lista de redirecciones permitidas
    let u;
    try {
      u = new URL(id);
    } catch (e) {
      return null;
    }
    return {
      id,
      tipo: 'url',
      nombre: HOSTS_CLAUDE.test(u.hostname) ? 'Claude' : u.hostname,
      metodo: 'none',
      redirecciones: null
    };
  }
  const m = /^wcl_([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(id);
  if (!m || !claves.iguales(claves.firma('cliente:' + m[1], env), m[2])) return null;
  try {
    const d = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    return {
      id,
      tipo: 'dcr',
      nombre: typeof d.n === 'string' ? d.n : null,
      metodo: METODOS.indexOf(d.m) >= 0 ? d.m : 'none',
      redirecciones: Array.isArray(d.r) ? d.r : []
    };
  } catch (e) {
    return null;
  }
}

/** El secreto de un cliente confidencial (se recalcula: no se guarda) */
function secretoCliente(id, env) {
  return claves.firma('secreto:' + id, env) + claves.firma('secreto2:' + id, env);
}

/* ---------- Metadatos ---------- */

/** /.well-known/oauth-protected-resource (RFC 9728) */
function metadatosRecurso(env) {
  const c = config(env);
  return {
    resource: c.recurso,
    authorization_servers: [c.base],
    scopes_supported: ALCANCES,
    bearer_methods_supported: ['header'],
    resource_name: 'WHIDER'
  };
}

/** /.well-known/oauth-authorization-server (RFC 8414) */
function metadatosServidor(env) {
  const c = config(env);
  return {
    issuer: c.base,
    authorization_endpoint: c.conectar,
    token_endpoint: c.base + '/oauth/token',
    registration_endpoint: c.base + '/oauth/register',
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: METODOS,
    scopes_supported: ALCANCES,
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true
  };
}

/* ---------- Registro dinámico (RFC 7591) ---------- */

/**
 * @param {any} meta
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{ estado: number, cuerpo: Record<string, any> }}
 */
function registrar(meta, env) {
  const mal = (error, descripcion) => ({ estado: 400, cuerpo: { error, error_description: descripcion } });
  if (!meta || typeof meta !== 'object' || Array.isArray(meta))
    return mal('invalid_client_metadata', 'A JSON object is required');
  const uris = meta.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10)
    return mal('invalid_redirect_uri', 'redirect_uris is required (1 to 10)');
  const malas = uris.filter((u) => !redireccionValida(u, env));
  if (malas.length)
    return mal(
      'invalid_redirect_uri',
      'Not allowed: ' +
        malas.join(' ') +
        '. WHIDER only sends codes to Claude (claude.ai, claude.com) and to apps on your own computer (http://localhost).'
    );
  const metodo =
    meta.token_endpoint_auth_method === undefined ? 'client_secret_basic' : meta.token_endpoint_auth_method;
  if (METODOS.indexOf(metodo) < 0)
    return mal('invalid_client_metadata', 'token_endpoint_auth_method must be one of: ' + METODOS.join(', '));
  const permisos = meta.grant_types === undefined ? ['authorization_code'] : meta.grant_types;
  if (!Array.isArray(permisos) || permisos.some((g) => g !== 'authorization_code' && g !== 'refresh_token'))
    return mal('invalid_client_metadata', 'grant_types can only be authorization_code and refresh_token');
  const tipos = meta.response_types === undefined ? ['code'] : meta.response_types;
  if (!Array.isArray(tipos) || tipos.some((t) => t !== 'code'))
    return mal('invalid_client_metadata', 'response_types can only be code');
  const nombre =
    typeof meta.client_name === 'string' && meta.client_name.trim() ? meta.client_name.trim().slice(0, 80) : undefined;
  const id = nuevoCliente({ r: uris, n: nombre, m: metodo }, env);
  /** @type {Record<string, any>} */
  const out = {
    client_id: id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    redirect_uris: uris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: metodo,
    scope: ALCANCES.join(' ')
  };
  if (nombre) out.client_name = nombre;
  if (metodo !== 'none') {
    out.client_secret = secretoCliente(id, env);
    out.client_secret_expires_at = 0;
  }
  return { estado: 201, cuerpo: out };
}

/* ---------- Petición de permiso (/conectar/) ---------- */

/** La dirección de vuelta con sus parámetros (respetando los que ya traiga) */
function conParametros(uri, params) {
  const u = new URL(uri);
  Object.keys(params).forEach((k) => {
    if (params[k] !== undefined && params[k] !== null && params[k] !== '') u.searchParams.set(k, String(params[k]));
  });
  return u.toString();
}

function recursoValido(r, env) {
  const c = config(env);
  return [c.recurso, c.recurso + '/', c.base, c.base + '/'].indexOf(String(r)) >= 0;
}

/** Lo que se concede: siempre «tareas» (y offline_access si lo pide: los tokens de renovación se dan siempre) */
function alcance(pedido) {
  const lista = String(pedido || '')
    .split(/\s+/)
    .filter(Boolean);
  return lista.indexOf('offline_access') >= 0 ? 'tareas offline_access' : 'tareas';
}

/**
 * Comprueba la petición que trae /conectar/ en su dirección.
 * Si el cliente o la redirección no valen, no se vuelve a ninguna parte (mostrar: true). Lo demás se devuelve al
 * cliente por la redirección (redirect).
 * @param {Record<string, any>} p
 * @param {NodeJS.ProcessEnv} [env]
 */
function validarPeticion(p, env) {
  const c = config(env);
  const cliente = leerCliente(p.client_id, env);
  if (!cliente) return { error: 'invalid_client', error_description: 'Unknown client_id', mostrar: true };
  if (
    !redireccionValida(p.redirect_uri, env) ||
    (cliente.redirecciones && cliente.redirecciones.indexOf(p.redirect_uri) < 0)
  )
    return { error: 'invalid_request', error_description: 'redirect_uri not allowed for this client', mostrar: true };
  const state = typeof p.state === 'string' ? p.state.slice(0, 2048) : undefined;
  /** @param {string} error @param {string} descripcion */
  const devolver = (error, descripcion) => ({
    error,
    error_description: descripcion,
    redirect: conParametros(p.redirect_uri, { error, error_description: descripcion, state, iss: c.base })
  });
  if (p.response_type !== 'code') return devolver('unsupported_response_type', 'response_type must be code');
  if (typeof p.code_challenge !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(p.code_challenge))
    return devolver('invalid_request', 'A PKCE code_challenge is required');
  if (p.code_challenge_method !== 'S256') return devolver('invalid_request', 'code_challenge_method must be S256');
  if (p.resource !== undefined && p.resource !== null && p.resource !== '' && !recursoValido(p.resource, env))
    return devolver('invalid_target', 'Unknown resource');
  return {
    ok: true,
    cliente,
    state,
    alcance: alcance(p.scope),
    claude: vaAClaude(p.redirect_uri),
    cancelar: conParametros(p.redirect_uri, {
      error: 'access_denied',
      error_description: 'The user did not allow access',
      state,
      iss: c.base
    })
  };
}

/**
 * «Permitir» en /conectar/: comprueba la sesión de Firebase con Google y devuelve adónde volver con el código.
 * @param {Record<string, any>} p  los parámetros de la petición + rt (la sesión), tz y lang
 * @param {NodeJS.ProcessEnv} [env]
 * @param {import('./nube.js').Deps} [deps]
 */
async function emitirCodigo(p, env, deps) {
  const v = validarPeticion(p, env);
  if (!v.ok) return v;
  let s;
  try {
    s = await nube.sesion(p.rt, deps, { nueva: true });
  } catch (e) {
    if (e && e.code === 'reconnect')
      return { error: 'login_required', error_description: 'Sign in again', mostrar: true };
    throw e;
  }
  if (!nube.permitido(s.claims))
    return { error: 'unverified', error_description: 'The account email is not verified', mostrar: true };
  const c = config(env);
  const code = claves.sellar(
    'code',
    {
      u: s.uid,
      r: s.rt,
      ru: p.redirect_uri,
      cc: p.code_challenge,
      ci: v.cliente.id,
      sc: v.alcance,
      tz: nucleo.zona(p.tz),
      lg: p.lang === 'en' ? 'en' : 'es',
      aud: c.recurso,
      exp: Date.now() + VIDA.code,
      j: claves.aleatorio(12)
    },
    env
  );
  return { ok: true, redirect: conParametros(p.redirect_uri, { code, state: v.state, iss: c.base }) };
}

/* ---------- Tokens ---------- */

// Códigos ya canjeados en esta instancia (además caducan a los 5 minutos y exigen PKCE)
/** @type {Map<string, number>} */
const usados = new Map();
function yaUsado(j, exp) {
  const ahora = Date.now();
  if (usados.size > 2000) usados.forEach((e, k) => e < ahora && usados.delete(k));
  if (usados.has(j)) return true;
  usados.set(j, exp);
  return false;
}

/** @param {Record<string, any>} d @param {NodeJS.ProcessEnv} [env] */
function emitirTokens(d, env) {
  const ahora = Date.now();
  const base = { u: d.u, r: d.r, k: d.k, ci: d.ci, sc: d.sc, tz: d.tz, lg: d.lg, aud: d.aud };
  return {
    access_token: claves.sellar('access', Object.assign({}, base, { iat: ahora, exp: ahora + VIDA.access }), env),
    token_type: 'Bearer',
    expires_in: VIDA.access / 1000,
    refresh_token: claves.sellar('refresh', Object.assign({}, base, { iat: ahora, exp: ahora + VIDA.refresh }), env),
    scope: d.sc
  };
}

/**
 * /oauth/token: authorization_code y refresh_token
 * @param {Record<string, any>} p  el formulario
 * @param {string} [autorizacion]  la cabecera Authorization (Basic, para los clientes con secreto)
 * @param {NodeJS.ProcessEnv} [env]
 * @param {import('./nube.js').Deps} [deps]
 * @returns {Promise<{ estado: number, cuerpo: Record<string, any> }>}
 */
async function token(p, autorizacion, env, deps) {
  const mal = (estado, error, descripcion) => ({ estado, cuerpo: { error, error_description: descripcion } });
  if (!p || typeof p !== 'object') return mal(400, 'invalid_request', 'Form body required');
  let clientId = p.client_id,
    secreto = p.client_secret;
  const basic = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(String(autorizacion || ''));
  if (basic) {
    const [i, s] = Buffer.from(basic[1], 'base64').toString('utf8').split(':');
    try {
      clientId = decodeURIComponent(i || '');
      secreto = decodeURIComponent(s || '');
    } catch (e) {
      return mal(401, 'invalid_client', 'Bad client credentials');
    }
  }
  const cliente = leerCliente(clientId, env);
  if (!cliente) return mal(401, 'invalid_client', 'Unknown client_id');
  if (
    cliente.metodo !== 'none' &&
    !(typeof secreto === 'string' && secreto && claves.iguales(secreto, secretoCliente(cliente.id, env)))
  )
    return mal(401, 'invalid_client', 'Bad client credentials');

  if (p.grant_type === 'authorization_code') {
    const d = claves.abrir('code', p.code, env);
    if (!d) return mal(400, 'invalid_grant', 'The code is invalid or expired');
    if (d.ci !== cliente.id) return mal(400, 'invalid_grant', 'The code belongs to another client');
    if (p.redirect_uri !== undefined && p.redirect_uri !== d.ru)
      return mal(400, 'invalid_grant', 'redirect_uri does not match');
    if (!claves.pkce(p.code_verifier, d.cc)) return mal(400, 'invalid_grant', 'PKCE verification failed');
    if (p.resource !== undefined && p.resource !== '' && !recursoValido(p.resource, env))
      return mal(400, 'invalid_target', 'Unknown resource');
    if (yaUsado(String(d.j), d.exp)) return mal(400, 'invalid_grant', 'The code was already used');
    // La conexión queda apuntada en tu cuenta (para verla y quitarla en WHIDER) y los tokens llevan su identificador
    let r;
    try {
      r = await nube.conSesion({ uid: d.u, rt: d.r }, deps, async (s) => ({
        s,
        k: await conexion.apuntar(s, { nombre: cliente.nombre, tipo: tipoDe(d.ru) }, deps)
      }));
    } catch (e) {
      if (e && (e.code === 'reconnect' || e.code === 'permission'))
        return mal(400, 'invalid_grant', 'The WHIDER session ended: connect again');
      usados.delete(String(d.j)); // la nube no responde: el mismo código se puede volver a intentar
      throw e;
    }
    return { estado: 200, cuerpo: emitirTokens(Object.assign({}, d, { r: r.s.rt, k: r.k }), env) };
  }

  if (p.grant_type === 'refresh_token') {
    const d = claves.abrir('refresh', p.refresh_token, env);
    if (!d) return mal(400, 'invalid_grant', 'The refresh token is invalid or expired');
    if (d.ci !== cliente.id) return mal(400, 'invalid_grant', 'The refresh token belongs to another client');
    // La sesión de WHIDER tiene que seguir valiendo (si se revocó o se borró la cuenta, hay que volver a conectar)
    let s;
    try {
      s = await nube.sesion(d.r, deps, { nueva: true });
    } catch (e) {
      if (e && e.code === 'reconnect') return mal(400, 'invalid_grant', 'The WHIDER session ended: connect again');
      throw e;
    }
    if (s.uid !== d.u) return mal(400, 'invalid_grant', 'The WHIDER session belongs to another account');
    // Y la conexión, seguir apuntada en tu cuenta (si la quitaste en WHIDER, en Ajustes → Claude, hay que volver a conectar)
    let sigue;
    try {
      sigue = await conexion.sigue(s, d.k, deps);
    } catch (e) {
      if (e && (e.code === 'reconnect' || e.code === 'permission'))
        return mal(400, 'invalid_grant', 'The WHIDER session ended: connect again');
      throw e;
    }
    if (!sigue) return mal(400, 'invalid_grant', 'WHIDER was disconnected from the app: connect again');
    return { estado: 200, cuerpo: emitirTokens(Object.assign({}, d, { r: s.rt }), env) };
  }

  return mal(400, 'unsupported_grant_type', 'grant_type must be authorization_code or refresh_token');
}

module.exports = {
  metadatosRecurso,
  metadatosServidor,
  registrar,
  validarPeticion,
  emitirCodigo,
  token,
  redireccionValida,
  leerCliente,
  secretoCliente,
  VIDA,
  _usados: usados
};
