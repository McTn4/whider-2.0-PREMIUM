// 2.2.2 · El Cuaderno en el móvil y en el ordenador, como lo usa una persona: se desplaza con el dedo y con la rueda,
// lo último de la portada no queda debajo de la barra flotante, el título de arriba no se monta sobre los botones y lo
// que se escribe justo antes de cerrar la app (título y texto) sigue ahí al volver a abrirla.
const { chromium } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };

async function abrir(b, movil, lang) {
  const ctx = await b.newContext(movil ? { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: UA } : { viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript((lang) => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    if (lang) localStorage.setItem('whider.lang', lang);
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 40 * 86400000, firstSteps: { hidden: true } }));
  }, lang || null);
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP);
  await sleep(1800);
  return { ctx, p };
}
/** Arrastrar el dedo hacia arriba (para bajar) con toques de verdad */
async function arrastre(ctx, p, x, y, dy) {
  const c = await ctx.newCDPSession(p);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 12; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - (dy * i) / 12 }] }); await sleep(16); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await c.detach();
  await sleep(600);
}
const top = (p) => p.evaluate(() => document.querySelector('.screen.active').scrollTop);
/** El título pequeño de la barra (al bajar) no se monta sobre ningún botón */
const titulosLibres = (p) => p.evaluate(() => {
  const s = document.querySelector('.screen.active'), t = s.querySelector('.nav-title'); if (!t || !t.textContent.trim()) return true;
  const r = t.getBoundingClientRect();
  return Array.from(s.querySelectorAll('.nav-trail > *, .nav-lead > *')).every((b) => { const q = b.getBoundingClientRect(); return q.width === 0 || q.right <= r.left + 1 || q.left >= r.right - 1; });
});

