// El servidor MCP (api/mcp.js): sin token responde 401 con la dirección de los metadatos (así Claude abre el inicio de
// sesión), negocia la versión del protocolo, lista y ejecuta las herramientas con la cuenta del token, comprueba que la
// conexión sigue apuntada (desconectar en Ajustes → Claude corta al momento) y responde bien a lo raro
// (notificaciones, lotes, JSON mal escrito, métodos desconocidos, sesión de WHIDER revocada).
const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../../api/mcp.js');
const claves = require('../../servidor/claves.js');
const nube = require('../../servidor/nube.js');
const PKG = require('../../package.json');
const { ENV, llamar, nubeFalsa, relojFijo, tarea } = require('./_claude.js');

// Los avisos del servidor (console.warn) son para los registros de Vercel; aquí solo ensucian la salida
console.warn = () => {};

const BASE = 'https://whider-red.vercel.app';
const RT = 'token-de-renovacion-de-prueba-1';
const RT_VACIA = 'token-de-renovacion-de-prueba-2';
const RT_SIN_VERIFICAR = 'token-de-renovacion-de-prueba-3';
const METADATOS = 'Bearer resource_metadata="' + BASE + '/.well-known/oauth-protected-resource/mcp", scope="tareas"';
// La conexión de cada cuenta, ya apuntada (como tras «Permitir» y el canje del código)
const K = 'c0123456789abcdef';
const K_OTRA = 'cfedcba9876543210';
const DESDE = Date.parse('2026-12-01T10:00:00Z');
const conexionDe = (k, otra) => ({
  clientes: Object.assign(
    { [k]: { nombre: 'Claude', tipo: 'claude', desde: DESDE } },
    otra ? { [otra]: { nombre: 'Claude Code', tipo: 'local', desde: DESDE } } : {}
  )
});

/** Un token de acceso como los de /oauth/token */
const token = (extra, tipo) =>
  claves.sellar(
    tipo || 'access',
    Object.assign(
      {
        u: 'U1',
        r: RT,
        k: K,
        ci: 'wcl_x',
        sc: 'tareas',
        tz: 'Europe/Madrid',
        lg: 'es',
        aud: BASE + '/mcp',
        iat: Date.now(),
        exp: Date.now() + 3600000
      },
      extra || {}
    ),
    ENV
  );

let red;
test.beforeEach(() => {
  red = nubeFalsa({
    cuentas: {
      [RT]: { uid: 'U1', email: 'cuenta@example.com' },
      [RT_VACIA]: { uid: 'U2', email: 'otra@example.com' },
      [RT_SIN_VERIFICAR]: { uid: 'U3', email: 'sin-verificar@example.com', provider: 'password' }
    },
    datos: {
      U1: {
        v: 1,
        tasks: [tarea({ id: 't_1', text: 'Comprar pan', date: '2026-12-16' })],
        lists: [],
        sync: { deleted: {} }
      },
      U3: { v: 1, tasks: [], lists: [], sync: { deleted: {} } }
    },
    conexiones: { U1: conexionDe(K, K_OTRA), U2: conexionDe(K), U3: conexionDe(K) }
  });
  nube._sesiones.clear();
  handler.env = ENV;
  handler.deps = { fetch: red.fetch, env: ENV, Date: relojFijo('2026-12-16T09:30:00Z') };
});
test.after(() => {
  handler.env = null;
  handler.deps = null;
});

/** Una petición POST a /mcp como las de Claude (tk: null = sin cabecera Authorization) */
function rpc(cuerpo, tk) {
  /** @type {Record<string, string>} */
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': '2025-11-25'
  };
  if (tk !== null) headers.Authorization = 'Bearer ' + (tk || token());
  return llamar(handler, {
    method: 'POST',
    url: '/mcp',
    headers,
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)
  });
}
const llamada = (name, args, id, tk) =>
  rpc({ jsonrpc: '2.0', id: id || 1, method: 'tools/call', params: { name, arguments: args } }, tk);
const resultado = (r) => JSON.parse(r.json.result.content[0].text);

