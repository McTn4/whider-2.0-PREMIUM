// @ts-check
/**
 * WHIDER · Conexión con Claude: el servidor MCP (https://whider-red.vercel.app/mcp).
 *
 * Es lo que se añade en Claude como conector personalizado: Claude ve tus tareas y las gestiona contigo (planificar el
 * día, crear tareas desde un texto, reprogramar lo vencido, revisar la semana…). Las herramientas están en
 * servidor/herramientas.js y trabajan con la lógica de la propia app (servidor/nucleo.js).
 *
 * Transporte «Streamable HTTP» sin sesión: cada petición POST lleva un mensaje JSON-RPC (o varios) y se responde con
 * JSON. No hay flujo de eventos (GET responde 405) porque el servidor no manda nada por su cuenta. Versiones del
 * protocolo: 2025-11-25, 2025-06-18, 2025-03-26 y 2024-11-05 (los clientes que prueban antes una más nueva,
 * con server/discover, reciben «método no encontrado» y siguen con initialize).
 *
 * Sin token válido responde 401 con la dirección de los metadatos (WWW-Authenticate) y Claude abre el inicio de
 * sesión (api/oauth.js). Antes de cada herramienta se comprueba que la conexión sigue apuntada en tu cuenta
 * (servidor/conexion.js): si la quitaste en WHIDER (Ajustes → Claude) o tu sesión de WHIDER dejó de valer (por
 * ejemplo, se borró la cuenta), también responde 401: Claude intenta renovar el token y, si no puede, te pide volver a
 * conectar. Pruebas: tests/unit/claude-mcp.test.js.
 */
'use strict';
const PKG = require('../package.json');
const claves = require('../servidor/claves.js');
const conexion = require('../servidor/conexion.js');
const herramientas = require('../servidor/herramientas.js');
const { config } = require('../servidor/config.js');
const { leerCuerpo, enviar, corsAbierto } = require('../servidor/http.js');

const VERSIONES = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const INSTRUCCIONES = [
  "WHIDER is the user's personal task manager (Android, desktop and web), connected to their own account. Use these tools to read and manage their tasks.",
  "Call get_overview first in a conversation: it gives today's date, the current time and weekday in the user's timezone, and their category names. Work out relative dates (tomorrow, next Monday, in two weeks) from it and always send dates as YYYY-MM-DD and times as HH:MM (24 h).",
  "Every change syncs at once to all the user's devices. Prefer one create_tasks or update_tasks call with several items over many calls. Confirm with the user before deleting tasks or changing many at once, unless they asked for exactly that.",
  'Priorities, from most to least pressing: urgent, important, starred, normal. Tasks that repeat several times a week (daily, weekdays, weekly on several days) move forward on their own when a day is missed, instead of piling up as overdue; completing a repeating task creates the next one.',
  'Reply in the language the user writes in (the app itself is in Spanish or English: see app_language in get_overview).'
].join('\n');
const ICONOS = [
  { src: '/icons/icon-192.png', mimeType: 'image/png', sizes: ['192x192'] },
  { src: '/icons/icon.svg', mimeType: 'image/svg+xml', sizes: ['any'] }
];

/** Un error de JSON-RPC (método desconocido, parámetros que no valen…) */
function errorRpc(code, message) {
  return Object.assign(new Error(message), { rpc: { code, message } });
}

/** La cuenta que lleva el token de acceso, o por qué no vale */
function cuentaDe(req, env) {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(String(req.headers.authorization || ''));
  if (!m) return { error: 'missing' };
  const d = claves.abrir('access', m[1], env);
  // Sin identificador de conexión (los tokens de antes de poder desconectar desde la app): hay que volver a conectar
  if (
    !d ||
    d.aud !== config(env).recurso ||
    typeof d.u !== 'string' ||
    typeof d.r !== 'string' ||
    !conexion.valido(d.k)
  )
    return { error: 'invalid' };
  return { cuenta: { uid: d.u, rt: d.r, k: d.k, tz: d.tz, lang: d.lg } };
}

function sinPermiso(res, env, motivo) {
  const c = config(env);
  let valor = 'Bearer resource_metadata="' + c.base + '/.well-known/oauth-protected-resource/mcp", scope="tareas"';
  if (motivo === 'invalid')
    valor += ', error="invalid_token", error_description="The access token is invalid or expired"';
  enviar(
    res,
    401,
    { error: motivo === 'invalid' ? 'invalid_token' : 'unauthorized', error_description: 'Connect WHIDER to continue' },
    { 'WWW-Authenticate': valor }
  );
}

function inicializar(params, env) {
  const pedida = params && params.protocolVersion;
  const base = config(env).base;
  return {
    protocolVersion: VERSIONES.indexOf(pedida) >= 0 ? pedida : VERSIONES[0],
    capabilities: { tools: { listChanged: false } },
    serverInfo: {
      name: 'whider',
      title: 'WHIDER',
      version: PKG.version,
      websiteUrl: base,
      icons: ICONOS.map((i) => Object.assign({}, i, { src: base + i.src }))
    },
    instructions: INSTRUCCIONES
  };
}

