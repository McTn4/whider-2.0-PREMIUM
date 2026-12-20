// @ts-check
/**
 * WHIDER · Conexión con Claude: utilidades HTTP comunes a /mcp y a los puntos del inicio de sesión (/oauth/…).
 */
'use strict';

/**
 * El cuerpo de la petición: { ok: true, valor } o { ok: false } si no se puede leer (JSON mal escrito o demasiado
 * grande). Acepta JSON y formularios (application/x-www-form-urlencoded, el formato del punto de los tokens).
 * En Vercel, req.body ya viene leído (y es un «getter» que falla si el JSON está mal escrito).
 * @param {any} req
 * @param {number} [max]
 * @returns {Promise<{ ok: boolean, valor?: any }>}
 */
function leerCuerpo(req, max) {
  const limite = max || 256 * 1024;
  const tipo = String((req.headers && req.headers['content-type']) || '').toLowerCase();
  /** @param {string} s */
  const interpretar = (s) => {
    if (s.length > limite) return { ok: false };
    if (tipo.indexOf('application/x-www-form-urlencoded') >= 0)
      return { ok: true, valor: Object.fromEntries(new URLSearchParams(s)) };
    if (!s.trim()) return { ok: true, valor: undefined };
    try {
      return { ok: true, valor: JSON.parse(s) };
    } catch (e) {
      return { ok: false };
    }
  };
  let listo;
  try {
    listo = req.body;
  } catch (e) {
    return Promise.resolve({ ok: false });
  }
  if (listo !== undefined && listo !== null) {
    if (Buffer.isBuffer(listo)) return Promise.resolve(interpretar(listo.toString('utf8')));
    if (typeof listo === 'string') return Promise.resolve(interpretar(listo));
    if (typeof listo === 'object') return Promise.resolve({ ok: true, valor: listo });
  }
  if (typeof req.on !== 'function') return Promise.resolve({ ok: true, valor: undefined });
  return new Promise((resolve) => {
    /** @type {Buffer[]} */
    const trozos = [];
    let n = 0,
      acabado = false;
    req.on('data', (c) => {
      if (acabado) return;
      n += c.length;
      if (n > limite) {
        acabado = true;
        resolve({ ok: false });
        try {
          req.destroy();
        } catch (e) {
          /* ya cerrada */
        }
      } else trozos.push(Buffer.from(c));
    });
    req.on('end', () => {
      if (!acabado) resolve(interpretar(Buffer.concat(trozos).toString('utf8')));
    });
    req.on('error', () => {
      if (!acabado) resolve({ ok: false });
    });
  });
}

/**
 * Responde: JSON (objeto) o nada (204/202). Nunca se guarda en ninguna caché salvo que se diga.
 * @param {any} res
 * @param {number} estado
 * @param {any} [cuerpo]
 * @param {Record<string, string>} [cabeceras]
 */
function enviar(res, estado, cuerpo, cabeceras) {
  res.statusCode = estado;
  /** @type {Record<string, string>} */
  const h = Object.assign({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, cabeceras || {});
  if (cuerpo !== undefined && !h['Content-Type']) h['Content-Type'] = 'application/json; charset=utf-8';
  Object.keys(h).forEach((k) => res.setHeader(k, h[k]));
  res.end(cuerpo === undefined ? undefined : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo));
}

/**
 * CORS abierto: lo que se sirve aquí se protege con tokens en la cabecera Authorization (nunca con cookies), así que
 * cualquier cliente de MCP puede llamarlo desde un navegador (por ejemplo, el inspector de MCP).
 * @param {any} res
 * @param {string} metodos
 */
function corsAbierto(res, metodos) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', metodos);
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID'
  );
  res.setHeader('Access-Control-Expose-Headers', 'WWW-Authenticate, Mcp-Session-Id, MCP-Protocol-Version');
  res.setHeader('Access-Control-Max-Age', '86400');
}

/** Parámetros de la dirección (también los que añade una reescritura de vercel.json) */
function consulta(req) {
  try {
    return new URL(String(req.url || '/'), 'http://x').searchParams;
  } catch (e) {
    return new URLSearchParams();
  }
}

module.exports = { leerCuerpo, enviar, corsAbierto, consulta };