test('sin token: 401 con la dirección de los metadatos (Claude abre el inicio de sesión)', async () => {
  const r = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }, null);
  assert.equal(r.status, 401);
  assert.equal(r.headers['www-authenticate'], METADATOS);
  assert.equal(r.json.error, 'unauthorized');
  assert.equal(r.headers['access-control-allow-origin'], '*');
  assert.match(r.headers['access-control-expose-headers'], /WWW-Authenticate/);
  assert.equal(r.headers['cache-control'], 'no-store');
});

test('token que no vale: alterado, caducado, de otro recurso, de otro tipo o de otra clave', async () => {
  const malos = [
    'esto-no-es-un-token',
    token({ exp: Date.now() - 1000 }),
    token({ aud: 'https://otro.example.com/mcp' }),
    token({}, 'refresh'),
    token({ u: 42 }),
    // Sin identificador de conexión (los de antes de poder desconectar desde la app) o con uno que no es de aquí
    token({ k: undefined }),
    token({ k: 'c123' }),
    claves.sellar(
      'access',
      { u: 'U1', r: RT, aud: BASE + '/mcp', exp: Date.now() + 60000 },
      { WHIDER_MCP_CLAVE: 'otra-clave-distinta-de-la-de-las-pruebas' }
    )
  ];
  for (const tk of malos) {
    const r = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, tk);
    assert.equal(r.status, 401, tk.slice(0, 20));
    assert.equal(
      r.headers['www-authenticate'],
      METADATOS + ', error="invalid_token", error_description="The access token is invalid or expired"'
    );
    assert.equal(r.json.error, 'invalid_token');
  }
});

test('initialize: negocia la versión del protocolo y se presenta', async () => {
  const pedir = async (v) =>
    (
      await rpc({
        jsonrpc: '2.0',
        id: 7,
        method: 'initialize',
        params: { protocolVersion: v, capabilities: {}, clientInfo: { name: 'prueba', version: '1' } }
      })
    ).json;
  for (const v of ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'])
    assert.equal((await pedir(v)).result.protocolVersion, v);
  const r = await pedir('2099-01-01');
  assert.equal(r.jsonrpc, '2.0');
  assert.equal(r.id, 7);
  assert.equal(r.result.protocolVersion, '2025-11-25');
  assert.deepEqual(r.result.capabilities, { tools: { listChanged: false } });
  assert.equal(r.result.serverInfo.name, 'whider');
  assert.equal(r.result.serverInfo.title, 'WHIDER');
  assert.equal(r.result.serverInfo.version, PKG.version);
  assert.equal(r.result.serverInfo.websiteUrl, BASE);
  assert.deepEqual(
    r.result.serverInfo.icons.map((i) => i.src),
    [BASE + '/icons/icon-192.png', BASE + '/icons/icon.svg']
  );
  assert.match(r.result.instructions, /Call get_overview first/);
});

test('notificaciones: 202 sin cuerpo; ping: un resultado vacío', async () => {
  const n = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(n.status, 202);
  assert.equal(n.text, '');
  const p = await rpc({ jsonrpc: '2.0', id: 'a', method: 'ping' });
  assert.deepEqual(p.json, { jsonrpc: '2.0', id: 'a', result: {} });
});

test('tools/list: las nueve herramientas con su esquema', async () => {
  const r = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(r.status, 200);
  const tools = r.json.result.tools;
  assert.equal(tools.length, 9);
  assert.ok(tools.every((t) => t.name && t.description && t.inputSchema && t.inputSchema.type === 'object'));
});

test('tools/call: get_overview con la nube de la cuenta del token', async () => {
  const r = await llamada('get_overview', {});
  assert.equal(r.status, 200);
  assert.equal(r.json.result.isError, undefined);
  assert.equal(r.json.result.content[0].type, 'text');
  const o = resultado(r);
  assert.equal(o.today, '2026-12-16');
  assert.equal(o.account.email, 'cuenta@example.com');
  assert.deepEqual(
    o.today_tasks.map((t) => t.text),
    ['Comprar pan']
  );
  // Sin argumentos (null o ausentes) también vale
  assert.equal(
    (await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_overview' } })).json.result.isError,
    undefined
  );
});

test('tools/call: create_tasks guarda en la nube; los errores de uso se explican a Claude', async () => {
  const r = await llamada('create_tasks', {
    tasks: [{ text: 'Revisar el presupuesto', date: '2026-12-18', priority: 'important' }]
  });
  const creada = resultado(r).tasks[0];
  assert.equal(creada.priority, 'important');
  assert.ok(red.datos('U1').tasks.some((t) => t.id === creada.id));
  const mal = await llamada('create_tasks', { tasks: [{ text: 'X', category: 'Inventada' }] });
  assert.equal(mal.status, 200);
  assert.equal(mal.json.result.isError, true);
  assert.match(mal.json.result.content[0].text, /Category "Inventada" does not exist/);
});

test('tools/call: herramienta desconocida o argumentos que no son un objeto → error de JSON-RPC', async () => {
  const r = await llamada('borrar_todo', {});
  assert.deepEqual(r.json.error, { code: -32602, message: 'Unknown tool: borrar_todo' });
  const a = await rpc({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'get_overview', arguments: [1] }
  });
  assert.equal(a.json.error.code, -32602);
  const sinNombre = await rpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: {} });
  assert.equal(sinNombre.json.error.code, -32602);
  assert.equal(red.estado.conexion.lecturas, 0, 'sin herramienta que ejecutar no se consulta la nube');
});

