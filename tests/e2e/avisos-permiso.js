// El permiso de las notificaciones en el navegador: se pregunta al crear la primera tarea con aviso, una sola vez, y lo
// que se conteste se ve en seguida en Inicio y en Ajustes → Avisos. También si el permiso que lee la app
// (Notification.permission) cambia un poco después de la respuesta, o si cambia y la respuesta no llega (Safari en el
// Mac). Y como una web solo puede avisar mientras está abierta (en un móvil, mientras está en pantalla), se dice donde se
// decide: en la presentación, en Inicio y en Ajustes. La app de Android, que avisa siempre, no lo dice.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };

(async () => {
  const b = await chromium.launch();
  for (const [nombre, tarda, calla] of /** @type {[string, number, boolean][]} */ ([
    ['Chrome y Firefox', 0, false], ['el permiso cambia después de la respuesta', 400, false], ['el permiso cambia y no hay respuesta (Safari)', 400, true]
  ])) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(([ms, calla]) => {
      window.WHIDER_CONFIG = { firebase: null };
      localStorage.setItem('whider.seenVersion', '999.0.0');
      localStorage.setItem('whider.installHint', 'x');
      localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 60 * 86400000, seenAchievements: [], firstSteps: { hidden: true } }));
      let permiso = 'default';
      window.preguntas = 0;
      Object.defineProperty(Notification, 'permission', { get: () => permiso });
      Notification.requestPermission = () => {
        window.preguntas++;
        return permiso !== 'default' ? Promise.resolve(permiso) : new Promise((r) => {
          window.contesta = (x) => { if (ms) setTimeout(() => { permiso = x; }, ms); else permiso = x; if (!calla) r(x); };
        });
      };
    }, /** @type {[number, boolean]} */ ([tarda, calla]));
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(APP);
    await p.waitForSelector('.screen.active .composer input');
    const ve = () => p.evaluate(() => ({
      preguntas: window.preguntas,
      inicio: (document.querySelector('#screen-home').innerText.match(/[^\n]*otificaciones[^\n]*/) || [''])[0],
      aviso: [...document.querySelectorAll('.toast:not(.out)')].map((t) => t.textContent).join(' · ')
    }));
    const contesta = async (x) => { await p.evaluate((r) => window.contesta(r), x); await sleep(tarda + (calla ? 900 : 400)); };

    await p.click('#topbar .tb-new');
    await p.waitForSelector('.qa-input');
    ok((await ve()).preguntas === 0, nombre + ': al abrir la app o una tarea nueva no se pregunta nada');
    await p.fill('.qa-input', 'Pagar el alquiler');
    await p.keyboard.press('Enter');
    await sleep(400);
    let v = await ve();
    ok(v.preguntas === 1 && v.inicio === 'Activar notificaciones', 'al crear una tarea con aviso, pregunta; mientras, Inicio las ofrece', v);
    // Se cierra la pregunta sin contestar
    await contesta('default');
    v = await ve();
    ok(v.inicio === 'Activar notificaciones' && !v.aviso, 'si se cierra sin contestar, no dice nada y siguen ofrecidas en Inicio', v);
    await p.keyboard.press('Escape');
    await sleep(600);
    await p.click('#screen-home :text("Activar notificaciones")');
    v = await ve();
    ok(v.preguntas === 2, 'desde ahí vuelve a preguntar', v);
    ok(await p.evaluate(() => /mientras WHIDER está abierta/.test(document.querySelector('#screen-home').innerText)), 'e Inicio dice cuándo podrá avisar');
    await contesta('granted');
    v = await ve();
    ok(v.inicio === '' && v.aviso === 'Notificaciones activadas', '«Permitir»: lo dice e Inicio deja de ofrecerlas', v);
    await p.evaluate(() => Whider.Settings.open('alerts'));
    await sleep(700);
    const celda = () => p.evaluate(() => [...document.querySelectorAll('.sheet-layer.open .cell, .st-page .cell')].map((c) => c.innerText.replace(/\s+/g, ' ')).find((t) => /^Notificaciones/.test(t)));
    ok((await celda()) === 'Notificaciones Activadas', 'y Ajustes → Avisos dice «Activadas»', await celda());
    ok(await p.evaluate(() => /los avisos llegan mientras WHIDER está abierta/.test(document.body.innerText)), 'y cuándo llegan los avisos');
    ok(!errs.length, 'sin errores', errs);
    await ctx.close();

    // Desde Ajustes, y contestando que no
    const c2 = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await c2.addInitScript(([ms, calla]) => {
      window.WHIDER_CONFIG = { firebase: null };
      localStorage.setItem('whider.seenVersion', '999.0.0');
      localStorage.setItem('whider.installHint', 'x');
      localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 60 * 86400000, seenAchievements: [], firstSteps: { hidden: true } }));
      let permiso = 'default';
      Object.defineProperty(Notification, 'permission', { get: () => permiso });
      Notification.requestPermission = () => new Promise((r) => { setTimeout(() => { if (ms) setTimeout(() => { permiso = 'denied'; }, ms); else permiso = 'denied'; if (!calla) r('denied'); }, 200); });
    }, /** @type {[number, boolean]} */ ([tarda, calla]));
    const q = await c2.newPage();
    await q.goto(APP);
    await q.waitForSelector('.screen.active .composer input');
    await q.evaluate(() => { Whider.State.addTask({ text: 'Llamar', date: Whider.U.today(), warn: true }); Whider.Settings.open('alerts'); });
    await sleep(700);
    const fila = () => q.evaluate(() => { const c = [...document.querySelectorAll('.sheet-layer.open .cell, .st-page .cell')].find((x) => /^Notificaciones/.test(x.innerText)); return c ? c.innerText.replace(/\s+/g, ' ') : ''; });
    ok((await fila()) === 'Notificaciones Desactivadas', 'Ajustes → Avisos: «Desactivadas» antes de preguntar', await fila());
    await q.click('.sheet-layer.open .cell:has-text("Notificaciones"), .st-page .cell:has-text("Notificaciones")');
    await sleep(tarda + (calla ? 1100 : 700));
    ok((await fila()) === 'Notificaciones Bloqueadas', '«No permitir»: Ajustes → Avisos dice «Bloqueadas» sin salir de ahí', await fila());
    ok(await q.evaluate(() => /Notificaciones bloqueadas/.test(document.querySelector('#screen-home').innerText)), 'e Inicio también');
    await c2.close();
  }
  // Cuándo puede avisar, en la presentación, en Inicio y en Ajustes → Avisos
  for (const [donde, vista, puente, dice] of /** @type {[string, any, boolean, string][]} */ ([
    ['en un ordenador', { viewport: { width: 1280, height: 800 } }, false, 'abierta'],
    ['en un móvil', devices['iPhone 13'], false, 'en pantalla'],
    ['en la app de Android', devices['Pixel 7'], true, '']
  ])) {
    const c3 = await b.newContext({ ...vista, locale: 'es-ES' });
    await c3.addInitScript((d) => {
      window.WHIDER_CONFIG = { firebase: null };
      localStorage.setItem('whider.installHint', 'x');
      if (!('Notification' in window)) window.Notification = /** @type {any} */ (function () {});
      Object.defineProperty(Notification, 'permission', { get: () => 'default' });
      if (d) {
        window.WhiderAndroid = {
          fontScale: () => 1, installer: () => 'com.android.vending', getNotificationPermission: () => 'default',
          requestNotificationPermission: () => {}, showNotification: () => {}, syncReminders: () => {}
        };
      }
    }, puente);
    const o = await c3.newPage();
    await o.goto(APP);
    await o.waitForSelector('#onboardingRoot h1');
    const texto = (sel) => o.evaluate((x) => { const r = /** @type {HTMLElement} */ (document.querySelector(x)); return r ? r.innerText : ''; }, sel);
    const bien = (t) => (dice ? new RegExp('mientras WHIDER est[áé] ' + dice).test(t) : !/mientras WHIDER/.test(t));
    let pregunta = '';
    for (let i = 0; i < 6 && !/¿Te aviso\?/.test(pregunta); i++) {
      if (await o.$('.ob-input')) await o.fill('.ob-input', 'Prueba');
      if (await o.$('.ob-use')) await o.click('.ob-use >> nth=0');
      await o.click('.ob-foot .btn.primary');
      await sleep(600);
      pregunta = await texto('#onboardingRoot');
    }
    ok(/¿Te aviso\?/.test(pregunta) && bien(pregunta), donde + ', la presentación dice cuándo avisa', pregunta);
    await o.click('.ob-use >> nth=1');
    await o.click('.ob-foot .btn.primary');
    await sleep(700);
    await o.evaluate(() => { Whider.State.addTask({ text: 'Llamar', date: Whider.U.today(), warn: true }); Whider.Router.refresh(); });
    await sleep(500);
    const inicio = await texto('#screen-home');
    ok(/Activar notificaciones/.test(inicio) && bien(inicio), donde + ', Inicio también', inicio.slice(-300));
    await o.evaluate(() => Whider.Settings.open('alerts'));
    await sleep(700);
    const ajustes = await o.evaluate(() => [...document.querySelectorAll('.sheet-layer.open, .st-page')].map((x) => /** @type {HTMLElement} */ (x).innerText).join(' '));
    ok(/Notificaciones/.test(ajustes) && bien(ajustes), donde + ', y Ajustes → Avisos', ajustes.slice(0, 400));
    await c3.close();
  }
  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO OK · lo que se contesta a las notificaciones se ve en seguida');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FAIL ' + e.stack); process.exit(1); });
