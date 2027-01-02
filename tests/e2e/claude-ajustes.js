// Ajustes → Claude: si Claude está conectado (y desde cuándo), quitar una conexión, desconectarlo del todo, copiar la
// dirección y el comando de Claude Code y abrir Claude. Contra los emuladores de Firebase y sus reglas: lo que
// escribe la app tiene que estar permitido. Las conexiones las apunta el servidor (servidor/conexion.js) en
// users/{uid}/conexiones/claude al conectar; aquí se escriben a mano, como lo haría él.
// La sección llega con lo nuevo de la 1.0 (js/core/next.js): para probarla, WHIDER_CONFIG.claude = true; al final, que sin eso
// no aparece por ningún lado hasta la versión que lo enciende (y con claude: false, en ninguna).
const path = require('path');
const { chromium } = require('playwright');
const { APP, OUT, NEXT } = require('./_util');
const { simular, entrar } = require('./_cuentas');
const EMU = 'http://127.0.0.1:9099', FS = 'http://127.0.0.1:8085', PROJECT = 'demo-whider';
const cfg = { firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' }, googleWebClientId: 'x', requireAccount: true, emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 } };
// La de siempre, con Ajustes → Claude a la vista en cualquier versión
const CON = Object.assign({}, cfg, { claude: true });
const DOCS = `${FS}/v1/projects/${PROJECT}/databases/(default)/documents/`;
const OWNER = { Authorization: 'Bearer owner' };
const K1 = 'c0123456789abcdef', K2 = 'cfedcba9876543210';
const URL_MCP = 'https://whider.com/mcp';
const PLUGIN = 'claude plugin install whider --marketplace McTn4/whiderplugin';
const MIN = 60000, H = 60 * MIN, DIA = 24 * H;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (extra !== undefined && !c ? ' ' + JSON.stringify(extra) : '')); if (!c) fails++; };

/** Las conexiones apuntadas en la nube ({ id: { nombre, tipo } }), o null si no hay documento */
async function leer(uid) {
  const r = await fetch(DOCS + `users/${uid}/conexiones/claude`, { headers: OWNER });
  if (r.status === 404) return null;
  const c = ((((await r.json()).fields || {}).clientes || {}).mapValue || {}).fields || {};
  const out = {};
  for (const k of Object.keys(c)) { const f = (c[k].mapValue || {}).fields || {}; out[k] = { nombre: f.nombre && f.nombre.stringValue, tipo: f.tipo && f.tipo.stringValue }; }
  return out;
}
/** Apunta una conexión como el servidor: solo ese campo (lo demás del documento no se toca) */
async function apuntar(uid, k, x) {
  const fields = { nombre: { stringValue: x.nombre }, tipo: { stringValue: x.tipo }, desde: { integerValue: String(x.desde) } };
  if (x.uso) fields.uso = { integerValue: String(x.uso) };
  const r = await fetch(DOCS + `users/${uid}/conexiones/claude?updateMask.fieldPaths=clientes.${k}`, {
    method: 'PATCH', headers: Object.assign({ 'Content-Type': 'application/json' }, OWNER),
    body: JSON.stringify({ fields: { clientes: { mapValue: { fields: { [k]: { mapValue: { fields } } } } } } })
  });
  if (!r.ok) throw new Error('apuntar: ' + r.status + ' ' + (await r.text()));
}
/** Espera hasta que cond() se cumpla (o se acabe el tiempo) y devuelve su último valor */
async function hasta(cond, ms) {
  const fin = Date.now() + (ms || 6000);
  let v;
  while (Date.now() < fin) { v = await cond(); if (v) return v; await sleep(200); }
  return v;
}

