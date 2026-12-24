// Los enlaces escritos en una página del Cuaderno se pueden abrir en todas partes.
//  - En un móvil no hay Ctrl: se abren al tocarlos, sin que salga el teclado y sin tocar el texto. Con el teclado ya
//    abierto, tampoco se mueve el cursor de donde estaba.
//  - En la app de Android, con el navegador del teléfono.
//  - Mientras se elige una celda para una fórmula, tocar un enlace elige la celda.
//  - En el ordenador, un clic pone el cursor para poder cambiarlo y Ctrl (⌘ en un Mac) + clic lo abre; se dice al pasar el
//    ratón y en la lista de atajos. Con bloques seleccionados, Ctrl + clic añade o quita el bloque, sin abrir nada.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 500) : '')); if (!c) fails++; };

const A = (u, t) => `<a href="${u}">${t}</a>`;
const TEXTO = 'Ver ' + A('https://example.com/entradas', 'las entradas') + ' antes del lunes';

async function abrir(b, vista, o) {
  const ctx = await b.newContext(vista);
  await ctx.addInitScript((o) => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now(), firstSteps: { hidden: true } }));
    window.__abre = [];
    window.open = (u) => { window.__abre.push('ventana ' + u); return null; };
    if (o.android) window.WhiderAndroid = { fontScale: () => 1, installer: () => 'com.android.vending', getNotificationPermission: () => 'granted', openUrl: (u) => window.__abre.push('teléfono ' + u) };
    if (o.mac) Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
  }, o || {});
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => window.Whider && window.Whider.Pages && document.querySelector('.screen.active'));
  await sleep(600);
  await p.evaluate(([texto, casilla, celda]) => {
    const P = window.Whider.Pages, B = P.block;
    const m = P.create({ title: 'Viaje', blocks: [B('p', texto), B('todo', casilla), B('table', '', { rows: [['Tienda', celda], ['', '']] }), B('p', 'Fin')] });
    window.__pagina = m.id;
    window.Whider.Notes.openPage(m.id);
  }, [TEXTO, 'Pagar en ' + A('http://example.com/pago?a=1&amp;b=2', 'esta web'), A('mailto:tienda@example.com', 'escribirles')]);
  await sleep(600);
  return { ctx, p };
}
const enlace = (n) => `#screen-notes .bk a[href] >> nth=${n}`;
/** Lo que se abre con f, dónde queda el cursor y si el texto sigue igual */
async function mira(p, f) {
  await p.evaluate(() => { window.__abre = []; });
  await f();
  await sleep(250);
  return p.evaluate((texto) => {
    const a = document.activeElement;
    return { abre: window.__abre.join(' | '), escribe: a.isContentEditable ? (a.closest('.bk-cell') ? 'celda' : a.innerText) : '', igual: window.Whider.Pages.content(window.__pagina).blocks[0].x === texto };
  }, TEXTO);
}
const quieto = (p) => p.evaluate(() => document.activeElement && document.activeElement.blur()).then(() => sleep(250));

