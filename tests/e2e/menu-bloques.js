// El menú de cada bloque: grupos (primero copiar, cortar, pegar y duplicar), que en un archivo no aparezca «Convertir en» y que
// al convertir un texto en subpágina o en tarea no se pierda nada de lo escrito
const { chromium } = require('playwright'); const path = require('path');
const { APP, FX, fixtures } = require('./_util');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(); await fixtures(b); const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(() => { window.WHIDER_CONFIG = { firebase: null }; localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() })); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(APP); await sleep(1500);
  await p.evaluate(() => { Whider.Notify.check = function () {}; Whider.Router.go('notes'); }); await sleep(900);
  await p.evaluate(() => { const P = Whider.Pages; const m = P.create({ title: 'Menú', blocks: [P.block('p', 'Texto'), P.block('p', '')] }); Whider.Notes.openPage(m.id); }); await sleep(900);
  await p.click('#screen-notes .bk-text >> nth=0');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.pg-addons button:has-text("Adjuntar")')]);
  await fc.setFiles([path.join(FX, 'Factura marzo.pdf')]); await sleep(1200);
  const labels = async sel => { const blk = p.locator(sel).first(); await blk.hover(); await blk.locator('.bk-handle').click(); await sleep(350); const l = await p.locator('.menu .menu-item').allInnerTexts(); const gaps = await p.locator('.menu .menu-gap').count(); await p.keyboard.press('Escape'); await p.mouse.click(5, 400); await sleep(300); return { l: l.map(x => x.split('\n')[0]), gaps }; };
  const text = await labels('#screen-notes .bk[data-t="p"]');
  const file = await labels('#screen-notes .bk[data-t="file"]');
  // Primero copiar, cortar, pegar y duplicar; luego convertir, mover, crear algo con el texto, seleccionar varios y borrar
  ok(text.l.slice(0, 5).join(' · ') === 'Copiar · Cortar · Pegar debajo · Duplicar · Convertir en…' && text.l[text.l.length - 1] === 'Eliminar' && text.gaps >= 4, 'texto: ' + text.l.join(' · ') + ' (' + text.gaps + ' separadores)');
  // En un archivo: abrirlo y descargarlo primero; «Copiar» copia el bloque (y su nombre como texto); sin «Convertir en»
  ok(file.l[0] === 'Abrir' && file.l.indexOf('Convertir en…') < 0 && file.l.indexOf('Copiar') >= 0 && file.l.indexOf('Copiar') > file.l.indexOf('Descargar'), 'archivo: ' + file.l.join(' · '));
  // Convertir un texto en subpágina o en tarea
  const convierte = async (tipo, x, opcion) => {
    const id = await p.evaluate(([t, h]) => { const P = Whider.Pages, m = P.create({ title: 'Prueba', blocks: [P.block(t, h), P.block('p', 'Otra línea')] }); Whider.Notes.openPage(m.id); return m.id; }, [tipo, x]);
    await sleep(700);
    const blk = p.locator('#screen-notes .bk').first(); await blk.hover(); await blk.locator('.bk-handle').click(); await sleep(300);
    await p.locator('.menu .menu-item', { hasText: opcion }).click(); await sleep(900);
    return p.evaluate((i) => {
      const P = Whider.Pages, bl = P.content(i).blocks, h = P.children(i)[0], t = bl.filter((b2) => b2.t === 'task').map((b2) => Whider.State.tasks.find((k) => k.id === b2.ref))[0];
      return { tipos: bl.map((b2) => b2.t).join(), primero: bl[0].x || '', sub: h ? { titulo: h.title, dentro: P.content(h.id).blocks.map((b2) => b2.t + ': ' + (b2.x || '')) } : null, tarea: t ? { texto: t.text, notas: t.notes || '' } : null };
    }, id);
  };
  const largo = Array.from({ length: 60 }, (v, i) => 'palabra' + i).join(' '), sub = 'Convertir en subpágina', tarea = 'Crear tarea con este texto', enlace = 'Leer <a href="https://example.com/guia">esta guía</a>';
  let r = await convierte('p', 'Ideas para el viaje', sub);
  ok(r.tipos === 'page,p' && r.sub.titulo === 'Ideas para el viaje' && !r.sub.dentro.length, 'a subpágina, un texto corto: es el título');
  r = await convierte('p', largo, sub);
  ok(r.sub.titulo.length <= 81 && /…$/.test(r.sub.titulo) && r.sub.dentro.join() === 'p: ' + largo, 'uno que no cabe en el título: va entero dentro ' + JSON.stringify(r.sub).slice(0, 160));
  r = await convierte('quote', enlace, sub);
  ok(r.sub.titulo === 'Leer esta guía' && /href="https:\/\/example\.com\/guia"/.test(r.sub.dentro.join()) && /^quote/.test(r.sub.dentro.join()), 'uno con un enlace: el enlace va dentro ' + JSON.stringify(r.sub).slice(0, 200));
  r = await convierte('code', 'let a = 1;\nlet b = 2;', sub);
  ok(r.sub.titulo === 'let a = 1;' && /let b = 2;/.test(r.sub.dentro.join()), 'un código: la primera línea es el título, y dentro va entero ' + JSON.stringify(r.sub).slice(0, 160));
  r = await convierte('p', 'Comprar pan', tarea);
  ok(r.tipos === 'task,p' && r.tarea.texto === 'Comprar pan', 'a tarea, un texto corto: la tarea ocupa su sitio ' + JSON.stringify(r).slice(0, 160));
  r = await convierte('p', largo, tarea);
  ok(r.tipos === 'task,p' && r.tarea.notas.indexOf(largo) >= 0, 'uno que no cabe en el título: entero en las notas');
  r = await convierte('p', enlace, tarea);
  ok(r.tipos === 'p,task,p' && /href="https:\/\/example\.com\/guia"/.test(r.primero) && r.tarea.texto === 'Leer esta guía', 'uno con un enlace: el texto se queda, con la tarea debajo ' + JSON.stringify(r).slice(0, 240));
  r = await convierte('p', largo + ' ' + largo + ' ' + largo + ' ' + largo, tarea);
  ok(r.tipos === 'p,task,p' && r.primero.length > 2300, 'uno de más de 2.000 letras, que no cabe en las notas: también se queda ' + r.tipos + ' ' + r.primero.length);
  ok(!errs.length, 'sin errores ' + JSON.stringify(errs));
  await b.close(); console.log(fails ? fails + ' FALLOS' : 'TODO OK'); process.exit(fails ? 1 : 0);
})();
