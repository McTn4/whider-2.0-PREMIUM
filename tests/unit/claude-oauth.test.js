// El inicio de sesión de la conexión con Claude (api/oauth.js + servidor/oauth.js): metadatos, registro dinámico,
// la página /conectar/ (check y code), el canje del código con PKCE, la renovación y lo que no se debe poder hacer
// (otras redirecciones, códigos reutilizados o de otro cliente, tokens alterados o de otro tipo). Sin red de verdad.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../../api/oauth.js');
const oauth = require('../../servidor/oauth.js');
const claves = require('../../servidor/claves.js');
const nube = require('../../servidor/nube.js');
const { ENV, llamar, nubeFalsa } = require('./_claude.js');

const BASE = 'https://whider.com';
const RECURSO = BASE + '/mcp';
const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const LOCAL = 'http://localhost:33418/callback';
const RT = 'token-de-renovacion-de-prueba-1';
const RT_ROTADO = 'token-de-renovacion-de-prueba-1-nuevo';
const RT_SIN_VERIFICAR = 'token-de-renovacion-de-prueba-3';

let cuentas, red;
test.beforeEach(() => {
  cuentas = {
    [RT]: { uid: 'U1', email: 'cuenta@example.com', rota: RT_ROTADO },
    [RT_ROTADO]: { uid: 'U1', email: 'cuenta@example.com' },
    [RT_SIN_VERIFICAR]: { uid: 'U3', email: 'sin-verificar@example.com', provider: 'password', verified: false }
  };
  red = nubeFalsa({ cuentas });
  nube._sesiones.clear();
  oauth._usados.clear();
  handler.env = ENV;
  handler.deps = { fetch: red.fetch, env: ENV };
});
test.after(() => {
  handler.env = null;
  handler.deps = null;
});

const pkce = () => {
  const verifier = crypto.randomBytes(32).toString('base64url');
  return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') };
};
const pagina = (op, body, origen) =>
  llamar(handler, {
    method: 'POST',
    url: '/oauth/' + op,
    headers: { 'Content-Type': 'application/json', Origin: origen === undefined ? BASE : origen },
    body: JSON.stringify(body)
  });
const formulario = (campos, cabeceras) =>
  llamar(handler, {
    method: 'POST',
    url: '/api/oauth?op=token',
    headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, cabeceras || {}),
    body: new URLSearchParams(campos).toString()
  });
async function registrar(meta) {
  const r = await llamar(handler, {
    method: 'POST',
    url: '/oauth/register',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(meta)
  });
  return r;
}
const publico = async (uris) =>
  (await registrar({ redirect_uris: uris || [CLAUDE], client_name: 'Claude', token_endpoint_auth_method: 'none' }))
    .json;
const peticion = (cliente, p, extra) =>
  Object.assign(
    {
      response_type: 'code',
      client_id: cliente.client_id,
      redirect_uri: cliente.redirect_uris[0],
      state: 'estado-123',
      code_challenge: p.challenge,
      code_challenge_method: 'S256',
      scope: 'tareas offline_access',
      resource: RECURSO
    },
    extra || {}
  );
/** «Permitir» en /conectar/ → el código que llega a Claude */
async function codigo(cliente, p, extra) {
  const r = await pagina(
    'code',
    Object.assign(peticion(cliente, p), { rt: RT, tz: 'Europe/Madrid', lang: 'es' }, extra || {})
  );
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const u = new URL(r.json.redirect);
  return { url: u, code: u.searchParams.get('code') };
}