/** Lo que enseña la página: el estado (cada celda: título, texto, si tiene «Quitar») y si está «Desconectar Claude» */
const estado = p => p.evaluate(() => {
  const page = [...document.querySelectorAll('.sec')].find(s => (s.querySelector('.sec-h') || {}).textContent === 'Estado');
  const cells = page ? [...page.querySelectorAll('.cell')].map(c => ({ t: c.querySelector('.cell-title').textContent, s: (c.querySelector('.cell-sub') || {}).textContent || '', quitar: !!c.querySelector('.btn') })) : null;
  const off = [...document.querySelectorAll('.cell.danger.center')].some(c => c.textContent === 'Desconectar Claude' && c.offsetParent);
  return { cells, off };
});
/** Captura para revisar a ojo: sin avisos encima y la página desde arriba (o desde abajo) */
async function foto(p, name, abajo) {
  await p.evaluate(b => {
    document.querySelectorAll('.toast').forEach(t => t.remove());
    const body = document.querySelector('.st-body') || [...document.querySelectorAll('.sheet-layer.open .sheet-body')].pop();
    if (body) body.scrollTop = b ? body.scrollHeight : 0;
  }, !!abajo);
  await sleep(350);
  await p.screenshot({ path: path.join(OUT, 'claude-ajustes-' + name + '.png') });
}
const toast = p => p.evaluate(() => [...document.querySelectorAll('.toast:not(.out)')].map(t => t.textContent.trim()).pop() || '');
/** Pulsa el botón de la ventana de confirmación (ok: el rojo; si no, «Cancelar») y devuelve su título */
async function confirmar(p, si) {
  await p.waitForSelector('.alert-layer.open .alert', { timeout: 4000 });
  const title = await p.textContent('.alert-layer.open .alert-title');
  await p.click('.alert-layer.open ' + (si ? '.btn.danger-fill' : '.btn.ghost'));
  await sleep(500);
  return title;
}

