// @ts-check
/**
 * WHIDER · Conexión con Claude: los puntos del inicio de sesión (vercel.json los publica en estas direcciones).
 *
 *   GET  /.well-known/oauth-protected-resource[/mcp]   metadatos del recurso (RFC 9728)
 *   GET  /.well-known/oauth-authorization-server      metadatos del servidor de autorización (RFC 8414)
 *   POST /oauth/register                              registro dinámico de clientes (RFC 7591)
 *   POST /oauth/token                                 código → tokens, y renovación
 *   POST /oauth/check                                 (la página /conectar/) ¿la petición es válida? ¿quién la hace?
 *   POST /oauth/code                                  (la página /conectar/) «Permitir»: adónde volver con el código
 *
 * La lógica está en servidor/oauth.js; aquí solo va HTTP. Necesita la variable de entorno WHIDER_MCP_CLAVE.
 * Pruebas: tests/unit/claude-oauth.test.js.
 */
'use strict';
const oauth = require('../servidor/oauth.js');
const { config } = require('../servidor/config.js');
const { leerCuerpo, enviar, corsAbierto, consulta } = require('../servidor/http.js');

const RUTAS = [
  [/\/\.well-known\/oauth-protected-resource(\/mcp)?\/?$/, 'prm'],
  [/\/\.well-known\/oauth-authorization-server\/?$/, 'as'],
  [/\/oauth\/(register|token|check|code)\/?$/, null]
];

/** Qué se pide: ?op=… (lo añade la reescritura) o la propia dirección */
function operacion(req) {
  const op = consulta(req).get('op');
  if (op) return op;
  const ruta = String(req.url || '').split('?')[0];
  for (const [re, nombre] of RUTAS) {
    const m = /** @type {RegExp} */ (re).exec(ruta);
    if (m) return nombre || m[1];
  }
  return '';
}

/** Las peticiones de /conectar/ tienen que venir de la propia web */
function mismoOrigen(req, env) {
  const origen = String(req.headers.origin || '');
  if (!origen) return true;
  try {
    return new URL(origen).origin === new URL(config(env).base).origin;
  } catch (e) {
    return false;
  }
}

async function handler(req, res) {
  const env = handler.env || process.env;
  const deps = handler.deps || undefined;
  const op = operacion(req);
  const publica = op === 'prm' || op === 'as' || op === 'register' || op === 'token';
  if (publica) corsAbierto(res, 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return enviar(res, 204);
  try {
    if (op === 'prm' || op === 'as') {
      if (req.method !== 'GET' && req.method !== 'HEAD')
        return enviar(res, 405, { error: 'method_not_allowed' }, { Allow: 'GET' });
      return enviar(res, 200, op === 'prm' ? oauth.metadatosRecurso(env) : oauth.metadatosServidor(env), {
        'Cache-Control': 'public, max-age=300'
      });
    }
    if (req.method !== 'POST') return enviar(res, 405, { error: 'method_not_allowed' }, { Allow: 'POST' });
    const cuerpo = await leerCuerpo(req, 64 * 1024);
    if (!cuerpo.ok) return enviar(res, 400, { error: 'invalid_request', error_description: 'Unreadable body' });
    const p = cuerpo.valor && typeof cuerpo.valor === 'object' ? cuerpo.valor : {};

    if (op === 'register') {
      const r = oauth.registrar(cuerpo.valor, env);
      return enviar(res, r.estado, r.cuerpo);
    }
    if (op === 'token') {
      const r = await oauth.token(p, req.headers.authorization, env, deps);
      /** @type {Record<string, string>} */
      const h = { Pragma: 'no-cache' };
      if (r.estado === 401) h['WWW-Authenticate'] = 'Basic realm="WHIDER"';
      return enviar(res, r.estado, r.cuerpo, h);
    }
    if (op === 'check' || op === 'code') {
      if (!mismoOrigen(req, env)) return enviar(res, 403, { error: 'forbidden' });
      if (op === 'check') {
        const v = oauth.validarPeticion(p, env);
        if (!v.ok) return enviar(res, 400, v);
        return enviar(res, 200, {
          ok: true,
          client: { name: v.cliente.nombre, claude: v.claude },
          redirect_host: new URL(p.redirect_uri).host,
          cancel: v.cancelar
        });
      }
      const r = await oauth.emitirCodigo(p, env, deps);
      return enviar(res, r.ok ? 200 : 400, r);
    }
    return enviar(res, 404, { error: 'not_found' });
  } catch (e) {
    const code = (e && e.code) || 'server';
    console.warn('oauth: ' + op + ' ' + code);
    if (code === 'config')
      return enviar(res, 503, {
        error: 'temporarily_unavailable',
        error_description: 'The server is not configured yet'
      });
    if (code === 'network' || code === 'server' || code === 'quota')
      return enviar(res, 503, {
        error: 'temporarily_unavailable',
        error_description: "WHIDER's cloud is not responding. Try again."
      });
    return enviar(res, 500, { error: 'server_error' });
  }
}

/** Solo para las pruebas: otro entorno (env) y otra red (deps.fetch, deps.urls) */
handler.env = null;
handler.deps = null;

module.exports = handler;
module.exports._internos = { operacion };
