// WHIDER en el iPhone (emuladores): el service worker está solo con la cuenta dentro (js/core/offline.js).
// El iPhone duerme las páginas que quedan detrás de la ventana de Google o que se cierran, y si el service worker vive en una
// de ellas nada de lo que piden las demás llega a la red (tests/mac/iphone, test0Vuelta y test0VueltaIcono). Aquí, lo que se
// puede comprobar sin un iPhone:
//  - Mientras se pide la cuenta no hay ninguno. Al entrar se pone, y WHIDER se abre sin conexión, con la sesión y las tareas.
//  - Al cerrar la sesión se quita: la página se carga otra vez (una sola) y no queda nada de la cuenta en el dispositivo.
//  - El de una versión anterior, también; con WHIDER abierta en otra pestaña, también. Sin conexión no se toca.
//  - Si ya se está entrando, la página no se carga otra vez. Lo que se estaba diciendo («Tu cuenta y sus datos se han
//    eliminado») se sigue viendo después.
//  - Si la sesión se cierra fuera de WHIDER (caduca o se revoca), lo que había en el dispositivo sigue, también lo que faltaba por
//    subir, y se sube al volver a entrar.
//  - Desde el icono, igual: tampoco pasa por él la página de acceso (entrar/), ni la recarga con la que WHIDER recibe la sesión.
//  - En Android y en el ordenador, como siempre: al abrir WHIDER, con cuenta o sin ella.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');
const { simular, cuenta, entrar } = require('./_cuentas');

const EMU = 'http://127.0.0.1:9099', FS = 'http://127.0.0.1:8085', PROJECT = 'demo-whider';
const cfg = {
  firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' },
  requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };
async function espera(p, fn, arg, ms) {
  const fin = Date.now() + (ms || 15000);
  while (Date.now() < fin) {
    try { if (await p.evaluate(fn, arg)) return true; } catch (e) { /* recargando */ }
    await sleep(150);
  }
  return false;
}

/** Un dispositivo: cuántas veces carga WHIDER la página (`veces`) y si se ve el error del navegador por no haber conexión */
async function dispositivo(b, tipo, init) {
  const ctx = await b.newContext(Object.assign({}, tipo, { locale: 'es-ES' }));
  await ctx.addInitScript((c) => { window.WHIDER_CONFIG = c; }, cfg);
  await ctx.addInitScript(simular);
  if (init) await ctx.addInitScript(init);
  return { ctx, p: await pestana(ctx) };
}
async function pestana(ctx, init) {
  const p = await ctx.newPage();
  if (init) await p.addInitScript(init);
  p.setDefaultTimeout(12000);
  p.veces = 0;
  p.on('domcontentloaded', () => { p.veces++; });
  p.on('pageerror', (e) => ok(false, 'sin errores de página', e.message));
  await p.goto(APP);
  return p;
}
const pide = (p) => espera(p, () => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen());
/** ¿Hay service worker? { puesto: está registrado, pasa: la página pasa por él } */
const trabajador = (p) => p.evaluate(async () => ({ puesto: !!(await navigator.serviceWorker.getRegistration()), pasa: !!navigator.serviceWorker.controller }));
const ninguno = async (p) => { const t = await trabajador(p); return !t.puesto && !t.pasa; };
/** Espera a que se pida la cuenta, ya sin él y con la página cargada otra vez */
const quitado = (p) => espera(p, async () => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen() &&
  !navigator.serviceWorker.controller && !(await navigator.serviceWorker.getRegistration()), null, 20000);
/** Espera a que la página pase por él */
const puesto = (p, ms) => espera(p, async () => !!navigator.serviceWorker.controller && !!(await navigator.serviceWorker.getRegistration()).active, null, ms);
/** El de una versión anterior, que se ponía siempre: se pone y se abre WHIDER otra vez, ya por él */
async function anterior(p) {
  await p.evaluate(() => navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready));
  return puesto(p);
}
async function dentro(p, email, name) {
  await entrar(p, email, name);
  await espera(p, () => !!Whider.Auth.user && !!Whider.Sync.uid() && Whider.Sync.status === 'synced', null, 20000);
  await espera(p, () => Whider.Onboarding.isOpen() || !document.body.classList.contains('no-tabs'), null, 3000);
  await sleep(400);
  await p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); });
}

