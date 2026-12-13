// 1.1 · Copiar, cortar y pegar en el Cuaderno, como lo hace una persona (ratón y teclado, y el móvil):
//  - Varios bloques a la vez: arrastrando de uno a otro, Ctrl A dos veces, Esc y Mayús ↓; la barra de la selección.
//  - Ctrl C copia los bloques en tres formas (texto Markdown, HTML y los bloques tal cual) y se pegan en otra página
//    sin perder nada (el hijo de una lista va con su padre); Supr los borra y Ctrl Z los devuelve.
//  - Pegar desde fuera con su forma: Google Docs (títulos, listas con niveles, negrita y cursiva), una hoja de cálculo
//    (tabuladores) y Excel (HTML con tabla) → tabla; el código sangrado con tabuladores no es una tabla; Ctrl Mayús V
//    pega solo el texto; pegar en medio de un párrafo lo parte.
//  - El menú de cada bloque (copiar, cortar, pegar debajo, seleccionar varios), Ctrl F para buscar y reemplazar.
//  - En el móvil: ⋮⋮ en la barra del teclado abre el menú del bloque; «Seleccionar varios» y tocar los demás.
const { chromium } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };
const MD = '# Ideas\n\nPrimer párrafo con **negrita**\n\n- Uno\n- Dos\n  - Dos y medio\n- [ ] Comprar pan\n- [x] Llamar\n\n> Una cita\n\nÚltimo párrafo del texto';

async function abrir(b, movil) {
  const ctx = await b.newContext(movil ? { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 40 * 86400000, firstSteps: { hidden: true } }));
    // Lo que llega al portapapeles, para comprobarlo
    window.__clip = {};
    const set = DataTransfer.prototype.setData;
    DataTransfer.prototype.setData = function (k, v) { window.__clip[k] = v; return set.call(this, k, v); };
  });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') p.errs.push(m.text()); });
  await p.goto(APP);
  await sleep(1600);
  const id = await p.evaluate((md) => { const P = Whider.Pages, m = P.create({ title: 'Pruebas', blocks: P.fromMarkdown(md) }); Whider.Router.go('notes'); Whider.Notes.openPage(m.id); return m.id; }, MD);
  await sleep(1200);
  return { ctx, p, id };
}
const tipos = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.pg-pane .bk-editor > .bk')).map((e) => e.getAttribute('data-t') + ':' + (e.textContent || '').trim().slice(0, 24)));
const guardado = (p, id) => p.evaluate((x) => Whider.Pages.content(x).blocks.map((b) => [b.t, b.x || '', b.i || 0]), id);
const elegidos = (p) => p.evaluate(() => document.querySelectorAll('.pg-pane .bk.bk-picked').length);
/** Un evento de pegar como el del sistema, con lo que haya en el portapapeles */
const pegar = (p, data) => p.evaluate((d) => {
  const dt = new DataTransfer();
  Object.keys(d).forEach((k) => dt.setData(k, d[k]));
  const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
  document.activeElement.dispatchEvent(ev);
  return ev.defaultPrevented;
}, data);
/** Un párrafo nuevo al final (clic debajo del último bloque) */
const alFinal = (p) => p.evaluate(() => document.querySelector('.pg-pane .bk-tail').click());