/** Lo que se le explica a Claude cuando una herramienta no puede hacer su trabajo */
function explicar(e) {
  const code = (e && e.code) || '';
  if (code === 'uso') return e.message;
  if (code === 'nodata')
    return (
      'The connected WHIDER account (' +
      (e.email || 'unknown email') +
      ') has no data in the cloud yet, so nothing was changed. The user probably uses WHIDER with a different account: they can open WHIDER, check the account in Settings, and reconnect WHIDER in Claude with that one.'
    );
  if (code === 'permission')
    return "WHIDER's cloud refused access to this account. If the user signs in with email and password, their email has to be verified in WHIDER first.";
  if (code === 'conflict') return 'Another device was saving at the same time and nothing was changed. Try again.';
  if (code === 'size')
    return "The user's WHIDER data is over the 1 MB cloud limit, so nothing was changed. They can archive old completed tasks in WHIDER (Settings → Data).";
  if (code === 'quota') return "WHIDER's cloud is at its usage limit right now. Try again in a few minutes.";
  if (code === 'config') return 'The WHIDER server is not set up yet.';
  if (code === 'network' || code === 'server')
    return "WHIDER's cloud is not responding right now. Try again in a moment.";
  return 'Unexpected error in the WHIDER server. Try again.';
}

async function llamar(params, cuenta, deps) {
  const nombre = params && params.name;
  if (typeof nombre !== 'string') throw errorRpc(-32602, 'Missing tool name');
  const args = params.arguments === undefined || params.arguments === null ? {} : params.arguments;
  if (typeof args !== 'object' || Array.isArray(args)) throw errorRpc(-32602, 'arguments must be an object');
  if (!herramientas.definiciones().some((h) => h.name === nombre)) throw errorRpc(-32602, 'Unknown tool: ' + nombre);
  try {
    // ¿Sigue conectado? (si lo desconectaste en WHIDER: 401 y Claude te pide volver a conectar)
    await conexion.comprobar(cuenta, deps);
    const r = await herramientas.ejecutar(nombre, args, cuenta, deps);
    if (r === null) throw errorRpc(-32602, 'Unknown tool: ' + nombre);
    return { content: [{ type: 'text', text: JSON.stringify(r) }] };
  } catch (e) {
    if (e && (e.rpc || e.code === 'reconnect')) throw e;
    if (!e || e.code !== 'uso') console.warn('mcp: ' + nombre + ' ' + ((e && e.code) || (e && e.name) || 'error'));
    return { content: [{ type: 'text', text: explicar(e) }], isError: true };
  }
}

/** Responde un mensaje JSON-RPC (null si no hay que responder: notificaciones y respuestas) */
async function responder(msg, cuenta, env, deps) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg))
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  if (typeof msg.method !== 'string') {
    if ('result' in msg || 'error' in msg) return null;
    return {
      jsonrpc: '2.0',
      id: msg.id === undefined ? null : msg.id,
      error: { code: -32600, message: 'Invalid Request' }
    };
  }
  if (msg.id === undefined || msg.id === null) return null; // notificación (initialized, cancelled…)
  const id = msg.id;
  try {
    let result;
    if (msg.method === 'initialize') result = inicializar(msg.params, env);
    else if (msg.method === 'ping') result = {};
    else if (msg.method === 'tools/list') result = { tools: herramientas.definiciones() };
    else if (msg.method === 'tools/call') result = await llamar(msg.params, cuenta, deps);
    else throw errorRpc(-32601, 'Method not found: ' + msg.method);
    return { jsonrpc: '2.0', id, result };
  } catch (e) {
    if (e && e.code === 'reconnect') throw e;
    if (e && e.rpc) return { jsonrpc: '2.0', id, error: e.rpc };
    console.warn('mcp: ' + msg.method + ' ' + ((e && e.code) || 'error'));
    return { jsonrpc: '2.0', id, error: { code: -32603, message: 'Internal error' } };
  }
}

async function handler(req, res) {
  const env = handler.env || process.env;
  const deps = handler.deps || undefined;
  corsAbierto(res, 'POST, GET, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return enviar(res, 204);
  if (req.method !== 'POST')
    return enviar(res, 405, { error: 'method_not_allowed', error_description: 'Use POST' }, { Allow: 'POST, OPTIONS' });
  let auth;
  try {
    claves.claves(env); // sin WHIDER_MCP_CLAVE no hay inicio de sesión posible: mejor decirlo que pedir un token
    auth = cuentaDe(req, env);
  } catch (e) {
    if (e && e.code === 'config')
      return enviar(res, 503, {
        error: 'temporarily_unavailable',
        error_description: 'The server is not configured yet'
      });
    throw e;
  }
  if (auth.error) return sinPermiso(res, env, auth.error);
  const cuerpo = await leerCuerpo(req, 1024 * 1024);
  if (!cuerpo.ok || cuerpo.valor === undefined)
    return enviar(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  const lote = Array.isArray(cuerpo.valor);
  const mensajes = lote ? cuerpo.valor : [cuerpo.valor];
  if (!mensajes.length || mensajes.length > 20)
    return enviar(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
  try {
    const respuestas = [];
    // Uno detrás de otro: dos cambios a la vez sobre el mismo documento solo se harían esperar
    for (const m of mensajes) {
      const r = await responder(m, auth.cuenta, env, deps);
      if (r) respuestas.push(r);
    }
    if (!respuestas.length) return enviar(res, 202);
    return enviar(res, 200, lote ? respuestas : respuestas[0]);
  } catch (e) {
    if (e && e.code === 'reconnect') return sinPermiso(res, env, 'invalid');
    console.warn('mcp: ' + ((e && e.code) || 'error'));
    return enviar(res, 500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } });
  }
}

/** Solo para las pruebas: otro entorno (env) y otra red (deps.fetch, deps.urls, deps.Date) */
handler.env = null;
handler.deps = null;

module.exports = handler;
module.exports._internos = { inicializar, VERSIONES };