test('métodos que no existen (como server/discover de las versiones nuevas): -32601', async () => {
  for (const method of ['server/discover', 'resources/list', 'prompts/list']) {
    const r = await rpc({ jsonrpc: '2.0', id: 9, method });
    assert.equal(r.status, 200);
    assert.equal(r.json.error.code, -32601, method);
  }
});

test('lotes: se responden en orden y sin las notificaciones', async () => {
  const r = await rpc([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' }
  ]);
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.json));
  assert.deepEqual(
    r.json.map((x) => x.id),
    [1, 2]
  );
  const largo = await rpc(Array.from({ length: 21 }, (x, i) => ({ jsonrpc: '2.0', id: i, method: 'ping' })));
  assert.equal(largo.status, 400);
});

test('lo que no se entiende: JSON mal escrito, cuerpo vacío, mensajes que no son peticiones', async () => {
  const roto = await rpc('{"jsonrpc": "2.0", "id": 1, ');
  assert.deepEqual([roto.status, roto.json.error.code], [400, -32700]);
  assert.equal((await rpc('')).status, 400);
  const numero = await rpc(42);
  assert.deepEqual(numero.json, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
  const respuesta = await rpc({ jsonrpc: '2.0', id: 1, result: {} });
  assert.equal(respuesta.status, 202, 'una respuesta del cliente no se contesta');
});

test('GET y DELETE: 405 (no hay flujo de eventos ni sesiones); OPTIONS: 204 con CORS', async () => {
  const g = await llamar(handler, { method: 'GET', url: '/mcp', headers: { Accept: 'text/event-stream' } });
  assert.equal(g.status, 405);
  assert.equal(g.headers.allow, 'POST, OPTIONS');
  assert.equal((await llamar(handler, { method: 'DELETE', url: '/mcp' })).status, 405);
  const o = await llamar(handler, { method: 'OPTIONS', url: '/mcp' });
  assert.equal(o.status, 204);
  assert.match(o.headers['access-control-allow-headers'], /Authorization/);
  assert.match(o.headers['access-control-allow-headers'], /MCP-Protocol-Version/);
});

test('si la sesión de WHIDER ya no vale (cuenta borrada, sesión cerrada): 401 para que Claude renueve o reconecte', async () => {
  const tk = token({ r: 'token-que-google-ya-no-reconoce' });
  assert.equal((await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, tk)).status, 200);
  const r = await llamada('get_overview', {}, 1, tk);
  assert.equal(r.status, 401);
  assert.match(r.headers['www-authenticate'], /error="invalid_token"/);
});