(async () => {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const browser = await chromium.launch();
  const mk = async (opts, conf, antes) => {
    const ctx = await browser.newContext(Object.assign({ permissions: ['clipboard-read', 'clipboard-write'] }, opts));
    await ctx.addInitScript(c => { window.WHIDER_CONFIG = c; }, conf || CON);
    await ctx.addInitScript(simular);
    if (antes) await antes(ctx);
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
    await p.goto(APP); await sleep(2200);
    return p;
  };
  const register = async (p, email, name) => {
    await entrar(p, email, name); await sleep(2500);
    await p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); }); await sleep(600);
  };

  /* ---------- Móvil ---------- */
  const A = await mk({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  await register(A, 'ana@example.com', 'Ana');
  const uid = await A.evaluate(() => Whider.Auth.user.uid);

  // En la portada de los ajustes: «Apps conectadas → Claude», y el buscador lo encuentra por «conector» o «IA»
  await A.evaluate(() => Whider.Settings.open()); await sleep(700);
  const root = await A.evaluate(() => {
    const sec = [...document.querySelectorAll('.st-secs .sec')].find(s => (s.querySelector('.sec-h') || {}).textContent === 'Apps conectadas');
    const cell = sec && [...sec.querySelectorAll('.cell')].find(c => c.querySelector('.cell-title').textContent === 'Claude');
    return { sec: !!sec, cell: !!cell, value: cell ? ((cell.querySelector('.cell-value') || {}).textContent || '') : null };
  });
  ok(root.sec && root.cell && !root.value, 'portada de los ajustes: «Apps conectadas → Claude», sin «Conectado» todavía', root);
  for (const q of ['conector', 'ia', 'anthropic']) {
    await A.fill('.st-search-input', q); await sleep(250);
    const hit = await A.evaluate(() => [...document.querySelectorAll('.st-results .cell-title')].some(t => t.textContent === 'Claude'));
    ok(hit, 'el buscador encuentra Claude con «' + q + '»');
  }
  await A.fill('.st-search-input', ''); await sleep(250);
  await A.evaluate(() => [...document.querySelectorAll('.st-secs .cell')].find(c => c.querySelector('.cell-title').textContent === 'Claude').click());
  await sleep(900);

  // Sin conectar: los pasos, la dirección y nada que desconectar
  let s = await hasta(async () => { const x = await estado(A); return x.cells && x.cells[0] && x.cells[0].t !== 'Comprobando…' && x; });
  ok(s && s.cells.length === 1 && s.cells[0].t === 'Sin conectar' && !s.off, 'sin conectar: «Sin conectar» y sin «Desconectar Claude»', s);
  const page = await A.evaluate(() => ({
    steps: document.querySelectorAll('.cl-steps .in-step').length,
    url: (document.querySelector('.cl-field .cl-url') || {}).textContent,
    lines: (() => { const u = document.querySelector('.cl-url'); return Math.round(u.getBoundingClientRect().height / parseFloat(getComputedStyle(u).lineHeight)); })()
  }));
  ok(page.steps === 4 && page.url === URL_MCP, 'los cuatro pasos y la dirección del conector', page);
  ok(page.lines === 1, 'móvil (390 px): la dirección cabe en una línea', page);
  // En una pantalla estrecha también cabe; si la dirección fuera más larga, se partiría tras «https://» (nunca dentro del nombre)
  await A.setViewportSize({ width: 320, height: 700 }); await sleep(300);
  const corte = await A.evaluate(() => {
    const u = document.querySelector('.cl-url'), nw = u.querySelector('.nw');
    const mide = () => ({ nwLines: nw.getClientRects().length, second: Math.round(nw.getBoundingClientRect().top - u.getBoundingClientRect().top) > 4, over: u.scrollWidth > u.clientWidth + 1 });
    const cabe = mide(), antes = nw.textContent;
    nw.textContent = 'una-larga.example.com/mcp';
    const larga = mide();
    nw.textContent = antes;
    return { cabe, larga };
  });
  ok(corte.cabe.nwLines === 1 && !corte.cabe.second && !corte.cabe.over, 'pantalla estrecha (320 px): la dirección cabe en una línea', corte.cabe);
  ok(corte.larga.nwLines === 1 && corte.larga.second && !corte.larga.over, 'y una más larga se partiría tras «https://»', corte.larga);
  await A.setViewportSize({ width: 390, height: 844 }); await sleep(300);
  await foto(A, 'movil-sin-conectar');

  // Copiar la dirección y el comando de Claude Code: al portapapeles, con su aviso
  await A.click('.cl-field .cl-copy'); await sleep(400);
  ok(await toast(A) === 'Dirección copiada', 'copiar la dirección: aviso «Dirección copiada»', await toast(A));
  ok(await A.evaluate(() => !!document.querySelector('.cl-field .cl-copy.done use[href="#i-check"], .cl-field .cl-copy.done use[*|href="#i-check"]')), 'copiar la dirección: el botón enseña ✓ un momento');
  ok(await A.evaluate(() => navigator.clipboard.readText()) === URL_MCP, 'copiar la dirección: está en el portapapeles');
  await A.evaluate(() => [...document.querySelectorAll('.cell')].find(c => (c.querySelector('.cell-title') || {}).textContent === 'Claude Code').click()); await sleep(400);
  ok(await toast(A) === 'Comando copiado', 'Claude Code: aviso «Comando copiado»', await toast(A));
  ok(await A.evaluate(() => navigator.clipboard.readText()) === PLUGIN, 'Claude Code: el comando del plugin está en el portapapeles');

  // «Abrir Claude» abre la página de conectores de Claude (fuera de la app)
  await A.evaluate(() => { window.__abierto = []; Whider.U.openExternal = u => window.__abierto.push(u); });
  await A.click('.cl-acts .btn.primary'); await sleep(200);
  const abierto = await A.evaluate(() => window.__abierto);
  ok(abierto.length === 1 && abierto[0] === 'https://claude.ai/customize/connectors', '«Abrir Claude» abre los conectores de Claude', abierto);

  // El servidor apunta una conexión: aparece al momento, con desde cuándo y su último uso
  const t0 = Date.now();
  await apuntar(uid, K1, { nombre: 'Claude', tipo: 'claude', desde: t0 - 3 * DIA, uso: t0 - 2 * H });
  s = await hasta(async () => { const x = await estado(A); return x.cells && x.cells[0] && x.cells[0].t === 'Claude' && x; });
  ok(s && s.cells.length === 1 && s.cells[0].s === 'Conectado hace 3 días · usado hace 2 h', 'conectado: «Claude», desde hace 3 días y usado hace 2 h (en vivo)', s);
  ok(s && !s.cells[0].quitar && s.off, 'una conexión: sin «Quitar» y con «Desconectar Claude»', s);
  await foto(A, 'movil-conectado');

  // Otra conexión (Claude Code): las dos, la más reciente arriba y cada una con «Quitar»
  await apuntar(uid, K2, { nombre: 'Claude Code', tipo: 'local', desde: Date.now() - MIN });
  s = await hasta(async () => { const x = await estado(A); return x.cells && x.cells.length === 2 && x; });
  ok(s && s.cells.map(c => c.t).join() === 'Claude Code,Claude' && s.cells[0].s === 'Conectado hace 1 min · todavía sin usar', 'dos conexiones: Claude Code (todavía sin usar) arriba y Claude debajo', s);
  ok(s && s.cells.every(c => c.quitar), 'dos conexiones: cada una con «Quitar»', s);
  await foto(A, 'movil-dos');
  await foto(A, 'movil-dos-abajo', true);

  // La portada de los ajustes lo dice: «Conectado»
  await A.click('.sheet-layer.open .sheet-head .nav-btn.back'); await sleep(800);
  const rootValue = await A.evaluate(() => { const c = [...document.querySelectorAll('.st-secs .cell')].find(x => x.querySelector('.cell-title').textContent === 'Claude'); return c ? ((c.querySelector('.cell-value') || {}).textContent || '') : null; });
  ok(rootValue === 'Conectado', 'portada de los ajustes: Claude «Conectado»', rootValue);
  await A.evaluate(() => [...document.querySelectorAll('.st-secs .cell')].find(c => c.querySelector('.cell-title').textContent === 'Claude').click()); await sleep(1200);

  // Quitar Claude Code: se pide confirmación; al cancelar no cambia nada
  await A.click('[aria-label="Quitar la conexión de Claude Code"]');
  ok(await confirmar(A, false) === '¿Quitar esta conexión?', 'quitar: pide confirmación');
  ok(Object.keys((await leer(uid)) || {}).length === 2, 'quitar y cancelar: siguen las dos conexiones');
  await A.click('[aria-label="Quitar la conexión de Claude Code"]');
  await confirmar(A, true);
  const tq = await hasta(() => toast(A).then(t => t === 'Conexión quitada' && t));
  ok(tq === 'Conexión quitada', 'quitar: aviso «Conexión quitada»', tq);
  let nube = await leer(uid);
  ok(nube && Object.keys(nube).join() === K1 && nube[K1].nombre === 'Claude', 'quitar: en la nube solo queda la de Claude (lo permiten las reglas)', nube);
  s = await hasta(async () => { const x = await estado(A); return x.cells && x.cells.length === 1 && x; });
  ok(s && s.cells[0].t === 'Claude' && !s.cells[0].quitar && s.off, 'quitar: en pantalla queda Claude, sin «Quitar»', s);

  // Desconectar Claude: se borra el registro entero y vuelve a «Sin conectar»
  await A.evaluate(() => [...document.querySelectorAll('.cell.danger.center')].find(c => c.textContent === 'Desconectar Claude').click());
  ok(await confirmar(A, false) === '¿Desconectar Claude?', 'desconectar: pide confirmación');
  ok(Object.keys((await leer(uid)) || {}).length === 1, 'desconectar y cancelar: sigue conectado');
  await A.evaluate(() => [...document.querySelectorAll('.cell.danger.center')].find(c => c.textContent === 'Desconectar Claude').click());
  await confirmar(A, true);
  const td = await hasta(() => toast(A).then(t => t === 'Claude desconectado' && t));
  ok(td === 'Claude desconectado', 'desconectar: aviso «Claude desconectado»', td);
  ok((await hasta(async () => (await leer(uid)) === null)) === true, 'desconectar: el registro ya no está en la nube (lo permiten las reglas)');
  s = await hasta(async () => { const x = await estado(A); return x.cells && x.cells[0] && x.cells[0].t === 'Sin conectar' && x; });
  ok(s && !s.off, 'desconectar: «Sin conectar» y sin «Desconectar Claude»', s);

  // Al salir de la página se deja de escuchar
  await A.keyboard.press('Escape'); await sleep(400); await A.keyboard.press('Escape'); await sleep(2800);
  const escuchas = await A.evaluate(() => ({ open: Whider.Settings.isOpen(), keys: Object.keys(Whider.Live.state()).filter(k => k.indexOf('claude:') === 0) }));
  ok(!escuchas.open && escuchas.keys.length === 0, 'al cerrar los ajustes no queda nada escuchando las conexiones', escuchas);

  /* ---------- Ordenador (la misma cuenta), claro y oscuro ---------- */
  await apuntar(uid, K1, { nombre: 'Claude', tipo: 'claude', desde: Date.now() - 12 * DIA, uso: Date.now() - 25 * MIN });
  await apuntar(uid, K2, { nombre: 'Claude Code', tipo: 'local', desde: Date.now() - 2 * DIA, uso: Date.now() - 3 * H });
  for (const scheme of ['light', 'dark']) {
    const D = await mk({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2, colorScheme: scheme });
    await register(D, 'ana@example.com', 'Ana');
    const same = await D.evaluate(() => Whider.Auth.user.uid);
    ok(same === uid, scheme + ': la misma cuenta en el ordenador');
    await D.evaluate(t => Whider.State.setSetting('theme', t), scheme);
    await D.evaluate(() => Whider.Settings.open('claude')); await sleep(600);
    s = await hasta(async () => { const x = await estado(D); return x.cells && x.cells.length === 2 && x; });
    ok(s && s.cells.map(c => c.t).join() === 'Claude,Claude Code' && s.cells[0].s === 'Conectado hace 12 días · usado hace 25 min', scheme + ': las dos conexiones en el ordenador', s);
    const lay = await D.evaluate(() => {
      const url = document.querySelector('.cl-field'), btn = document.querySelector('.cl-acts .btn.primary');
      const r = el => { const b = el.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; };
      const over = [...document.querySelectorAll('.st-body *')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && e.children.length === 0).map(e => e.className || e.tagName).slice(0, 5);
      return { url: url && r(url), btn: btn && r(btn), over };
    });
    ok(lay.url && lay.btn && lay.btn.h >= 32 && lay.over.length === 0, scheme + ': la dirección y el botón caben sin desbordarse', lay);
    await foto(D, 'ordenador-' + scheme);
    await foto(D, 'ordenador-' + scheme + '-abajo', true);
    await D.context().close();
  }

  // Sin sesión: la página pide una cuenta (Claude trabaja con tus tareas en la nube)
  await A.evaluate(() => Whider.App.logout()); await sleep(1500);
  await A.evaluate(() => Whider.Settings.open('claude')); await sleep(800);
  s = await estado(A);
  ok(s.cells && s.cells[0].t === 'Necesitas una cuenta' && !s.off, 'sin sesión: «Necesitas una cuenta»', s);
  ok(Object.keys((await leer(uid)) || {}).length === 2, 'cerrar sesión en WHIDER no desconecta Claude');

  /* ---------- Hasta que sale lo nuevo no está; después, sola (con claude: false, en ninguna versión) ---------- */
  const conVersion = (v, pub) => ctx => ctx.route('**/js/core/version.js', async r => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replace(/\.VERSION = "[^"]+"/, '.VERSION = "' + v + '"').replace(/PUBLIC_VERSION = "[^"]+"/, 'PUBLIC_VERSION = "' + pub + '"') });
  });
  const siguiente = conVersion('2.3.20', '1.0');
  const casos = [
    ['sin «claude» en la configuración', cfg],
    ['una corrección (simulada)', cfg, conVersion('2.3.19', '1.0')],
    ['la versión que lo trae (simulada)', cfg, siguiente],
    ['con lo nuevo a la vista', Object.assign({}, cfg, { next: true })],
    ['claude: false', Object.assign({}, cfg, { claude: false })],
    ['claude: false en la versión que lo trae', Object.assign({}, cfg, { claude: false }), siguiente]
  ];
  for (const [nombre, conf, antes] of casos) {
    const V = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true }, conf, antes);
    await register(V, 'version@example.com', 'Prueba');
    const [version, publica] = await V.evaluate(() => [Whider.VERSION, Whider.PUBLIC_VERSION]);
    const sale = conf.claude === false ? false : NEXT || !!conf.next || antes === siguiente;
    const donde = nombre + ', WHIDER ' + publica + ' (' + version + ')';
    ok(await V.evaluate(() => Whider.Claude.available()) === sale, donde + ': Ajustes → Claude ' + (sale ? 'se enseña' : 'no se enseña'));
    await V.evaluate(() => Whider.Settings.open()); await sleep(700);
    const grupo = await V.evaluate(() => [...document.querySelectorAll('.st-secs .sec-h')].some(h => h.textContent === 'Apps conectadas'));
    ok(grupo === sale, donde + ': «Apps conectadas» en la portada de los ajustes: ' + (sale ? 'sí' : 'no'));
    await V.fill('.st-search-input', 'claude'); await sleep(250);
    const hit = await V.evaluate(() => [...document.querySelectorAll('.st-results .cell-title')].some(t => t.textContent === 'Claude'));
    ok(hit === sale, donde + ': el buscador ' + (sale ? '' : 'no ') + 'encuentra Claude');
    await V.fill('.st-search-input', ''); await sleep(250);
    await V.evaluate(() => Whider.Settings.open('claude')); await sleep(700);
    const pagina = await V.evaluate(() => !!document.querySelector('.cl-steps, .cl-field'));
    ok(pagina === sale, donde + ': abrir la página de Claude ' + (sale ? 'la abre' : 'no hace nada'));
    await V.evaluate(() => Whider.Settings.open('privacy')); await sleep(700);
    const priv = await V.evaluate(() => [...document.querySelectorAll('.legal')].map(l => l.innerHTML).join(''));
    ok(priv.includes('<b>Qué guardamos.</b>'), donde + ': la privacidad de la app se abre', priv.slice(0, 80));
    ok(priv.includes('<b>Claude.</b>') === sale, donde + ': la privacidad de la app ' + (sale ? 'habla' : 'no habla') + ' de Claude');
    await V.context().close();
  }

  await browser.close();
  console.log(fails ? fails + ' FALLOS' : 'TODO OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
