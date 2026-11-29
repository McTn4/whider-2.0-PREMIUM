// Capturas del README (docs/capturas/*.jpg) con el diseño actual y los mismos datos de ejemplo que la portada
// (sin nombres de personas). Necesita la app servida (python3 serve.py 8642, o WHIDER_URL).
//
//   node tools/capturas/readme.js   → sustituye las imágenes de docs/capturas que enlaza el README
const { chromium } = require('playwright');
const path = require('path');
const { APP } = require('../../tests/e2e/_util');
const { seed } = require('./portada');

const DIR = path.join(__dirname, '..', '..', 'docs', 'capturas');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** El proyecto con su tablero de tareas y una base de datos en tabla, con fechas, estados y etiquetas */
async function seedCuaderno(p) {
  return p.evaluate(() => {
    const P = Whider.Pages,
      U = Whider.U,
      td = U.today(),
      idx = P.index().items;
    const find = (t) => Object.keys(idx).find((k) => idx[k].title === t);
    const proj = find('Lanzamiento de la web');
    const db = Object.keys(idx).find((k) => idx[k].parent === proj && idx[k].kind === 'db');
    if (!proj || !db) return null;
    // Etiquetas para la tabla
    P.setDb(db, (d) => {
      const tags = d.props.find((x) => x.id === 'p_tags');
      if (tags && !tags.opts.length)
        tags.opts = [
          { id: 'o_dis', name: 'Diseño', tone: 1 },
          { id: 'o_con', name: 'Contenido', tone: 2 },
          { id: 'o_tec', name: 'Técnico', tone: 3 }
        ];
    });
    [
      ['Diseñar la portada', 'o_doing', 1, ['o_dis']],
      ['Pruebas en el móvil', 'o_doing', 3, ['o_tec']],
      ['Textos de la tienda', 'o_todo', 2, ['o_con']],
      ['Fotos de producto', 'o_todo', 4, ['o_con', 'o_dis']],
      ['Elegir el hosting', 'o_done', 0, ['o_tec']]
    ].forEach((r) => P.addRow(db, { p_estado: r[1], p_fecha: U.addDays(td, r[2]), p_tags: r[3] }, r[0]));
    // Objetivo e hitos del proyecto, ya rellenos
    const c = P.content(proj).blocks.map((b) => Object.assign({}, b));
    const goal = c.find((b) => b.t === 'callout');
    if (goal) goal.x = '<b>Objetivo:</b> abrir la tienda en línea antes de fin de mes.';
    const todos = c.filter((b) => b.t === 'todo');
    if (todos[0]) Object.assign(todos[0], { x: 'Diseño aprobado', c: true });
    if (todos[1]) todos[1].x = 'Tienda abierta al público';
    P.setBlocks(proj, c);
    // La base de datos, a todo el ancho: se ven todas sus columnas
    P.update(db, { opts: Object.assign({}, P.get(db).opts || {}, { full: true }) });
    // Más tareas repartidas por la semana, para que el calendario se vea vivo
    const S = Whider.State,
      L = (n) => (S.lists.find((l) => l.name === n) || {}).id || null;
    [
      ['Entregar el borrador del informe', -3, '11:00', 'purple', 'Trabajo'],
      ['Clase de yoga', -2, '19:00', 'none', 'Salud'],
      ['Revisión con el cliente', -1, '16:00', 'danger', 'Trabajo'],
      ['Pagar la factura de la luz', 1, null, 'star', 'Casa'],
      ['Cena de cumpleaños', 2, '21:00', 'none', 'Personal'],
      ['Preparar la mudanza', 5, '10:00', 'purple', 'Casa']
    ].forEach((x) => {
      const t = S.addTask({ text: x[0], date: U.addDays(td, x[1]), time: x[2], highlight: x[3], listId: L(x[4]) });
      // Lo de días pasados, ya hecho
      if (x[1] < 0) S.setDone(t.id, true);
    });
    return { proj, db };
  });
}

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  // Un miércoles a media mañana: la semana del calendario tiene tareas antes y después de hoy
  const hoy = new Date();
  hoy.setDate(hoy.getDate() + ((3 - hoy.getDay() + 7) % 7));
  await ctx.clock.install({ time: new Date(hoy.toISOString().slice(0, 10) + 'T09:40:00') });
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.backup.v1', JSON.stringify({ manual: Date.now() }));
    if (!localStorage.getItem('whider.meta.v1'))
      localStorage.setItem(
        'whider.meta.v1',
        JSON.stringify({ onboarded: true, createdAt: Date.now() - 20 * 86400000, firstSteps: { hidden: true } })
      );
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP);
  await sleep(1800);
  await p.evaluate(() => {
    Whider.Notify.check = function () {};
    Whider.Notify.permission = function () {
      return 'granted';
    };
  });
  await seed(p);
  const ids = await seedCuaderno(p);
  if (!ids) throw new Error('No se encontró el proyecto de ejemplo');
  await sleep(400);
  const shot = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    await sleep(800);
    await p.evaluate(() => {
      const t = document.getElementById('toastRoot');
      if (t) t.innerHTML = '';
    });
    await p.screenshot({ path: path.join(DIR, name + '.jpg'), type: 'jpeg', quality: 82 });
    console.log('docs/capturas/' + name + '.jpg');
  };
  const closeAll = () =>
    p.evaluate(() => {
      for (let i = 0; i < 6 && Whider.Sheet.closeTop(); i++);
    });

  // Cuaderno: el proyecto con su tablero (bajando un poco, para que el tablero se vea entero)
  await p.evaluate((x) => {
    Whider.Router.go('notes');
    Whider.Notes.openPage(x);
  }, ids.proj);
  await sleep(1400);
  await p.evaluate(() => {
    if (document.activeElement) document.activeElement.blur();
    document.querySelector('.pg-pane').scrollTop = 250;
  });
  await shot('pc-70-cuaderno');
  // La base de datos abierta como página, en tabla
  await p.evaluate((x) => Whider.Notes.openPage(x), ids.db);
  await sleep(1300);
  await shot('pc-70-basedatos');
  // Calendario: mes y semana
  await p.evaluate(() => {
    Whider.Notes.openPage(null);
    Whider.State.ui.calView = 'month';
    Whider.Router.go('calendar');
  });
  await sleep(900);
  await shot('pc-02-calendario-mes');
  await p.evaluate(() => {
    Whider.State.ui.calView = 'week';
    Whider.Router.refresh();
  });
  await sleep(900);
  await shot('pc-03-calendario-semana');
  // Editar una tarea (panel lateral) desde Inicio
  await p.evaluate(() => {
    Whider.State.ui.calView = 'month';
    Whider.Router.go('home');
  });
  await sleep(700);
  await p.evaluate(() => {
    const t = Whider.State.tasks.find((x) => x.text === 'Revisar el presupuesto del viaje');
    Whider.Editor.open(t.id);
  });
  await sleep(900);
  await shot('pc-04-editor');
  await closeAll();
  // Buscar: tareas, páginas y acciones
  await p.evaluate(() => Whider.Palette.open(''));
  await sleep(400);
  await p.keyboard.type('pre', { delay: 60 });
  await sleep(700);
  await shot('pc-05-buscar');
  if (errs.length) console.log('errores en la página:', JSON.stringify(errs));
  await b.close();
  process.exit(errs.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
