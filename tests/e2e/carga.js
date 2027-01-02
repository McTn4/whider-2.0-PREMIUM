// La pantalla de carga: la W y la frase están desde el primer momento, se va en cuanto la app está lista (sin esperas añadidas),
// en inglés habla en inglés, sin movimiento si así se pide, y si algo tarda o no llega lo dice y deja volver a intentarlo.
const { chromium, devices } = require('playwright');
const path = require('path');
const { APP, OUT, sleep } = require('./_util');
const { pruebas } = require('./_nuevo');
const { ok, pasa } = pruebas('Pantalla de carga');

async function contexto(b, { next = true, lang, movil, quieto, sinAbrir } = {}) {
  const ctx = await b.newContext({
    ...(movil ? devices['Pixel 7'] : { viewport: { width: 1280, height: 800 } }),
    locale: lang === 'en' ? 'en-US' : 'es-ES',
    reducedMotion: quieto ? 'reduce' : 'no-preference'
  });
  await ctx.addInitScript((si) => {
    window.WHIDER_CONFIG = { firebase: null, next: si };
    window.__vida = [];
    const apunta = () => {
      const s = document.getElementById('splash');
      const fuera = !s || s.classList.contains('hide');
      if (s && !window.__vista) window.__vista = { w: !!s.querySelector('.splash-w'), t: performance.now() };
      if (document.documentElement.classList.contains('ready') && !window.__lista) window.__lista = performance.now();
      if (window.__vista && fuera && !window.__fuera) window.__fuera = performance.now();
      if (!window.__fuera) requestAnimationFrame(apunta);
    };
    requestAnimationFrame(apunta);
  }, next);
  if (!sinAbrir) await ctx.addInitScript(() => { if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() })); });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  return { ctx, p };
}
/** Los archivos de la app, parados hasta que se suelten */
function parados(p) {
  let suelta;
  const puerta = new Promise((r) => { suelta = r; });
  return p.route('**/js/screens/home.js', async (r) => { await puerta; await r.continue(); }).then(() => suelta);
}
const texto = (p, sel) => p.evaluate((s) => { const n = document.querySelector(s); return n && getComputedStyle(n).display !== 'none' ? n.textContent.trim() : null; }, sel);

pasa([
  async (b) => {
    const { p } = await contexto(b, { movil: true });
    await p.goto(APP);
    await p.waitForFunction(() => window.__fuera);
    const v = await p.evaluate(() => ({ vista: window.__vista, lista: window.__lista, fuera: window.__fuera }));
    ok(v.vista && v.vista.w, 'la W está desde el primer momento', v);
    ok(v.fuera - v.lista < 150, 'se va en cuanto la app está lista, sin esperar a nada', v);
    await sleep(800);
    ok(await p.evaluate(() => !document.getElementById('splash')), 'y después ya no está en la página');
    ok(!p.errs.length, 'sin errores', p.errs);
  },
  async (b) => {
    const { p } = await contexto(b, { movil: true });
    const suelta = await parados(p);
    const ir = p.goto(APP);
    await p.waitForSelector('#splash');
    await sleep(900);
    ok((await texto(p, '.splash-say')) === 'Dale forma a lo que importa.', 'debajo, la frase', await texto(p, '.splash-say'));
    const w = await p.evaluate(() => [...document.querySelectorAll('.sp-a, .sp-b')].map((n) => getComputedStyle(n).strokeDasharray));
    ok(w.every((x) => /^100/.test(x)), 'la W se dibuja entera en menos de un segundo', w);
    await p.screenshot({ path: path.join(OUT, 'carga-movil.png') });
    ok((await texto(p, '.splash-slow')) === '', 'mientras no tarda, no dice nada más');
    await sleep(2100);
    ok((await texto(p, '.splash-slow')) === 'Abriendo WHIDER…', 'si tarda, lo dice', await texto(p, '.splash-slow'));
    suelta();
    await ir;
    await p.waitForFunction(() => document.documentElement.classList.contains('ready') && !document.getElementById('splash'));
    ok(true, 'y entra en cuanto llega lo que faltaba');
  },
  async (b) => {
    const { p } = await contexto(b, { lang: 'en' });
    let corta = true;
    await p.route('**/js/screens/home.js', (r) => (corta ? r.abort('connectionfailed') : r.continue()));
    await p.goto(APP + '?lang=en').catch(() => {});
    await p.waitForSelector('.splash-slow button', { timeout: 6000 });
    ok((await texto(p, '.splash-say')) === 'Give shape to what matters.', 'en inglés, la frase en inglés', await texto(p, '.splash-say'));
    ok(/longer than usual/.test(await texto(p, '.splash-slow')), 'un archivo que no llega: lo dice enseguida', await texto(p, '.splash-slow'));
    await p.screenshot({ path: path.join(OUT, 'carga-falla.png') });
    corta = false;
    await p.click('.splash-slow button');
    await p.waitForFunction(() => document.documentElement.classList.contains('ready'));
    ok(true, 'y «Try again» la abre');
  },
  async (b) => {
    const { p } = await contexto(b, { quieto: true });
    const suelta = await parados(p);
    const ir = p.goto(APP);
    await p.waitForSelector('#splash');
    const q = await p.evaluate(() => [...document.querySelectorAll('.sp-a, .sp-b, .splash-say')].map((n) => getComputedStyle(n).animationName + ' ' + getComputedStyle(n).opacity));
    ok(q.every((x) => x === 'none 1'), 'con el movimiento reducido del sistema, la W y la frase están quietas y enteras', q);
    suelta();
    await ir;
  },
  async (b) => {
    const { p } = await contexto(b, { next: false });
    const suelta = await parados(p);
    const ir = p.goto(APP);
    await p.waitForSelector('#splash');
    await sleep(300);
    const v = await p.evaluate(() => ({ frase: getComputedStyle(document.querySelector('.splash-say')).display, anim: getComputedStyle(document.querySelector('.sp-a')).animationName, color: getComputedStyle(document.querySelector('.sp-all')).stroke === getComputedStyle(document.querySelector('.sp-a')).stroke }));
    ok(v.frase === 'none' && v.anim === 'none' && v.color, 'con lo nuevo apagado, la de siempre: la W quieta', v);
    suelta();
    await ir;
    await p.waitForFunction(() => document.documentElement.classList.contains('ready') && !document.getElementById('splash'));
  }
]);