test('metadatos: el recurso señala a este mismo dominio, que publica sus puntos', async () => {
  const prm = await llamar(handler, { url: '/.well-known/oauth-protected-resource/mcp' });
  assert.equal(prm.status, 200);
  assert.deepEqual(prm.json, {
    resource: RECURSO,
    authorization_servers: [BASE],
    scopes_supported: ['tareas', 'offline_access'],
    bearer_methods_supported: ['header'],
    resource_name: 'WHIDER'
  });
  assert.equal(prm.headers['access-control-allow-origin'], '*');
  assert.equal(prm.headers['cache-control'], 'public, max-age=300');
  const reescrita = await llamar(handler, { url: '/api/oauth?op=prm' });
  assert.deepEqual(reescrita.json, prm.json);
  const as = await llamar(handler, { url: '/.well-known/oauth-authorization-server' });
  assert.equal(as.status, 200);
  assert.equal(as.json.issuer, BASE);
  assert.equal(as.json.authorization_endpoint, BASE + '/conectar/');
  assert.equal(as.json.token_endpoint, BASE + '/oauth/token');
  assert.equal(as.json.registration_endpoint, BASE + '/oauth/register');
  assert.deepEqual(as.json.code_challenge_methods_supported, ['S256']);
  assert.deepEqual(as.json.grant_types_supported, ['authorization_code', 'refresh_token']);
  assert.equal(as.json.client_id_metadata_document_supported, true);
  assert.equal((await llamar(handler, { method: 'POST', url: '/api/oauth?op=as' })).status, 405);
  assert.equal((await llamar(handler, { method: 'OPTIONS', url: '/oauth/token' })).status, 204);
  assert.equal((await llamar(handler, { url: '/api/oauth?op=otra' })).status, 405);
  assert.equal((await llamar(handler, { method: 'POST', url: '/api/oauth?op=otra', body: '{}' })).status, 404);
  // Otra dirección pública (WHIDER_MCP_BASE), sin la barra final
  handler.env = Object.assign({}, ENV, { WHIDER_MCP_BASE: 'https://pruebas.example.com/' });
  const otra = await llamar(handler, { url: '/.well-known/oauth-protected-resource' });
  assert.equal(otra.json.resource, 'https://pruebas.example.com/mcp');
});

test('operacion: por la reescritura de vercel.json (?op=) o por la propia dirección', () => {
  const op = (url) => handler._internos.operacion({ url });
  assert.equal(op('/api/oauth?op=token'), 'token');
  assert.equal(op('/oauth/register'), 'register');
  assert.equal(op('/oauth/check/'), 'check');
  assert.equal(op('/.well-known/oauth-protected-resource'), 'prm');
  assert.equal(op('/.well-known/oauth-protected-resource/mcp'), 'prm');
  assert.equal(op('/.well-known/oauth-authorization-server'), 'as');
  assert.equal(op('/oauth/borrar'), '');
});

test('vercel.json: las cabeceras de seguridad de /conectar/ y /cuenta/ cubren la propia página', () => {
  const conf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'vercel.json'), 'utf8'));
  const regla = conf.headers.find((h) => h.headers.some((x) => x.key === 'X-Frame-Options'));
  assert.ok(regla, 'falta la regla de cabeceras de /conectar/ y /cuenta/');
  // Vercel compila las rutas en modo estricto: «/conectar/:path*» no casa con «/conectar/» (la barra final sin nada
  // detrás) y la página se quedaba sin estas cabeceras; por eso la regla es una expresión regular
  assert.doesNotMatch(regla.source, /:[a-z]+\*/i);
  const re = new RegExp('^' + regla.source + '$');
  for (const ruta of ['/conectar', '/conectar/', '/conectar/index.html', '/cuenta', '/cuenta/', '/cuenta/index.html'])
    assert.match(ruta, re);
  for (const ruta of ['/conectarse', '/cuentas']) assert.doesNotMatch(ruta, re);
  const nombres = regla.headers.map((x) => x.key);
  for (const k of ['Cache-Control', 'Content-Security-Policy', 'Referrer-Policy', 'X-Content-Type-Options']) {
    assert.ok(nombres.includes(k), k);
  }
});