(async () => {
  const b = await chromium.launch();
  const { p, id } = await abrir(b, false);

  /* 1. Arrastrar de un bloque a otro selecciona los bloques (no el texto) */
  const caja = (i) => p.evaluate((k) => { const r = document.querySelectorAll('.pg-pane .bk-editor > .bk')[k].querySelector('.bk-text').getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; }, i);
  const a = await caja(1), z = await caja(3);
  await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + 5, a.y + 10, { steps: 3 }); await p.mouse.move(z.x, z.y, { steps: 8 }); await p.mouse.up();
  await sleep(300);
  ok(await elegidos(p) === 3, 'arrastrar del 2.º al 4.º bloque selecciona los tres', await elegidos(p));
  ok(await p.evaluate(() => String(getSelection()) === ''), 'sin texto seleccionado a medias');
  ok(await p.evaluate(() => /3 bloques/.test((document.querySelector('.bk-selbar.show') || {}).textContent || '')), 'la barra de la selección dice cuántos hay');

  /* 2. Ctrl C: texto, HTML y los bloques */
  await p.keyboard.press('Control+c');
  await sleep(300);
  const clip = await p.evaluate(() => window.__clip);
  ok((clip['text/plain'] || '') === 'Primer párrafo con **negrita**\n- Uno\n- Dos\n  - Dos y medio', 'como texto, en Markdown (con el hijo de la lista)', clip['text/plain']);
  ok(/data-whider-blocks="/.test(clip['text/html'] || '') && /<ul><li>Uno<\/li><li>Dos<\/li>/.test(clip['text/html'] || ''), 'como HTML, con los bloques dentro', (clip['text/html'] || '').slice(0, 60));
  ok(!!clip['application/x-whider-blocks'], 'y en el formato propio de WHIDER');

  /* 3. Pegarlos en otro sitio: llegan tal cual */
  await alFinal(p);
  const n0 = (await tipos(p)).length;
  ok(await pegar(p, clip), 'Ctrl V los pega');
  await sleep(300);
  const t1 = await tipos(p);
  ok(t1.length === n0 + 3 && JSON.stringify(t1.slice(-4)) === JSON.stringify(['p:Primer párrafo con negri', 'ul:Uno', 'ul:Dos', 'ul:Dos y medio']), 'en lugar del párrafo vacío, los cuatro bloques', t1.slice(-5));

  /* 4. Ctrl A dos veces, Esc, Esc + Mayús ↓, Supr y Ctrl Z */
  await p.keyboard.press('Control+a'); await p.keyboard.press('Control+a'); await sleep(200);
  ok(await p.evaluate(() => document.querySelectorAll('.pg-pane .bk.bk-picked').length === document.querySelectorAll('.pg-pane .bk-editor > .bk:not(.bk-hidden)').length), 'Ctrl A dos veces selecciona todos los bloques');
  await p.keyboard.press('Escape'); await sleep(100);
  ok(await elegidos(p) === 0, 'Esc quita la selección');
  await p.locator('.pg-pane .bk-text').first().click();
  await p.keyboard.press('Escape'); await p.keyboard.press('Shift+ArrowDown'); await sleep(150);
  ok(await elegidos(p) === 2, 'Esc selecciona el bloque y Mayús ↓ añade el siguiente');
  const antes = (await tipos(p)).length;
  await p.keyboard.press('Delete'); await sleep(300);
  ok((await tipos(p)).length === antes - 2, 'Supr borra los dos');
  ok(await p.evaluate(() => /2 bloques eliminados/.test(document.body.textContent)), 'con un aviso para deshacer');
  await p.keyboard.press('Control+z'); await sleep(400);
  ok((await tipos(p)).length === antes, 'Ctrl Z los devuelve');

  /* 5. Desde Google Docs: títulos, listas con niveles, negrita y cursiva (y sin la negrita «falsa» que lo envuelve) */
  await alFinal(p);
  const docs = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h2 dir="ltr"><span style="font-weight:400">Plan del viaje</span></h2><ul><li dir="ltr"><p dir="ltr"><span>Billetes</span></p></li><li><p><span style="font-weight:700">Hotel</span></p><ul><li><p>Cerca del centro</p></li></ul></li></ul><p dir="ltr"><span style="font-style:italic">Notas</span> y más</p></b>';
  await pegar(p, { 'text/html': docs, 'text/plain': 'Plan del viaje\nBilletes\nHotel\nCerca del centro\nNotas y más' });
  await sleep(1200);
  let g = await guardado(p, id);
  ok(JSON.stringify(g.slice(-5)) === JSON.stringify([['h2', 'Plan del viaje', 0], ['ul', 'Billetes', 0], ['ul', '<b>Hotel</b>', 0], ['ul', 'Cerca del centro', 1], ['p', '<i>Notas</i> y más', 0]]), 'Google Docs: título, lista con sus niveles y el formato', g.slice(-5));

  /* 6. Una hoja de cálculo y Excel: tablas */
  await alFinal(p);
  await pegar(p, { 'text/plain': 'Producto\tPrecio\nPan\t1,20\nLeche\t0,95\n' });
  await sleep(1200);
  const tablas = () => p.evaluate((x) => Whider.Pages.content(x).blocks.filter((bl) => bl.t === 'table').map((bl) => bl.rows), id);
  let tb = await tablas();
  ok(tb.length === 1 && JSON.stringify(tb[0]) === JSON.stringify([['Producto', 'Precio'], ['Pan', '1,20'], ['Leche', '0,95']]), 'celdas de una hoja de cálculo → una tabla', tb);
  await alFinal(p);
  await pegar(p, { 'text/html': '<html><head><style>td{color:red}</style></head><body><!--StartFragment--><table><tr><td>A</td><td><b>B</b></td></tr><tr><td>1</td><td>2</td></tr></table><!--EndFragment--></body></html>', 'text/plain': 'A\tB\n1\t2\n' });
  await sleep(1200);
  tb = await tablas();
  ok(tb.length === 2 && JSON.stringify(tb[1]) === JSON.stringify([['A', '<b>B</b>'], ['1', '2']]), 'de Excel, con su formato', tb);
  await alFinal(p);
  await pegar(p, { 'text/plain': 'function a() {\n\treturn 1;\n}' });
  await sleep(1200);
  ok((await tablas()).length === 2, 'el código sangrado con tabuladores no se convierte en tabla');

  /* 7. Ctrl Mayús V: solo el texto */
  await alFinal(p);
  await p.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })));
  await pegar(p, { 'text/html': '<h1>Grande</h1><ul><li>x</li></ul>', 'text/plain': 'Grande\nx' });
  await sleep(1200);
  g = await guardado(p, id);
  ok(JSON.stringify(g.slice(-2)) === JSON.stringify([['p', 'Grande', 0], ['p', 'x', 0]]), 'Ctrl Mayús V pega solo el texto', g.slice(-2));

  /* 8. Pegar en medio de un párrafo lo parte */
  await p.evaluate(() => { const t = document.querySelector('.pg-pane .bk-editor > .bk[data-t="p"] .bk-text'); t.focus(); Whider.Blocks.setCaret(t, 6); });
  await pegar(p, { 'text/html': '<ul><li>m1</li><li>m2</li></ul>', 'text/plain': 'm1\nm2' });
  await sleep(1200);
  g = await guardado(p, id);
  ok(g[1][1] === 'Primer' && g[2][1] === 'm1' && g[3][1] === 'm2' && /^ párrafo con/.test(g[4][1]), 'pegar en medio de un párrafo lo parte', g.slice(0, 5));

  /* 9. El menú del bloque */
  await p.locator('.pg-pane .bk-editor > .bk').nth(1).hover();
  await p.locator('.pg-pane .bk-editor > .bk').nth(1).locator('.bk-handle').click();
  await sleep(400);
  const menu = await p.evaluate(() => Array.from(document.querySelectorAll('.menu [role="menuitem"]')).map((e) => e.textContent.trim()));
  ok(['Copiar', 'Cortar', 'Pegar debajo', 'Duplicar', 'Seleccionar varios'].every((w) => menu.some((x) => x.indexOf(w) === 0)), 'el menú del bloque: copiar, cortar, pegar debajo, duplicar y seleccionar varios', menu);
  await p.locator('.menu [role="menuitem"]', { hasText: 'Cortar' }).click();
  await sleep(400);
  ok(await p.evaluate(() => /Bloque cortado/.test(document.body.textContent)), '«Cortar» lo quita (con «Deshacer»)');
  await alFinal(p);
  await pegar(p, await p.evaluate(() => window.__clip));
  await sleep(1200);
  g = await guardado(p, id);
  ok(g[g.length - 1][1] === 'Primer', 'y se pega donde se quiera', g.slice(-2));

  /* 10. Buscar y reemplazar */
  await p.locator('.pg-pane .bk-text').first().click();
  await p.keyboard.press('Control+f');
  await sleep(200);
  ok(await p.evaluate(() => !!document.querySelector('.bk-find') && document.activeElement.classList.contains('bk-find-q')), 'Ctrl F abre la búsqueda en la página');
  await p.keyboard.type('dos');
  await sleep(300);
  ok(/^1 de [2-9]/.test(await p.locator('.bk-find-n').textContent()), 'cuenta lo encontrado', await p.locator('.bk-find-n').textContent());
  await p.locator('.bk-find-btn[aria-label="Reemplazar"]').click();
  await p.locator('.bk-find-r').fill('DOS');
  await p.locator('.bk-find-rep .btn', { hasText: 'Todos' }).click();
  await sleep(1200);
  const quedan = await p.evaluate((x) => Whider.Pages.content(x).blocks.filter((bl) => /dos/i.test(bl.x || '')).map((bl) => bl.x), id);
  ok(quedan.length >= 2 && quedan.every((x) => !/dos/.test(x)), '«Todos» reemplaza en toda la página', quedan);
  await p.keyboard.press('Escape');
  await sleep(200);
  ok(await p.evaluate(() => !document.querySelector('.bk-find')), 'Esc cierra la búsqueda');

  /* 11. Copiar el contenido de la página desde su menú */
  await p.locator('.pg-pane .pg-acts .nav-icon[aria-label="Más opciones"]').click();
  await sleep(300);
  await p.locator('.menu [role="menuitem"]', { hasText: 'Copiar el contenido' }).click();
  await sleep(300);
  ok(/^## Ideas/.test(await p.evaluate(() => window.__clip['text/plain'] || '')), '«Copiar el contenido» copia la página entera');

  /* 12. En el móvil: ⋮⋮ en la barra del teclado, «Seleccionar varios» y tocar los demás */
  const { p: q } = await abrir(b, true);
  await q.locator('.pg-pane .bk-text').nth(1).tap();
  await sleep(400);
  const opc = q.locator('.kb-bar.show .kb-btn[aria-label^="Opciones del bloque"]');
  ok(await opc.count() === 1, 'en el móvil, la barra del teclado tiene ⋮⋮ (opciones del bloque)');
  await opc.tap();
  await sleep(400);
  await q.locator('.menu [role="menuitem"]', { hasText: 'Seleccionar varios' }).tap();
  await sleep(400);
  const toca = async (i) => { const r = await q.evaluate((k) => { const e = document.querySelectorAll('.pg-pane .bk-editor > .bk')[k].getBoundingClientRect(); return { x: e.left + 30, y: e.top + e.height / 2 }; }, i); await q.touchscreen.tap(r.x, r.y); await sleep(250); };
  await toca(2); await toca(3);
  ok(await elegidos(q) === 3, 'tocar otros bloques los añade a la selección', await elegidos(q));
  ok(await q.evaluate(() => !document.activeElement || !document.activeElement.isContentEditable), 'sin abrir el teclado');
  await q.locator('.bk-selbar .bk-sb-btn', { hasText: 'Copiar' }).tap();
  await sleep(300);
  ok(/Uno\n- Dos/.test(await q.evaluate(() => window.__clip['text/plain'] || '')), '«Copiar» en la barra copia los tres');
  await q.locator('.bk-selbar .bk-sb-x').tap();
  await sleep(200);
  ok(await elegidos(q) === 0, 'y ✕ termina la selección');

  const errs = p.errs.concat(q.errs);
  ok(!errs.length, 'sin errores en la consola', errs);
  await b.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
