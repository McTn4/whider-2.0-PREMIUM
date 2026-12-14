// El «+» del móvil y la distribución del Cuaderno y del calendario en el móvil, con toques de verdad (Pixel 7):
//  - Cuaderno: el «+» de la barra del teclado abre el menú de bloques sin escribir «/» (otro toque lo cierra), en una
//    línea con texto crea una debajo, la barra se desliza sin pulsar nada, «/» del teclado de Android (texto en
//    composición) abre el menú, el Intro que llega solo como «insertParagraph» parte la línea, y una página de
//    «ancho completo» tiene los márgenes normales del móvil.
//  - Calendario: el campo para añadir está en el panel del día (no dentro del mes), añade con Intro y sigue listo,
//    y cambia con el día elegido. En el móvil no hay columna de horas: la hora va bajo el título (como en Inicio) y
//    todas las tareas empiezan en el mismo borde, también de un día a otro en la agenda.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext(Object.assign({}, devices['Pixel 7']));
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 60 * 86400000, seenAchievements: [], firstSteps: { hidden: true } }));
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP); await sleep(1500);
  await p.evaluate(() => { Whider.Notify.check = function () {}; Whider.Router.go('notes'); }); await sleep(900);

  /* ---------- Cuaderno ---------- */
  await p.evaluate(() => {
    const P = Whider.Pages;
    const m = P.create({ title: 'Ideas', blocks: [P.block('p', 'app widget for smartphone screens'), P.block('p', 'Add a circle tracker for done tasks'), P.block('p', '')] });
    P.update(m.id, { opts: { full: true } });
    Whider.Notes.openPage(m.id);
  });
  await sleep(1000);
  const blocks = () => p.evaluate(() => [...document.querySelectorAll('#screen-notes .bk')].map((e) => e.getAttribute('data-t') + ':' + (e.querySelector('.bk-text') || {}).textContent));
  const state = () => p.evaluate(() => {
    const kp = document.querySelector('.kb-bar .kb-plus'), a = document.activeElement, bk = a && a.closest && a.closest('.bk');
    return { menu: !!document.querySelector('.bk-menu'), expanded: kp ? kp.getAttribute('aria-expanded') : null, active: bk ? bk.getAttribute('data-t') + ':' + a.textContent : null };
  });

  // Márgenes de una página de «ancho completo» en el móvil: los normales (antes, 80 px a cada lado)
  const geo = await p.evaluate(() => {
    const t = document.querySelector('#screen-notes .bk-text').getBoundingClientRect();
    return { left: Math.round(t.left), right: Math.round(innerWidth - t.right) };
  });
  ok(geo.left <= 32 && geo.right <= 32, 'Cuaderno: una página de «ancho completo» usa todo el ancho del móvil ' + JSON.stringify(geo));

  let bks = await p.$$('#screen-notes .bk-text');
  await bks[2].tap(); await sleep(400);
  ok(await p.evaluate(() => !!document.querySelector('.kb-bar.show .kb-tools .kb-plus')), 'Cuaderno: la barra del teclado aparece con el «+» al escribir');
  ok(/toca «\+»/.test(await p.evaluate(() => document.activeElement.getAttribute('data-ph'))), 'Cuaderno: la línea vacía dice que el «+» elige el bloque');

  // «+» en una línea vacía: el menú, sin «/» en el texto; otro toque lo cierra
  await p.tap('.kb-plus'); await sleep(500);
  let s = await state();
  ok(s.menu && s.expanded === 'true' && s.active === 'p:', '«+» en una línea vacía: abre el menú de bloques sin escribir «/» ' + JSON.stringify(s));
  await p.tap('.kb-plus'); await sleep(400);
  s = await state();
  ok(!s.menu && s.expanded === 'false' && s.active === 'p:', '«+» otra vez: cierra el menú y sigue en la misma línea ' + JSON.stringify(s));
  await p.tap('.kb-plus'); await sleep(400);
  await p.tap('.kb-plus'); await sleep(400);
  await p.tap('.kb-plus'); await sleep(400);
  ok(!(await blocks()).some((x) => x.indexOf('/') >= 0), 'Tocar el «+» varias veces no deja «///» en la página');
  if ((await state()).menu) { await p.tap('.kb-plus'); await sleep(300); }

  // «+» en una línea con texto: una línea nueva debajo, con el menú; elegir «Lista de tareas» la convierte
  bks = await p.$$('#screen-notes .bk-text');
  await bks[1].tap(); await sleep(400);
  const n0 = (await blocks()).length;
  await p.tap('.kb-plus'); await sleep(500);
  s = await state();
  const after = await blocks();
  ok(s.menu && after.length === n0 + 1 && after[2] === 'p:' && s.active === 'p:', '«+» en una línea con texto: crea una línea debajo y abre el menú ' + JSON.stringify(after));
  await p.locator('.bk-menu .bk-menu-i', { hasText: 'Lista de tareas' }).first().tap(); await sleep(500);
  s = await state();
  ok(!s.menu && (await blocks())[2] === 'todo:' && s.active === 'todo:', 'Elegir «Lista de tareas» en el menú: la línea nueva es una tarea y se sigue escribiendo en ella');

  // Deslizar la barra desde el «+»: se mueve y no pulsa nada
  const before = await blocks();
  const r = await p.evaluate(() => { const x = document.querySelector('.kb-plus').getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + 120, y: r.y }] });
  for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: r.x + 120 - 18 * i, y: r.y }] }); await sleep(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(600);
  const bar = await p.evaluate(() => { const t = document.querySelector('.kb-tools'); return { scroll: t.scrollLeft, cls: t.className }; });
  s = await state();
  ok(bar.scroll > 40 && JSON.stringify(await blocks()) === JSON.stringify(before) && !s.menu, 'La barra del teclado se desliza con el dedo sin pulsar ningún botón ' + JSON.stringify(bar));
  ok(/more-l/.test(bar.cls), 'La barra deslizada avisa de que hay más botones a la izquierda');

  // Teclado de Android: el «/» llega dentro de una composición (sin tecla) y abre el menú igualmente
  await p.evaluate(() => { const t = document.querySelector('.kb-tools'); t.scrollLeft = 0; });
  bks = await p.$$('#screen-notes .bk-text');
  await bks[bks.length - 1].tap(); await sleep(300);
  await p.keyboard.press('End');
  await p.keyboard.press('Enter'); await sleep(300);
  await cdp.send('Input.imeSetComposition', { text: '/', selectionStart: 1, selectionEnd: 1 }); await sleep(400);
  ok((await state()).menu, 'Teclado de Android: «/» escrito en composición abre el menú de bloques');
  await cdp.send('Input.imeSetComposition', { text: '/tab', selectionStart: 4, selectionEnd: 4 }); await sleep(400);
  const items = await p.evaluate(() => [...document.querySelectorAll('.bk-menu .bk-menu-i b')].map((x) => x.textContent));
  ok(items.length > 0 && items.every((x) => /tab|base/i.test(x)), 'Teclado de Android: lo que se sigue escribiendo filtra el menú ' + JSON.stringify(items));
  await cdp.send('Input.insertText', { text: '/tab' }); await sleep(300);
  await p.tap('.kb-plus'); await sleep(300); // con el menú abierto, el «+» lo cierra
  if ((await state()).menu) await p.evaluate(() => Whider.BlockMenus && Whider.BlockMenus.close && Whider.BlockMenus.close());

  // Intro que llega solo como «insertParagraph» (sin la tecla): parte la línea en dos, sin saltos dentro del bloque
  await p.evaluate(() => {
    const t = [...document.querySelectorAll('#screen-notes .bk-text')].find((x) => x.textContent === 'app widget for smartphone screens');
    t.focus();
    const rg = document.createRange(); rg.setStart(t.firstChild, 10); rg.collapse(true);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(rg);
  });
  const ev = await p.evaluate(() => !document.activeElement.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertParagraph', bubbles: true, cancelable: true })));
  await sleep(400);
  const split = await blocks();
  ok(ev && split[0] === 'p:app widget' && split[1] === 'p: for smartphone screens', 'Intro sin tecla (insertParagraph): parte la línea en dos bloques ' + JSON.stringify(split.slice(0, 3)));
  ok(!split.some((x) => /screensAdd/.test(x)), 'Las líneas no acaban pegadas («screensAdd»)');

  // En el móvil, «Ancho completo» no está en el menú de la página (ya ocupa todo)
  await p.evaluate(() => document.activeElement.blur()); await sleep(400);
  await p.evaluate(() => { const m = [...document.querySelectorAll('#screen-notes button')].find((x) => /Más opciones|Opciones de la página/.test(x.getAttribute('aria-label') || '')); if (m) m.click(); });
  await sleep(500);
  const menuTxt = await p.evaluate(() => { const m = document.querySelector('.menu-layer .menu'); return m ? m.textContent : ''; });
  ok(menuTxt && !/Ancho completo|Ancho normal/.test(menuTxt), 'Móvil: el menú de la página no ofrece «Ancho completo»');
  await p.evaluate(() => { const l = document.querySelector('.menu-layer'); if (l) Whider.Menu.close(); });
  await sleep(300);

  /* ---------- Calendario ---------- */
  await p.evaluate(() => {
    const S = Whider.State, U = Whider.U, td = U.today();
    S.tasks.slice().forEach((t) => S.removeTask(t.id));
    const add = (o) => S.addTask(Object.assign({ warn: false, highlight: 'none', repeat: 'none' }, o)).id;
    add({ text: 'Leer 20 minutos', date: td, repeat: 'daily' });
    add({ text: 'Llamar al dentista', date: td, time: '10:00' });
    add({ text: 'Revisar presupuesto', date: td });
    add({ text: 'Comprar regalo', date: U.addDays(td, 1) });
    S.ui.calView = 'month';
    S.ui.calSelected = td;
    S.ui.calMonth = { y: new Date().getFullYear(), m: new Date().getMonth() };
    Whider.Router.go('calendar');
  });
  await sleep(1000);
  const F = '#screen-calendar .cal-add-host .cal-new.row input';
  const where = await p.evaluate((f) => {
    const i = document.querySelector(f);
    if (!i) return null;
    const head = document.querySelector('#screen-calendar .day-head'), grid = document.querySelector('#screen-calendar .cal-grid');
    return { inGrid: grid.contains(i), afterHead: !!head && head.nextElementSibling === i.closest('.cal-add-host'), ph: i.placeholder, belowGrid: i.getBoundingClientRect().top > grid.getBoundingClientRect().bottom };
  }, F);
  ok(where && !where.inGrid && where.afterHead && where.belowGrid, 'Calendario: el campo para añadir va en el panel del día, bajo su nombre, no entre las semanas ' + JSON.stringify(where));
  ok(where && where.ph === 'Añadir a hoy…', 'Calendario: el campo dice a qué día se añade');

  await p.tap(F); await sleep(300);
  await p.keyboard.type('Comprar pan'); await p.keyboard.press('Enter'); await sleep(800);
  const a1 = await p.evaluate((f) => { const i = document.querySelector(f); return { added: Whider.State.tasks.some((t) => t.text === 'Comprar pan' && t.date === Whider.U.today()), focus: document.activeElement === i, empty: !!i && i.value === '' }; }, F);
  ok(a1.added && a1.focus && a1.empty, 'Calendario: Intro añade la tarea al día y el campo sigue listo para otra ' + JSON.stringify(a1));

  // Otro día: el campo pasa a ese día; tocarlo otra vez lleva al campo
  await p.evaluate(() => document.activeElement.blur()); await sleep(300);
  const tom = await p.evaluate(() => Whider.U.addDays(Whider.U.today(), 1));
  const idx = await p.evaluate((d) => { const n = String(Whider.U.parse(d).getDate()); return [...document.querySelectorAll('#screen-calendar .cal-grid .cal-day')].findIndex((c) => c.querySelector('.cal-num').textContent === n); }, tom);
  if (idx >= 0 && (await p.evaluate((d) => Whider.U.parse(d).getMonth() === new Date().getMonth(), tom))) {
    await p.locator('#screen-calendar .cal-grid .cal-day').nth(idx).tap(); await sleep(600);
    ok((await p.evaluate((f) => document.querySelector(f).placeholder, F)) === 'Añadir a mañana…', 'Calendario: al elegir mañana, el campo añade a mañana');
    await p.locator('#screen-calendar .cal-grid .cal-day').nth(idx).tap(); await sleep(500);
    ok(await p.evaluate((f) => document.activeElement === document.querySelector(f), F), 'Calendario: tocar otra vez el día elegido lleva al campo para escribir');
    await p.evaluate(() => document.activeElement.blur()); await sleep(300);
    // Mañana: sin la columna de las horas (no queda un hueco a la izquierda)
    const col = await p.evaluate(() => {
      const ul = document.querySelector('#screen-calendar .timeline'), li = ul && ul.querySelector('.task'), c = li && li.querySelector('.check');
      return { noTimes: !!ul && ul.classList.contains('no-times'), times: ul ? ul.querySelectorAll('.tl-time').length : -1, checkLeft: c ? Math.round(c.getBoundingClientRect().left) : null };
    });
    ok(col.noTimes && col.times === 0 && col.checkLeft !== null && col.checkLeft < 40, 'Calendario: en el móvil no hay columna de horas (las tareas empiezan en el borde) ' + JSON.stringify(col));
    // Las que se repiten y aún no tocan: se ve el símbolo de repetir donde iría la casilla
    const rep = await p.evaluate(() => { const ic = document.querySelector('#screen-calendar .task.projected .check.rep .ic'); if (!ic) return null; const cs = getComputedStyle(ic); return { dash: cs.strokeDashoffset, stroke: cs.stroke }; });
    ok(rep && parseFloat(rep.dash) === 0 && rep.stroke !== 'none', 'Calendario: las tareas que se repiten muestran su símbolo de repetir ' + JSON.stringify(rep));
  } else {
    console.log('(mañana es otro mes: se salta la parte del día siguiente)');
  }
  // Hoy, con una tarea con hora: la hora va bajo su título y las casillas (con hora, sin hora, de cada día) en una línea
  // Casillas visibles de las listas de días: sus bordes izquierdos (deben ser uno solo)
  const lefts = () => [...new Set([...document.querySelectorAll('#screen-calendar .timeline .task .check')]
    .filter((c) => c.getBoundingClientRect().width > 0).map((c) => Math.round(c.getBoundingClientRect().left)))];
  const timeMeta = () => { const li = [...document.querySelectorAll('#screen-calendar .timeline .task')].find((x) => x.querySelector('.task-title').textContent === 'Llamar al dentista'); const m = li && li.querySelector('.task-meta'); return m ? m.textContent : null; };
  await p.evaluate(() => { Whider.State.ui.calSelected = Whider.U.today(); Whider.Router.refresh(); }); await sleep(700);
  const today = await p.evaluate(`({ noTimes: document.querySelector('#screen-calendar .timeline').classList.contains('no-times'), meta: (${timeMeta})(), lefts: (${lefts})() })`);
  ok(today.noTimes && /10:00/.test(today.meta || '') && today.lefts.length === 1, 'Calendario: la hora va bajo el título y todas las tareas del día empiezan en el mismo borde ' + JSON.stringify(today));
  // Agenda: lo mismo de un día a otro (antes, los días con hora empezaban más a la derecha que los demás)
  await p.evaluate(() => { Whider.State.ui.calView = 'agenda'; Whider.Router.refresh(); }); await sleep(800);
  const ag = await p.evaluate(`({ days: document.querySelectorAll('#screen-calendar .timeline').length, meta: (${timeMeta})(), lefts: (${lefts})() })`);
  ok(ag.days >= 2 && /10:00/.test(ag.meta || '') && ag.lefts.length === 1, 'Calendario: en la agenda, las tareas de todos los días empiezan en el mismo borde ' + JSON.stringify(ag));

  ok(!errs.length, 'Sin errores en la página ' + JSON.stringify(errs));
  await b.close();
  console.log(fails ? fails + ' FALLOS' : 'TODO OK');
  process.exit(fails ? 1 : 0);
})();