(async () => {
  const b = await chromium.launch();

  /* ---------- Móvil ---------- */
  {
    const { ctx, p } = await abrir(b, true);
    const id = await p.evaluate(() => {
      const P = Whider.Pages, blocks = [];
      for (let i = 1; i <= 50; i++) blocks.push(P.block(i % 10 === 1 ? 'h2' : 'p', 'Línea ' + i + ' del viaje, con texto suficiente para ocupar espacio'));
      blocks.push(P.block('p', 'ÚLTIMA LÍNEA'));
      const m = P.create({ title: 'Viajes', blocks });
      for (let i = 1; i <= 25; i++) P.create({ title: 'Página ' + i });
      return m.id;
    });
    await p.evaluate(() => Whider.Router.go('notes'));
    await sleep(900);
    // Portada: con el dedo baja, y al final se ve todo por encima de la barra flotante
    let a = await top(p); await arrastre(ctx, p, 200, 700, 500);
    ok((await top(p)) > a + 200, 'portada del Cuaderno: con el dedo se desplaza hacia abajo', [a, await top(p)]);
    const fin = await p.evaluate(() => {
      const s = document.querySelector('.screen.active'); s.scrollTop = s.scrollHeight;
      const d = document.querySelector('.dock').getBoundingClientRect();
      const items = Array.from(s.querySelectorAll('.inner > *')), last = items[items.length - 1].getBoundingClientRect();
      return { ultimo: Math.round(last.bottom), barra: Math.round(d.top) };
    });
    ok(fin.ultimo <= fin.barra, 'portada: lo último (Papelera) se puede subir por encima de la barra flotante', fin);
    ok(await titulosLibres(p), 'portada: al bajar, el título «Cuaderno» de la barra no se monta sobre los botones');
    // Página larga: se baja con el dedo empezando sobre el texto, y se llega a la última línea
    await p.evaluate((x) => Whider.Notes.openPage(x), id);
    await sleep(1100);
    a = await top(p); await arrastre(ctx, p, 200, 700, 500);
    ok((await top(p)) > a + 200, 'página: con el dedo sobre el texto se desplaza hacia abajo', [a, await top(p)]);
    for (let i = 0; i < 8; i++) await arrastre(ctx, p, 200, 700, 500);
    const ult = await p.evaluate(() => { const e = Array.from(document.querySelectorAll('.pg-pane .bk-text')).pop().getBoundingClientRect(); return { abajo: Math.round(e.bottom), alto: innerHeight, texto: document.querySelector('.pg-pane .bk:last-child .bk-text') ? '' : '' }; });
    ok(ult.abajo < ult.alto - 60, 'página: se llega hasta la última línea y queda a la vista', ult);
    // Escribiendo (con la barra de formato del teclado) también se desplaza
    await p.evaluate(() => { document.querySelector('.screen.active').scrollTop = 0; });
    await p.locator('.pg-pane .bk-text').nth(2).click();
    await sleep(400);
    a = await top(p); await arrastre(ctx, p, 200, 700, 400);
    ok((await top(p)) > a + 150, 'página: mientras se escribe también se desplaza con el dedo', [a, await top(p)]);
    // Las demás pantallas: el título pequeño de arriba tampoco tapa ni queda tapado
    for (const s of ['home', 'tasks', 'calendar']) {
      await p.evaluate((s) => Whider.Router.go(s), s);
      await sleep(700);
      await p.evaluate(() => { const el = document.querySelector('.screen.active'); el.scrollTop = 400; el.dispatchEvent(new Event('scroll')); });
      await sleep(300);
      ok(await titulosLibres(p), s + ': al bajar, el título de la barra no se monta sobre los botones');
    }
    // Lo que se escribe justo antes de cerrar la app (título y texto) sigue al volver a abrirla
    await p.evaluate(() => { Whider.Router.go('notes'); Whider.Notes.openPage(null); });
    await sleep(600);
    await p.locator('#screen-notes button[aria-label="Nueva página"]').first().click();
    await sleep(500);
    await p.locator('#sheetRoot').getByText('Página en blanco').first().click();
    await sleep(900);
    await p.locator('.pg-title').click();
    await p.keyboard.type('Ideas para el viaje', { delay: 15 });
    await p.keyboard.press('Enter');
    await p.keyboard.type('Reservar el hotel', { delay: 15 });
    await p.reload();
    await sleep(2000);
    const tras = await p.evaluate(() => { const idx = Whider.Pages.index(); const k = Object.keys(idx.items).find((x) => idx.items[x].title === 'Ideas para el viaje'); return k ? { id: k, texto: Whider.Pages.content(k).blocks.map((bl) => Whider.Pages.plain(bl.x || '')).join(' | '), porSubir: !!idx.dirty[k] } : null; });
    ok(!!tras && /Reservar el hotel/.test(tras.texto), 'móvil: el título y el texto escritos justo antes de cerrar la app siguen al volver a abrirla', tras);
    ok(!!tras && tras.porSubir, 'y siguen marcados para subirse a la nube (no se quedan solo en el teléfono)', tras);
    // Al salir sin nada pendiente de guardar, el editor no escribe su copia encima de la página: lo que cambió en ella
    // por otro camino (aquí, un bloque quitado) no vuelve
    if (tras) {
      await p.evaluate((k) => Whider.Notes.openPage(k), tras.id);
      await sleep(1100);
      await p.evaluate((k) => { const P = Whider.Pages; P.setBlocks(k, P.content(k).blocks.filter((bl) => !/Reservar el hotel/.test(P.plain(bl.x || '')))); }, tras.id);
      await sleep(900);
      await p.reload();
      await sleep(2000);
      const vuelve = await p.evaluate((k) => Whider.Pages.content(k).blocks.some((bl) => /Reservar el hotel/.test(Whider.Pages.plain(bl.x || ''))), tras.id);
      ok(!vuelve, 'al salir sin nada por guardar, el editor no deshace lo cambiado en la página por otro camino');
    }
    // Las plantillas de una página vacía: desaparecen al empezar a escribir (y una plantilla nunca borra lo escrito)
    const nueva = async () => {
      await p.evaluate(() => { Whider.Router.go('notes'); Whider.Notes.openPage(null); });
      await sleep(600);
      await p.locator('#screen-notes button[aria-label="Nueva página"]').first().click();
      await sleep(500);
      await p.locator('#sheetRoot').getByText('Página en blanco').first().click();
      await sleep(900);
    };
    await nueva();
    ok(await p.locator('.pg-start').count() === 1, 'página vacía: ofrece empezar con una plantilla');
    await p.locator('.pg-title').click();
    await p.keyboard.type('M', { delay: 15 });
    await sleep(200);
    ok(await p.locator('.pg-start').count() === 0, 'al empezar a escribir, las plantillas desaparecen (así no se pulsa una con lo propio escrito)');
    await nueva();
    await p.locator('.pg-start .chip').first().click();
    await sleep(800);
    ok(await p.evaluate(() => { const id = Whider.State.ui.page; return !!id && Whider.Pages.content(id).blocks.length > 2; }), 'en una página vacía, la plantilla pone su contenido');
    ok(!p.errs.length, 'móvil: sin errores en la página', p.errs);
    await ctx.close();
  }

  /* ---------- Móvil en inglés: títulos más largos en la barra ---------- */
  {
    const { ctx, p } = await abrir(b, true, 'en');
    await p.evaluate(() => { for (let i = 1; i <= 30; i++) Whider.Pages.create({ title: 'Page ' + i }); });
    for (const s of ['home', 'tasks', 'calendar', 'notes']) {
      await p.evaluate((s) => Whider.Router.go(s), s);
      await sleep(700);
      await p.evaluate(() => { const el = document.querySelector('.screen.active'); el.scrollTop = 400; el.dispatchEvent(new Event('scroll')); });
      await sleep(300);
      ok(await titulosLibres(p), 'inglés · ' + s + ': el título de la barra no se monta sobre los botones');
    }
    await ctx.close();
  }

  /* ---------- Ordenador ---------- */
  {
    const { ctx, p } = await abrir(b, false);
    const id = await p.evaluate(() => {
      const P = Whider.Pages, blocks = [];
      for (let i = 1; i <= 60; i++) blocks.push(P.block('p', 'Línea ' + i));
      const m = P.create({ title: 'Viajes', blocks });
      for (let i = 1; i <= 40; i++) P.create({ title: 'Página ' + i });
      return m.id;
    });
    await p.evaluate((x) => { Whider.Router.go('notes'); Whider.Notes.openPage(x); }, id);
    await sleep(1100);
    await p.mouse.move(700, 500);
    await p.mouse.wheel(0, 900);
    await sleep(500);
    ok((await p.evaluate(() => document.querySelector('.pg-pane').scrollTop)) > 300, 'ordenador: la página se desplaza con la rueda');
    await p.mouse.move(120, 500);
    await p.mouse.wheel(0, 900);
    await sleep(500);
    ok((await p.evaluate(() => document.querySelector('.pg-tree').scrollTop)) > 100, 'ordenador: la lista de páginas se desplaza con la rueda');
    ok(!p.errs.length, 'ordenador: sin errores en la página', p.errs);
    await ctx.close();
  }

  await b.close();
  console.log(fails ? `\n${fails} FALLO(S)` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
