// 1.0.2 · Tablas y deshacer en el Cuaderno, como los usa una persona (teclado y ratón, y el móvil):
//  - «/cuentas» inserta una tabla de cuentas (ingresos, gastos y saldo) que suma y resta sola; los números se escriben
//    como se quiera («1.500,00 €», «650 €», «45,30»).
//  - Fórmulas con «=»: se ve el resultado y, al entrar en la celda, la fórmula; un error se ve como tal.
//  - Filas y columnas: insertar, ordenar, borrar…, y las fórmulas siguen apuntando a sus celdas; una fila nueva hereda
//    las fórmulas de la de arriba. Celdas pegadas desde una hoja de cálculo se reparten.
//  - Ctrl Z / Ctrl Y paso a paso (también dentro de una tabla y sin el cursor en el texto) y «Deshacer» al borrar un
//    bloque; en el móvil, «Deshacer» y «Rehacer» en la barra del teclado.
const { chromium } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };

async function abrir(b, movil) {
  const ctx = await b.newContext(movil ? { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 40 * 86400000, firstSteps: { hidden: true } }));
  });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') p.errs.push(m.text()); });
  await p.goto(APP);
  await sleep(1600);
  return { ctx, p };
}
const filas = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.pg-pane .bk-table tbody tr')).map((tr) => Array.from(tr.querySelectorAll('.bk-cell')).map((c) => c.textContent)));
const total = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.pg-pane .bk-table tfoot .bk-totc strong')).map((e) => e.textContent));
const modelo = (p, id) => p.evaluate((x) => (Whider.Pages.content(x).blocks.find((bl) => bl.t === 'table') || {}).rows, id);
const textos = (p, id) => p.evaluate((x) => Whider.Pages.content(x).blocks.map((bl) => bl.x || '').join(' | '), id);
const celda = (p, ref) => p.locator('.pg-pane .bk-cell[data-ref="' + ref + '"]');

