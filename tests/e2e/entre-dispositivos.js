// Dos dispositivos de la misma cuenta con WHIDER a la vista (emuladores): lo que cambia uno se ve en la pantalla del otro sin
// tocar nada (nombres, papelera, favoritas y páginas nuevas del Cuaderno) y nadie deshace lo que ha hecho el otro: ni por
// entrar y salir del título de una página, ni por guardar una tarea que se tenía abierta.
const { chromium, devices } = require('playwright');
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
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 400) : '')); if (!c) fails++; };
/** Espera a que se cumpla en ese dispositivo (hasta 12 s) */
async function espera(p, fn, arg) {
  const end = Date.now() + 12000;
  while (Date.now() < end) {
    try { if (await p.evaluate(fn, arg)) return true; } catch { /* recargando */ }
    await sleep(150);
  }
  return false;
}
async function dispositivo(b, nombre, opts) {
  const ctx = await b.newContext(opts);
  await ctx.addInitScript((c) => { window.WHIDER_CONFIG = c; }, cfg);
  await ctx.addInitScript(simular);
  const p = await ctx.newPage();
  p.errs = [];
  p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => p.errs.push(nombre + ': ' + e.message));
  await p.goto(APP);
  await sleep(2000);
  return p;
}
async function dentro(p, nombre) {
  await entrar(p, 'dos.dispositivos@ejemplo.com', nombre);
  await sleep(2400);
  await p.evaluate(() => {
    if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click();
    Whider.Notify.check = function () {};
    // Lo que se ve en la lista del Cuaderno: el árbol del ordenador o la portada del móvil
    window.lista = () => Array.from(document.querySelectorAll('#screen-notes .pt-item .pt-t')).map((e) => e.textContent);
    window.titulo = () => (document.querySelector('.pg-pane .pg-title') || {}).textContent;
  });
  await sleep(600);
}