test('registro dinámico: Claude y programas del propio ordenador, nada más', async () => {
  const r = await registrar({ redirect_uris: [CLAUDE], client_name: 'Claude', token_endpoint_auth_method: 'none' });
  assert.equal(r.status, 201);
  assert.match(r.json.client_id, /^wcl_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.equal(r.json.client_secret, undefined);
  assert.equal(r.json.token_endpoint_auth_method, 'none');
  assert.deepEqual(r.json.grant_types, ['authorization_code', 'refresh_token']);
  assert.equal(r.json.client_name, 'Claude');
  assert.equal(r.headers['access-control-allow-origin'], '*');
  // Sin método, el de RFC 7591: client_secret_basic, con su secreto
  const conSecreto = await registrar({ redirect_uris: ['https://claude.com/api/mcp/auth_callback'] });
  assert.equal(conSecreto.status, 201);
  assert.equal(conSecreto.json.token_endpoint_auth_method, 'client_secret_basic');
  assert.match(conSecreto.json.client_secret, /^[A-Za-z0-9_-]{40,}$/);
  assert.equal(conSecreto.json.client_secret_expires_at, 0);
  const local = await registrar({
    redirect_uris: [LOCAL, 'http://127.0.0.1:6274/oauth/callback', 'http://[::1]:8080/cb']
  });
  assert.equal(local.status, 201);
  for (const mala of [
    'https://evil.example.com/callback',
    'http://localhost.evil.example.com/cb',
    'https://claude.ai.evil.example.com/api/mcp/auth_callback',
    'https://claude.ai/api/mcp/otra',
    'http://claude.ai/api/mcp/auth_callback',
    'https://localhost:3000/cb',
    'http://localhost:3000/cb#fragmento',
    'javascript:alert(1)',
    'no es una dirección'
  ]) {
    const x = await registrar({ redirect_uris: [mala] });
    assert.equal(x.status, 400, mala);
    assert.equal(x.json.error, 'invalid_redirect_uri', mala);
  }
  assert.equal((await registrar({ redirect_uris: [] })).json.error, 'invalid_redirect_uri');
  assert.equal(
    (await registrar({ redirect_uris: [CLAUDE], grant_types: ['client_credentials'] })).json.error,
    'invalid_client_metadata'
  );
  assert.equal(
    (await registrar({ redirect_uris: [CLAUDE], token_endpoint_auth_method: 'private_key_jwt' })).json.error,
    'invalid_client_metadata'
  );
  assert.equal(
    (await registrar({ redirect_uris: [CLAUDE], response_types: ['token'] })).json.error,
    'invalid_client_metadata'
  );
  assert.equal((await registrar([CLAUDE])).json.error, 'invalid_client_metadata');
  // Otras redirecciones exactas solo si se configuran
  handler.env = Object.assign({}, ENV, { WHIDER_MCP_REDIRECCIONES: 'https://app.example.com/callback' });
  assert.equal((await registrar({ redirect_uris: ['https://app.example.com/callback'] })).status, 201);
  assert.equal((await registrar({ redirect_uris: ['https://app.example.com/callback2'] })).status, 400);
});

test('el identificador de cliente va firmado: no se puede fabricar ni retocar', async () => {
  const c = await publico();
  assert.notEqual((await publico()).client_id, c.client_id, 'cada registro, el suyo');
  assert.equal(oauth.leerCliente(c.client_id, ENV).nombre, 'Claude');
  const [cuerpo, firma] = c.client_id.slice(4).split('.');
  const datos = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
  datos.r = ['https://evil.example.com/cb'];
  const falso = 'wcl_' + Buffer.from(JSON.stringify(datos)).toString('base64url') + '.' + firma;
  assert.equal(oauth.leerCliente(falso, ENV), null);
  assert.equal(
    oauth.leerCliente(
      c.client_id,
      Object.assign({}, ENV, { WHIDER_MCP_CLAVE: 'otra-clave-distinta-de-la-de-las-pruebas' })
    ),
    null
  );
  assert.equal(oauth.leerCliente('wcl_x.y', ENV), null);
  assert.equal(oauth.leerCliente(42, ENV), null);
});

test('/oauth/check: comprueba la petición y dice quién la hace (sin vincular nada todavía)', async () => {
  const c = await publico();
  const p = pkce();
  const r = await pagina('check', peticion(c, p));
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.client, { name: 'Claude', claude: true });
  assert.equal(r.json.redirect_host, 'claude.ai');
  const cancelar = new URL(r.json.cancel);
  assert.equal(cancelar.origin + cancelar.pathname, CLAUDE);
  assert.equal(cancelar.searchParams.get('error'), 'access_denied');
  assert.equal(cancelar.searchParams.get('state'), 'estado-123');
  assert.equal(cancelar.searchParams.get('iss'), BASE);
  assert.equal(r.headers['access-control-allow-origin'], undefined, 'solo para la propia web');
  // Cliente o redirección que no valen: no se vuelve a ninguna parte
  const desconocido = await pagina('check', peticion({ client_id: 'wcl_x.y', redirect_uris: [CLAUDE] }, p));
  assert.equal(desconocido.status, 400);
  assert.deepEqual(
    [desconocido.json.error, desconocido.json.mostrar, desconocido.json.redirect],
    ['invalid_client', true, undefined]
  );
  const otraVuelta = await pagina('check', peticion(c, p, { redirect_uri: LOCAL }));
  assert.deepEqual([otraVuelta.json.error, otraVuelta.json.mostrar], ['invalid_request', true]);
  // Lo demás vuelve al cliente con el error
  const vuelta = async (extra, error) => {
    const x = await pagina('check', peticion(c, p, extra));
    assert.equal(x.status, 400);
    const u = new URL(x.json.redirect);
    assert.equal(u.searchParams.get('error'), error, JSON.stringify(extra));
    assert.equal(u.searchParams.get('state'), 'estado-123');
  };
  await vuelta({ code_challenge: undefined }, 'invalid_request');
  await vuelta({ code_challenge: 'corto' }, 'invalid_request');
  await vuelta({ code_challenge_method: 'plain' }, 'invalid_request');
  await vuelta({ response_type: 'token' }, 'unsupported_response_type');
  await vuelta({ resource: 'https://otro.example.com/mcp' }, 'invalid_target');
  for (const resource of [RECURSO, BASE, undefined])
    assert.equal((await pagina('check', peticion(c, p, { resource }))).status, 200);
  // Desde otra web, no
  assert.equal((await pagina('check', peticion(c, p), 'https://evil.example.com')).status, 403);
});