(async () => {
  const b = await chromium.launch();
  const { p } = await abrir(b, false);

  /* 1. «/cuentas»: la tabla de cuentas, rellenada con el teclado */
  const id = await p.evaluate(() => { const P = Whider.Pages, m = P.create({ title: 'Gastos del mes', blocks: [P.block('p', 'Noviembre')] }); Whider.Router.go('notes'); Whider.Notes.openPage(m.id); return m.id; });
  await sleep(1200);
  await p.locator('.pg-pane .bk-text').first().click();
  await p.keyboard.press('End');
  await p.keyboard.press('Enter');
  await p.keyboard.type('/cuentas', { delay: 25 });
  await sleep(400);
  ok(await p.evaluate(() => /Tabla de cuentas/.test((document.querySelector('.bk-menu') || {}).textContent || '')), '«/cuentas» ofrece la tabla de cuentas');
  await p.keyboard.press('Enter');
  await sleep(500);
  ok(await p.evaluate(() => document.activeElement.getAttribute('data-ref')) === 'A2', 'el cursor queda en la primera celda para escribir');
  const escribe = async (txt) => { if (txt) await p.keyboard.type(txt, { delay: 8 }); await p.keyboard.press('Tab'); };
  for (const v of ['Sueldo', '1.500,00 €', '', '', 'Alquiler', '', '650 €', '', 'Luz', '', '45,30']) await escribe(v);
  await p.keyboard.press('Escape');
  await sleep(400);
  let f = await filas(p);
  ok(JSON.stringify(f.map((r) => r[3])) === JSON.stringify(['Saldo', '1.500,00 €', '-650 €', '-45,30 €']), 'el saldo de cada fila se calcula solo (ingresos − gastos), en euros como su columna', f);
  ok(JSON.stringify(await total(p)) === JSON.stringify(['Total', '1.500,00 €', '695,30 €', '804,70 €']), 'y la fila de totales suma cada columna: 1.500,00 € − 695,30 € = 804,70 €', await total(p));
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.bk-cell[data-ref="B2"]')).textAlign === 'right'), 'los números, alineados a la derecha');

  /* 2. Fórmulas: al entrar en la celda se ve la fórmula; fuera, el resultado; un error se ve como error */
  await celda(p, 'D3').click();
  ok(await p.evaluate(() => document.activeElement.textContent) === '=B3-C3', 'al entrar en una celda con fórmula se ve la fórmula', await p.evaluate(() => document.activeElement.textContent));
  await p.keyboard.press('Escape');
  await celda(p, 'A5').click().catch(() => {});
  ok(await p.evaluate(() => document.querySelectorAll('.pg-pane .bk-table tbody tr').length) === 4, 'la tabla de cuentas tiene encabezado y tres filas');
  await celda(p, 'D4').click();
  await p.keyboard.press('Control+a');
  await p.keyboard.type('=B4/0', { delay: 10 });
  await p.keyboard.press('Escape');
  await sleep(300);
  ok(await celda(p, 'D4').textContent() === '#DIV/0!', 'una división entre cero se ve como #DIV/0!', await celda(p, 'D4').textContent());
  await celda(p, 'D4').click();
  await p.keyboard.press('Control+a');
  await p.keyboard.type('=', { delay: 10 });
  // Escribiendo una fórmula, tocar otra celda la añade
  await celda(p, 'B4').click();
  await p.keyboard.type('-');
  await celda(p, 'C4').click();
  ok(await p.evaluate(() => document.activeElement.textContent) === '=B4-C4', 'escribiendo una fórmula, tocar otra celda añade su nombre (B4, C4)', await p.evaluate(() => document.activeElement.textContent));
  await p.keyboard.press('Escape');
  await sleep(300);
  ok(await celda(p, 'D4').textContent() === '-45,30 €', 'y la fórmula hecha así calcula', await celda(p, 'D4').textContent());
  await sleep(800);

  /* 3. Ctrl Z / Ctrl Y dentro de la tabla, paso a paso */
  await celda(p, 'C4').click();
  await p.keyboard.press('Control+a');
  await p.keyboard.type('9', { delay: 10 });
  await sleep(900);
  ok(JSON.stringify(await total(p)) === JSON.stringify(['Total', '1.500,00 €', '659 €', '841,00 €']), 'al cambiar un gasto, los totales cambian al momento', await total(p));
  await p.keyboard.press('Control+z');
  await sleep(400);
  ok(await celda(p, 'C4').textContent() === '45,30' && JSON.stringify(await total(p)) === JSON.stringify(['Total', '1.500,00 €', '695,30 €', '804,70 €']), 'Ctrl Z en la celda deshace el cambio (y los totales vuelven)', [await celda(p, 'C4').textContent(), await total(p)]);
  ok(await p.evaluate(() => document.activeElement.getAttribute('data-ref')) === 'C4', 'con el cursor en la misma celda');
  await p.keyboard.press('Control+y');
  await sleep(400);
  ok(await celda(p, 'C4').textContent() === '9', 'Ctrl Y lo rehace', await celda(p, 'C4').textContent());
  await p.keyboard.press('Control+z');
  await sleep(300);

  /* 4. Filas y columnas: insertar encima, ordenar y borrar; las fórmulas siguen apuntando a sus celdas */
  await celda(p, 'A3').click();
  await sleep(200);
  await p.locator('.pg-pane .bk-tb-pick').first().click();
  await sleep(300);
  await p.locator('.menu-layer').getByText('Insertar fila encima').click();
  await sleep(500);
  let m = await modelo(p, id);
  ok(m.length === 5 && m[3][3] === '=B4-C4' && m[4][3] === '=B5-C5', 'al insertar una fila, las fórmulas de debajo siguen apuntando a su fila', m);
  ok(m[2][3] === '=B3-C3', 'y la fila nueva hereda la fórmula del saldo', m[2]);
  ok(await p.evaluate(() => document.activeElement.getAttribute('data-ref')) === 'A3', 'el cursor pasa a la fila nueva');
  await p.keyboard.type('Agua', { delay: 10 }); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.type('20', { delay: 10 });
  await p.keyboard.press('Escape');
  await sleep(300);
  ok(JSON.stringify(await total(p)) === JSON.stringify(['Total', '1.500,00 €', '715,30 €', '784,70 €']), 'y entra en los totales', await total(p));
  // Ordenar por gastos, de mayor a menor (desde el menú de la columna C)
  await celda(p, 'C2').click();
  await sleep(200);
  await p.locator('.pg-pane .bk-tb-pick').nth(1).click();
  await sleep(300);
  await p.locator('.menu-layer').getByText('Ordenar de mayor a menor').click();
  await sleep(500);
  f = await filas(p);
  ok(JSON.stringify(f.map((r) => r[0])) === JSON.stringify(['Concepto', 'Alquiler', 'Luz', 'Agua', 'Sueldo']), 'ordenar de mayor a menor por gastos (lo vacío, al final)', f.map((r) => r[0]));
  ok(JSON.stringify(f.map((r) => r[3])) === JSON.stringify(['Saldo', '-650 €', '-45,30 €', '-20 €', '1.500,00 €']), 'y cada saldo sigue siendo el de su fila', f.map((r) => r[3]));
  // Borrar la columna de gastos: los saldos que la usaban dan #REF!
  await celda(p, 'C2').click();
  await p.locator('.pg-pane .bk-tb-pick').nth(1).click();
  await sleep(300);
  await p.locator('.menu-layer').getByText('Eliminar columna').click();
  await sleep(500);
  await p.keyboard.press('Escape');
  await sleep(200);
  f = await filas(p);
  ok(f[0].length === 3 && f[1][2] === '#REF!', 'al borrar una columna que usaba una fórmula, la fórmula dice #REF!', f);
  await p.keyboard.press('Control+z');
  await sleep(500);
  f = await filas(p);
  ok(f[0].length === 4 && f[1][3] === '-650 €', 'Ctrl Z devuelve la columna y las fórmulas', f);

  /* 5. Pegar celdas copiadas de una hoja de cálculo: se reparten desde la celda (y se deshace de una vez) */
  await celda(p, 'A5').click();
  await p.locator('.pg-pane .bk-table-acts button').first().click();
  await sleep(800);
  m = await modelo(p, id);
  ok(m.length === 6 && m[5][3] === '=B6-C6' && await p.evaluate(() => document.activeElement.getAttribute('data-ref')) === 'A6', '«+ Fila» añade una fila al final, con la fórmula del saldo, y el cursor va a ella', m[5]);
  await p.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'Gas\t\t35,50\nInternet\t\t30\n'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  await sleep(500);
  m = await modelo(p, id);
  ok(m.length === 7 && m[5][0] === 'Gas' && m[5][2] === '35,50' && m[6][0] === 'Internet' && m[6][2] === '30' && m[6][3] === '=B7-C7', 'pegar celdas de una hoja de cálculo las reparte (y añade las filas que faltan, con sus fórmulas)', m);
  ok(JSON.stringify(await total(p)) === JSON.stringify(['Total', '1.500,00 €', '780,80 €', '719,20 €']), 'y los totales las cuentan', await total(p));
  await p.keyboard.press('Control+z');
  await sleep(400);
  ok((await modelo(p, id)).length === 6, 'Ctrl Z quita todo lo pegado de una vez', (await modelo(p, id)).length);

  /* 6. Fila de totales: elegir qué se calcula; quitarla */
  await p.locator('.pg-pane .bk-totc').nth(2).click();
  await sleep(300);
  await p.locator('.menu-layer').getByText('Promedio').click();
  await sleep(900);
  ok(await p.evaluate(() => /Promedio/.test(document.querySelectorAll('.pg-pane .bk-totc')[2].textContent)), 'tocando un total se elige otra cuenta (promedio)');
  const fn = await p.evaluate((x) => JSON.stringify((Whider.Pages.content(x).blocks.find((bl) => bl.t === 'table') || {}).fn), id);
  ok(fn === JSON.stringify(['', '', 'avg', '']), 'y se guarda con la tabla', fn);

  /* 7. Deshacer fuera de la tabla: escribir, Intro, Ctrl Z por pasos; sin el cursor en el texto; y al borrar un bloque */
  const id2 = await p.evaluate(() => { const P = Whider.Pages, m = P.create({ title: 'Deshacer', blocks: [P.block('p', 'Hola')] }); Whider.Notes.openPage(m.id); return m.id; });
  await sleep(1000);
  await p.locator('.pg-pane .bk-text').first().click();
  await p.keyboard.press('End');
  await p.keyboard.type(' mundo', { delay: 15 });
  await sleep(900);
  await p.keyboard.press('Enter');
  await p.keyboard.type('Segunda línea', { delay: 15 });
  await sleep(900);
  ok(await textos(p, id2) === 'Hola mundo | Segunda línea', 'escribir y partir en dos bloques', await textos(p, id2));
  await p.keyboard.press('Control+z');
  await sleep(500);
  ok(await textos(p, id2) === 'Hola mundo | ', 'Ctrl Z quita lo último escrito', await textos(p, id2));
  await p.keyboard.press('Control+z');
  await sleep(500);
  ok(await textos(p, id2) === 'Hola mundo', 'otro Ctrl Z quita el bloque nuevo', await textos(p, id2));
  await p.keyboard.press('Control+z');
  await sleep(500);
  ok(await textos(p, id2) === 'Hola', 'y otro, lo escrito antes', await textos(p, id2));
  await p.keyboard.press('Control+Shift+z');
  await p.keyboard.press('Control+y');
  await sleep(500);
  ok(await textos(p, id2) === 'Hola mundo | ', 'Ctrl Mayús Z y Ctrl Y rehacen', await textos(p, id2));
  await p.evaluate(() => document.activeElement.blur());
  await sleep(300);
  await p.keyboard.press('Control+z');
  await sleep(500);
  ok(await textos(p, id2) === 'Hola mundo', 'Ctrl Z funciona también sin el cursor en el texto', await textos(p, id2));
  // Borrar un bloque desde su menú: aviso con «Deshacer»
  await p.evaluate(() => { Whider.Notes.openPage(null); });
  await p.evaluate((x) => { const P = Whider.Pages; P.setBlocks(x, [P.block('p', 'Me quedo'), P.block('callout', 'Bórrame')]); Whider.Notes.openPage(x); }, id2);
  await sleep(1000);
  await p.locator('.pg-pane .bk-callout').hover();
  await p.locator('.pg-pane .bk-callout .bk-handle').click();
  await sleep(300);
  await p.locator('.menu-layer').getByText('Eliminar').click();
  await sleep(500);
  ok(await textos(p, id2) === 'Me quedo' && /Bloque eliminado/.test(await p.evaluate(() => document.getElementById('toastRoot').textContent)), 'al borrar un bloque desde su menú sale «Bloque eliminado»', await textos(p, id2));
  await p.locator('#toastRoot button', { hasText: 'Deshacer' }).click();
  await sleep(500);
  ok(await textos(p, id2) === 'Me quedo | Bórrame', 'y «Deshacer» lo devuelve', await textos(p, id2));
  // Ese «Deshacer» deshace ese borrado y nada más: aunque después se escriba, y aunque se salga de la página
  const otra = (pag) => pag.evaluate(() => { const P = Whider.Pages; Whider.Notes.openPage(P.create({ title: 'Otra', blocks: [P.block('p', 'x')] }).id); });
  const avisoDeshacer = async (pag) => { await pag.locator('#toastRoot .toast:not(.out) button', { hasText: 'Deshacer' }).last().click(); await sleep(500); };
  const borra = async () => {
    await p.locator('.pg-pane .bk-callout').hover();
    await p.locator('.pg-pane .bk-callout .bk-handle').click();
    await sleep(300);
    await p.locator('.menu-layer').getByText('Eliminar').click();
    await sleep(500);
  };
  await borra();
  await p.locator('.pg-pane .bk-text').first().click();
  await p.keyboard.press('End');
  await p.keyboard.type(' aquí', { delay: 15 });
  await avisoDeshacer(p);
  ok(await textos(p, id2) === 'Me quedo aquí | Bórrame', 'si después se escribe algo, «Deshacer» devuelve el bloque y no toca lo escrito', await textos(p, id2));
  await borra();
  await otra(p);
  await sleep(600);
  await avisoDeshacer(p);
  ok(await textos(p, id2) === 'Me quedo aquí | Bórrame', 'y si se abre otra página, lo devuelve igual', await textos(p, id2));
  // Todos los bloques: la página se queda con una línea vacía para escribir, que se va al deshacer
  await p.evaluate((x) => Whider.Notes.openPage(x), id2);
  await sleep(900);
  await p.locator('.pg-pane .bk-text').first().click();
  await p.keyboard.press('Escape');
  await p.keyboard.press('Shift+ArrowDown');
  await p.keyboard.press('Delete');
  await sleep(700);
  const vacia = await textos(p, id2);
  await otra(p);
  await sleep(600);
  await avisoDeshacer(p);
  ok(vacia === '' && await textos(p, id2) === 'Me quedo aquí | Bórrame', 'también si se han borrado varios a la vez', [vacia, await textos(p, id2)]);
  await p.evaluate((x) => Whider.Notes.openPage(x), id2);
  await sleep(900);
  ok(await p.evaluate(() => Array.from(document.querySelectorAll('.pg-pane .bk-text')).map((e) => e.textContent).join(' | ')) === 'Me quedo aquí | Bórrame', 'y al volver a la página se ven en su sitio');

  /* 8. En el móvil: «Deshacer» y «Rehacer» en la barra sobre el teclado */
  const mov = await abrir(b, true);
  const q = mov.p;
  const id3 = await q.evaluate(() => { const P = Whider.Pages, m = P.create({ title: 'Móvil', blocks: [P.block('p', 'Lista de la compra')] }); Whider.Router.go('notes'); Whider.Notes.openPage(m.id); return m.id; });
  await sleep(1500);
  await q.locator('.pg-pane .bk-text').first().tap();
  await q.keyboard.press('End');
  await q.keyboard.type(': pan', { delay: 15 });
  await sleep(900);
  ok(await q.evaluate(() => !!document.querySelector('.kb-bar.show [aria-label="Deshacer"]') && !!document.querySelector('.kb-bar.show [aria-label="Rehacer"]')), 'la barra del teclado tiene «Deshacer» y «Rehacer»');
  await q.locator('.kb-bar [aria-label="Deshacer"]').tap();
  await sleep(400);
  ok(await textos(q, id3) === 'Lista de la compra', '«Deshacer» en el móvil', await textos(q, id3));
  await q.locator('.kb-bar [aria-label="Rehacer"]').tap();
  await sleep(400);
  ok(await textos(q, id3) === 'Lista de la compra: pan', '«Rehacer» en el móvil', await textos(q, id3));
  // Borrar un bloque, volver a la lista y tocar «Deshacer» en el aviso
  await q.locator('.kb-bar.show [aria-label^="Opciones del bloque"]').tap();
  await sleep(500);
  await q.locator('.menu-item', { hasText: 'Eliminar' }).last().tap();
  await sleep(700);
  const borrado = await textos(q, id3);
  await q.evaluate(() => Whider.App.handleBack());
  await sleep(600);
  await avisoDeshacer(q);
  ok(borrado === '' && await q.evaluate(() => !document.querySelector('.pg-pane')) && await textos(q, id3) === 'Lista de la compra: pan', 'al volver a la lista, el «Deshacer» del aviso devuelve el bloque borrado', [borrado, await textos(q, id3)]);
  // Una tabla en el móvil: la barra de la tabla se ve sin pasar el ratón y la tabla se desplaza de lado
  await q.evaluate((x) => { const P = Whider.Pages; P.setBlocks(x, P.content(x).blocks.concat([P.block('table', '', { head: true, tot: true, rows: [['Cosa', 'Precio'], ['Pan', '1,20 €'], ['Leche', '0,95 €']] })])); Whider.Notes.openPage(null); Whider.Notes.openPage(x); }, id3);
  await sleep(1200);
  ok(await q.evaluate(() => getComputedStyle(document.querySelector('.pg-pane .bk-table-acts')).opacity === '1'), 'en el móvil, la barra de la tabla está a la vista');
  ok(await q.evaluate(() => /2,15 €/.test(document.querySelector('.pg-pane .bk-table tfoot').textContent)), 'y el total de la columna de precios (2,15 €)', await q.evaluate(() => document.querySelector('.pg-pane .bk-table tfoot').textContent));

  const errs = p.errs.concat(q.errs);
  ok(!errs.length, 'sin errores en la consola', errs);
  await b.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
