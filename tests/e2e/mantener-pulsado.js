// Mantener el dedo pulsado. Cada sistema avisa de ello (`contextmenu`) a su manera: Android, con el dedo puesto, a los 0,4 s (0,5 en
// Android 9 y anteriores, y hasta 1,5 si se cambia en los ajustes de accesibilidad); Windows, al levantarlo; el iPhone, nunca, y al
// levantarlo puede llegar además un clic. En todos, el menú de un mensaje sale una sola vez y sigue ahí al levantar el dedo, y una tarea
// queda elegida. Los avisos los pone la prueba: este navegador no los manda cuando el dedo es de mentira. En el iPhone, donde el tiempo
// lo cuenta WHIDER, vale aunque el dedo se mueva un poco o el móvil se atasque justo al pulsar; al deslizar para leer, no.
// Y si mientras se toca llega un cambio y la pantalla se redibuja, un toque corto sigue siendo un toque: ni sale el menú ni se elige nada.
// (Lo normal es que espere a que se levante el dedo: a-medias.js. Pero a los tres segundos, o si la ventana pierde el foco, ya no espera:
// eso último es lo que hace aquí la prueba.)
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
      window.__noEspera = () => window.dispatchEvent(new Event('blur'));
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

    if (clic) {
      const c = await p.locator('[data-mid="m0"] .ct-bubble').boundingBox(), x = Math.round(c.x + c.width / 2), y = Math.round(c.y + c.height / 2);
      const toca = (type, dy) => dedo.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + (dy || 0) }] });
      // Este navegador se calla los movimientos pequeños del dedo; el iPhone los cuenta todos
      const mueve = () => p.evaluate(([x, y]) => {
        const n = document.querySelector('[data-mid="m0"] .ct-bubble'), t = new Touch({ identifier: 1, target: n, clientX: x, clientY: y });
        n.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'touch', clientX: x, clientY: y }));
        n.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
      }, [x + 3, y + 2]);
      const caso = async (que, sale, fn) => {
        await fn(); await toca('touchEnd'); await sleep(500);
        const [veces, op] = await menu();
        ok(sale ? veces === 1 && op.includes('Copiar') : !veces, sistema + ', un mensaje: ' + que, [veces, op]);
        if (op.length) { await p.keyboard.press('Escape'); await sleep(400); }
      };
      await caso('el menú sale aunque el dedo se mueva un poco', true, async () => { await toca('touchStart'); await sleep(120); await mueve(); await sleep(700); });
      await caso('y aunque el móvil se atasque justo al pulsar', true, async () => {
        p.evaluate(() => { const f = performance.now() + 900; while (performance.now() < f) { /* atascado */ } });
        await sleep(120); toca('touchStart'); await sleep(1000);
      });
      await caso('al deslizar para leer, no sale', false, async () => { await toca('touchStart'); for (let i = 1; i < 10; i++) { await toca('touchMove', -8 * i); await sleep(70); } });
      await caso('ni con un toque corto', false, async () => { await toca('touchStart'); await sleep(90); });
    }

    // Llega un mensaje con el dedo puesto en otro
    const llega = () => p.evaluate(() => {
      const viejo = document.querySelector('[data-mid="m0"] .ct-bubble'), id = 'n' + Whider.Chat.messages().length;
      window.__noEspera();
      Whider.Chat.messages().push({ id, by: 'otra', name: 'Contacto', kind: 'text', text: 'Y leche', at: Date.now() }); Whider.Router.refresh();
      return new Promise((f) => setTimeout(() => f(!viejo.isConnected), 60));
    });
    const conDedo = async (dura, dy) => {
      const l = p.locator('[data-mid="m0"] .ct-bubble');
      await l.scrollIntoViewIfNeeded(); await sleep(200);
      const c = await l.boundingBox(), x = Math.round(c.x + c.width / 2), y = Math.round(c.y + c.height / 2);
      await dedo.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await sleep(40);
      const redibujado = await llega();
      for (let i = 1; dy && i < 8; i++) { await dedo.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + dy * i }] }); await sleep(20); }
      await sleep(dura);
      const sitio = await p.evaluate(() => { const m = document.querySelector('.menu-layer.open .menu'), o = document.querySelector('[data-mid="m0"] .ct-bubble'); return m && o ? Math.round(Math.min(Math.abs(m.getBoundingClientRect().top - o.getBoundingClientRect().bottom), Math.abs(m.getBoundingClientRect().bottom - o.getBoundingClientRect().top))) : null; });
      await dedo.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(800);
      const [veces, op] = await menu();
      if (op.length) { await p.keyboard.press('Escape'); await sleep(400); }
      return { redibujado, veces, op, sitio };
    };
    let r = await conDedo(40);
    ok(r.redibujado && !r.veces, sistema + ': si llega un mensaje durante un toque corto, no sale ningún menú', r);
    r = await conDedo(600, 9);
    ok(r.redibujado && !r.veces, sistema + ': ni al deslizar para leer', r);
    r = await conDedo(600);
    ok(r.redibujado && r.veces === 1 && r.op.includes('Copiar') && r.sitio !== null && r.sitio < 12, sistema + ': y si se mantiene pulsado, sale junto al mensaje', r);

    if (alSoltar) {
      // Un portátil con pantalla táctil: la conversación se redibuja con el dedo puesto (llega un mensaje) y después se usa el ratón
      const l = p.locator('[data-mid="m0"] .ct-bubble'), c = await l.boundingBox(), x = Math.round(c.x + 20), y = Math.round(c.y + 12);
      await p.evaluate(() => { window.__tocado = document.querySelector('[data-mid="m0"] .ct-bubble'); });
      await dedo.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await p.evaluate(() => { window.__noEspera(); Whider.Chat.messages().push({ id: 'm3', by: 'otra', name: 'Contacto', kind: 'text', text: 'Y leche', at: Date.now() }); Whider.Router.refresh(); });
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
    // Se toca una tarea justo cuando llega un cambio de otro dispositivo: con un toque corto se abre, y nada más; al mantenerla, se elige
    const conCambio = async (dura) => {
      const d = await p.locator('.screen.active .task:has-text("Dos") .task-title').boundingBox();
      await dedo.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(d.x + 8), y: Math.round(d.y + d.height / 2) }] });
      await sleep(40);
      const rehecha = await p.evaluate(() => {
        const S = Whider.State, antes = [...document.querySelectorAll('.screen.active .task')].find((e) => /Dos/.test(e.textContent)), s = JSON.parse(JSON.stringify(S.snapshot()));
        const t = s.tasks.find((x) => /^Uno/.test(x.text)); t.text += ' más'; t.updatedAt = Date.now() + 1; window.__noEspera(); S.applySnapshot(s, 'sync');
        return new Promise((f) => setTimeout(() => f(!antes.isConnected), 60));
      });
      await sleep(dura);
      await dedo.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(900);
      const tras = await p.evaluate(() => { const v = document.querySelector('.sheet-layer.open textarea, .sheet-layer.open input'); return { eligiendo: Whider.Select.active(), cuantas: Whider.Select.count(), abierta: v ? v.value : '' }; });
      await p.evaluate(() => { if (Whider.Select.active()) Whider.Select.clear(); });
      if (tras.abierta) { await p.keyboard.press('Escape'); await sleep(500); }
      return { rehecha, ...tras };
    };
    r = await conCambio(0);
    ok(r.rehecha && !r.eligiendo && r.abierta === 'Dos', sistema + ': si llega un cambio al tocar una tarea, se abre y no se queda eligiendo varias', r);
    r = await conCambio(600);
    ok(r.rehecha && r.eligiendo && r.cuantas === 1 && !r.abierta, sistema + ': y si se mantiene pulsada, queda elegida', r);

    await mantiene('.screen.active .task:has-text("Dos")');
    ok((await p.evaluate(() => Whider.Select.count())) === 1 && !errs.length, sistema + ': una tarea queda elegida', [await p.evaluate(() => Whider.Select.count()), errs]);
    await ctx.close();
  };
  await Promise.all(Object.keys(SISTEMAS).map(uno));
  await b.close();
  console.log(fails ? '\nFALLOS: ' + fails : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
