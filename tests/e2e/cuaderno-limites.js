// El Cuaderno no recorta nada sin decirlo:
//  - Una página de miles de bloques, un código o una celda muy largos y un enlace largo se guardan enteros, también
//    después de cerrar la app.
//  - Una página exportada a Markdown vuelve igual al importarla: código con líneas en blanco o con ``` dentro, celdas con
//    varias líneas, títulos de los tres niveles, imágenes de internet.
//  - Lo que no cabe se dice: un título largo, el texto pegado en un campo con un máximo, las columnas de una tabla, un
//    archivo de más de 1 MB y las opciones, propiedades, vistas y filtros de una base de datos.
const fs = require('fs');
const { chromium } = require('playwright');
const { APP, FX } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 500) : '')); if (!c) fails++; };

async function abrir(b) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'es-ES', acceptDownloads: true });
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now(), firstSteps: { hidden: true } }));
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(9000);
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await entra(p);
  return p;
}
async function entra(p) {
  await p.goto(APP);
  await p.waitForFunction(() => window.Whider && Whider.Pages && document.querySelector('.screen.active'));
  await sleep(500);
}
/** Espera un aviso que diga eso (y lo quita, para no confundirlo con el siguiente) */
async function dice(p, re) {
  for (let i = 0; i < 40; i++) {
    const t = await p.evaluate(() => [...document.querySelectorAll('.toast:not(.out)')].map((e) => e.innerText.replace(/\s+/g, ' ')).join(' | '));
    if (re.test(t)) { await p.evaluate(() => document.querySelectorAll('.toast').forEach((e) => e.remove())); return true; }
    await sleep(100);
  }
  return false;
}
const menu = async (p, texto) => { await p.locator('.menu-item', { hasText: texto }).last().click(); await sleep(250); };
async function pide(p, texto) {
  const inp = p.locator('.sheet-layer.open input').last();
  await inp.waitFor(); await inp.fill(texto);
  await p.locator('.sheet-layer.open .btn.primary').last().click();
}
async function importa(p, archivo) {
  await p.evaluate(() => Whider.Router.go('notes'));
  const [elige] = await Promise.all([p.waitForEvent('filechooser'), (async () => { await p.click('#screen-notes [aria-label="Nueva página"]'); await p.click('.menu-item:has-text("Importar un archivo")'); })()]);
  await elige.setFiles(archivo);
}
const bloques = (p, id) => p.evaluate((i) => Whider.Pages.content(i).blocks.map((b) => [b.t, b.i || 0, b.x || '', b.c ? 1 : 0, b.l || '', b.src || b.url || '', b.rows || '']), id);
const abierta = (p, titulo) => p.waitForFunction((t) => { const e = document.querySelector('.pg-title'); return e && e.textContent.trim() === t; }, titulo, { timeout: 20000 });

/* ---------- 1. Lo largo se guarda entero ---------- */
async function largo(p) {
  const id = await p.evaluate(() => {
    const P = Whider.Pages, k = P.block, bl = [k('p', 'ñ'.repeat(30000)), k('code', 'x'.repeat(30000), { l: 'js' }), k('table', '', { rows: [['A'], ['c'.repeat(3000)]] }), k('bookmark', '', { url: 'https://example.com/' + 'u'.repeat(900) })];
    for (let i = 1; i <= 3500; i++) bl.push(k('p', 'Línea ' + i));
    const m = P.create({ title: 'Larga', blocks: bl });
    Whider.Router.go('notes'); Whider.Notes.openPage(m.id);
    return m.id;
  });
  await abierta(p, 'Larga'); await sleep(1200);
  await entra(p);
  const q = await p.evaluate((i) => { const c = Whider.Pages.content(i).blocks; return [c.length, c[0].x.length, c[1].x.length, c[2].rows[1][0].length, c[3].url.length, c[c.length - 1].x]; }, id);
  ok(q.join() === '3504,30000,30000,3000,920,Línea 3500', 'una página de 3.504 bloques, un texto de 30.000 letras, una celda de 3.000 y un enlace de 920 siguen enteros al volver', q);
  await p.evaluate((i) => Whider.Pages.destroy(i), id);
}