(async () => {
  const b = await chromium.launch();

  /* 1. En un móvil: al tocarlos */
  for (const [quien, vista] of [['móvil', devices['Pixel 7']], ['iPhone', devices['iPhone 15']]]) {
    const { ctx, p } = await abrir(b, vista);
    const parrafo = await mira(p, () => p.locator(enlace(0)).tap());
    ok(parrafo.abre === 'ventana https://example.com/entradas' && !parrafo.escribe && parrafo.igual, quien + ': un enlace se abre al tocarlo, sin que salga el teclado', parrafo);
    const casilla = await mira(p, () => p.locator(enlace(1)).tap());
    ok(casilla.abre === 'ventana http://example.com/pago?a=1&b=2' && !casilla.escribe, quien + ': también en una casilla', casilla);
    const celda = await mira(p, () => p.locator(enlace(2)).tap());
    ok(celda.abre === 'ventana mailto:tienda@example.com' && !celda.escribe, quien + ': y en una tabla, el de un correo', celda);
    await p.locator('#screen-notes .bk-text', { hasText: 'Fin' }).tap();
    await sleep(500);
    const abierto = await mira(p, () => p.locator(enlace(0)).tap());
    ok(abierto.abre === 'ventana https://example.com/entradas' && abierto.escribe === 'Fin', quien + ': escribiendo en otra línea, se abre y el cursor no se mueve', abierto);
    // Tocar el resto del texto sigue siendo para escribir
    await quieto(p);
    const resto = await mira(p, () => p.locator('#screen-notes .bk-text').first().tap({ position: { x: 8, y: 12 } }));
    ok(!resto.abre && /^Ver/.test(resto.escribe), quien + ': fuera del enlace se escribe como siempre', resto);
    ok(!p.errs.length, quien + ': sin errores', p.errs);
    await ctx.close();
  }

  /* 2. En la app de Android, con el navegador del teléfono; y al elegir la celda de una fórmula, no se abre */
  {
    const { ctx, p } = await abrir(b, devices['Pixel 7'], { android: true });
    const r = await mira(p, () => p.locator(enlace(0)).tap());
    ok(r.abre === 'teléfono https://example.com/entradas' && !r.escribe, 'app de Android: se abre en el navegador del teléfono', r);
    await p.locator('#screen-notes .bk-cell').nth(2).tap();
    await sleep(400);
    await p.keyboard.type('=');
    const formula = await mira(p, () => p.locator(enlace(2)).tap());
    ok(!formula.abre && formula.escribe === 'celda', 'con una fórmula a medias, tocar el enlace de otra celda la elige', formula);
    ok(!p.errs.length, 'app de Android: sin errores', p.errs);
    await ctx.close();
  }

  /* 3. En el ordenador: clic para cambiarlo, Ctrl + clic para abrirlo */
  for (const [quien, mac, tecla, dice] of [['ordenador', false, 'Control', 'Para abrirlo: Ctrl clic'], ['Mac', true, 'Meta', 'Para abrirlo: ⌘ clic']]) {
    const { ctx, p } = await abrir(b, { viewport: { width: 1280, height: 800 } }, { mac });
    const clic = await mira(p, () => p.locator(enlace(0)).click());
    ok(!clic.abre && /^Ver/.test(clic.escribe), quien + ': un clic pone el cursor', clic);
    const aviso = () => p.evaluate(() => { const e = document.querySelector('#screen-notes .bk a[href]').closest('[title]'); return e ? e.title : ''; });
    await p.locator(enlace(0)).hover();
    const encima = await aviso();
    await p.locator('#screen-notes .bk-text', { hasText: 'Fin' }).hover();
    ok(encima === dice && await aviso() !== dice, quien + ': al pasar el ratón se dice cómo se abre', { encima, fuera: await aviso() });
    await quieto(p);
    const con = await mira(p, () => p.locator(enlace(0)).click({ modifiers: [tecla] }));
    ok(con.abre === 'ventana https://example.com/entradas', quien + ': con ' + (mac ? '⌘' : 'Ctrl') + ' + clic se abre', con);
    if (!mac) {
      await p.keyboard.press('Escape');
      await sleep(300);
      const elegidos = () => p.evaluate(() => document.querySelectorAll('#screen-notes .bk.bk-picked, #screen-notes .bk.sel, #screen-notes .bk.picked').length);
      const antes = await elegidos();
      const varios = await mira(p, () => p.locator(enlace(1)).click({ modifiers: ['Control'] }));
      ok(!varios.abre && (await elegidos()) === antes + 1, 'con un bloque seleccionado, Ctrl + clic en un enlace añade el suyo, sin abrirlo', { varios, antes, ahora: await elegidos() });
      await p.keyboard.press('Escape');
      await quieto(p);
      await p.keyboard.press('?');
      await sleep(500);
      const atajos = await p.evaluate(() => (document.querySelector('.sheet-layer.open') || {}).innerText || '');
      ok(/Abrir un enlace\s+Ctrl\s*clic/.test(atajos), 'está en la lista de atajos', atajos.slice(0, 300));
      await p.keyboard.press('Escape');
    }
    ok(!p.errs.length, quien + ': sin errores', p.errs);
    await ctx.close();
  }

  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
