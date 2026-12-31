// 1.1 · Organizar: el calendario con todo a la vista, las tareas agrupadas a tu manera, las funciones de cada tarea,
// el seguimiento de lo completado y los ajustes nuevos, en el ordenador y en el móvil.
//  - Calendario: las tareas de cada día van juntas en «Cada día» (con cuántas llevas), que se despliega; un día con
//    cinco tareas las enseña todas (sin «+N más»); Ajustes → Calendario: agrupadas, una a una u ocultas, y la vista
//    con la que se abre en el móvil.
//  - Tareas: agrupar por prioridad, categoría o sin agrupar; duplicar, repetir, añadir una subtarea, copiar el texto y
//    convertir una tarea en página del Cuaderno (botón derecho y «⋯» de la ficha).
//  - Completadas: cifras de hoy, la semana, la racha y el total; gráfico de 7 y 30 días y 12 semanas con el objetivo,
//    la tabla con los mismos datos, el buscador y volver a dejar pendiente una completada.
//  - Ajustes: buscador, centrados en el móvil, Seguimiento (objetivo diario) y Calendario.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x) : '')); if (!c) fails++; };

async function abrir(b, opts) {
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 60 * 86400000, firstSteps: { hidden: true } }));
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto(APP);
  await sleep(1500);
  await p.evaluate(() => { Whider.Notify.check = function () {}; });
  return { ctx, p, errs };
}

/** Tres tareas de cada día (una hecha hoy), cinco recados el mismo día, tres por prioridad y dos hechas otros días */
function sembrar(p) {
  return p.evaluate(() => {
    const S = Whider.State, U = Whider.U, td = U.today(), DIA = 86400000;
    S.tasks.slice().forEach((t) => S.removeTask(t.id));
    S.lists.push({ id: 'casa', name: 'Casa', color: 'iris', icon: 'home' });
    S.notify('lists');
    const add = (o) => S.addTask(Object.assign({ warn: false, highlight: 'none', repeat: 'none' }, o)).id;
    const r = { dia: U.addDays(td, 2) };
    r.meditar = add({ text: 'Meditar', date: td, repeat: 'daily' });
    r.leer = add({ text: 'Leer 20 minutos', date: td, repeat: 'daily' });
    r.estirar = add({ text: 'Estirar', date: td, repeat: 'daily' });
    S.setDone(r.meditar, true);
    r.recados = ['uno', 'dos', 'tres', 'cuatro', 'cinco'].map((n) => add({ text: 'Recado ' + n, date: r.dia }));
    r.alquiler = add({ text: 'Pagar el alquiler', date: null, highlight: 'danger', listId: 'casa' });
    r.reunion = add({ text: 'Preparar la reunión', date: null, highlight: 'purple' });
    r.pan = add({ text: 'Comprar pan', date: null, notes: 'Integral' });
    r.ayer = add({ text: 'Hecha ayer', date: U.addDays(td, -1) });
    S.setDone(r.ayer, true, Date.now() - DIA);
    r.antes = add({ text: 'Hecha hace tres días', date: U.addDays(td, -3) });
    S.setDone(r.antes, true, Date.now() - 3 * DIA);
    return r;
  });
}

/** El calendario en el mes de un día, con ese día elegido */
function verMes(p, ds, vista) {
  return p.evaluate(([ds, vista]) => {
    const S = Whider.State, d = Whider.U.parse(ds);
    S.ui.calView = vista || 'month';
    S.ui.calSelected = ds;
    S.ui.calMonth = { y: d.getFullYear(), m: d.getMonth() };
    if (S.activeScreen !== 'calendar') Whider.Router.go('calendar');
    else Whider.Screens.calendar.render(document.getElementById('screen-calendar'));
  }, [ds, vista]);
}

/** Lo que dice cada apartado de la página de tareas abierta */
const apartados = (p) => p.$$eval('#screen-tasks .sec-t > span', (els) => els.map((e) => e.textContent.trim()));
const menuItem = (p, text) => p.locator('.menu .menu-item', { hasText: text }).first();
/** Cierra los ajustes enteros (en el móvil, «atrás» vuelve antes a la página anterior) */
const cerrarTodo = (p) => p.evaluate(() => { for (let i = 0; i < 6 && Whider.Sheet.isOpen(); i++) Whider.Sheet.closeTop(); });