test('/oauth/check: clientes con ficha en su dirección y programas del propio ordenador', async () => {
  const p = pkce();
  const ficha = { client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata', redirect_uris: [CLAUDE] };
  const r = await pagina('check', peticion(ficha, p));
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.client, { name: 'Claude', claude: true });
  const c = await publico([LOCAL]);
  const local = await pagina('check', peticion(c, p));
  assert.deepEqual(local.json.client, { name: 'Claude', claude: false });
  assert.equal(local.json.redirect_host, 'localhost:33418');
  const ajena = await pagina(
    'check',
    peticion({ client_id: 'https://evil.example.com/client.json', redirect_uris: ['https://evil.example.com/cb'] }, p)
  );
  assert.equal(ajena.json.mostrar, true);
});

test('flujo completo: código de un solo uso con PKCE → tokens → renovación', async () => {
  const c = await publico();
  const p = pkce();
  const { url, code } = await codigo(c, p);
  assert.equal(url.origin + url.pathname, CLAUDE);
  assert.equal(url.searchParams.get('state'), 'estado-123');
  assert.equal(url.searchParams.get('iss'), BASE);
  assert.match(code, /^whc1\./);
  const canje = {
    grant_type: 'authorization_code',
    code,
    code_verifier: p.verifier,
    client_id: c.client_id,
    redirect_uri: CLAUDE,
    resource: RECURSO
  };
  const r = await formulario(canje);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.token_type, 'Bearer');
  assert.equal(r.json.expires_in, 3600);
  assert.equal(r.json.scope, 'tareas offline_access');
  assert.match(r.json.access_token, /^wha1\./);
  assert.match(r.json.refresh_token, /^whr1\./);
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.equal(r.headers.pragma, 'no-cache');
  // Dentro va la sesión (ya renovada por Google), la zona horaria y el idioma; por fuera no se ve nada
  const acceso = claves.abrir('access', r.json.access_token, ENV);
  assert.equal(acceso.u, 'U1');
  assert.equal(acceso.r, RT_ROTADO);
  assert.equal(acceso.tz, 'Europe/Madrid');
  assert.equal(acceso.lg, 'es');
  assert.equal(acceso.aud, RECURSO);
  const crudo = Buffer.from(r.json.access_token.slice(5), 'base64url').toString('latin1');
  assert.ok(!crudo.includes(RT_ROTADO) && !crudo.includes('Europe/Madrid'));
  // El código solo vale una vez
  const otraVez = await formulario(canje);
  assert.deepEqual([otraVez.status, otraVez.json.error], [400, 'invalid_grant']);
  assert.match(otraVez.json.error_description, /already used/);
  // Renovación: tokens nuevos con la sesión que devuelva Google
  const nuevo = await formulario({
    grant_type: 'refresh_token',
    refresh_token: r.json.refresh_token,
    client_id: c.client_id
  });
  assert.equal(nuevo.status, 200, JSON.stringify(nuevo.json));
  assert.equal(claves.abrir('access', nuevo.json.access_token, ENV).r, RT_ROTADO);
  // Si la sesión de WHIDER deja de valer (se cerró, se borró la cuenta…), hay que volver a conectar
  delete cuentas[RT_ROTADO];
  const fuera = await formulario({
    grant_type: 'refresh_token',
    refresh_token: r.json.refresh_token,
    client_id: c.client_id
  });
  assert.deepEqual([fuera.status, fuera.json.error], [400, 'invalid_grant']);
  assert.match(fuera.json.error_description, /connect again/);
});