(async () => {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const b = await chromium.launch(), IPHONE = devices['iPhone 14'];

  /* 1. Se entra, se usa sin conexión y se sale */
  const { ctx, p } = await dispositivo(b, IPHONE);
  await pide(p);
  await sleep(1500);
  ok((await ninguno(p)) && p.veces === 1, 'mientras se pide la cuenta no hay service worker, y la página se carga una sola vez', [await trabajador(p), p.veces]);
  await dentro(p, 'ana.pestana@example.com', 'Ana');
  ok(await puesto(p), 'al entrar se pone', await trabajador(p));
  await p.evaluate(() => Whider.State.addTask({ text: 'Regar las plantas' }));
  await espera(p, () => Whider.Sync.status === 'synced' && !Whider.Sync.pendingSince, null, 15000);
  const guardado = () => p.evaluate(() => caches.keys().then((k) => Promise.all(k.map((x) => caches.open(x).then((c) => c.keys())))).then((x) => x.flat().length));
  for (let i = 0; i < 60 && (await guardado()) < 100; i++) await sleep(250);
  await ctx.setOffline(true);
  await p.reload().catch(() => {});
  const abre = await espera(p, () => window.Whider && Whider.Auth && Whider.Auth.user && Whider.State.tasks.some((t) => t.text === 'Regar las plantas') && !Whider.AuthScreen.isOpen() && !!document.querySelector('.screen.active'));
  ok(abre, 'con la cuenta dentro, WHIDER se abre sin conexión', await p.evaluate(() => document.body.innerText.slice(0, 120)));
  await ctx.setOffline(false);
  await p.reload();
  await espera(p, () => window.Whider && Whider.Auth && Whider.Auth.user && Whider.Sync.status === 'synced');
  p.veces = 0;
  await p.evaluate(() => Whider.AccountMenu.open());
  await p.locator('.acct-out').click();
  await p.locator('.alert .btn.danger-fill').click();
  ok(await quitado(p), 'al cerrar la sesión se quita', await trabajador(p));
  await sleep(1500);
  ok(p.veces === 1 && (await ninguno(p)), 'y la página se ha cargado otra vez, una sola', p.veces);
  const queda = await p.evaluate(() => ({ dueno: Whider.State.meta.owner, tareas: Whider.State.tasks.length, guardado: Object.keys(localStorage).filter((k) => /Regar|ana\.pestana/.test(localStorage.getItem(k) || '')) }));
  ok(!queda.dueno && !queda.tareas && !queda.guardado.length, 'sin nada de la cuenta en el dispositivo', queda);

  /* 2. El de una versión anterior, con WHIDER abierta también en otra pestaña */
  ok(await anterior(p), '(una versión anterior lo había puesto)');
  const otra = await pestana(ctx);
  ok(await quitado(otra), 'el de una versión anterior se quita al abrir WHIDER, aunque esté abierta en otra pestaña', await trabajador(otra));
  await sleep(1500);
  ok(otra.veces === 2 && (await ninguno(otra)), 'con una sola carga más', otra.veces);
  await otra.reload();
  await pide(otra);
  await sleep(1200);
  ok(otra.veces === 3 && (await ninguno(otra)), 'y la siguiente vez, ninguna', otra.veces);
  await otra.close();
  // En un iPhone lento la página puede tardar en pintarse, y en una pestaña de detrás no lo hace hasta que se va a ella
  await p.reload();
  await pide(p);
  ok(await anterior(p), '(de nuevo el de una versión anterior)');
  const lenta = await pestana(ctx, () => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => setTimeout(() => raf(f), 1500);
  });
  ok((await quitado(lenta)) && lenta.veces === 2, 'también se quita, con una sola carga más, si la página tarda en pintarse', [await trabajador(lenta), lenta.veces]);
  await lenta.close();

  /* 3. Sin conexión no se toca: sin él, WHIDER no se podría abrir */
  await p.reload();
  await pide(p);
  ok(await anterior(p), '(otra vez el de una versión anterior)');
  await ctx.setOffline(true);
  p.veces = 0;
  await p.reload().catch(() => {});
  ok(await pide(p), 'sin conexión y sin entrar, WHIDER se abre');
  await sleep(1500);
  const sin = await trabajador(p);
  ok(sin.puesto && sin.pasa && p.veces === 1, 'y el que hubiera sigue', [sin, p.veces]);
  await ctx.setOffline(false);

  /* 4. Si ya se está entrando, la página no se carga otra vez */
  await p.evaluate(() => {
    // La respuesta que dice si hay internet tarda un poco: mientras, se pulsa «Continuar con Google»
    const f = window.fetch;
    window.fetch = (u, o) => (o && o.method === 'HEAD' ? new Promise((r) => setTimeout(r, 900)).then(() => f(u, o)) : f(u, o));
    window.WFB.signInWithPopup = () => new Promise(() => {});
    Whider.AuthScreen.open();
    document.querySelector('#authRoot .provider-btn.google').click();
  });
  p.veces = 0;
  await sleep(2500);
  const quieto = await p.evaluate(() => !!document.querySelector('#authRoot .provider-btn.loading'));
  ok(p.veces === 0 && quieto && !(await trabajador(p)).puesto, 'si ya se está entrando se quita igual, pero la página no se carga otra vez', [p.veces, quieto, await trabajador(p)]);

  /* 5. Lo que se pulse mientras la página se va no abre la ventana de Google: se quedaría sin la app */
  await p.reload();
  await pide(p);
  ok(await anterior(p), '(y otra vez el de una versión anterior)');
  let pedida;
  const sale = new Promise((r) => { pedida = r; });
  const despacio = async (r) => { if (r.request().isNavigationRequest()) { pedida(); await sleep(1800); } await r.continue().catch(() => {}); };
  await ctx.route('**/app', despacio);
  const sitio = await p.evaluate(() => {
    window.WFB.signInWithPopup = () => { localStorage.setItem('prueba.abre', '1'); return new Promise(() => {}); };
    Whider.AuthScreen.open();
    const r = document.querySelector('#authRoot .provider-btn.google').getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
  p.veces = 0;
  await sale;
  await sleep(300);
  const antes = p.veces;
  await p.touchscreen.tap(sitio[0], sitio[1]);
  await espera(p, () => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen() && !navigator.serviceWorker.controller, null, 8000);
  const abierta = await p.evaluate(() => localStorage.getItem('prueba.abre'));
  ok(antes === 0 && p.veces === 1 && !abierta, 'lo que se pulse mientras la página se carga otra vez no abre la ventana de Google', [antes, p.veces, abierta]);
  await ctx.unroute('**/app', despacio);

  /* 6. Al eliminar la cuenta, lo que se dice se sigue viendo después */
  await p.reload();
  await pide(p);
  await sleep(1200);
  await dentro(p, 'berta.pestana@example.com', 'Berta');
  await puesto(p);
  p.veces = 0;
  await p.evaluate(() => Whider.App.deleteAccount());
  await espera(p, () => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen() && !navigator.serviceWorker.controller, null, 25000);
  const dicho = await espera(p, () => /se han eliminado/.test((document.querySelector('.toast') || {}).innerText || ''), null, 3000);
  ok(p.veces === 1 && dicho, 'al eliminar la cuenta también se quita, y «Tu cuenta y sus datos se han eliminado» se ve después de cargarse otra vez', [p.veces, dicho]);

  /* 7. La sesión se cierra fuera de WHIDER, con una tarea sin subir */
  await dentro(p, 'dana.pestana@example.com', 'Dana');
  await puesto(p);
  p.veces = 0;
  await p.evaluate(() => { Whider.State.addTask({ text: 'Comprar pan' }); return Whider.Auth.logout(); });
  const fuera = await espera(p, async () => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen() && !navigator.serviceWorker.controller && !(await navigator.serviceWorker.getRegistration()), null, 20000);
  await sleep(1500);
  const sigue = await p.evaluate(() => ({ dueno: !!Whider.State.meta.owner, tarea: Whider.State.tasks.some((t) => t.text === 'Comprar pan'), pide: Whider.AuthScreen.isOpen() }));
  ok(fuera && p.veces === 1 && sigue.dueno && sigue.tarea && sigue.pide, 'si la sesión caduca también se quita, y lo que había en el dispositivo sigue', [fuera, p.veces, sigue]);
  await entrar(p, 'dana.pestana@example.com', 'Dana');
  await espera(p, () => !!Whider.Auth.user && !Whider.AuthScreen.isOpen() && Whider.Sync.status === 'synced' && !Whider.Sync.pendingSince, null, 20000);
  const nube = await (await fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/users/${await p.evaluate(() => Whider.Auth.user.uid)}/state/app`, { headers: { Authorization: 'Bearer owner' } })).text();
  const otraVez = await puesto(p);
  ok(/Comprar pan/.test(nube) && otraVez, 'al volver a entrar se sube lo que faltaba, y se pone otra vez', [nube.slice(0, 120), otraVez]);
  await ctx.close();

  /* 8. Desde el icono: se entra en otra página de WHIDER (entrar/), que le pasa la sesión, y WHIDER se carga otra vez con ella */
  const icono = await dispositivo(b, IPHONE, () => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }));
  const I = icono.p;
  await pide(I);
  await sleep(1500);
  ok((await ninguno(I)) && I.veces === 1, 'desde el icono, mientras se pide la cuenta tampoco hay', [await trabajador(I), I.veces]);
  const abreAcceso = icono.ctx.waitForEvent('page', { timeout: 8000 });
  await I.click('#authRoot .provider-btn.google');
  const acceso = await abreAcceso;
  await acceso.waitForSelector('#go:not([hidden])');
  ok(/\/entrar\/\?/.test(acceso.url()) && (await ninguno(acceso)), 'la página de acceso no pasa por él', [acceso.url(), await trabajador(acceso)]);
  await acceso.evaluate((c) => { window.__cuentaPrueba = c; }, cuenta('cora.pestana@example.com', 'Cora'));
  I.veces = 0;
  await acceso.click('#go');
  const llega = await espera(I, () => window.Whider && Whider.Auth && Whider.Auth.user && !Whider.AuthScreen.isOpen(), null, 15000);
  ok(llega && I.veces === 1, 'se entra, y WHIDER se ha cargado otra vez con la sesión', [llega, I.veces]);
  ok((await ninguno(I)) && (await puesto(I)), 'sin él, que se pone un momento después', await trabajador(I));
  await espera(I, () => Whider.Sync.status === 'synced' && !Whider.Sync.pendingSince, null, 15000);
  I.veces = 0;
  await I.evaluate(() => Whider.App.logout());
  ok(await espera(I, async () => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen() && !navigator.serviceWorker.controller && !(await navigator.serviceWorker.getRegistration()), null, 20000),
    'y al cerrar la sesión se quita', await trabajador(I));
  await sleep(1500);
  ok(I.veces === 1, 'con una sola carga más', I.veces);
  await icono.ctx.close();

  /* 9. Lo demás, como siempre */
  for (const [como, tipo] of [
    ['en Android', devices['Pixel 7']],
    ['en el ordenador', { viewport: { width: 1280, height: 860 } }]
  ]) {
    const d = await dispositivo(b, tipo);
    await pide(d.p);
    ok(await puesto(d.p), como + ' se pone al abrir WHIDER, también sin haber entrado', await trabajador(d.p));
    await d.p.reload();
    await pide(d.p);
    await sleep(1200);
    const t = await trabajador(d.p);
    ok(t.puesto && t.pasa && d.p.veces === 2, como + ' no se quita', [t, d.p.veces]);
    await d.ctx.close();
  }

  await b.close();
  console.log(fails ? fails + ' fallos' : 'TODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
