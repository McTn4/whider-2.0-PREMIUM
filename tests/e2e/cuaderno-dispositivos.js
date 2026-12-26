// 2.2.1 · Cuaderno entre dispositivos de la misma cuenta (emuladores): lo que se escribe en uno llega entero al otro.
// Antes, si había más de 15 páginas por subir a la vez, el índice de la nube anunciaba todas pero el contenido solo
// subía de 15 en 15 (y lo que quedaba esperaba a otro cambio); el otro dispositivo daba por vista la versión aunque el
// contenido aún no estuviera y la página se le quedaba con el nombre y vacía para siempre. Aquí: muchas páginas a la
// vez, la página abierta mientras llega su contenido, los dispositivos que ya se quedaron así (se reparan solos) y el
// editor, que no borra lo que llegó de otro dispositivo sin haberlo pintado. Y, desde la interfaz: «Viajes» creada en el
// ordenador se ve en el móvil; lo escrito justo antes de cerrar la app no se pierde; y cada cuenta ve solo sus páginas.
const { chromium } = require('playwright');
const { APP, FX, fixtures } = require('./_util');
const { simular, entrar } = require('./_cuentas');
const path = require('path');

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
  await fixtures(b);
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

  /* 6. «Viajes» creada desde la interfaz en el ordenador (título, Intro y texto) se ve en el móvil, en «Mis páginas» */
  await A.evaluate(() => { Whider.Router.go('notes'); });
  await sleep(800);
  await A.locator('.pt-new').first().click();
  await sleep(400);
  await A.locator('.menu-layer').getByText('Página en blanco').first().click();
  await sleep(900);
  await A.locator('.pg-title').click();
  await A.keyboard.type('Viajes', { delay: 20 });
  await A.keyboard.press('Enter');
  await A.keyboard.type('Lisboa en marzo: Alfama y Belém', { delay: 10 });
  await sleep(150);
  await A.evaluate(() => Whider.Router.go('home'));
  const viajes = await A.evaluate(() => { const idx = Whider.Pages.index(); return Object.keys(idx.items).find((k) => idx.items[k].title === 'Viajes') || null; });
  ok(!!viajes, 'la página «Viajes» se crea con su nombre desde la interfaz del ordenador');
  ok(await waitFor(B, (x) => !!Whider.Pages.get(x) && Whider.Pages.content(x).blocks.some((bl) => /Alfama/.test(bl.x || '')), viajes, 15000),
    'llega al móvil con su contenido', await estado(B, [viajes]));
  await B.evaluate(() => { Whider.Router.go('notes'); Whider.Notes.openPage(null); });
  await sleep(900);
  ok(await B.evaluate(() => Array.from(document.querySelectorAll('#screen-notes .pt-item .pt-t')).some((e) => e.textContent === 'Viajes')),
    'y se ve en la portada del Cuaderno del móvil, en «Mis páginas»');
  await B.locator('#screen-notes .pt-item .pt-t', { hasText: 'Viajes' }).first().click();
  ok(await waitFor(B, () => /Alfama/.test(Array.from(document.querySelectorAll('.pg-pane .bk-text')).map((e) => e.textContent).join(' ')), null, 8000),
    'al abrirla en el móvil se ve su texto', await textoEnPantalla(B));

  /* 7. En el móvil se escribe y se cierra la app al momento: al volver sigue ahí y llega al ordenador */
  await B.locator('.pg-pane .bk-text').last().click();
  await B.keyboard.press('End');
  await B.keyboard.type(' (y Oporto)', { delay: 10 });
  await B.reload();
  await sleep(3000);
  ok(await waitFor(B, (x) => !!Whider.Pages.get(x) && Whider.Pages.content(x).blocks.some((bl) => /Oporto/.test(bl.x || '')), viajes, 10000),
    'lo escrito en el móvil justo antes de cerrar la app sigue al volver a abrirla', await B.evaluate((x) => Whider.Pages.get(x) ? Whider.Pages.content(x).blocks.map((bl) => bl.x) : null, viajes));
  ok(await waitFor(A, (x) => Whider.Pages.content(x).blocks.some((bl) => /Oporto/.test(bl.x || '')), viajes, 15000),
    'y llega al ordenador', await A.evaluate((x) => Whider.Pages.content(x).blocks.map((bl) => bl.x), viajes));

  /* 8. Las páginas son de su cuenta: con otra cuenta en el mismo móvil no se ven, y al volver a la tuya vuelven */
  await B.evaluate(() => Whider.Auth.logout());
  await sleep(1500);
  await entrar(B, 'otra.persona@ejemplo.com', 'Otra'); await afterAuth(B);
  await sleep(3000);
  ok(await B.evaluate((x) => !Whider.Pages.get(x) && !Object.keys(Whider.Pages.index().items).length, viajes),
    'con otra cuenta en el mismo móvil no aparece ninguna página de la anterior', await B.evaluate(() => Object.keys(Whider.Pages.index().items).length));
  ok(await B.evaluate((x) => { const st = JSON.parse(localStorage.getItem('whider.pagesync.v1') || '{}'); return !(st.cvs || {})[x] && !(st.seen || {})[x]; }, viajes), 'y lo pendiente del Cuaderno de la otra cuenta se olvida');
  await B.evaluate(() => Whider.Auth.logout());
  await sleep(1500);
  await entrar(B, 'ana.cuaderno@ejemplo.com'); await afterAuth(B);
  ok(await waitFor(B, (x) => !!Whider.Pages.get(x) && Whider.Pages.content(x).blocks.some((bl) => /Oporto/.test(bl.x || '')), viajes, 25000),
    'al volver a tu cuenta, «Viajes» vuelve con todo su contenido', await estado(B, [viajes]));

  /* 9. 1.0.1 · Una tabla ya no para el Cuaderno: Firestore no admite listas dentro de listas, y una página con una tabla
     hacía fallar cada vuelta de sincronización de ese dispositivo (ni subía ni bajaba nada más) */
  await waitFor(A, () => Whider.PageSync.live(), null, 20000);
  const conTabla = await A.evaluate(() => { const P = Whider.Pages; return P.create({ title: 'Presupuesto del viaje', blocks: [P.block('h2', 'Gastos'), P.block('table', '', { rows: [['Concepto', 'Euros'], ['Hotel', '320'], ['Tren', '85']] })] }).id; });
  await sleep(2500);
  const trasTabla = await A.evaluate(() => { const P = Whider.Pages; return P.create({ title: 'Escrita después', blocks: [P.block('p', 'Esto se escribió después de la tabla')] }).id; });
  ok(await waitFor(B, (x) => { const t = Whider.Pages.get(x) && Whider.Pages.content(x).blocks.find((bl) => bl.t === 'table'); return !!t && t.rows.length === 3 && t.rows[1][1] === '320'; }, conTabla, 20000),
    'una página con una tabla llega al móvil, con sus celdas', await B.evaluate((x) => Whider.Pages.get(x) ? JSON.stringify(Whider.Pages.content(x).blocks) : 'falta', conTabla));
  ok(await waitFor(B, (x) => !!Whider.Pages.get(x) && Whider.Pages.content(x).blocks.length > 0, trasTabla, 20000), 'y lo que se escribe después de la tabla también llega');
  const tablaNube = await doc(`users/${uid}/pages/${conTabla}`);
  const filas = tablaNube && tablaNube.fields.blocks.arrayValue.values.map((v) => v.mapValue.fields).find((f) => f.t.stringValue === 'table');
  ok(!!filas && filas.rows.arrayValue.values.every((r) => !!r.mapValue), 'en la nube, cada fila de la tabla va como { c: [celdas] }');
  // Editar una celda en el móvil llega al ordenador
  await B.evaluate((x) => { const P = Whider.Pages, bl = P.content(x).blocks.map((y) => Object.assign({}, y)); const t = bl.find((y) => y.t === 'table'); t.rows = t.rows.map((r) => r.slice()); t.rows[2][1] = '90'; P.setBlocks(x, bl); }, conTabla);
  ok(await waitFor(A, (x) => { const t = Whider.Pages.content(x).blocks.find((bl) => bl.t === 'table'); return !!t && t.rows[2][1] === '90'; }, conTabla, 20000), 'una celda cambiada en el móvil llega al ordenador');

  /* 10. Mientras en uno se elige una foto o hay un menú abierto, en el otro le cambian el icono a la página: aquí se
     vuelve a pintar, y lo que se estaba haciendo tiene que llegar igual a la página */
  const doble = await A.evaluate(() => { const P = Whider.Pages; return P.create({ title: 'Excursión', blocks: [P.block('p', 'Salida a las nueve'), P.block('p', 'Comida')] }).id; });
  ok(await waitFor(B, (x) => !!Whider.Pages.get(x) && Whider.Pages.content(x).blocks.length === 2, doble, 20000), 'la página de la excursión llega al móvil');
  await B.evaluate((x) => { Whider.Router.go('notes'); Whider.Notes.openPage(x); }, doble);
  await sleep(1200);
  await B.tap('.pg-addons button:has-text("Adjuntar")');
  await sleep(500);
  const [selector] = await Promise.all([B.waitForEvent('filechooser'), B.locator('.sheet').getByText('Fotos', { exact: true }).tap()]);
  await A.evaluate((x) => { Whider.Pages.update(x, { icon: 'star' }); }, doble);
  ok(await waitFor(B, (x) => Whider.Pages.get(x).icon === 'star', doble, 20000), 'con el selector de fotos abierto en el móvil, llega el icono puesto en el ordenador');
  await sleep(600);
  await selector.setFiles([path.join(FX, 'foto.png')]);
  ok(await waitFor(B, () => document.querySelectorAll('.pg-pane .bk-img-box.ready img').length === 1, null, 8000), 'la foto elegida queda en la página y se ve', await B.evaluate((x) => Whider.Pages.content(x).blocks.map((bl) => bl.t), doble));
  ok(await waitFor(A, (x) => Whider.Pages.content(x).blocks.map((bl) => bl.t).join() === 'p,p,img', doble, 20000), 'y llega al ordenador', await A.evaluate((x) => Whider.Pages.content(x).blocks.map((bl) => bl.t), doble));
  // En el ordenador, con el menú de un bloque abierto
  await A.evaluate((x) => { Whider.Router.go('notes'); Whider.Notes.openPage(x); }, doble);
  await sleep(1200);
  await A.locator('.pg-pane .bk').nth(1).hover();
  await A.locator('.pg-pane .bk').nth(1).locator('.bk-handle').click();
  await sleep(400);
  await B.evaluate((x) => { Whider.Pages.update(x, { icon: 'flag' }); }, doble);
  ok(await waitFor(A, (x) => Whider.Pages.get(x).icon === 'flag', doble, 20000), 'con el menú de un bloque abierto en el ordenador, llega el icono puesto en el móvil');
  await sleep(500);
  await A.locator('.menu-item', { hasText: 'Eliminar' }).last().click();
  ok(await waitFor(B, (x) => Whider.Pages.content(x).blocks.map((bl) => bl.x || bl.t).join() === 'Salida a las nueve,img', doble, 20000), 'y lo elegido en el menú se hace, en los dos', await A.evaluate((x) => Whider.Pages.content(x).blocks.map((bl) => bl.x || bl.t), doble));

  /* 11. Lo que se cambia justo mientras se sube otra cosa. Antes se daba por subido sin estarlo, y al otro solo le llegaba
     si después se cambiaba algo más. Se frena la subida del ordenador y, mientras espera, se cambian más cosas */
  const prisa = await A.evaluate(() => {
    const P = Whider.Pages, base = P.create({ kind: 'db', title: 'Gastos', db: { props: [{ id: 'title', type: 'title' }, { id: 'p_nota', type: 'text', name: 'Nota' }] } }).id;
    return { una: P.create({ title: 'Primera' }).id, otra: P.create({ title: 'Segunda' }).id, sobra: P.create({ title: 'Sobra' }).id, fila: P.addRow(base, {}, 'Cena').id };
  });
  const subido = () => { const s = Whider.PageSync.status(); return !s.pending && !s.busy; };
  ok(await waitFor(B, (x) => Object.keys(x).every((k) => Whider.Pages.get(x[k])), prisa, 20000) && await waitFor(A, subido, null, 20000), 'tres páginas y una fila nuevas llegan al móvil');
  await sleep(1000);
  let frenadas = 0, suelta;
  const espera = new Promise((r) => { suelta = r; });
  const freno = async (route) => { if (/documents:commit/.test(route.request().url())) { frenadas++; await espera; } return route.fallback(); };
  await A.context().route(FS + '/**', freno);
  await A.evaluate((x) => { Whider.Pages.update(x.una, { title: 'Primera, con otro nombre' }); }, prisa);
  for (let i = 0; i < 50 && !frenadas; i++) await sleep(200);
  await A.evaluate((x) => {
    const P = Whider.Pages;
    P.update(x.una, { title: 'Primera, y otro más' }); P.update(x.otra, { icon: 'star' }); P.setProp(x.fila, 'p_nota', 'Con postre'); P.remove(x.sobra); P.destroy(x.sobra);
  }, prisa);
  await sleep(300);
  suelta();
  const enMovil = (x) => { const P = Whider.Pages; return [P.get(x.una).title, P.get(x.otra).icon, (P.get(x.fila).props || {}).p_nota, !!P.get(x.sobra)].join(); };
  let llegado = '';
  for (let i = 0; i < 60 && llegado !== 'Primera, y otro más,star,Con postre,false'; i++) { llegado = await B.evaluate(enMovil, prisa); await sleep(250); }
  ok(frenadas > 0 && llegado === 'Primera, y otro más,star,Con postre,false', 'lo que se cambia mientras se sube otra cosa (un título, un icono, una celda y un borrado) también llega al móvil', { frenadas, llegado });
  ok(await waitFor(A, subido, null, 10000), 'y queda todo subido');
  await A.context().unroute(FS + '/**', freno);

  /* 12. Una página que la nube no acepta (más de 1 MB de texto) no para el resto: se aparta, se avisa y lo demás sigue */
  const enorme = await A.evaluate(() => { const P = Whider.Pages, bl = []; for (let i = 0; i < 60; i++) bl.push(P.block('p', 'x'.repeat(19000) + ' ' + i)); return P.create({ title: 'Página enorme', blocks: bl }).id; });
  await sleep(1500);
  const normalTras = await A.evaluate(() => { const P = Whider.Pages; return P.create({ title: 'Normal tras la enorme', blocks: [P.block('p', 'Llega aunque la otra no quepa')] }).id; });
  ok(await waitFor(B, (x) => !!Whider.Pages.get(x) && Whider.Pages.content(x).blocks.length > 0, normalTras, 30000), 'con una página que la nube no acepta, las demás siguen llegando al móvil');
  ok(await waitFor(A, () => Array.from(document.querySelectorAll('.toast')).some((t) => /No se ha podido guardar «Página enorme» en la nube/.test(t.textContent)) || Whider.Errors.list().some((e) => /la nube no acepta una página/.test(e.msg)), null, 15000),
    'y se avisa de la que no se ha podido guardar (también en Errores recientes)', await A.evaluate(() => Whider.Errors.list().map((e) => e.msg)));
  ok(await A.evaluate((x) => !!Whider.Pages.get(x) && Whider.Pages.content(x).blocks.length === 60 && !!(Whider.Pages.dirty()[x] & 2), enorme), 'la página enorme sigue entera en el ordenador, pendiente de subir');

  /* 13. Cambios a la vez que dejarían páginas sin sitio: dos páginas, cada una dentro de la otra, y una nueva dentro de otra que se borra */
  const trio = await A.evaluate(() => ['Equis', 'Ygriega', 'Proyecto viejo'].map((t) => Whider.Pages.create({ title: t }).id));
  ok(await waitFor(B, (l) => l.every((x) => Whider.Pages.get(x)), trio, 20000), 'tres páginas nuevas llegan al móvil');
  const [, idea] = await Promise.all([
    A.evaluate(([x, y, z]) => { Whider.Pages.move(x, y); Whider.Pages.remove(z); }, trio),
    B.evaluate(([x, y, z]) => { Whider.Pages.move(y, x); return Whider.Pages.create({ title: 'Idea de última hora', parent: z }).id; }, trio)
  ]);
  const juntos = ([x, y, z, n]) => { const P = Whider.Pages; return !!P.get(n) && !!P.get(z).trash && P.get(x).parent === y && P.get(y).parent === x; };
  ok(await waitFor(A, juntos, trio.concat(idea), 20000) && await waitFor(B, juntos, trio.concat(idea), 20000), 'los cambios de los dos llegan a los dos');
  const arbol = (p) => p.evaluate(async ([x, y]) => {
    Whider.State.ui.treeOpen = Object.assign({}, Whider.State.ui.treeOpen, { [x]: true, [y]: true });
    Whider.Router.go('home'); Whider.Router.go('notes');
    await new Promise((r) => setTimeout(r, 500));
    return Whider.Pages.children(null, null).map((m) => m.title).concat(Whider.Pages.children(x).concat(Whider.Pages.children(y)).map((m) => '· ' + m.title));
  }, trio);
  const enA = await arbol(A), enB = await arbol(B), sitio = (l) => l.filter((t) => /Equis|Ygriega|última hora/.test(t)).sort().join();
  ok(sitio(enA) === sitio(enB) && /^(Equis,Idea de última hora,· Ygriega|Idea de última hora,Ygriega,· Equis)$/.test(sitio(enA)), 'y ninguna página se queda sin sitio: se ven las dos, y la nueva, igual en los dos', { A: sitio(enA), B: sitio(enB) });
  ok(await A.evaluate(() => /Idea de última hora/.test(document.querySelector('.pg-tree').textContent) && /Equis/.test(document.querySelector('.pg-tree').textContent) && /Ygriega/.test(document.querySelector('.pg-tree').textContent)), 'también en el árbol del ordenador');
  await A.evaluate(() => Whider.Pages.emptyTrash());
  ok(await waitFor(B, (z) => !Whider.Pages.get(z), trio[2], 20000) && await B.evaluate((n) => !!Whider.Pages.get(n), idea) && await A.evaluate((n) => !!Whider.Pages.get(n), idea), 'vaciar la papelera no se lleva la que se añadió dentro');

  const errs = A.errs.concat(B.errs);
  ok(!errs.length, 'sin errores en la página', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `\n${fails} FALLO(S)` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