/* ---------- 2. Exportar e importar ---------- */
async function idaYVuelta(p) {
  const id = await p.evaluate(() => {
    const P = Whider.Pages, k = P.block;
    const m = P.create({ title: 'Ida y vuelta', blocks: [
      k('h1', 'Uno'), k('h2', 'Dos'), k('h3', 'Tres'), k('p', 'Con <b>negrita</b>, <i>cursiva</i> y un <a href="https://example.com/a" target="_blank" rel="noopener noreferrer">enlace</a>'),
      k('ul', 'Punto'), k('ul', 'Dentro', { i: 1 }), k('ol', 'Primero'), k('todo', 'Hecho', { c: true }), k('quote', 'Una cita'),
      k('code', 'def a():\n    pass\n\n\n\n## comentario\ndef b():\n    pass', { l: 'python' }), k('code', 'Así se escribe:\n```js\na = 1\n```\n# y ya'),
      k('table', '', { rows: [['Nombre', 'Nota'], ['A | B', 'línea 1<br>línea 2'], ['C', '']], head: true }), k('hr'),
      k('img', 'Un mapa', { src: 'https://example.com/mapa.png' }), k('p', 'Fin')
    ] });
    Whider.Router.go('notes'); Whider.Notes.openPage(m.id);
    return m.id;
  });
  await abierta(p, 'Ida y vuelta');
  const antes = await bloques(p, id);
  const [baja] = await Promise.all([p.waitForEvent('download'), (async () => { await p.locator('.pg-pane .nav-icon[aria-label="Más opciones"]').first().click(); await menu(p, 'Exportar a Markdown'); })()]);
  const f = FX + '/ida-y-vuelta.md';
  await baja.saveAs(f);
  const md = fs.readFileSync(f, 'utf8');
  ok(md.includes('def a():\n    pass\n\n\n\n## comentario') && md.includes('| A \\| B | línea 1<br>línea 2 |'), 'al exportar, el código sale como está y la tabla no se rompe', md);
  await p.evaluate((i) => Whider.Pages.destroy(i), id);
  await importa(p, f);
  ok(await dice(p, /«Ida y vuelta» importada/), 'importar lo dice');
  await abierta(p, 'Ida y vuelta');
  const vuelta = await p.evaluate(() => Whider.Pages.recent(5).filter((m) => m.title === 'Ida y vuelta')[0].id);
  const luego = await bloques(p, vuelta), mal = antes.map((x, i) => [x, luego[i]]).filter(([x, y]) => JSON.stringify(x) !== JSON.stringify(y));
  ok(luego.length === antes.length && !mal.length, 'y vuelve igual: ' + antes.length + ' bloques', mal.length ? mal : [antes.length, luego.length]);
  await p.evaluate((i) => Whider.Pages.destroy(i), vuelta);
}

