// Bases de datos del Cuaderno, celda a celda: los números con decimales no cambian al abrirlos y guardarlos, se escriben
// con coma o con punto, lo que no es un número no borra lo que había, una celda se puede vaciar, los filtros entienden
// decimales y tildes, y cambiar el tipo de una propiedad no estropea los números. Y los menús: cambiar el tipo o quitar una
// opción pregunta si algo se perdería, mover una tarjeta solo cambia lo que tiene que cambiar, una fila nueva se ve siempre, los
// filtros por fecha de creación, las fotos de la galería, el calendario (en inglés y con la semana en domingo), la lista, que
// enseña el nombre entero de cada fila también en un móvil, y los textos largos, que ni ensanchan la tabla ni se salen de su sitio.
const { chromium } = require('playwright');
const path = require('path');
const { APP, FX, fixtures } = require('./_util');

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
  /** Espera a que algo se cumpla (o no, y se dice) */
  const hasta = async (p, f, x) => { try { await p.waitForFunction(f, x, { timeout: 5000 }); return true; } catch (e) { return false; } };
  const elige = async (p, t) => { await p.locator('.menu .menu-item', { hasText: t }).last().click(); await sleep(250); };
  const columna = async (p, n) => { await p.locator('.dbv-th', { hasText: n }).first().click(); await sleep(250); };
  const aTipo = async (p, n, tipo) => { await columna(p, n); await elige(p, 'Cambiar el tipo'); await elige(p, new RegExp('^\\s*' + tipo + '\\s*$')); await sleep(300); };
  const pregunta = (p) => p.evaluate(() => { const a = document.querySelector('.alert-layer.open .alert'); return a ? a.innerText.replace(/\s+/g, ' ') : ''; });
  const responde = async (p, si) => { await p.locator('.alert-layer.open .btn' + (si ? '.danger-fill' : '.ghost')).click(); await sleep(450); };
  const filasQue = (p) => p.evaluate(() => [...document.querySelectorAll('.dbv-tr:not(.head):not(.foot) .dbv-row-t')].map((e) => e.innerText.trim()).join(' | '));
  const pisos = (p) => p.evaluate(() => {
    const P = Whider.Pages, db = P.newDb('Pisos', null, {});
    const [nota, zonas, quien, visto, creada] = [['text', 'Nota'], ['multi', 'Zonas'], ['person', 'Quién'], ['check', 'Visto'], ['created', 'Creada']].map(([t, n]) => P.addProp(db.id, t, n));
    const [centro, norte, playa] = ['Centro', 'Norte', 'Playa'].map((n) => P.addOption(db.id, zonas, n));
    const f = [['Calle Mayor', { [nota]: 'Tiene mucha luz y el casero pide dos meses de fianza', [zonas]: [centro, playa], [quien]: 'me', [visto]: true, p_estado: 'o_doing' }],
      ['Calle Luna', { [nota]: '750 €', [zonas]: [norte], [visto]: false, p_estado: 'o_todo' }], ['Plaza', { [nota]: 'Sin ascensor', p_estado: 'o_doing' }]].map(([t, x]) => P.addRow(db.id, x, t).id);
    Whider.Notes.openPage(db.id);
    return { id: db.id, nota, zonas, quien, visto, creada, centro, norte, playa, f };
  });
  const columnaDe = (p, d, k) => p.evaluate(([x, y]) => Whider.Pages.rows(x).map((r) => { const v = r.props[y]; return v === undefined ? null : v; }), [d.id, k]);

  const cambios = async () => {
    const { ctx, p } = await abrir(b, 'es');
    await p.evaluate(() => Whider.State.setSetting('profile.name', 'Ana')).catch(() => {});
    const d = await pisos(p), nota = await columnaDe(p, d, d.nota); await sleep(500);
    await aTipo(p, 'Nota', 'Número');
    ok(/¿Cambiar «Nota» a número\? Lo que hay en 2 filas no se puede pasar a este tipo/.test(await pregunta(p)), 'de texto a número: si algo se perdería, se pregunta antes y se dice en cuántas filas', await pregunta(p));
    await responde(p, false);
    ok(JSON.stringify(await columnaDe(p, d, d.nota)) === JSON.stringify(nota) && await p.evaluate((x) => Whider.Pages.getProp(x.id, x.nota).type, d) === 'text', 'al cancelar, todo sigue como estaba', await columnaDe(p, d, d.nota));
    await aTipo(p, 'Nota', 'Número'); await responde(p, true);
    ok((await columnaDe(p, d, d.nota)).join('|') === '|750|', 'al aceptar, «750 €» es 750', await columnaDe(p, d, d.nota));
    // Lo que cabe entero no pregunta, y se guarda lo que se lee (no los códigos de dentro)
    await aTipo(p, 'Visto', 'Texto');
    ok(!(await pregunta(p)) && (await columnaDe(p, d, d.visto)).join() === 'Sí,No,No', 'de casilla a texto: «Sí» y «No»', await columnaDe(p, d, d.visto));
    const yo = await p.evaluate(() => Whider.Pages.personName('me'));
    await aTipo(p, 'Quién', 'Texto');
    ok((await columnaDe(p, d, d.quien))[0] === yo, 'de persona a texto: su nombre', [yo, await columnaDe(p, d, d.quien)]);
    await aTipo(p, 'Quién', 'Persona');
    ok(!(await pregunta(p)) && (await columnaDe(p, d, d.quien))[0] === 'me', 'y otra vez a persona', await columnaDe(p, d, d.quien));
    // Los filtros que ya no tienen sentido se van con el tipo: si no, la vista se queda vacía
    await p.evaluate((x) => Whider.Pages.setDb(x.id, (y) => { y.views[0].filter = [{ p: 'p_estado', op: 'is', v: 'o_doing' }]; }), d); await sleep(300);
    const con = await filasQue(p);
    await aTipo(p, 'Estado', 'Texto');
    ok(con === 'Calle Mayor | Plaza' && await filasQue(p) === 'Calle Mayor | Calle Luna | Plaza' && await p.evaluate((x) => Whider.Pages.get(x.id).db.views.every((v) => !v.filter.length && !v.group), d), 'una vista filtrada por «Estado» no se queda vacía al pasar «Estado» a texto', [con, await filasQue(p)]);
    ok(!p.errs.length, 'cambiar de tipo: sin errores', p.errs);
    await ctx.close();
  };
  const menus = async () => {
    const { ctx, p } = await abrir(b, 'es');
    const d = await pisos(p); await sleep(500);
    // Quitar una opción que está en uso
    const quita = async () => { await columna(p, 'Estado'); await elige(p, 'Editar las opciones'); await sleep(350); await p.locator('.sheet-layer.open .cell', { hasText: 'En curso' }).locator('.circle-btn').click(); await sleep(350); };
    const usan = () => p.evaluate((x) => Whider.Pages.rows(x.id).filter((r) => r.props.p_estado === 'o_doing').length, d);
    await p.evaluate((x) => Whider.Pages.setDb(x.id, (y) => { y.views[0].filter = [{ p: 'p_estado', op: 'is', v: 'o_doing' }]; }), d); await sleep(300);
    await quita();
    ok(/¿Quitar «En curso»\? Se quitará también de 2 filas/.test(await pregunta(p)), 'quitar una opción en uso: se pregunta', await pregunta(p));
    await responde(p, false);
    ok(await usan() === 2 && await p.locator('.sheet-layer.open .cell', { hasText: 'En curso' }).count() === 1, 'al cancelar, sigue');
    await p.locator('.sheet-layer.open .cell', { hasText: 'En curso' }).locator('.circle-btn').click(); await sleep(350); await responde(p, true);
    await p.keyboard.press('Escape'); await sleep(500);
    ok(await usan() === 0 && await filasQue(p) === 'Calle Mayor | Calle Luna | Plaza', 'al aceptar, se quita también de las filas y de los filtros (la vista no se queda vacía)', [await usan(), await filasQue(p)]);
    // Tablero por una columna de varias opciones
    await p.evaluate((x) => Whider.Pages.setDb(x.id, (y) => { y.views[1].group = x.zonas; }), d);
    await p.locator('.dbv-tab', { hasText: 'Tablero' }).click(); await sleep(350);
    await p.locator('.dbv-card', { hasText: 'Calle Mayor' }).click({ button: 'right' }); await sleep(250); await elige(p, 'Mover a «Norte»');
    ok(JSON.stringify((await columnaDe(p, d, d.zonas))[0]) === JSON.stringify([d.norte, d.playa]), 'mover una tarjeta de «Centro» a «Norte» no le quita «Playa»', (await columnaDe(p, d, d.zonas))[0]);
    await p.locator('.dbv-card', { hasText: 'Calle Mayor' }).dragTo(p.locator('.dbv-col[data-g="' + d.playa + '"]')).catch(() => {}); await sleep(400);
    const z = (await columnaDe(p, d, d.zonas))[0]; ok(z.length === 1 && z[0] === d.playa, 'y arrastrada a «Playa», que ya tenía, queda una sola vez', z);
    // Un filtro por la fecha de creación, con el campo de fecha
    await p.locator('.dbv-tab', { hasText: 'Tabla' }).click(); await sleep(350);
    await columna(p, 'Creada'); await elige(p, 'Filtrar por esta propiedad'); await sleep(500); await elige(p, 'antes de');
    await p.locator('.sheet-layer.open input[type="date"]').fill('2030-01-01'); await p.locator('.sheet-layer.open .btn.primary').last().click(); await sleep(500); await p.keyboard.press('Escape'); await sleep(500);
    ok(await filasQue(p) === 'Calle Mayor | Calle Luna | Plaza', '«Creada antes de 2030»: salen todas', await filasQue(p));
    // Una fila nueva que el filtro no deja ver se abre: si no, parecería que «Nueva» no hace nada
    await p.evaluate((x) => { Whider.Pages.setDb(x.id, (y) => { y.views[0].filter = [{ p: x.nota, op: 'contains', v: 'luz' }]; }); }, d); await sleep(300);
    await p.locator('.dbv-tools .btn.primary').click();
    ok(await hasta(p, (x) => { const m = Whider.Pages.rows(x.id); return m.length === 4 && Whider.State.ui.page === m[3].id && document.activeElement && document.activeElement.classList.contains('pg-title'); }, d), '«Nueva» con un filtro que no la deja ver: se abre para ponerle nombre', await p.evaluate(() => [Whider.State.ui.page, document.activeElement && document.activeElement.className]));
    // La galería enseña las fotos añadidas desde el dispositivo
    await p.evaluate((x) => { Whider.Notes.openPage(x.f[0]); }, d); await sleep(500);
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => { const P = Whider.Pages, id = Whider.State.ui.page; P.setBlocks(id, [P.block('img', '')]); Whider.Notes.openPage(null); Whider.Notes.openPage(id); setTimeout(() => document.querySelector('.pg-pane .bk-att-empty .btn').click(), 500); })]);
    await fc.setFiles([path.join(FX, 'grande.jpg')]);
    await hasta(p, (x) => Whider.Pages.content(x.f[0]).blocks.some((y) => y.t === 'img' && y.f), d);
    await p.evaluate((x) => { Whider.Pages.setDb(x.id, (y) => { y.views.push({ id: 'v_fotos', name: 'Fotos', type: 'gallery' }); }); Whider.Notes.openPage(x.id); }, d); await sleep(400);
    await p.locator('.dbv-tab', { hasText: 'Fotos' }).click();
    ok(await hasta(p, () => { const g = [...document.querySelectorAll('.dbv-g:not(.add)')], i = g[0] && g[0].querySelector('.dbv-g-cover img'); return g.length === 4 && i && i.naturalWidth > 0 && !g[1].querySelector('img'); }), 'la galería enseña la foto de la fila que tiene una', await p.evaluate(() => [...document.querySelectorAll('.dbv-g-cover')].map((g) => g.className + (g.querySelector('img') ? ' foto' : ''))));
    ok(!p.errs.length, 'menús: sin errores', p.errs);
    await ctx.close();
  };
  const domingo = async () => {
    const { ctx, p } = await abrir(b, 'en');
    await p.evaluate(() => { Whider.State.setSetting('weekStart', 0); const P = Whider.Pages, db = P.newDb('Flats', null, {}); Whider.Notes.openPage(db.id); }); await sleep(500);
    await p.locator('.dbv-tab', { hasText: 'Calendar' }).click(); await sleep(400);
    const cal = await p.evaluate(() => [[...document.querySelectorAll('.dbv-cal-h')].map((e) => e.innerText).join(''), new Date(document.querySelector('.dbv-cal-d').getAttribute('data-d') + 'T12:00').getDay()]);
    ok(cal.join() === 'SMTWTFS,0', 'en inglés y con la semana en domingo, el calendario de una base de datos también', cal);
    const plan = await p.evaluate(() => { const P = Whider.Pages, m = P.create({ template: 'weekly' }); return P.plain(P.content(m.id).blocks.filter((x) => x.t === 'toggle')[0].x); });
    ok(/^Sun/.test(plan), 'y el plan semanal', plan);
    ok(!p.errs.length, 'en domingo, sin errores', p.errs);
    await ctx.close();
  };
  const lista = async () => {
    const { ctx, p } = await abrir(b, 'es');
    await p.evaluate(() => {
      const P = Whider.Pages, op = (id, name, group) => ({ id, name, tone: 1, group });
      const db = P.create({ title: 'Pisos', kind: 'db', db: { views: [{ id: 'v_l', name: 'Lista', type: 'list' }], props: [{ id: 'title', name: 'Nombre', type: 'title' }, { id: 'p_e', name: 'Estado', type: 'status', opts: [op('o_a', 'En curso', 'doing')] },
        { id: 'p_f', name: 'Fecha', type: 'date' }, { id: 'p_t', name: 'Etiquetas', type: 'multi', opts: [op('o_c', 'Centro'), op('o_d', 'Barato')] }, { id: 'p_p', name: 'Precio', type: 'number', fmt: 'euro' }] } });
      const r = P.create({ title: 'Avenida del Puerto', parent: db.id, kind: 'row' });
      P.setProp(r.id, 'p_e', 'o_a'); P.setProp(r.id, 'p_f', '2026-12-28'); P.setProp(r.id, 'p_t', ['o_c', 'o_d']); P.setProp(r.id, 'p_p', 702);
      P.create({ title: 'Un nombre muy largo que no cabe entero en la línea de un móvil ni haciendo sitio', parent: db.id, kind: 'row' });
      Whider.Notes.openPage(db.id);
    });
    const filas = () => p.evaluate(() => [...document.querySelectorAll('.dbv-li')].map((e) => {
      const t = e.querySelector('.dbv-li-t'), d = e.querySelector('.dbv-li-props'), f = e.getBoundingClientRect(), a = t.getBoundingClientRect(), c = d.getBoundingClientRect();
      return { entero: t.scrollWidth <= t.clientWidth + 1, debajo: !!c.width && c.top >= a.bottom - 1, dentro: a.right <= f.right && (!c.width || c.right <= f.right), alto: Math.round(f.height) };
    }));
    for (const [w, debajo] of [[1280, false], [390, true], [320, true]]) {
      await p.setViewportSize({ width: w, height: 800 }); await sleep(700);
      const f = await filas();
      ok(f.length === 2 && f[0].entero && f[0].debajo === debajo && f.every((x) => x.dentro) && f[1].alto <= 42, 'lista a ' + w + ' px: el nombre se lee entero y las propiedades van ' + (debajo ? 'debajo' : 'al lado'), f);
    }
    ok(!p.errs.length, 'lista: sin errores', p.errs);
    await ctx.close();
  };
  /* ---------- Una nota, un enlace y unas etiquetas largas: ni ensanchan toda la tabla ni se salen de su tarjeta ---------- */
  const largas = async () => {
    const { ctx, p } = await abrir(b, 'es');
    await p.evaluate(() => {
      const P = Whider.Pages, op = (id, name, group) => ({ id, name, tone: 1, group });
      const db = P.create({ title: 'Pisos', kind: 'db', db: { views: [['v_t', 'Tabla', 'table'], ['v_b', 'Tablero', 'board'], ['v_g', 'Galería', 'gallery'], ['v_l', 'Lista', 'list']].map(([id, name, type]) => ({ id, name, type })), props: [{ id: 'title', name: 'Nombre', type: 'title' },
        { id: 'p_u', name: 'Enlace', type: 'url' }, { id: 'p_t', name: 'Etiquetas', type: 'multi', opts: [op('o_c', 'Muy cerca del centro de la ciudad'), op('o_d', 'Barato'), op('o_g', 'Con ascensor')] }, { id: 'p_n', name: 'Notas', type: 'text' },
        { id: 'p_e', name: 'Estado', type: 'status', opts: [op('o_a', 'Pendiente de llamar a la agencia', 'todo')] }, { id: 'p_f', name: 'Fecha', type: 'date' }] } });
      const r = P.create({ title: 'Avenida del Puerto', parent: db.id, kind: 'row' }), v = { p_u: 'https://ejemplo.com/pisos/avenidadelpuertoterceraplantaizquierda24', p_t: ['o_c', 'o_d', 'o_g'], p_n: 'Mucha luz. '.repeat(170) + 'x'.repeat(90), p_e: 'o_a', p_f: '2026-12-28' };
      Object.keys(v).forEach((k) => P.setProp(r.id, k, v[k])); window.dbLarga = db.id; window.filaLarga = r.id;
    });
    // Lo que asoma por la derecha de su tarjeta, de su fila o de la ficha
    const fuera = () => p.evaluate(() => [...document.querySelectorAll('.dbv *, .dbv-rowprops *')].filter((e) => { const c = e.closest('.dbv-card, .dbv-li, .dbv-g, .dbv-rp, .dbv-col-h'), r = e.getBoundingClientRect(); return c && c !== e && r.width && r.right > c.getBoundingClientRect().right + 1.5; }).map((e) => e.className + ' ' + e.textContent.slice(0, 20)));
    for (const w of [1280, 390, 320]) {
      await p.setViewportSize({ width: w, height: 800 }); await p.evaluate(() => Whider.Notes.openPage(window.dbLarga)); await sleep(600);
      const mal = [];
      const altas = [];
      for (const v of ['Tablero', 'Galería', 'Lista', 'Tabla']) { await p.locator('.dbv-tab', { hasText: v }).last().click(); await sleep(250); if (await p.locator('.menu').count()) { await p.keyboard.press('Escape'); await sleep(200); } mal.push(...(await fuera()).map((x) => v + ': ' + x)); altas.push(await p.evaluate(() => { const e = document.querySelector('.dbv-card-props, .dbv-li-props'); return e ? Math.round(e.getBoundingClientRect().height) : 0; })); }
      const cols = await p.evaluate(() => { const s = document.querySelector('.dbv-scroll').getBoundingClientRect(); return [...document.querySelectorAll('.dbv-th:not(.add)')].map((e) => { const r = e.getBoundingClientRect(); return { n: e.textContent, ancho: Math.round(r.width), alaVista: Math.round(Math.min(r.right, s.right) - r.left) }; }); });
      ok(cols.length === 6 && cols[0].ancho <= 300 && cols.slice(1).every((c) => c.ancho <= 240) && cols[5].ancho === 150 && cols[1].alaVista >= 30, 'tabla a ' + w + ' px: una nota de 1.960 letras solo ensancha su columna, y con un tope', cols);
      await p.evaluate(() => Whider.Notes.openPage(window.filaLarga)); await sleep(500); mal.push(...(await fuera()).map((x) => 'ficha: ' + x));
      ok(!mal.length, 'a ' + w + ' px, en el tablero, la galería, la lista y la ficha no se sale nada', mal);
      ok(altas.every((a) => a < 330), 'y la nota larga no hace enorme su tarjeta: se ven cuatro líneas', altas);
    }
    ok(!p.errs.length, 'textos largos: sin errores', p.errs);
    await ctx.close();
  };
  await fixtures(b);
  await Promise.all([es().then(en).then(lista), cambios().then(domingo), menus(), largas()]);

  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
