// Mantener el dedo pulsado. Cada sistema avisa de ello (`contextmenu`) a su manera: Android, con el dedo puesto, a los 0,4 s (0,5 en
// Android 9 y anteriores, y hasta 1,5 si se cambia en los ajustes de accesibilidad); Windows, al levantarlo; el iPhone, nunca, y al
// levantarlo puede llegar además un clic. En todos, el menú de un mensaje sale una sola vez y sigue ahí al levantar el dedo, y una tarea
// queda elegida. Los avisos los pone la prueba: este navegador no los manda cuando el dedo es de mentira.
const { chromium } = require('playwright');
const { APP, sleep } = require('./_util');
const { chatSinNube } = require('./_chat');

let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Mobile/15E148 Safari/604.1';
const SISTEMAS = {
  'Android 10 o posterior': { avisa: 400 },
  'Android 9 o anterior': { avisa: 500 },
  'Android, con más tiempo para pulsar': { avisa: 1000 },
  Windows: { alSoltar: true },
  iPhone: { clic: true, ua: IPHONE }
};

(async () => {
  const b = await chromium.launch();
  const uno = async (sistema) => {
    const { avisa, alSoltar, clic, ua } = SISTEMAS[sistema];
    const ctx = await b.newContext({ locale: 'es-ES', viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, ...(ua ? { userAgent: ua } : {}) });
    await ctx.addInitScript(() => {
      window.WHIDER_CONFIG = { firebase: null };
      localStorage.setItem('whider.seenVersion', '999.0.0'); localStorage.setItem('whider.installHint', 'x');
      localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now(), firstSteps: { hidden: true } }));
      const quita = (e) => { if (e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } };
      window.addEventListener('contextmenu', quita, true);
      window.addEventListener('click', (e) => { if (window.__sinClic) quita(e); }, true);
    });
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(APP);
    await p.waitForFunction(() => window.Whider && Whider.Chat && document.querySelector('.screen.active'));
    const dedo = await ctx.newCDPSession(p);
    /** Mantiene pulsado y levanta el dedo */
    const mantiene = async (sel) => {
      const l = p.locator(sel).last();
      await l.scrollIntoViewIfNeeded(); await sleep(200);
      const c = await l.boundingBox(), x = Math.round(c.x + c.width / 2), y = Math.round(c.y + c.height / 2);
      const aviso = () => p.evaluate(([x, y]) => { document.elementFromPoint(x, y).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })); }, [x, y]);
      await p.evaluate((sin) => { window.__sinClic = sin; }, !clic);
      await dedo.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      if (avisa) { await sleep(avisa); await aviso(); }
      await sleep(avisa ? 300 : 800);
      await dedo.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      if (alSoltar) await aviso();
      await sleep(500);
      await p.evaluate(() => { window.__sinClic = false; });
    };
    /** Los menús que han salido y lo que ofrece el que sigue abierto */
    const menu = () => p.evaluate(() => { const n = window.__menus; window.__menus = 0; return [n, [...document.querySelectorAll('.menu-layer.open .menu-item')].map((x) => x.innerText.trim())]; });
    await p.evaluate(() => {
      window.__menus = 0; window.__envios = 0;
      const abre = Whider.Menu.open; Whider.Menu.open = function () { window.__menus++; return abre.apply(this, arguments); };
      Whider.Chat.retry = () => { window.__envios++; return Promise.resolve(true); };
    });
    await p.evaluate(chatSinNube, [{ by: 'otra', text: '¿Compras tú el pan?' }, { by: 'yo', text: 'Este no', del: true }, { by: 'yo', text: 'Voy ahora', failed: true }]);
    await p.waitForSelector('.ct-msg');

    await mantiene('[data-mid="m0"] .ct-bubble');
    const [n, hay] = await menu();
    ok(n === 1 && hay.includes('Responder') && hay.includes('Copiar'), sistema + ': el menú de un mensaje sale una vez y ahí sigue', [n, hay]);
    if (hay.length) { await p.locator('.menu-layer.open .menu-item', { hasText: 'Responder' }).tap(); await sleep(400); }
    ok(/¿Compras tú el pan\?/.test(await p.evaluate(() => document.querySelector('.ct-compose-host').innerText)), sistema + ': «Responder» funciona');

    await mantiene('[data-mid="m2"] .ct-bubble');
    const [n2, hay2] = await menu();
    ok(n2 === 1 && hay2.includes('Reintentar') && hay2.includes('Eliminar') && !(await p.evaluate(() => window.__envios)), sistema + ': el de uno sin enviar, también, y no se envía', [n2, hay2, await p.evaluate(() => window.__envios)]);
    if (hay2.length) { await p.keyboard.press('Escape'); await sleep(400); }
    await p.locator('[data-mid="m2"] .ct-bubble').tap(); await sleep(200);
    ok((await p.evaluate(() => window.__envios)) === 1, sistema + ': al tocarlo, se envía');

    await mantiene('[data-mid="m1"] .ct-bubble');
    ok((await menu())[0] === 0, sistema + ': uno eliminado no tiene menú');

    if (alSoltar) {
      // Un portátil con pantalla táctil: la conversación se redibuja con el dedo puesto (llega un mensaje) y después se usa el ratón
      const l = p.locator('[data-mid="m0"] .ct-bubble'), c = await l.boundingBox(), x = Math.round(c.x + 20), y = Math.round(c.y + 12);
      await p.evaluate(() => { window.__tocado = document.querySelector('[data-mid="m0"] .ct-bubble'); });
      await dedo.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await p.evaluate(() => { Whider.Chat.messages().push({ id: 'm3', by: 'otra', name: 'Contacto', kind: 'text', text: 'Y leche', at: Date.now() }); Whider.Router.refresh(); });
      await sleep(150);
      const fuera = await p.evaluate(() => !window.__tocado.isConnected);
      await dedo.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(600);
      await p.evaluate(() => { document.querySelector('[data-mid="m0"] .ct-bubble').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); });
      await sleep(300);
      const op = await p.locator('.menu-layer.open .menu-item', { hasText: 'Copiar' }).boundingBox();
      await p.mouse.click(op.x + op.width / 2, op.y + op.height / 2); await sleep(400);
      const [n3, hay3] = await menu();
      ok(fuera && n3 === 1 && !hay3.length, sistema + ': si se redibuja con el dedo puesto, el menú responde después al ratón', [fuera, n3, hay3]);
      if (hay3.length) { await p.keyboard.press('Escape'); await sleep(400); }
    }

    await p.evaluate(() => { ['Uno', 'Dos', 'Tres'].forEach((t) => Whider.State.addTask({ text: t, date: Whider.U.today() })); Whider.State.ui.chat = null; Whider.Router.go('tasks'); Whider.Screens.tasks.open({ type: 'smart', id: 'all' }); });
    await sleep(600);
    await mantiene('.screen.active .task:has-text("Dos")');
    ok((await p.evaluate(() => Whider.Select.count())) === 1 && !errs.length, sistema + ': una tarea queda elegida', [await p.evaluate(() => Whider.Select.count()), errs]);
    await ctx.close();
  };
  await Promise.all(Object.keys(SISTEMAS).map(uno));
  await b.close();
  console.log(fails ? '\nFALLOS: ' + fails : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
