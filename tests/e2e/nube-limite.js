// Límite diario de la nube agotado (plan gratuito de Firebase), nube que no responde y conexión lenta: nada se pierde, la app dice qué
// pasa —también en un dispositivo recién estrenado, que no puede parecer vacío sin más— y todo sube y baja solo cuando vuelve a responder
const { chromium } = require('playwright');
const { simular, entrar } = require('./_cuentas');
const { EMU, PROJECT, RUTA, sleep, vacia, doc, deQuien, hasta, sinCuota, comoGoogle } = require('./_nube');
const APP = 'http://127.0.0.1:8642/app';
const cfg = { firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' }, googleWebClientId: 'x', requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 } };
let fails = 0;
const ok = (n, c, e) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (e !== undefined ? '  → ' + JSON.stringify(e) : '')); };

(async () => {
  await vacia();
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errs = [];
  const mk = async (movil) => {
    const ctx = await b.newContext(Object.assign({ locale: 'es-ES' }, movil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } }));
    await ctx.addInitScript(c => { window.WHIDER_CONFIG = c; localStorage.setItem('whider.seenVersion', '999.0.0'); localStorage.setItem('whider.installHint', 'x'); }, cfg);
    await ctx.addInitScript(simular); await comoGoogle(ctx);
    // Todo lo que llega a decir el aviso de arriba
    await ctx.addInitScript(() => { window.__avisos = []; setInterval(() => { const e = document.querySelector('.screen.active .arriving'), x = e ? e.innerText.replace(/\s+/g, ' ') : ''; if (window.__avisos.slice(-1)[0] !== x) window.__avisos.push(x); }, 60); });
    const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errs.push(e.message));
    await p.goto(APP); await p.waitForFunction(() => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen()); await sleep(600);
    return p;
  };
  const cierra = p => p.evaluate(() => { if (Whider.Onboarding.isOpen()) document.querySelector('#onboardingRoot .nav-btn').click(); });
  const uid = p => p.evaluate(() => Whider.Auth.user.uid);
  const texto = p => p.evaluate(() => document.querySelector('.screen.active').innerText.replace(/\s+/g, ' '));
  const avisos = p => p.evaluate(() => window.__avisos.filter(Boolean));
  /** Una cuenta con una tarea y una página en la nube, desde un ordenador */
  const conDatos = async quien => {
    const A = await mk(false); await entrar(A, quien, 'Ana'); await sleep(2200); await cierra(A); await sleep(300);
    await A.evaluate(async () => { const P = Whider.Pages; Whider.State.addTask({ text: 'De antes' }); P.create({ title: 'Página de antes', blocks: [P.block('p', 'hola')] }); await Whider.PageSync.now(); await Whider.Sync.push(); });
    await hasta(async () => /De antes/.test(JSON.stringify(await doc('users/' + await uid(A) + '/state/app'))), 8000);
    return A;
  };

  /* ---------- 1. Usando la app con el límite agotado ---------- */
  const usando = async () => {
    const A = await conDatos('uno@example.com'), id = await uid(A);
    ok('cuenta recién creada: nunca dice que falte algo por llegar', !(await avisos(A)).length, await avisos(A));
    await A.route(RUTA, sinCuota);
    await A.evaluate(async () => {
      const P = Whider.Pages; Whider.State.addTask({ text: 'Con la nube al límite' });
      const m = P.create({ title: 'Página al límite', blocks: [P.block('p', 'texto')] }), f = await Whider.Files.add(new File(['x'.repeat(5000)], 'notas.txt', { type: 'text/plain' }), {});
      P.setBlocks(m.id, P.content(m.id).blocks.concat([Object.assign(P.block('file', ''), { f: f.f, n: 'notas.txt', s: 5000, m: 'text/plain' })]));
    });
    // Antes de rendirse, Firebase insiste cinco veces: medido, entre 6 y 12 segundos en los que la app dice «Guardando en la nube…»
    const dice = await hasta(() => A.evaluate(() => /límite de uso/.test(Whider.Sync.statusText())), 25000);
    ok('al límite: lo dice, y que lo volverá a intentar', dice, await A.evaluate(() => Whider.Sync.statusText()));
    await sleep(2500); await A.reload(); await A.waitForFunction(() => window.Whider && Whider.Auth && Whider.Auth.user); await sleep(5000);
    const tras = await A.evaluate(() => ({ t: Whider.State.tasks.map(t => t.text).sort(), p: Whider.Pages.all().map(m => m.title).sort(), f: Whider.Files.unsaved() }));
    ok('se cierra y se vuelve a abrir: todo sigue ahí', tras.t.join() === 'Con la nube al límite,De antes' && tras.p.join() === 'Página al límite,Página de antes' && tras.f === 1, tras);
    ok('y no dice que falte algo por llegar (lo suyo está aquí)', !(await avisos(A)).length, await avisos(A));
    // Vuelve la cuota: sube todo solo, también el archivo (antes, tras tres fallos, no se volvía a intentar)
    await A.unroute(RUTA); await A.evaluate(() => Whider.State.addTask({ text: 'Ya con cuota' }));
    const sube = await hasta(async () => {
      const app = JSON.stringify(await doc(`users/${id}/state/app`)), l = await deQuien(id);
      return ['De antes', 'Con la nube al límite', 'Ya con cuota'].every(x => app.includes(x)) && l.filter(x => /\/pages\//.test(x)).length === 2 && l.some(x => /\/files\/[^/]+$/.test(x));
    }, 45000);
    ok('al volver, suben las tareas, las páginas y el archivo', sube, (await deQuien(id)).filter(x => /pages|files|state/.test(x)));
    ok('y no queda nada pendiente', await hasta(() => A.evaluate(() => Whider.Files.unsaved() === 0 && Whider.Sync.status === 'synced'), 8000));
  };

  /* ---------- 2. Un dispositivo nuevo con el límite agotado ---------- */
  const estrenando = async () => {
    const A = await conDatos('dos@example.com'); await A.context().close();
    const B = await mk(true); await B.route(RUTA, sinCuota); await entrar(B, 'dos@example.com', 'Ana');
    const sale = await hasta(async () => /Tus datos aún no han llegado .*límite de uso/.test(await texto(B)), 25000);
    ok('dispositivo nuevo, al límite: dice que sus datos aún no han llegado', sale, (await texto(B)).slice(0, 260));
    ok('y no que no hay nada por hacer', !/Nada por hacer hoy/.test(await texto(B)));
    for (const s of ['tasks', 'calendar', 'notes']) { await B.evaluate(x => Whider.Router.go(x), s); await sleep(s === 'notes' ? 1500 : 500); ok('también en ' + s, /Tus datos aún no han llegado/.test(await texto(B)) && !/está vacío|Todo al día/.test(await texto(B))); }
    await B.evaluate(() => { Whider.Router.go('home'); Whider.State.addTask({ text: 'Escrita mientras tanto' }); }); await sleep(600);
    await B.unroute(RUTA); await B.evaluate(() => Whider.Sync.push());
    const llega = await hasta(() => B.evaluate(() => Whider.State.tasks.map(t => t.text).sort().join() === 'De antes,Escrita mientras tanto' && Whider.Pages.count() === 1), 45000);
    ok('al volver, llega todo y se junta con lo escrito aquí', llega, await B.evaluate(() => [Whider.State.tasks.map(t => t.text), Whider.Pages.count()]));
    await B.evaluate(() => Whider.Router.go('notes')); await sleep(900);
    ok('y el aviso se quita, también en el Cuaderno', !/Tus datos aún no|Trayendo/.test(await texto(B)) && !(await B.evaluate(() => Whider.State.meta.waiting)));
  };

  /* ---------- 3. Conexión lenta; una cuenta sin nada; una cuenta nueva con el límite agotado ---------- */
  const lenta = async () => {
    const A = await conDatos('tres@example.com'); await A.context().close();
    const C = await mk(false); await C.route(RUTA, async r => { await sleep(4500); r.continue().catch(() => {}); }); await entrar(C, 'tres@example.com', 'Ana');
    ok('conexión lenta: mientras llegan, lo dice', await hasta(async () => /Trayendo tus datos de la nube/.test(await texto(C)), 9000), (await texto(C)).slice(0, 160));
    ok('conexión lenta: llegan y se quita', await hasta(() => C.evaluate(() => Whider.State.tasks.length === 1 && !document.querySelector('.screen.active .arriving')), 30000));
  };
  const nada = async () => {
    const A = await mk(false); await entrar(A, 'cuatro@example.com', 'Ana'); await sleep(2500); await cierra(A); await sleep(1200); await A.context().close();
    const D = await mk(true); await entrar(D, 'cuatro@example.com', 'Ana'); await sleep(4500);
    ok('cuenta sin nada: lo normal, sin avisos', /Nada por hacer hoy/.test(await texto(D)) && !(await avisos(D)).length, await avisos(D));
    const N = await mk(true); await N.route(RUTA, sinCuota); await entrar(N, 'cinco@example.com', 'Ana'); await sleep(3500); await cierra(N); await sleep(500);
    await N.evaluate(() => Whider.State.addTask({ text: 'La primera', date: Whider.U.today() })); await sleep(1500); const id = await uid(N);
    ok('cuenta nueva con la nube al límite: funciona, sin avisos de que falte algo', /La primera/.test(await texto(N)) && !(await avisos(N)).length, await avisos(N));
    await N.unroute(RUTA); await N.evaluate(() => Whider.Sync.push());
    ok('y lo escrito sube al volver', await hasta(async () => /La primera/.test(JSON.stringify(await doc(`users/${id}/state/app`))), 20000));
  };

  const r = await Promise.allSettled([usando(), estrenando(), lenta(), nada()]);
  r.forEach(x => { if (x.status === 'rejected') ok('sin fallos de la prueba', false, String(x.reason).slice(0, 400)); });
  ok('sin errores', !errs.length, errs);
  console.log(fails ? '\n' + fails + ' FALLOS' : '\nTODO OK');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(String(e).slice(0, 600)); process.exit(2); });