test('Ajustes → Claude: quitar la conexión en la app corta el acceso al momento', async () => {
  assert.equal((await llamada('get_overview', {})).status, 200);
  // Quitar otra conexión (otro programa) no afecta a esta
  red.desconectar('U1', K_OTRA);
  assert.deepEqual(Object.keys(red.conexiones('U1').clientes), [K]);
  assert.equal((await llamada('get_overview', {})).status, 200);
  // Quitar esta: 401 para que Claude intente renovar (y, al no poder, pida volver a conectar)
  red.desconectar('U1', K);
  const r = await llamada('get_overview', {});
  assert.equal(r.status, 401);
  assert.match(r.headers['www-authenticate'], /error="invalid_token"/);
  // «Desconectar Claude» borra todas (el documento entero): tampoco se guarda nada
  red.desconectar('U1');
  assert.equal((await llamada('create_tasks', { tasks: [{ text: 'No debería guardarse' }] })).status, 401);
  assert.ok(!red.datos('U1').tasks.some((t) => t.text === 'No debería guardarse'));
  // Lo que no toca tus datos (initialize, ping, tools/list) sigue respondiendo: Claude se entera con la primera herramienta
  assert.equal((await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 200);
});

test('último uso: se anota como mucho cada 10 minutos, sin tocar lo demás', async () => {
  assert.equal(red.conexiones('U1').clientes[K].uso, undefined, 'recién conectada: todavía sin usar');
  await llamada('get_overview', {});
  const c = red.conexiones('U1').clientes[K];
  assert.ok(Math.abs(c.uso - Date.now()) < 60000, 'anotado ahora (hora del servidor)');
  assert.deepEqual([c.nombre, c.tipo, c.desde], ['Claude', 'claude', DESDE]);
  const escrituras = red.estado.conexion.escrituras;
  await llamada('get_overview', {});
  await llamada('list_tasks', {});
  assert.equal(red.estado.conexion.escrituras, escrituras, 'antes de 10 minutos no se vuelve a anotar');
});

test('una desconexión a la vez que se anota el uso no se deshace', async () => {
  // La app quita la conexión justo entre la comprobación y la anotación del uso
  red.estado.antesDeAnotar = (uid) => red.desconectar(uid, K);
  const r = await llamada('get_overview', {});
  assert.equal(r.status, 200, 'esta llamada ya había pasado la comprobación');
  assert.equal(red.estado.conexion.conflictos, 1, 'la anotación exige que el documento no haya cambiado');
  assert.equal(red.conexiones('U1').clientes[K], undefined, 'la conexión quitada no vuelve');
  assert.equal((await llamada('get_overview', {})).status, 401);
});

test('cuenta sin datos o sin permiso en la nube: se explica qué hacer', async () => {
  const vacia = await llamada('create_tasks', { tasks: [{ text: 'X' }] }, 1, token({ u: 'U2', r: RT_VACIA }));
  assert.equal(vacia.json.result.isError, true);
  assert.match(vacia.json.result.content[0].text, /\(otra@example\.com\) has no data in the cloud yet/);
  const sinPermiso = await llamada('get_overview', {}, 1, token({ u: 'U3', r: RT_SIN_VERIFICAR }));
  assert.equal(sinPermiso.json.result.isError, true);
  assert.match(sinPermiso.json.result.content[0].text, /email has to be verified/);
  red.estado.fallarFirestore = 503;
  const caida = await llamada('get_overview', {});
  assert.match(caida.json.result.content[0].text, /not responding/);
});

test('sin WHIDER_MCP_CLAVE: 503 (el servidor no está configurado)', async () => {
  handler.env = {};
  const r = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'wha1.loquesea');
  assert.deepEqual([r.status, r.json.error], [503, 'temporarily_unavailable']);
});

test('el cuerpo puede llegar ya leído (Vercel) o por partes (Node)', async () => {
  const leido = await llamar(handler, {
    method: 'POST',
    url: '/mcp',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
    body: { jsonrpc: '2.0', id: 1, method: 'ping' }
  });
  assert.deepEqual(leido.json, { jsonrpc: '2.0', id: 1, result: {} });
  const { PassThrough } = require('node:stream');
  const req = new PassThrough();
  Object.assign(req, {
    method: 'POST',
    url: '/mcp',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token() }
  });
  const fin = new Promise((resolve) => {
    const res = {
      statusCode: 0,
      h: {},
      setHeader: (k, v) => (res.h[k] = v),
      end: (b) => resolve({ status: res.statusCode, body: b })
    };
    handler(req, res);
  });
  req.end(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }));
  const r = await fin;
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(r.body), { jsonrpc: '2.0', id: 2, result: {} });
});
