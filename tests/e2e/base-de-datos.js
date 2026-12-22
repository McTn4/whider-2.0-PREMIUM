// Bases de datos del Cuaderno, celda a celda: los números con decimales no cambian al abrirlos y guardarlos, se escriben
// con coma o con punto, lo que no es un número no borra lo que había, una celda se puede vaciar, los filtros entienden
// decimales y tildes, y cambiar el tipo de una propiedad no estropea los números.
const { chromium } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 400) : '')); if (!c) fails++; };

async function abrir(b, idioma) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: idioma === 'en' ? 'en-US' : 'es-ES' });
  await ctx.addInitScript((l) => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.lang', l);
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() }));
  }, idioma);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => window.Whider && Whider.Pages && document.querySelector('.screen.active'));
  await sleep(500);
  p.db = await p.evaluate(() => {
    const P = Whider.Pages, m = P.create({ title: 'Gastos', kind: 'db', db: { props: [{ id: 'title', name: 'Nombre', type: 'title' }, { id: 'num', name: 'Importe', type: 'number', fmt: 'plain' }, { id: 'nota', name: 'Nota', type: 'text' }], views: [{ id: 'v1', name: 'Tabla', type: 'table' }] } });
    const f = [['Luz', 12.5, 'Reunión'], ['Agua', 1234.56, 'Casa']].map((x) => { const r = P.create({ title: x[0], parent: m.id, kind: 'row' }); P.setProp(r.id, 'num', x[1]); P.setProp(r.id, 'nota', x[2]); return r.id; });
    Whider.Notes.openPage(m.id);
    return { id: m.id, luz: f[0], agua: f[1] };
  });
  await p.waitForSelector('.dbv-tr:not(.head) .dbv-td');
  await sleep(400);
  return { ctx, p };
}
const valor = (p, fila, prop) => p.evaluate(([f, k]) => { const v = Whider.Pages.get(f).props[k]; return v === undefined ? null : v; }, [fila, prop]);
/** Toca la celda de una fila, escribe (o no) y guarda. Devuelve lo que enseñaba la hoja */
async function celda(p, nombre, columna, texto) {
  await p.locator('.dbv-tr:not(.head):not(.foot)', { hasText: nombre }).locator('.dbv-td').nth(columna).click();
  const inp = p.locator('.sheet-layer.open input').last();
  await inp.waitFor();
  const antes = await inp.inputValue();
  if (texto != null) await inp.fill(texto);
  await p.locator('.sheet-layer.open .btn.primary').last().click();
  await p.waitForFunction(() => !document.querySelector('.sheet-layer'), null, { timeout: 2500 }).catch(() => {});
  if (await p.locator('.sheet-layer.open').count()) { await p.keyboard.press('Escape'); await sleep(500); }
  return antes;
}
const aviso = (p) => p.evaluate(() => [...document.querySelectorAll('.toast:not(.out)')].map((t) => t.innerText).join(' | '));

(async () => {
  const b = await chromium.launch();

  const es = async () => {
    const { ctx, p } = await abrir(b, 'es');
    let ens = await celda(p, 'Luz', 1, null);
    ok(ens === '12,5' && await valor(p, p.db.luz, 'num') === 12.5, 'abrir 12,5 y guardar sin tocar nada lo deja igual', [ens, await valor(p, p.db.luz, 'num')]);
    ens = await celda(p, 'Agua', 1, null);
    ok(await valor(p, p.db.agua, 'num') === 1234.56, '1.234,56, también', [ens, await valor(p, p.db.agua, 'num')]);
    for (const [t, n] of [['7.25', 7.25], ['7,25', 7.25], ['1.234,5', 1234.5], ['2.500', 2500], ['-3,75', -3.75], ['15 €', 15]]) {
      await celda(p, 'Luz', 1, t);
      ok(await valor(p, p.db.luz, 'num') === n, 'escribir «' + t + '» guarda ' + n, await valor(p, p.db.luz, 'num'));
    }
    await celda(p, 'Luz', 1, 'hola');
    ok(await valor(p, p.db.luz, 'num') === 15 && /no es un número/.test(await aviso(p)), 'algo que no es un número no borra lo que había, y se avisa', [await valor(p, p.db.luz, 'num'), await aviso(p)]);
    await celda(p, 'Luz', 1, '');
    ok(await valor(p, p.db.luz, 'num') === null, 'un número se puede vaciar', await valor(p, p.db.luz, 'num'));
    await celda(p, 'Agua', 2, '');
    ok(await valor(p, p.db.agua, 'nota') === null, 'y un texto, también', await valor(p, p.db.agua, 'nota'));

    // Filtros y búsqueda
    const filas = (filtro, q) => p.evaluate(([id, f, t]) => Whider.Pages.viewRows(id, { filter: f }, t).map((r) => r.title), [p.db.id, filtro, q || '']);
    await p.evaluate((d) => { Whider.Pages.setProp(d.luz, 'num', 12.5); }, p.db);
    ok((await filas([{ p: 'nota', op: 'contains', v: 'reunion' }])).join() === 'Luz', 'el filtro «contiene» no se fija en las tildes', await filas([{ p: 'nota', op: 'contains', v: 'reunion' }]));
    ok((await filas([], 'REUNION')).join() === 'Luz', 'ni la búsqueda de la base de datos');
    // Cambiar de tipo: número → texto → número
    await p.evaluate((d) => Whider.Notes.openPage(d.id), p.db); await sleep(400);
    const cambiar = async (tipo) => {
      await p.locator('.dbv-tr.head .dbv-td, .dbv-tr.head [role="columnheader"]').nth(1).click(); await sleep(250);
      await p.locator('.menu-item, .menu [role="menuitem"], .menu button', { hasText: 'Cambiar el tipo' }).first().click(); await sleep(250);
      await p.locator('.menu-item, .menu [role="menuitem"], .menu button', { hasText: new RegExp('^\\s*' + tipo + '\\s*$') }).first().click(); await sleep(400);
    };
    await cambiar('Texto');
    const comoTexto = await valor(p, p.db.agua, 'num');
    await cambiar('Número');
    ok(comoTexto === '1234,56' && await valor(p, p.db.agua, 'num') === 1234.56, 'de número a texto y otra vez a número, sin perder los decimales', [comoTexto, await valor(p, p.db.agua, 'num')]);
    ok(!p.errs.length, 'sin errores', p.errs);
    await ctx.close();
  };
  const en = async () => {
    const { ctx, p } = await abrir(b, 'en');
    const ve = await p.locator('.dbv-tr:not(.head):not(.foot)', { hasText: 'Agua' }).locator('.dbv-td').nth(1).innerText();
    ok(ve.trim() === '1,234.56', 'en inglés, los miles con coma y los decimales con punto', ve);
    const ens = await celda(p, 'Luz', 1, null);
    ok(ens === '12.5' && await valor(p, p.db.luz, 'num') === 12.5, 'en inglés, abrir y guardar 12.5 lo deja igual', [ens, await valor(p, p.db.luz, 'num')]);
    await celda(p, 'Luz', 1, '1,234');
    ok(await valor(p, p.db.luz, 'num') === 1234, 'y «1,234» es mil doscientos treinta y cuatro', await valor(p, p.db.luz, 'num'));
    ok(!p.errs.length, 'en inglés, sin errores', p.errs);
    await ctx.close();
  };
  await Promise.all([es(), en()]);

  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