/* ---------- 3. Lo que no cabe se dice ---------- */
async function avisos(p) {
  // Un archivo con una tabla de 14 columnas, y otro que no cabe en una página
  const ancha = FX + '/ancha.md', enorme = FX + '/enorme.md';
  fs.writeFileSync(ancha, '# Ancha\n\n|' + ' x |'.repeat(14) + '\n|' + ' --- |'.repeat(14) + '\n|' + ' 1 |'.repeat(14) + '\n');
  fs.writeFileSync(enorme, '# Enorme\n' + 'Una línea larga con muchas palabras de relleno para ocupar sitio.\n'.repeat(17000));
  await importa(p, ancha);
  ok(await dice(p, /«Ancha» importada, pero una tabla tenía más de 12 columnas/), 'una tabla con más columnas de las que caben: se avisa al importar');
  await p.evaluate(() => Whider.Router.go('home'));
  const cuantas = await p.evaluate(() => Whider.Pages.recent(500).length);
  await importa(p, enorme);
  ok(await dice(p, /«enorme\.md» no cabe en una página \(1 MB como mucho\)/) && await p.evaluate(() => Whider.Pages.recent(500).length) === cuantas, 'un archivo de más de 1 MB: se dice, y no se importa a medias');

  // Un título de más de 200 letras y el texto pegado en las notas de una tarea
  const id = await p.evaluate(() => { const m = Whider.Pages.create({ title: '', blocks: [Whider.Pages.block('p', 'Texto')] }); Whider.Notes.openPage(m.id); return m.id; });
  await p.waitForSelector('.pg-title'); await sleep(400);
  await p.click('.pg-title'); await p.keyboard.insertText('título '.repeat(40).trim());
  await p.locator('.pg-pane .bk-text').first().click();
  ok(await dice(p, /Un título admite 200 letras como mucho/), 'un título demasiado largo: se dice');
  const t = await p.evaluate((i) => [Whider.Pages.get(i).title, document.querySelector('.pg-title').textContent], id);
  ok(t[0] === t[1] && t[0].length > 190 && t[0].length <= 200, '…y lo que se ve es lo que se guarda', t.map((x) => x.length));
  // Una tabla pegada de una hoja de cálculo
  await p.locator('.pg-pane .bk-text').first().click(); await p.keyboard.press('End'); await p.keyboard.press('Enter');
  await p.evaluate(() => {
    const dt = new DataTransfer(); dt.setData('text/plain', Array.from({ length: 70 }, (x, i) => ['Fila ' + i, 'b', 'c'].join('\t')).join('\n'));
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  ok(await dice(p, /La tabla era más grande: se han pegado las primeras 60 filas y 12 columnas/), 'una tabla pegada que no cabe: se dice');
  await p.evaluate(() => { const T = Whider.State.addTask({ text: 'Con notas' }); Whider.Router.go('home'); Whider.Editor.open(T.id); });
  await p.locator('.cell-input.note').click(); await p.keyboard.insertText('nota '.repeat(500));
  ok(await dice(p, /Aquí caben 2000 letras como mucho: el final de lo que has pegado se ha quedado fuera/), 'pegar en las notas de una tarea más de lo que cabe: se dice');
  await p.keyboard.press('Escape'); await sleep(500);
  if (await p.locator('.alert-layer .btn').count()) { await p.locator('.alert-layer .btn').last().click(); await sleep(500); }
}

/* ---------- 4. Una base de datos llena ---------- */
async function baseLlena(p) {
  const db = await p.evaluate(() => {
    const P = Whider.Pages, m = P.newDb('Llena'), t = P.addProp(m.id, 'text', 'Ciudad');
    const f = P.addRow(m.id, {}, 'Una fila').id;
    for (let i = 0; i < 205; i++) P.addRow(m.id, { [t]: 'Ciudad ' + i }, 'Fila ' + i);
    while (P.getProp(m.id, 'p_tags').opts.length < P.MAX.opts) P.addOption(m.id, 'p_tags', 'Etiqueta ' + P.getProp(m.id, 'p_tags').opts.length);
    while (P.addProp(m.id, 'text', 'Otra')) { /* hasta llenarla */ }
    P.setDb(m.id, (d) => { while (d.views.length < P.MAX.views) d.views.push(Object.assign({}, d.views[0], { id: 'v_' + d.views.length, name: 'Vista ' + d.views.length })); d.views[0].filter = Array.from({ length: 8 }, () => ({ p: 'title', op: 'notempty', v: null })); });
    Whider.Router.go('notes'); Whider.Notes.openPage(m.id);
    return { id: m.id, t, f };
  });
  await p.waitForSelector('.dbv-tr:not(.head)'); await sleep(500);
  const cuenta = () => p.evaluate((d) => { const m = Whider.Pages.get(d.id).db; return [m.props.length, m.views.length, m.views[0].filter.length, Whider.Pages.getProp(d.id, 'p_tags').opts.length, Whider.Pages.getProp(d.id, d.t).type]; }, db);
  const lleno = (await cuenta()).join();
  ok(lleno === '40,12,8,200,text', 'una base de datos con 40 propiedades, 12 vistas, 8 filtros y 200 opciones', lleno);

  // Otra opción, desde la celda de una fila
  await p.locator('.dbv-tr:not(.head)', { hasText: 'Una fila' }).locator('.dbv-td').nth(3).click();
  await menu(p, 'Nueva opción…'); await pide(p, 'La que hace 201');
  ok(await dice(p, /Una propiedad admite 200 opciones como mucho/), 'otra opción: se dice que no caben más');
  await p.keyboard.press('Escape'); await sleep(400);
  // Otra vista y duplicar la que se está viendo
  await p.locator('.dbv-tab.add').click(); await menu(p, 'Lista');
  ok(await dice(p, /Una base de datos admite 12 vistas como mucho/), 'otra vista: se dice');
  await p.locator('.dbv-tab.on').click(); await menu(p, 'Duplicar la vista');
  ok(await dice(p, /Una base de datos admite 12 vistas como mucho/), 'duplicar una vista: se dice');
  // Otro filtro
  await p.locator('.dbv-tools [title="Filtrar"]').click(); await p.locator('.sheet-layer.open .cell', { hasText: 'Añadir un filtro' }).click(); await sleep(300);
  await menu(p, 'Nombre'); await menu(p, 'está vacío');
  ok(await dice(p, /Una vista admite 8 filtros como mucho/), 'otro filtro: se dice');
  await p.keyboard.press('Escape'); await sleep(500);
  // Otra propiedad, desde la página de una fila
  await p.evaluate((d) => Whider.Notes.openPage(d.f), db); await p.locator('.dbv-rp-add').click(); await menu(p, 'Número'); await pide(p, 'La 41');
  ok(await dice(p, /Una base de datos admite 40 propiedades como mucho/), 'otra propiedad: se dice');
  // Un texto con 205 valores distintos no se puede convertir en opciones sin perder alguno
  await p.evaluate((d) => { Whider.Pages.setDb(d.id, (x) => { x.views[0].filter = []; }); Whider.Notes.openPage(d.id); }, db); await sleep(500);
  await p.locator('.dbv-th', { hasText: 'Ciudad' }).click(); await sleep(250); await menu(p, 'Cambiar el tipo'); await p.locator('.menu-item', { hasText: /^\s*Selección\s*$/ }).last().click();
  ok(await dice(p, /Hay más de 200 valores distintos: no caben como opciones/), 'un texto con más de 200 valores, a opciones: se dice');
  ok((await cuenta()).join() === '40,12,0,200,text' && await p.evaluate((d) => Whider.Pages.rows(d.id).filter((r) => /^Ciudad \d+$/.test(r.props[d.t])).length, db) === 205, '…y nada ha cambiado', await cuenta());
}

(async () => {
  const b = await chromium.launch();
  const partes = [largo, idaYVuelta, avisos, baseLlena];
  await Promise.all([[0, 2], [1, 3]].map(async (grupo) => {
    const p = await abrir(b);
    for (const i of grupo) await partes[i](p).catch((e) => ok(false, partes[i].name + ' se ha parado', String(e && e.message).slice(0, 400)));
    ok(!p.errs.length, 'sin errores de JavaScript', p.errs);
  }));
  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', String(e && e.message).slice(0, 800)); process.exit(1); });
