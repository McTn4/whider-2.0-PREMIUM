// 2.2.1 · Cuaderno entre dispositivos de la misma cuenta (emuladores): lo que se escribe en uno llega entero al otro.
// Antes, si había más de 15 páginas por subir a la vez, el índice de la nube anunciaba todas pero el contenido solo
// subía de 15 en 15 (y lo que quedaba esperaba a otro cambio); el otro dispositivo daba por vista la versión aunque el
// contenido aún no estuviera y la página se le quedaba con el nombre y vacía para siempre. Aquí: muchas páginas a la
// vez, la página abierta mientras llega su contenido, los dispositivos que ya se quedaron así (se reparan solos) y el
// editor, que no borra lo que llegó de otro dispositivo sin haberlo pintado.
const { chromium } = require('playwright');
const { APP } = require('./_util');
const { simular, entrar } = require('./_cuentas');

const EMU = 'http://127.0.0.1:9099', FS = 'http://127.0.0.1:8085', PROJECT = 'demo-whider';
const cfg = {
  firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' },
  googleWebClientId: 'x', requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 }, links: { base: 'https://whider-red.vercel.app' }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };
const doc = async (p) => { const r = await fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${p}`, { headers: { Authorization: 'Bearer owner' } }); return r.status === 200 ? r.json() : null; };
const num = (v) => (v ? Number(v.integerValue || v.doubleValue || 0) : 0);
async function waitFor(p, fn, arg, ms) {
  const end = Date.now() + (ms || 8000);
  while (Date.now() < end) {
    try { if (await p.evaluate(fn, arg)) return true; } catch (e) { /* recargando */ }
    await sleep(250);
  }
  return false;
}
async function device(b, label, mobile) {
  const ctx = await b.newContext(mobile ? { viewport: { width: 412, height: 820 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript((c) => { window.WHIDER_CONFIG = c; }, cfg);
  await ctx.addInitScript(simular);
  const p = await ctx.newPage();
  p.errs = [];
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => p.errs.push(label + ': ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/400|401|403|404|ERR_|permission|insufficient|offline|network/i.test(m.text())) p.errs.push(label + ': ' + m.text()); });
  await p.goto(APP);
  await sleep(2300);
  return p;
}
async function afterAuth(p) {
  await sleep(2500);
  await p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); });
  await sleep(700);
  await p.evaluate(() => { Whider.Notify.check = function () {}; });
}
/** Páginas de esa lista que el dispositivo tiene con contenido / vacías / sin la página */
const estado = (p, ids) => p.evaluate((list) => list.map((x) => (!Whider.Pages.get(x) ? 'falta' : Whider.Pages.content(x).blocks.length ? 'ok' : 'vacía')), ids);
const textoEnPantalla = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.pg-pane .bk-text')).map((e) => e.textContent).join(' | '));

(async () => {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const b = await chromium.launch();
  const A = await device(b, 'Ordenador'), B = await device(b, 'Móvil', true);
  await entrar(A, 'ana.cuaderno@ejemplo.com', 'Ana'); await afterAuth(A);
  await entrar(B, 'ana.cuaderno@ejemplo.com'); await afterAuth(B);
  ok(await waitFor(A, () => Whider.PageSync.live(), null, 20000) && await waitFor(B, () => Whider.PageSync.live(), null, 20000), 'los dos dispositivos escuchan el Cuaderno en la nube');
  const uid = await A.evaluate(() => Whider.Sync.uid());

  /* 1. Muchas páginas a la vez (como al crear desde una plantilla, importar o entrar con páginas sin subir) */
  const lote = await A.evaluate(() => {
    const P = Whider.Pages, out = [];
    for (let i = 1; i <= 17; i++) out.push(P.create({ title: 'Lote ' + i, blocks: [P.block('p', 'Texto del lote ' + i)] }).id);
    out.push(P.create({ title: 'Informe', blocks: [P.block('p', 'Cierta información importante')] }).id);
    return out;
  });
  ok(await waitFor(B, (list) => list.every((x) => Whider.Pages.get(x) && Whider.Pages.content(x).blocks.length > 0), lote, 30000),
    'las 18 páginas creadas a la vez en el ordenador llegan al móvil con su contenido (antes, 3 se quedaban vacías)', await estado(B, lote));
  ok(await waitFor(A, () => !Object.keys(Whider.Pages.dirty()).length, null, 10000), 'el ordenador lo sube todo sin esperar a otro cambio', await A.evaluate(() => Whider.Pages.dirty()));
  // En la nube, el índice solo anuncia versiones de contenido que ya están subidas
  const idx = await doc(`users/${uid}/state/pages`);
  const items = (idx && idx.fields.items.mapValue.fields) || {};
  const malos = [];
  for (const id of Object.keys(items)) {
    const cv = num(items[id].mapValue.fields.cv);
    if (!cv) continue;
    const c = await doc(`users/${uid}/pages/${id}`);
    if (!c || num(c.fields.cv) < cv) malos.push({ id, indice: cv, pagina: c ? num(c.fields.cv) : null });
  }
  ok(Object.keys(items).length >= 18 && !malos.length, 'en la nube, cada versión que anuncia el índice tiene su contenido subido', malos);

  /* 2. La página abierta en el móvil mientras llega su contenido se ve al momento, y al cerrarla no se pierde nada */
  const nueva = await A.evaluate(() => Whider.Pages.create({ title: 'Reunión' }).id);
  ok(await waitFor(B, (x) => !!Whider.Pages.get(x), nueva, 15000), 'la página nueva aparece en el móvil');
  await B.evaluate((x) => { Whider.Router.go('notes'); Whider.Notes.openPage(x); }, nueva);
  await sleep(1200);
  await A.evaluate((x) => { const P = Whider.Pages; P.setBlocks(x, [P.block('p', 'Puntos a tratar'), P.block('todo', 'Presupuesto del viaje')]); }, nueva);
  const visto = async () => /Puntos a tratar/.test(await textoEnPantalla(B)) && /Presupuesto del viaje/.test(await textoEnPantalla(B));
  let enPantalla = false;
  for (let i = 0; i < 60 && !enPantalla; i++) { enPantalla = await visto(); if (!enPantalla) await sleep(250); }
  ok(enPantalla, 'con la página abierta en el móvil, lo que se escribe en el ordenador aparece solo', await textoEnPantalla(B));
  await B.evaluate(() => Whider.Router.go('home'));
  await sleep(2500);
  ok(await B.evaluate(() => !Object.keys(Whider.Pages.dirty()).length), 'abrirla y cerrarla sin tocar nada no deja nada por subir', await B.evaluate(() => Whider.Pages.dirty()));
  ok(await waitFor(A, (x) => Whider.Pages.content(x).blocks.length === 2, nueva, 4000), 'y en el ordenador sigue todo', await A.evaluate((x) => Whider.Pages.content(x).blocks.map((bl) => bl.x), nueva));

  /* 3. Un móvil que ya se quedó con páginas vacías (hasta la 2.2.0): se repara solo al actualizar */
  const rota = lote[lote.length - 1];
  await B.evaluate((x) => {
    // Como lo dejaba el fallo: la página sin contenido y su versión dada por vista
    Whider.Pages.applyContent(x, { blocks: [], del: {} }, 0);
    Whider.Pages.saveNow();
    const k = 'whider.pagesync.v1', st = JSON.parse(localStorage.getItem(k));
    st.cvs[x] = Whider.Pages.get(x).cv; delete st.v;
    localStorage.setItem(k, JSON.stringify(st));
  }, rota);
  await B.reload();
  await sleep(2500);
  ok(await waitFor(B, (x) => !!Whider.Pages.get(x) && Whider.Pages.content(x).blocks.some((bl) => /Cierta información/.test(bl.x || '')), rota, 25000),
    'el móvil que se había quedado con «Informe» vacía la recupera solo al abrir la versión nueva', await estado(B, [rota]));

  /* 4. Y, en cualquier caso, al abrir una página se trae lo último de la nube */
  const otra = lote[0];
  await B.evaluate((x) => { Whider.Pages.applyContent(x, { blocks: [], del: {} }, 0); }, otra);
  await B.evaluate((x) => { Whider.Router.go('notes'); Whider.Notes.openPage(x); }, otra);
  ok(await waitFor(B, () => /Texto del lote 1/.test(Array.from(document.querySelectorAll('.pg-pane .bk-text')).map((e) => e.textContent).join(' ')), null, 10000),
    'al abrir una página que aquí estaba vacía, se ve su contenido de la nube', await textoEnPantalla(B));

  /* 5. El editor no borra lo que llegó de otro dispositivo sin haberlo pintado todavía */
  const editor = await B.evaluate(() => {
    const P = Whider.Pages, m = P.create({ title: 'Lista', blocks: [P.block('p', 'Primera línea')] });
    Whider.Notes.openPage(m.id);
    return m.id;
  });
  await sleep(1200);
  await B.evaluate((x) => {
    // Llega un bloque de otro dispositivo sin que el editor se entere (el aviso se perdió)
    const P = Whider.Pages, c = P.content(x), nb = P.block('p', 'Llegó del ordenador');
    nb.at = Date.now();
    c.blocks.push(nb);
  }, editor);
  const t = B.locator('.pg-pane .bk-text').first();
  await t.click();
  await B.keyboard.press('End');
  await B.keyboard.type(' (editada)');
  await sleep(1500);
  const bloques = await B.evaluate((x) => Whider.Pages.content(x).blocks.map((bl) => bl.x), editor);
  ok(bloques.some((x) => /Llegó del ordenador/.test(x)) && bloques.some((x) => /Primera línea \(editada\)/.test(x)),
    'al guardar, el editor conserva lo que llegó de otro dispositivo y no había pintado', bloques);

  const errs = A.errs.concat(B.errs);
  ok(!errs.length, 'sin errores en la página', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `\n${fails} FALLO(S)` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