(async () => {
  const b = await chromium.launch();

  /* ================= Ordenador ================= */
  const { ctx, p, errs } = await abrir(b, { viewport: { width: 1440, height: 900 }, timezoneId: 'Europe/Madrid' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(APP).origin });
  const r = await sembrar(p);
  const td = await p.evaluate(() => Whider.U.today());
  const manana = await p.evaluate(() => Whider.U.addDays(Whider.U.today(), 1));

  /* 1. Calendario del mes: las de cada día, juntas */
  await verMes(p, td);
  await sleep(500);
  const hoyCell = () => p.locator('.mg-cell[data-date="' + td + '"]');
  const chipsDe = (ds) => p.$$eval('.mg-cell[data-date="' + ds + '"] .mg-chip:not(.rt) span', (els) => els.map((e) => e.textContent));
  ok(await hoyCell().locator('.mg-chip.rt').count() === 1, 'hoy, una fila «Cada día» en lugar de cada tarea de cada día');
  ok((await hoyCell().locator('.mg-chip.rt .rt-n').textContent()) === '1/3', 'con cuántas llevas hechas: 1/3', await hoyCell().locator('.mg-chip.rt .rt-n').textContent());
  // Su nombre para el lector de pantalla: el texto sin lo marcado aria-hidden (la cifra corta)
  const nombre = await hoyCell().locator('.mg-chip.rt').evaluate((el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove()); return c.textContent.trim(); });
  ok(nombre === 'Cada día: 1 de 3 hechas' && !(await hoyCell().locator('.mg-chip.rt').getAttribute('aria-label')), 'el lector de pantalla oye «Cada día: 1 de 3 hechas»', nombre);
  ok(!(await chipsDe(td)).includes('Leer 20 minutos'), 'plegada: no se ve cada una', await chipsDe(td));
  await hoyCell().locator('.mg-chip.rt').click();
  await sleep(350);
  const desplegadas = await chipsDe(td);
  ok(desplegadas.includes('Leer 20 minutos') && desplegadas.includes('Estirar'), 'un clic la despliega ahí mismo', desplegadas);
  ok((await hoyCell().locator('.mg-chip.rt').getAttribute('aria-expanded')) === 'true', 'y dice que está desplegada');
  // Al lado, el día elegido: «Cada día · 1 de 3 hechas» con sus tareas
  ok(/1 de 3 hechas/.test(await p.locator('.cal-side .rt-head').innerText()), 'el panel del día: «Cada día», 1 de 3 hechas');
  ok(await p.locator('.cal-side .rt-item').count() >= 2, 'y sus tareas debajo', await p.locator('.cal-side .rt-item').count());

  await verMes(p, manana);
  await sleep(400);
  ok((await p.locator('.mg-cell[data-date="' + manana + '"] .mg-chip.rt .rt-n').textContent()) === '3', 'mañana: «Cada día» con las 3 (nada hecho aún)');

  await verMes(p, r.dia);
  await sleep(400);
  const cinco = await chipsDe(r.dia);
  ok(r.recados.length === 5 && ['uno', 'dos', 'tres', 'cuatro', 'cinco'].every((n) => cinco.includes('Recado ' + n)), 'un día con cinco tareas las enseña todas', cinco);
  ok(await p.locator('.mg-cell[data-date="' + r.dia + '"] .mg-more').count() === 0, 'sin «+N más»');

  await p.evaluate(() => Whider.State.setSetting('calRoutines', 'all'));
  await verMes(p, td);
  await sleep(400);
  ok(await hoyCell().locator('.mg-chip.rt').count() === 0 && (await chipsDe(td)).includes('Leer 20 minutos'), '«Una a una»: cada tarea de cada día, en su día', await chipsDe(td));
  await p.evaluate(() => Whider.State.setSetting('calRoutines', 'hide'));
  await verMes(p, td);
  await sleep(400);
  ok(await hoyCell().locator('.mg-chip.rt').count() === 0 && !(await chipsDe(td)).includes('Leer 20 minutos'), '«Ocultas»: no salen en el calendario', await chipsDe(td));
  const avisoOcultas = p.locator('.cal-side .rt-hidden button');
  ok(/de cada día ocultas · Mostrar/.test(await avisoOcultas.textContent()), 'el día dice cuántas hay ocultas, con «Mostrar»');
  await avisoOcultas.click();
  await sleep(400);
  ok(await p.evaluate(() => Whider.State.settings.calRoutines) === 'group' && await hoyCell().locator('.mg-chip.rt').count() === 1, '«Mostrar» las vuelve a agrupar');

  /* 2. Tareas: agrupar */
  await p.evaluate(() => { Whider.Router.go('tasks'); Whider.Screens.tasks.open({ type: 'smart', id: 'all' }); });
  await sleep(500);
  const agrupar = async (como) => {
    await p.locator('#screen-tasks .group-by').click();
    await sleep(200);
    await menuItem(p, como).click();
    await sleep(400);
  };
  await agrupar('Prioridad');
  let secs = await apartados(p);
  ok(secs.indexOf('Urgentes') === 0 && secs.includes('Importantes') && secs.includes('Sin prioridad'), 'agrupadas por prioridad, lo urgente primero', secs);
  ok(/Agrupar: prioridad/.test(await p.locator('#screen-tasks .group-by').innerText()), 'el botón dice cómo se agrupa');
  await agrupar('Categoría');
  secs = await apartados(p);
  ok(secs.includes('Casa') && secs.includes('Sin categoría'), 'por categoría', secs);
  await agrupar('Sin agrupar');
  secs = await apartados(p);
  ok(!secs.includes('Casa') && !secs.includes('Urgentes'), 'sin agrupar', secs);
  ok(await p.evaluate(() => Whider.State.settings.taskGroup) === 'none', 'y se queda guardado en tus ajustes');
  await agrupar('Fecha');

  /* 3. Funciones de cada tarea (botón derecho) */
  const fila = (id) => p.locator('#screen-tasks li.task[data-id="' + id + '"]');
  const derecho = async (id, item) => {
    await fila(id).click({ button: 'right' });
    await sleep(250);
    const texts = await p.$$eval('.menu .menu-item', (els) => els.map((e) => e.textContent));
    if (item) await menuItem(p, item).click();
    await sleep(300);
    return texts;
  };
  const opciones = await derecho(r.pan);
  ok(['Duplicar', 'Repetir…', 'Añadir subtarea…', 'Crear página en el Cuaderno', 'Copiar el texto'].every((x) => opciones.some((o) => o.indexOf(x) === 0)), 'botón derecho: duplicar, repetir, subtarea, página y copiar', opciones);
  await p.keyboard.press('Escape');
  await sleep(200);

  await derecho(r.pan, 'Añadir subtarea…');
  await p.locator('.sheet input.cell-input').fill('Que sea integral');
  await p.keyboard.press('Enter');
  await sleep(400);
  ok(await p.evaluate((id) => Whider.State.find(id).subtasks.map((s) => s.text).join(), r.pan) === 'Que sea integral', 'añadir una subtarea sin abrir la tarea');

  await derecho(r.pan, 'Repetir…');
  await sleep(200);
  await menuItem(p, 'Cada semana').click();
  await sleep(400);
  const rep = await p.evaluate((id) => { const t = Whider.State.find(id); return { repeat: t.repeat, date: t.date }; }, r.pan);
  ok(rep.repeat === 'weekly' && rep.date === td, 'repetir cada semana (sin fecha: desde hoy)', rep);

  await derecho(r.pan, 'Duplicar');
  const copias = await p.evaluate(() => Whider.State.tasks.filter((t) => t.text === 'Comprar pan').map((t) => ({ subs: t.subtasks.map((s) => s.text + (s.done ? '✓' : '')).join(), repeat: t.repeat, notes: t.notes })));
  ok(copias.length === 2 && copias.every((c) => c.subs === 'Que sea integral' && c.repeat === 'weekly' && c.notes === 'Integral'), 'duplicar: otra igual, con sus notas, subtareas y repetición', copias);
  await p.evaluate(() => { const S = Whider.State; const c = S.tasks.filter((t) => t.text === 'Comprar pan'); S.removeTask(c[c.length - 1].id); });
  await sleep(300);

  await derecho(r.pan, 'Copiar el texto');
  const copiado = await p.evaluate(() => navigator.clipboard.readText());
  ok(/^Comprar pan\n/.test(copiado) && /Integral/.test(copiado) && /\[ \] Que sea integral/.test(copiado), 'copiar el texto: título, cuándo, notas y subtareas', copiado);

  /* La ficha: «⋯» con lo que se puede hacer con ella */
  await p.evaluate((id) => Whider.Editor.open(id), r.reunion);
  await sleep(500);
  await p.locator('.sheet.editor button[aria-label="Más opciones de la tarea"]').click();
  await sleep(250);
  const enFicha = await p.$$eval('.menu .menu-item', (els) => els.map((e) => e.textContent));
  ok(['Duplicar', 'Crear página en el Cuaderno', 'Copiar el texto'].every((x) => enFicha.some((o) => o.indexOf(x) === 0)), 'la ficha tiene «⋯»: duplicar, página del Cuaderno y copiar', enFicha);
  await menuItem(p, 'Crear página en el Cuaderno').click();
  await sleep(900);
  const pagina = await p.evaluate(async (id) => {
    const m = Whider.Pages.all().find((x) => x.title === 'Preparar la reunión');
    if (!m) return null;
    const c = await Promise.resolve(Whider.Pages.content(m.id));
    const bl = (c && c.blocks) || [];
    return { screen: Whider.State.activeScreen, first: bl[0] && bl[0].t, ref: bl[0] && bl[0].ref === id, editor: !!document.querySelector('.sheet.editor') };
  }, r.reunion);
  ok(pagina && pagina.screen === 'notes' && pagina.first === 'task' && pagina.ref && !pagina.editor, 'crear página del Cuaderno: con la tarea enlazada arriba, y se abre', pagina);

  /* 4. Completadas: el seguimiento */
  await p.evaluate(() => { Whider.Router.go('tasks'); Whider.Screens.tasks.open({ type: 'smart', id: 'done' }); });
  await sleep(600);
  const cifras = await p.$$eval('#screen-tasks .dt-tile', (els) => els.map((e) => ({ l: e.querySelector('.dt-label').textContent, v: e.querySelector('.dt-value').textContent })));
  const cifra = (l) => (cifras.find((c) => c.l === l) || {}).v;
  ok(cifras.length === 4 && cifra('Hoy') === '1' && cifra('Racha') === '2 días' && cifra('En total') === '3', 'cifras: hoy 1, racha de 2 días, 3 en total', cifras);
  ok(await p.locator('#screen-tasks .dc-col').count() === 7, 'gráfico de los últimos 7 días');
  ok(/Objetivo · 5/.test(await p.locator('#screen-tasks .dc-goal').textContent()), 'con la línea del objetivo diario');
  ok(await p.locator('#screen-tasks .dc-table tbody tr').count() === 7, 'y los mismos datos en una tabla');
  await p.locator('#screen-tasks .dt-filters button', { hasText: '30 días' }).click();
  await sleep(400);
  ok(await p.locator('#screen-tasks .dc-col').count() === 30, '30 días');
  await p.locator('#screen-tasks .dt-filters button', { hasText: '12 semanas' }).click();
  await sleep(400);
  ok(await p.locator('#screen-tasks .dc-col').count() === 12 && await p.locator('#screen-tasks .dc-goal').count() === 0, '12 semanas (sin la línea del objetivo diario)');
  await p.locator('#screen-tasks .dt-filters button', { hasText: '7 días' }).click();
  await sleep(400);
  const lista = () => p.$$eval('#screen-tasks .dt-list .task-title', (els) => els.map((e) => e.textContent));
  const todas = await lista();
  ok(['Meditar', 'Hecha ayer', 'Hecha hace tres días'].every((x) => todas.includes(x)), 'la lista, día a día', todas);
  ok(/Hoy/.test(await p.locator('#screen-tasks .dt-list .sec-t').first().innerText()), 'empezando por hoy');
  await p.locator('#screen-tasks .dt-search input').fill('tres días');
  await sleep(400);
  ok(JSON.stringify(await lista()) === JSON.stringify(['Hecha hace tres días']), 'el buscador', await lista());
  await p.locator('#screen-tasks .dt-search input').fill('');
  await sleep(400);
  await p.locator('#screen-tasks .dt-list li.task[data-id="' + r.ayer + '"] .check').click();
  await sleep(700);
  ok(await p.evaluate((id) => !Whider.State.find(id).done, r.ayer) && !(await lista()).includes('Hecha ayer'), 'tocar la casilla la deja pendiente otra vez', await lista());

  /* 5. Ajustes en el ordenador: buscador y Seguimiento */
  await p.evaluate(() => Whider.Settings.open());
  await sleep(600);
  const mide = () => p.evaluate(() => {
    const r = (e) => { const g = e.getBoundingClientRect(); return { x: Math.round(g.left), y: Math.round(g.top), der: Math.round(g.right), aba: Math.round(g.bottom) }; };
    const cuerpo = document.querySelector('.st-body');
    return { hoja: r(document.querySelector('.sheet.settings-desk')), ventana: [innerWidth, innerHeight], pagina: r(document.querySelector('.st-page')), titulo: r(document.querySelector('.st-title')), cerrar: r(document.querySelector('.st-head .circle-btn')),
      columnas: new Set([...document.querySelectorAll('.st-cols > .sec')].map((e) => r(e).x)).size, fuera: cuerpo.scrollWidth - cuerpo.clientWidth };
  });
  const aj = await mide();
  ok(aj.hoja.x === 0 && aj.hoja.y === 0 && aj.hoja.der === aj.ventana[0] && aj.hoja.aba === aj.ventana[1], 'los ajustes ocupan la ventana entera', aj);
  ok(aj.columnas === 2 && !aj.fuera && Math.abs(aj.titulo.x - aj.pagina.x) <= 1 && Math.abs(aj.cerrar.der - aj.pagina.der) <= 1, '«Todos los ajustes» en dos columnas, con el título y la ✕ alineados con ellas', aj);
  // En la app de Windows, los botones de la ventana están encima, a la derecha: la ✕ no queda debajo, ni en la ventana más estrecha
  await p.evaluate(() => document.documentElement.classList.add('desktop-app', 'os-win32'));
  await p.setViewportSize({ width: 1000, height: 700 });
  await sleep(500);
  const estrecha = await mide();
  ok(estrecha.cerrar.der <= 1000 - 140 && estrecha.columnas === 1 && !estrecha.fuera, 'app de Windows: la ✕ no queda debajo de los botones de la ventana', estrecha);
  await p.evaluate(() => document.documentElement.classList.remove('desktop-app', 'os-win32'));
  await p.setViewportSize({ width: 1440, height: 900 });
  await sleep(500);
  const apartadosAj = await p.$$eval('.st-nav .st-item-t', (els) => els.map((e) => e.textContent));
  ok(['Tareas', 'Calendario', 'Cuaderno', 'Seguimiento', 'Inicio'].every((x) => apartadosAj.includes(x)), 'con Tareas, Calendario, Cuaderno, Seguimiento e Inicio', apartadosAj);
  await p.locator('.st-nav .st-search-input').fill('objetivo');
  await sleep(300);
  ok((await p.$$eval('.st-nav .st-item-t', (els) => els.map((e) => e.textContent))).includes('Seguimiento'), 'buscar «objetivo» encuentra Seguimiento');
  await p.keyboard.press('Enter');
  await sleep(400);
  ok((await p.locator('.st-pane .st-title').textContent()) === 'Seguimiento', 'Intro abre el primero');
  await p.locator('.st-pane button[aria-label="Más"]').click();
  await sleep(300);
  ok(await p.evaluate(() => Whider.State.settings.dailyGoal) === 6, 'el objetivo diario sube a 6');
  await cerrarTodo(p);
  await sleep(400);
  ok(/Objetivo · 6/.test(await p.locator('#screen-tasks .dc-goal').textContent()), 'y el gráfico lo usa');
  ok(errs.length === 0, 'ordenador: sin errores', errs);
  await ctx.close();

  /* ================= Móvil ================= */
  const m = await abrir(b, { ...devices['Pixel 7'], timezoneId: 'Europe/Madrid' });
  const q = m.p;
  const rm = await sembrar(q);
  void rm;
  const tdm = await q.evaluate(() => Whider.U.today());

  /* 6. Ajustes en el móvil: centrados, con el buscador; Calendario */
  await q.evaluate(() => Whider.Settings.open());
  await sleep(900);
  const vw = await q.evaluate(() => window.innerWidth);
  const heroBox = await q.locator('.settings-m .st-hero').boundingBox();
  ok(heroBox && Math.abs(heroBox.x + heroBox.width / 2 - vw / 2) <= 2, 'móvil: tu perfil arriba y en el centro', heroBox);
  await q.locator('.settings-m .st-search-input').fill('calendario');
  await sleep(300);
  const res = await q.$$eval('.settings-m .st-results .cell', (els) => els.map((e) => e.innerText));
  ok(res.some((x) => /^Calendario/.test(x)), 'buscar «calendario»', res);
  await q.locator('.settings-m .st-results .cell', { hasText: 'Vista, tareas de cada día' }).first().click();
  await sleep(700);
  await q.locator('.sheet .segmented button', { hasText: 'Agenda' }).click();
  await sleep(200);
  await q.locator('.sheet .segmented button', { hasText: 'Ocultas' }).click();
  await sleep(300);
  const cfg = await q.evaluate(() => ({ v: Whider.State.settings.calViewMobile, r: Whider.State.settings.calRoutines }));
  ok(cfg.v === 'agenda' && cfg.r === 'hide', 'Ajustes → Calendario: se abre en Agenda; las de cada día, ocultas', cfg);
  await cerrarTodo(q);
  await sleep(500);

  /* 7. Calendario en el móvil */
  await q.evaluate(() => { Whider.State.ui.calView = null; Whider.Router.go('calendar'); });
  await sleep(600);
  ok(await q.evaluate(() => Whider.State.ui.calView) === 'agenda', 'el calendario se abre en la vista elegida (Agenda)');
  await verMes(q, tdm);
  await sleep(500);
  const ocultas = q.locator('#screen-calendar .rt-hidden button');
  ok(await ocultas.count() === 1, 'ocultas: el día dice cuántas hay y «Mostrar»');
  await ocultas.click();
  await sleep(500);
  ok(await q.locator('#screen-calendar .rt-head').count() === 1 && await q.locator('#screen-calendar .rt-item').count() >= 2, 'agrupadas bajo «Cada día», desplegadas en el día elegido');
  await q.locator('#screen-calendar .rt-toggle').click();
  await sleep(400);
  ok(await q.locator('#screen-calendar .rt-item').count() === 0 && (await q.locator('#screen-calendar .rt-toggle').getAttribute('aria-expanded')) === 'false', 'y se pliegan con un toque');
  await verMes(q, tdm, 'agenda');
  await sleep(500);
  ok(await q.locator('#screen-calendar .rt-head').count() >= 2 && await q.locator('#screen-calendar .rt-item').count() === 0, 'agenda: «Cada día» plegado en cada día');

  /* 8. Tareas en el móvil: «⋯» → Agrupar por */
  await q.evaluate(() => { Whider.Router.go('tasks'); Whider.Screens.tasks.open({ type: 'smart', id: 'all' }); });
  await sleep(600);
  await q.locator('#screen-tasks button[aria-label="Más opciones"]').first().click();
  await sleep(300);
  await menuItem(q, 'Agrupar por').click();
  await sleep(300);
  await menuItem(q, 'Prioridad').click();
  await sleep(500);
  const secsM = await apartados(q);
  ok(secsM.indexOf('Urgentes') === 0 && secsM.includes('Importantes'), 'móvil: agrupar por prioridad desde «⋯»', secsM);
  ok(m.errs.length === 0, 'móvil: sin errores', m.errs);

  await b.close();
  console.log(fails ? '\n' + fails + ' FALLOS' : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