/** Código → tokens (el canje que hace Claude) */
async function canjear(c, p) {
  const { code } = await codigo(c, p);
  const r = await formulario({
    grant_type: 'authorization_code',
    code,
    code_verifier: p.verifier,
    client_id: c.client_id
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
const renovar = (c, refresh) =>
  formulario({ grant_type: 'refresh_token', refresh_token: refresh, client_id: c.client_id });

test('cada conexión queda apuntada en la cuenta (Ajustes → Claude) y sus tokens llevan su identificador', async () => {
  const antes = Date.now();
  const c = await publico();
  const t = await canjear(c, pkce());
  const k = claves.abrir('access', t.access_token, ENV).k;
  assert.match(k, /^c[0-9a-f]{16}$/);
  assert.equal(claves.abrir('refresh', t.refresh_token, ENV).k, k);
  const apuntada = red.conexiones('U1').clientes[k];
  assert.deepEqual([apuntada.nombre, apuntada.tipo, apuntada.uso], ['Claude', 'claude', undefined]);
  assert.ok(apuntada.desde >= antes && apuntada.desde <= Date.now(), 'desde: la hora del servidor al canjear');
  // Claude Code (un programa de tu ordenador) se apunta aparte, con el nombre con el que se registró
  const local = (
    await registrar({ redirect_uris: [LOCAL], client_name: 'Claude Code', token_endpoint_auth_method: 'none' })
  ).json;
  const t2 = await canjear(local, pkce());
  const k2 = claves.abrir('access', t2.access_token, ENV).k;
  assert.notEqual(k2, k);
  assert.deepEqual(
    [red.conexiones('U1').clientes[k2].nombre, red.conexiones('U1').clientes[k2].tipo],
    ['Claude Code', 'local']
  );
  // La renovación mantiene la misma conexión
  const nuevo = await renovar(c, t.refresh_token);
  assert.equal(nuevo.status, 200, JSON.stringify(nuevo.json));
  assert.equal(claves.abrir('access', nuevo.json.access_token, ENV).k, k);
  assert.equal(Object.keys(red.conexiones('U1').clientes).length, 2, 'renovar no apunta otra');
});

test('desconectar en la app: la renovación ya no da tokens (Claude pide volver a conectar)', async () => {
  const c = await publico();
  const t = await canjear(c, pkce());
  const k = claves.abrir('access', t.access_token, ENV).k;
  const otro = await canjear(c, pkce());
  red.desconectar('U1', k);
  const fuera = await renovar(c, t.refresh_token);
  assert.deepEqual([fuera.status, fuera.json.error], [400, 'invalid_grant']);
  assert.match(fuera.json.error_description, /disconnected from the app: connect again/);
  assert.equal((await renovar(c, otro.refresh_token)).status, 200, 'las demás conexiones siguen');
  red.desconectar('U1'); // «Desconectar Claude»: todas
  assert.equal((await renovar(c, otro.refresh_token)).json.error, 'invalid_grant');
  // Volver a conectar apunta una conexión nueva
  const de = await canjear(c, pkce());
  assert.equal((await renovar(c, de.refresh_token)).status, 200);
});

test('tokens de antes de poder desconectar desde la app (sin identificador): hay que volver a conectar', async () => {
  const c = await publico();
  const viejo = claves.sellar(
    'refresh',
    {
      u: 'U1',
      r: RT_ROTADO,
      ci: c.client_id,
      sc: 'tareas',
      tz: 'Europe/Madrid',
      lg: 'es',
      aud: RECURSO,
      exp: Date.now() + 60000
    },
    ENV
  );
  const r = await renovar(c, viejo);
  assert.deepEqual([r.status, r.json.error], [400, 'invalid_grant']);
});

test('si la nube no responde al canjear: 503 sin tokens, y el mismo código se puede volver a intentar', async () => {
  const c = await publico();
  const p = pkce();
  const { code } = await codigo(c, p);
  const canje = { grant_type: 'authorization_code', code, code_verifier: p.verifier, client_id: c.client_id };
  red.estado.fallarFirestore = 503;
  const caida = await formulario(canje);
  assert.deepEqual([caida.status, caida.json.error], [503, 'temporarily_unavailable']);
  assert.equal(caida.json.access_token, undefined);
  assert.equal(red.conexiones('U1'), null);
  const bien = await formulario(canje);
  assert.equal(bien.status, 200, JSON.stringify(bien.json));
  assert.equal((await formulario(canje)).json.error, 'invalid_grant', 'y después ya no');
});

test('las conexiones sin usar en 90 días se borran al apuntar otra, y nunca hay más de 10', async () => {
  const dia = 24 * 3600 * 1000;
  const ahora = Date.now();
  /** @type {Record<string, any>} */
  const clientes = {
    c0000000000000099: { nombre: 'Claude', tipo: 'claude', desde: ahora - 200 * dia, uso: ahora - 91 * dia }
  };
  for (let i = 1; i <= 10; i++)
    clientes['c' + String(i).padStart(16, '0')] = {
      nombre: 'Claude',
      tipo: 'claude',
      desde: ahora - 30 * dia,
      uso: ahora - i * dia
    };
  red = nubeFalsa({ cuentas, conexiones: { U1: { clientes, otro: 'se conserva' } } });
  handler.deps = { fetch: red.fetch, env: ENV };
  const t = await canjear(await publico(), pkce());
  const k = claves.abrir('access', t.access_token, ENV).k;
  const quedan = red.conexiones('U1');
  assert.equal(quedan.otro, 'se conserva', 'solo se tocan las conexiones');
  assert.equal(Object.keys(quedan.clientes).length, 10);
  assert.ok(quedan.clientes[k], 'la nueva');
  assert.equal(quedan.clientes.c0000000000000099, undefined, '91 días sin usarse');
  assert.equal(quedan.clientes.c0000000000000010, undefined, 'la menos usada, para que quepa la nueva');
  assert.ok(quedan.clientes.c0000000000000001 && quedan.clientes.c0000000000000009);
});

test('el código no sirve sin el verificador, a otro cliente, con otra vuelta ni caducado', async () => {
  const c = await publico();
  const otro = await publico();
  const p = pkce();
  const prueba = async (cambios, descripcion) => {
    const { code } = await codigo(c, p);
    const r = await formulario(
      Object.assign(
        { grant_type: 'authorization_code', code, code_verifier: p.verifier, client_id: c.client_id },
        cambios
      )
    );
    assert.equal(r.json.error, 'invalid_grant', JSON.stringify(cambios));
    assert.match(r.json.error_description, descripcion);
  };
  await prueba({ code_verifier: pkce().verifier }, /PKCE/);
  await prueba({ code_verifier: '' }, /PKCE/);
  await prueba({ client_id: otro.client_id }, /another client/);
  await prueba({ redirect_uri: 'https://claude.com/api/mcp/auth_callback' }, /redirect_uri/);
  const { code } = await codigo(c, p);
  assert.equal(claves.abrir('code', code, ENV, Date.now() + oauth.VIDA.code + 1000), null, 'caduca a los 5 minutos');
  assert.ok(claves.abrir('code', code, ENV));
  const alterado = code.slice(0, -3) + (code.slice(-3) === 'AAA' ? 'BBB' : 'AAA');
  assert.equal(
    (
      await formulario({
        grant_type: 'authorization_code',
        code: alterado,
        code_verifier: p.verifier,
        client_id: c.client_id
      })
    ).json.error,
    'invalid_grant'
  );
  const recurso = await formulario({
    grant_type: 'authorization_code',
    code,
    code_verifier: p.verifier,
    client_id: c.client_id,
    resource: 'https://otro.example.com/mcp'
  });
  assert.equal(recurso.json.error, 'invalid_target');
  assert.equal(
    (await formulario({ grant_type: 'password', client_id: c.client_id })).json.error,
    'unsupported_grant_type'
  );
  assert.equal((await formulario({ grant_type: 'authorization_code', code, client_id: 'wcl_x.y' })).status, 401);
});

test('clientes con secreto: Basic o client_secret_post, y nunca sin él', async () => {
  const c = (await registrar({ redirect_uris: [CLAUDE], client_name: 'Claude' })).json;
  const p = pkce();
  const canje = async (cabeceras, extra) => {
    const { code } = await codigo(c, p);
    return formulario(
      Object.assign({ grant_type: 'authorization_code', code, code_verifier: p.verifier }, extra),
      cabeceras
    );
  };
  const basic = (id, secreto) => ({
    Authorization: 'Basic ' + Buffer.from(encodeURIComponent(id) + ':' + encodeURIComponent(secreto)).toString('base64')
  });
  assert.equal((await canje(basic(c.client_id, c.client_secret))).status, 200);
  assert.equal((await canje({}, { client_id: c.client_id, client_secret: c.client_secret })).status, 200);
  const mal = await canje(basic(c.client_id, 'secreto-equivocado'));
  assert.deepEqual([mal.status, mal.json.error], [401, 'invalid_client']);
  assert.equal(mal.headers['www-authenticate'], 'Basic realm="WHIDER"');
  assert.equal((await canje({}, { client_id: c.client_id })).status, 401);
});

test('tokens de otro tipo o alterados no valen', async () => {
  const c = await publico();
  const p = pkce();
  const { code } = await codigo(c, p);
  const r = (
    await formulario({ grant_type: 'authorization_code', code, code_verifier: p.verifier, client_id: c.client_id })
  ).json;
  const conAcceso = await formulario({
    grant_type: 'refresh_token',
    refresh_token: r.access_token,
    client_id: c.client_id
  });
  assert.equal(conAcceso.json.error, 'invalid_grant');
  const cambiado = 'whr1.' + r.access_token.slice(5);
  assert.equal(claves.abrir('refresh', cambiado, ENV), null, 'el tipo va cifrado como dato asociado');
  const otro = await publico();
  const deOtro = await formulario({
    grant_type: 'refresh_token',
    refresh_token: r.refresh_token,
    client_id: otro.client_id
  });
  assert.match(deOtro.json.error_description, /another client/);
  assert.equal(
    claves.abrir('access', r.access_token, Object.assign({}, ENV, { WHIDER_MCP_CLAVE: 'x'.repeat(40) })),
    null
  );
});

test('/oauth/code: cuenta sin verificar, sesión caducada, zona horaria rara y nube caída', async () => {
  const c = await publico();
  const p = pkce();
  const sinVerificar = await pagina('code', Object.assign(peticion(c, p), { rt: RT_SIN_VERIFICAR }));
  assert.deepEqual(
    [sinVerificar.status, sinVerificar.json.error, sinVerificar.json.mostrar],
    [400, 'unverified', true]
  );
  const caducada = await pagina('code', Object.assign(peticion(c, p), { rt: 'token-que-google-ya-no-reconoce' }));
  assert.equal(caducada.json.error, 'login_required');
  assert.equal((await pagina('code', Object.assign(peticion(c, p), { rt: 'corto' }))).json.error, 'login_required');
  const { code } = await codigo(c, p, { tz: 'Marte/Base', lang: 'fr' });
  const d = claves.abrir('code', code, ENV);
  assert.deepEqual([d.tz, d.lg], ['Europe/Madrid', 'es']);
  assert.equal(
    (await pagina('code', Object.assign(peticion(c, p), { rt: RT }), 'https://evil.example.com')).status,
    403
  );
  handler.deps = {
    env: ENV,
    fetch: async () => {
      throw new Error('sin red');
    }
  };
  const caida = await pagina('code', Object.assign(peticion(c, p), { rt: RT }));
  assert.deepEqual([caida.status, caida.json.error], [503, 'temporarily_unavailable']);
});

test('sin WHIDER_MCP_CLAVE (o demasiado corta) no se emite nada', async () => {
  handler.env = {};
  const r = await registrar({ redirect_uris: [CLAUDE] });
  assert.deepEqual([r.status, r.json.error], [503, 'temporarily_unavailable']);
  handler.env = { WHIDER_MCP_CLAVE: 'corta' };
  assert.equal((await registrar({ redirect_uris: [CLAUDE] })).status, 503);
  assert.throws(
    () => claves.sellar('access', {}, {}),
    (e) => e.code === 'config'
  );
  // Los metadatos sí se publican (no llevan nada secreto)
  assert.equal((await llamar(handler, { url: '/.well-known/oauth-authorization-server' })).status, 200);
});

test('redireccionValida: solo Claude y el propio ordenador', () => {
  assert.equal(oauth.redireccionValida(CLAUDE), true);
  assert.equal(oauth.redireccionValida('https://claude.com/api/mcp/auth_callback'), true);
  assert.equal(oauth.redireccionValida('http://127.0.0.1:1/x'), true);
  assert.equal(oauth.redireccionValida('https://claude.ai/api/mcp/auth_callback?x=1'), false);
  assert.equal(oauth.redireccionValida('http://user:pass@localhost/x'), false);
  assert.equal(oauth.redireccionValida('http://localhost/' + 'x'.repeat(600)), false);
  assert.equal(oauth.redireccionValida(null), false);
});