(async () => {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const b = await chromium.launch();
  const [A, M] = await Promise.all([dispositivo(b, 'Ordenador', { viewport: { width: 1280, height: 860 } }), dispositivo(b, 'Móvil', { ...devices['Pixel 7'] })]);
  await dentro(A, 'Ana');
  await dentro(M);
  ok((await espera(A, () => Whider.PageSync.live())) && (await espera(M, () => Whider.PageSync.live())), 'los dos escuchan la nube');

  const ids = await A.evaluate(() => { const P = Whider.Pages; return ['Uno', 'Dos', 'Tres', 'Cuatro'].map((t) => P.create({ title: t, blocks: [P.block('p', 'Texto de ' + t)] }).id); });
  await A.evaluate((x) => { Whider.Router.go('notes'); Whider.Notes.openPage(x); }, ids[0]);
  await M.evaluate(() => { Whider.Router.go('notes'); Whider.Notes.openPage(null); });
  ok(await espera(M, () => ['Uno', 'Dos', 'Tres', 'Cuatro'].every((t) => window.lista().includes(t))), 'las páginas nuevas del ordenador salen solas en la portada del Cuaderno del móvil', await M.evaluate(() => window.lista()));

  /* 1. Los nombres */
  const nombre = (p, x, t) => p.evaluate(([i, n]) => { Whider.Pages.update(i, { title: n }, { reason: 'title' }); }, [x, t]);
  await nombre(M, ids[0], 'Desde el móvil');
  ok(await espera(A, () => window.lista().includes('Desde el móvil') && !window.lista().includes('Uno')), 'un nombre cambiado en el móvil se ve en la lista del ordenador', await A.evaluate(() => window.lista()));
  ok(await espera(A, () => window.titulo() === 'Desde el móvil'), 'y en la página, que estaba abierta', await A.evaluate(() => window.titulo()));
  await nombre(A, ids[1], 'Desde el ordenador');
  ok(await espera(M, () => window.lista().includes('Desde el ordenador') && !window.lista().includes('Dos')), 'y al revés, en la portada del móvil', await M.evaluate(() => window.lista()));
  // Entrar y salir del título, sin escribir, no devuelve el nombre de antes
  const salir = () => A.locator('.pg-pane .pg-edited').click();
  await A.locator('.pg-pane .pg-title').click();
  await sleep(150);
  await nombre(M, ids[0], 'Otra vez');
  await espera(A, (x) => Whider.Pages.get(x).title === 'Otra vez', ids[0]);
  await sleep(300);
  await salir();
  ok(await espera(A, () => window.titulo() === 'Otra vez'), 'con el cursor en el título, al salir se ve el nombre nuevo', await A.evaluate(() => window.titulo()));
  await sleep(2200);
  ok((await A.evaluate((x) => Whider.Pages.get(x).title, ids[0])) === 'Otra vez' && (await M.evaluate((x) => Whider.Pages.get(x).title, ids[0])) === 'Otra vez',
    'y no se deshace en ninguno de los dos', [await A.evaluate((x) => Whider.Pages.get(x).title, ids[0]), await M.evaluate((x) => Whider.Pages.get(x).title, ids[0])]);
  await A.locator('.pg-pane .pg-title').click();
  await A.keyboard.press('Control+A');
  await A.keyboard.type('Escrito en el ordenador', { delay: 30 });
  await salir();
  ok(await espera(M, () => window.lista().includes('Escrito en el ordenador')), 'lo que sí se escribe en el título llega al móvil', await M.evaluate(() => window.lista()));

  /* 2. Favoritas, páginas vacías y papelera */
  await M.evaluate((x) => { Whider.Pages.update(x, { fav: true }); }, ids[2]);
  ok(await espera(A, () => Array.from(document.querySelectorAll('.pg-tree .fav .pt-t')).some((e) => e.textContent === 'Tres')), 'una favorita marcada en el móvil sale en «Favoritas» del ordenador');
  await M.evaluate(() => { Whider.Pages.create({ title: 'Vacía' }); });
  ok(await espera(A, () => window.lista().includes('Vacía')), 'una página nueva todavía vacía también sale en la lista', await A.evaluate(() => window.lista()));
  await A.evaluate((x) => { Whider.Pages.remove(x); }, ids[1]);
  ok(await espera(M, () => !window.lista().includes('Desde el ordenador')), 'lo que se manda a la papelera en el ordenador deja de verse en el móvil', await M.evaluate(() => window.lista()));
  // La página abierta en uno se manda a la papelera en el otro
  await A.evaluate((x) => { Whider.Notes.openPage(x); }, ids[3]);
  await sleep(500);
  await M.evaluate((x) => { Whider.Pages.remove(x); }, ids[3]);
  ok(await espera(A, () => !document.querySelector('.pg-pane .pg-title') && !!document.querySelector('.pg-pane .pg-home') && /«Cuatro» está en la papelera/.test(document.body.textContent)),
    'si era la que estaba abierta, el ordenador vuelve a la portada y dice dónde está');
  // En esa portada, los nombres que cambian en el móvil también se ponen al día solos
  const tarjetas = () => A.evaluate(() => Array.from(document.querySelectorAll('.pg-home .pg-card strong')).map((e) => e.textContent));
  await nombre(M, ids[0], 'Visto en la portada');
  ok(await espera(A, () => Array.from(document.querySelectorAll('.pg-home .pg-card strong')).some((e) => e.textContent === 'Visto en la portada')), 'la portada del ordenador enseña el nombre cambiado en el móvil', await tarjetas());
  // El enlace a una subpágina, dentro de la página que está abierta
  const sub = await A.evaluate((m) => {
    const P = Whider.Pages, s = P.create({ title: 'Dentro', parent: m }).id;
    P.setBlocks(m, [P.block('page', '', { ref: s })]);
    Whider.Notes.openPage(m);
    return s;
  }, ids[0]);
  const enlace = () => A.evaluate(() => (document.querySelector('.pg-pane .bk-pagelink') || {}).textContent);
  await espera(M, (x) => !!Whider.Pages.get(x), sub);
  await nombre(M, sub, 'Dentro, con otro nombre');
  ok(await espera(A, () => /Dentro, con otro nombre/.test(document.querySelector('.pg-pane .bk-pagelink').textContent)), 'el enlace a una subpágina cambia de nombre cuando lo hace el móvil', await enlace());
  await M.evaluate((x) => { Whider.Pages.remove(x); }, sub);
  ok(await espera(A, () => /En la papelera/.test(document.querySelector('.pg-pane .bk-pagelink').textContent)), 'y dice que está en la papelera', await enlace());
  await M.evaluate((x) => { Whider.Notes.openPage(x); }, ids[2]);
  await sleep(700);
  await A.evaluate((x) => { Whider.Pages.remove(x); }, ids[2]);
  ok(await espera(M, () => !document.querySelector('.pg-pane') && window.lista().includes('Vacía')), 'y el móvil, igual', await M.evaluate(() => document.querySelector('#screen-notes').innerText.slice(0, 160)));

  /* 3. Una tarea abierta en el ordenador mientras el móvil le cambia la fecha: guardar el título no la devuelve a la de antes */
  const tarea = await A.evaluate(() => Whider.State.addTask({ text: 'Preparar la visita', date: Whider.U.today() }).id);
  ok(await espera(M, (x) => !!Whider.State.find(x), tarea), 'una tarea nueva llega al móvil');
  await A.evaluate((x) => { Whider.Editor.open(x); }, tarea);
  await sleep(450);
  const dia = await M.evaluate((x) => { const d = Whider.U.addDays(Whider.U.today(), 3); Whider.State.updateTask(x, { date: d, notes: 'Llevar los planos' }); return d; }, tarea);
  await espera(A, ([x, d]) => Whider.State.find(x).date === d, [tarea, dia]);
  await A.locator('.sheet-layer.open textarea').first().fill('Preparar la visita del lunes');
  await A.locator('.sheet-layer.open button', { hasText: /^Guardar/ }).first().click();
  const igual = ([x, d]) => { const t = Whider.State.find(x); return t.text === 'Preparar la visita del lunes' && t.date === d && t.notes === 'Llevar los planos'; };
  const como = (p) => p.evaluate((x) => { const t = Whider.State.find(x); return [t.text, t.date, t.notes]; }, tarea);
  ok((await espera(A, igual, [tarea, dia])) && (await espera(M, igual, [tarea, dia])), 'una tarea abierta en el ordenador y cambiada en el móvil queda con lo de los dos', [await como(A), await como(M)]);

  const errs = A.errs.concat(M.errs);
  ok(!errs.length, 'sin errores en la página', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `\n${fails} FALLO(S)` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
