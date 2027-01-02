// Lo que se está escribiendo no se pierde. WHIDER vuelve a pintar la pantalla cuando algo cambia (una tarea marcada, lo que
// llega de otro dispositivo o del equipo): en cada campo se escribe una frase entera mientras se repinta sin parar y tiene
// que quedar igual, con el cursor en su sitio. Y los clics, como los de una persona (con el botón pulsado un instante): el
// que saca de un campo hace lo suyo a la primera y lo escrito se guarda, y el de un botón llega aunque el cambio llegue con él
// pulsado. Con el dedo, lo mismo: mientras está puesto no se redibuja nada. Una ventana con algo escrito pregunta al cerrarla.
const { chromium, devices } = require('playwright');
const { APP, CAMPO, CAMPO_LISTA, escribeHora } = require('./_util');
const { PANTALLA } = require('./_personas');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 400) : '')); if (!c) fails++; };

const PC = { viewport: { width: 1360, height: 860 } }, MOVIL = { ...devices['Pixel 7'] };
const FRASE = 'Llevar el informe de gastos al despacho y pedir la copia';
const CLIC = { delay: 80 };

async function abrir(b, opts) {
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now(), firstSteps: { hidden: true } }));
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => window.Whider && Whider.Pages && document.querySelector('.screen.active'));
  await p.evaluate(() => {
    const S = Whider.State, P = Whider.Pages, td = Whider.U.today();
    ['Regar las plantas', 'Pagar la luz', 'Pedir cita'].forEach((t) => S.addTask({ text: t, date: td }));
    const v = P.create({ title: 'Vecina', blocks: [P.block('p', 'Una')] });
    window.vecina = v.id;
    window.ir = (s) => Whider.Router.go(s);
    // Como si llegaran cambios de otro dispositivo: en las tareas y en otra página del Cuaderno
    window.llegan = (cada) => {
      let n = 0;
      window.reloj = setInterval(() => {
        const x = P.content(v.id).blocks[0], at = Date.now();
        P.applyContent(v.id, { blocks: [Object.assign({}, x, { x: 'Cambio ' + ++n, at })] }, at);
        S.notify('sync');
      }, cada);
    };
  });
  await sleep(400);
  return { ctx, p };
}

/** Escribe la frase en el campo que abre «entra» mientras no paran de llegar cambios: tiene que quedar igual */
function escritor(p, donde) {
  return async (campo, entra) => {
    try {
      await entra();
      await sleep(260);
      await p.evaluate(() => window.llegan(70));
      await p.keyboard.type(FRASE, { delay: 28 });
      const r = await p.evaluate(() => {
        clearInterval(window.reloj);
        const a = document.activeElement, texto = a.value !== undefined ? a.value : a.textContent;
        return { texto, cursor: a.value !== undefined ? a.selectionStart : null, en: a.tagName + '.' + a.className };
      });
      ok(r.texto === FRASE && (r.cursor === null || r.cursor === FRASE.length), donde + ' · ' + campo + ': la frase queda entera', r);
    } catch (e) { ok(false, donde + ' · ' + campo + ' (excepción)', e.message); await p.evaluate(() => clearInterval(window.reloj)); }
    // Fuera del campo y, si era una hoja, cerrada (con lo escrito, pregunta antes de descartarlo)
    await p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    if (await p.locator('.sheet-layer.open').count()) {
      await p.evaluate(() => { Whider.Sheet.closeTop(); });
      await sleep(350);
      const descartar = p.locator('.alert-layer.open button.danger-fill');
      if (await descartar.count()) await descartar.click();
      await p.waitForFunction(() => !document.querySelector('.sheet-layer'));
    }
    await sleep(240);
  };
}

/** Los campos que hay en el ordenador y en el móvil */
async function comunes(p, escribe, movil) {
  const ver = async (f, a) => { await p.evaluate(f, a); await sleep(movil ? 420 : 300); };
  await ver(() => window.ir('home'));
  await escribe('Inicio, «Añadir una tarea…»', () => p.locator('#screen-home ' + CAMPO).click());
  await ver(() => { Whider.State.ui.taskView = null; window.ir('tasks'); });
  await escribe('Tareas, buscar', () => p.locator('#screen-tasks input[type=search]').first().click());
  await ver(() => { Whider.State.ui.query = ''; Whider.State.setDone(Whider.State.tasks[2].id, true); Whider.State.ui.taskView = { type: 'smart', id: 'done' }; Whider.Router.refresh(); });
  await escribe('Completadas, buscar', () => p.locator('input[aria-label="Buscar en las completadas"]').click());
  await ver(() => {
    const P = Whider.Pages, m = P.create({ title: '', blocks: [P.block('p', ''), P.block('task', ''), P.block('bookmark', '')] });
    window.ir('notes');
    Whider.Notes.openPage(m.id);
  });
  await sleep(500);
  await escribe('Cuaderno, título', () => p.locator('.pg-pane .pg-title').click());
  await escribe('Cuaderno, texto', () => p.locator('.pg-pane .bk-text').first().click());
  await escribe('Cuaderno, bloque de tarea', () => p.locator('.pg-pane .bk-task-input').nth(0).click());
  await escribe('Cuaderno, enlace', () => p.locator('.pg-pane .bk-task-input').nth(1).click());
  await ver(() => { const m = Whider.Pages.newDb('Inventario'); window.db = m.id || m; Whider.Notes.openPage(window.db); });
  await escribe('Base de datos, buscar', () => p.locator('.dbv-search').first().click());
  await ver(() => window.ir('home'));
  await escribe('«Nueva tarea»', async () => { await p.evaluate(() => { Whider.QuickAdd.open({}); }); await sleep(420); });
  await escribe('Editor, título', async () => { await p.evaluate(() => { Whider.Editor.open(Whider.State.tasks[0].id); }); await sleep(420); await p.locator('.sheet-layer.open textarea, .sheet-layer.open input[type=text]').first().fill(''); });
  await escribe('Editor, subtarea', async () => { await p.evaluate(() => { Whider.Editor.open(Whider.State.tasks[0].id); }); await sleep(420); await p.locator('.sub-add input').click(); });
}

(async () => {
  const b = await chromium.launch();

  /* ---------- Escribir mientras la pantalla se repinta ---------- */
  const ordenador = async () => {
    const { ctx, p } = await abrir(b, PC), escribe = escritor(p, 'ordenador');
    const vista = async (v) => { await p.evaluate((x) => { Whider.State.ui.calView = x; Whider.State.ui.calSelected = Whider.U.today(); window.ir('home'); window.ir('calendar'); }, v); await sleep(360); };
    const hueco = (y) => async () => { const c = await p.locator('#screen-calendar .wg-col[data-date="' + (await p.evaluate(() => Whider.U.today())) + '"]').boundingBox(); await p.mouse.click(c.x + c.width / 2, y); };
    await vista('month');
    await escribe('Calendario, mes', () => p.locator('#screen-calendar .mg-cell.today .mg-add').click());
    await vista('week');
    await escribe('Calendario, semana', hueco(520));
    await vista('day');
    await escribe('Calendario, día', hueco(660));
    await p.evaluate(() => { Whider.State.ui.taskView = { type: 'smart', id: 'all' }; window.ir('tasks'); });
    await sleep(300);
    await escribe('Tareas, «Añadir una tarea…»', () => p.locator('#screen-tasks ' + CAMPO_LISTA).click());
    await p.evaluate(() => { window.ir('notes'); });
    await sleep(700);
    await escribe('Cuaderno, buscar', () => p.locator('#screen-notes .pt-search').click());
    await comunes(p, escribe, false);
    ok(!p.errs.length, 'ordenador: sin errores', p.errs);
    await ctx.close();
  };
  const movil = async () => {
    const { ctx, p } = await abrir(b, MOVIL), escribe = escritor(p, 'móvil');
    await p.evaluate(() => { Whider.State.ui.calView = 'month'; Whider.State.ui.calSelected = Whider.U.today(); window.ir('calendar'); });
    await sleep(400);
    await escribe('Calendario, «Añadir a hoy…»', () => p.locator('#screen-calendar .cal-new input').first().click());
    await p.evaluate(() => { window.ir('home'); Whider.State.ui.calView = 'week'; window.ir('calendar'); });
    await sleep(400);
    await escribe('Calendario, el día por horas', async () => { const h = p.locator('#screen-calendar .hours'); await h.scrollIntoViewIfNeeded(); await h.click({ position: { x: 200, y: 260 } }); });
    await comunes(p, escribe, true);
    ok(!p.errs.length, 'móvil: sin errores', p.errs);
    await ctx.close();
  };

  /* ---------- Salir de un campo con un clic ---------- */
  const hay = (p, t) => p.evaluate((x) => Whider.State.tasks.filter((y) => y.text === x).map((y) => ({ date: y.date, time: y.time })), t);
  const tareas = async () => {
    const { ctx, p } = await abrir(b, PC), campo = p.locator('#screen-home ' + CAMPO);
    // Inicio: marcar otra tarea o irse no borra lo escrito
    await campo.click();
    await p.keyboard.type('Comprar tinta');
    await p.locator('#screen-home .task', { hasText: 'Pagar la luz' }).locator('.check').first().click(CLIC);
    await sleep(500);
    ok(await p.evaluate(() => Whider.State.tasks.find((t) => t.text === 'Pagar la luz').done) && (await campo.inputValue()) === 'Comprar tinta', 'Inicio: al marcar otra tarea, lo escrito sigue en el campo', await campo.inputValue());
    await p.evaluate(() => window.ir('tasks'));
    await sleep(300);
    await p.evaluate(() => window.ir('home'));
    await sleep(300);
    ok((await campo.inputValue()) === 'Comprar tinta', 'y al volver de otra sección', await campo.inputValue());
    await campo.press('Enter');
    await sleep(300);
    ok((await hay(p, 'Comprar tinta')).length === 1 && !(await campo.inputValue()), 'con Intro se añade una vez y el campo queda vacío', await hay(p, 'Comprar tinta'));

    // Editor: la subtarea escrita sin Intro
    await p.evaluate(() => { Whider.Editor.open(Whider.State.tasks[0].id); });
    await sleep(450);
    await p.locator('.sub-add input').click();
    await p.keyboard.type('Primer paso');
    await p.locator('.sheet-layer.open button', { hasText: /^Guardar/ }).first().click(CLIC);
    await sleep(400);
    ok(await p.evaluate(() => Whider.State.tasks[0].subtasks.map((s) => s.text).join() === 'Primer paso'), 'Editor: una subtarea escrita sin Intro se guarda con la tarea', await p.evaluate(() => Whider.State.tasks[0].subtasks));

    ok(!p.errs.length, 'tareas: sin errores', p.errs);
    await ctx.close();
  };
  const calendario = async () => {
    const { ctx, p } = await abrir(b, PC);
    const vista = async (v) => { await p.evaluate((x) => { window.ir('home'); Object.assign(Whider.State.ui, { calView: x, calSelected: '2027-03-10', calMonth: null }); window.ir('calendar'); }, v); await sleep(380); };
    const mas = (ds) => p.locator('#screen-calendar .mg-cell[data-date="' + ds + '"] .mg-add'), titulo = () => p.locator('#screen-calendar .ct-title').innerText();
    await vista('month');
    await mas('2027-03-10').click(CLIC);
    await sleep(200);
    await p.keyboard.type('Primera');
    await p.locator('#screen-calendar .nav-icon[aria-label^="Mes siguiente"]').click(CLIC);
    await sleep(500);
    ok((await hay(p, 'Primera'))[0]?.date === '2027-03-10' && /abril/i.test(await titulo()), 'Calendario: al pasar de mes, lo escrito se guarda en su día', [await hay(p, 'Primera'), await titulo()]);
    await vista('month');
    await mas('2027-03-10').click(CLIC);
    await sleep(200);
    await p.keyboard.type('Segunda');
    await mas('2027-03-18').click(CLIC);
    await sleep(400);
    ok((await hay(p, 'Segunda'))[0]?.date === '2027-03-10', 'al abrir otro día, también', await hay(p, 'Segunda'));
    await p.keyboard.type('Tercera');
    await p.keyboard.press('Enter');
    await sleep(300);
    await p.keyboard.type('Cuarta');
    await p.keyboard.press('Enter');
    await sleep(400);
    ok((await hay(p, 'Tercera'))[0]?.date === '2027-03-18' && (await hay(p, 'Cuarta'))[0]?.date === '2027-03-18', 'y el otro día se abre a la primera, para añadir varias seguidas', [await hay(p, 'Tercera'), await hay(p, 'Cuarta')]);
    await p.keyboard.type('No la quiero');
    await p.keyboard.press('Escape');
    await sleep(400);
    ok(!(await hay(p, 'No la quiero')).length && !(await p.locator('.cal-new').count()), 'con Escape no se guarda nada');
    await vista('week');
    const col = await p.locator('#screen-calendar .wg-col[data-date="2027-03-10"]').boundingBox(), sig = await p.locator('#screen-calendar .wg-col[data-date="2027-03-11"]').boundingBox();
    await p.mouse.click(col.x + col.width / 2, 430, CLIC);
    await sleep(200);
    await p.keyboard.type('Quinta');
    await p.mouse.click(sig.x + sig.width / 2, 560, CLIC);
    await sleep(450);
    const q = (await hay(p, 'Quinta'))[0] || {};
    await p.keyboard.type('Sexta');
    await p.locator('#screen-calendar .ct-today').click(CLIC);
    await sleep(450);
    const s = (await hay(p, 'Sexta'))[0] || {};
    ok(q.date === '2027-03-10' && q.time && s.date === '2027-03-11' && s.time > q.time, 'en la semana, cada una en su día y a su hora', [q, s]);
    ok(!p.errs.length, 'calendario: sin errores', p.errs);
    await ctx.close();
  };
  const cuaderno = async () => {
    const { ctx, p } = await abrir(b, PC);
    await p.evaluate(() => {
      const P = Whider.Pages, m = P.create({ title: 'Obra', blocks: [P.block('p', 'Texto'), P.block('task', '')] });
      if (!Whider.State.lists.some((l) => l.name === 'Casa')) Whider.State.addList('Casa');
      window.obra = m.id;
      window.ir('notes');
      Whider.Notes.openPage(m.id);
    });
    await sleep(900);
    const pagina = (t) => p.locator('#screen-notes .pt-item', { hasText: t }).first(), abierta = () => p.locator('.pg-pane .pg-title').innerText();
    await p.locator('.pg-pane .pg-title').click();
    await p.keyboard.press('End');
    await p.keyboard.type(' nueva');
    await pagina('Vecina').click(CLIC);
    await sleep(500);
    ok((await abierta()).trim() === 'Vecina' && (await p.evaluate(() => Whider.Pages.get(window.obra).title)) === 'Obra nueva', 'Cuaderno: con el cursor en el título, otra página se abre al primer clic y el título se guarda', await abierta());
    await pagina('Obra nueva').click(CLIC);
    await sleep(500);
    await p.locator('.pg-pane .bk-task-input').click();
    await p.keyboard.type('Medir la pared');
    await pagina('Vecina').click(CLIC);
    await sleep(500);
    await pagina('Obra nueva').click(CLIC);
    await sleep(500);
    const t = p.locator('.pg-pane .bk-task-input');
    ok((await t.inputValue()) === 'Medir la pared', 'una tarea a medias en la página sigue ahí al volver a ella', await t.count());
    await t.click();
    await p.keyboard.press('End');
    await p.keyboard.type(' a las 17:30 #casa');
    await p.keyboard.press('Enter');
    await sleep(400);
    const hecha = await p.evaluate(() => {
      const S = Whider.State, x = S.tasks.filter((y) => y.text === 'Medir la pared'), l = x[0] && S.getList(x[0].listId);
      return { veces: x.length, hora: x[0] && x[0].time, categoria: l && l.name, campo: !!document.querySelector('.pg-pane .bk-task-input'), fila: (document.querySelector('.pg-pane .bk-taskrow') || {}).innerText, debajo: !!document.activeElement.closest('.bk-p') };
    });
    ok(hecha.veces === 1 && hecha.hora === '17:30' && hecha.categoria === 'Casa', 'con Intro se crea una vez, con su hora y su categoría', hecha);
    ok(!hecha.campo && /Medir la pared/.test(hecha.fila) && hecha.debajo, 'se ve ya como tarea y el cursor pasa a la línea de debajo', hecha);
    // Base de datos: un espacio al final y una pausa no se come el espacio
    await p.evaluate(() => {
      const P = Whider.Pages, m = P.newDb('Almacén'), id = m.id || m;
      P.addRow(id, {}, 'Caja fuerte');
      P.addRow(id, {}, 'Cajas');
      Whider.Notes.openPage(id);
    });
    await sleep(600);
    await p.locator('.dbv-search').click();
    await p.keyboard.type('caja ');
    await sleep(450);
    await p.keyboard.type('fuerte');
    await sleep(450);
    const filas = await p.evaluate(() => ({ busca: document.querySelector('.dbv-search').value, texto: document.querySelector('.dbv').innerText }));
    ok(filas.busca === 'caja fuerte' && /Caja fuerte/.test(filas.texto) && !/Cajas/.test(filas.texto), 'Bases de datos: buscar dos palabras con una pausa en medio', filas);
    // El nombre de una base de datos insertada en una página: se guarda como el título de la página, aunque no se salga del campo
    const base = await p.evaluate(() => {
      const P = Whider.Pages, id = P.create({ title: 'Libros', kind: 'db' }).id;
      Whider.Notes.openPage(P.create({ title: 'Lecturas', blocks: [P.block('db', '', { ref: id })] }).id);
      return id;
    });
    await sleep(600);
    await p.locator('.pg-pane .dbv-title').click();
    await p.keyboard.press('End');
    await p.keyboard.type(' leídos');
    await p.reload();
    await p.waitForFunction(() => window.Whider && Whider.Pages);
    const nombre = await p.evaluate((i) => Whider.Pages.get(i).title, base);
    ok(nombre === 'Libros leídos', 'el nombre de una base de datos insertada se guarda aunque se cierre WHIDER con el cursor en él', nombre);
    ok(!p.errs.length, 'cuaderno: sin errores', p.errs);
    await ctx.close();
  };

  /* ---------- La barra de arriba del ordenador: cada botón, a la primera aunque llegue algo mientras se pulsa ---------- */
  const barra = async () => {
    const { ctx, p } = await abrir(b, PC);
    const perdidos = [];
    // Por su sitio en la pantalla, como con el ratón: el botón se vuelve a dibujar sin parar
    const pulsa = async (sel) => { const c = await p.evaluate((x) => { const r = document.querySelector(x).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel); await p.mouse.click(c[0], c[1], CLIC); };
    await p.evaluate(() => window.llegan(30));
    for (const s of ['tasks', 'calendar', 'notes', 'friends', 'home']) {
      await pulsa('#topbar [data-go="' + s + '"]');
      await sleep(250);
      if (await p.evaluate(() => Whider.State.activeScreen) !== (s === 'friends' ? PANTALLA : s)) perdidos.push(s);
    }
    for (const [boton, abierta] of [['.tb-new', '.sheet-layer.open .quick-add'], ['.tb-search', '.sheet-layer.open .palette'], ['.tb-me', '.menu-layer.open']]) {
      await pulsa('#topbar ' + boton);
      await sleep(450);
      if (!(await p.locator(abierta).count())) perdidos.push(boton);
      await p.keyboard.press('Escape');
      await sleep(450);
    }
    await p.evaluate(() => clearInterval(window.reloj));
    ok(!perdidos.length, 'la barra de arriba: cada botón responde a la primera mientras llegan cambios', perdidos);
    ok(!p.errs.length, 'barra: sin errores', p.errs);
    await ctx.close();
  };

  /* ---------- Lo que se redibuja solo: con el botón del ratón pulsado, llega un cambio de otro dispositivo ---------- */
  const redibujados = async () => {
    const { ctx, p } = await abrir(b, PC);
    await p.evaluate(() => {
      const S = Whider.State, P = Whider.Pages, td = Whider.U.today(), op = (id, name, group) => ({ id, name, tone: 1, group });
      const vista = ([id, name, type]) => ({ id, name, type, group: type === 'board' ? 'p_e' : null, date: type === 'calendar' ? 'p_f' : null });
      const db = P.create({ title: 'Pisos', kind: 'db', db: {
        views: [['v_t', 'Tabla', 'table'], ['v_b', 'Tablero', 'board'], ['v_g', 'Galería', 'gallery'], ['v_l', 'Lista', 'list'], ['v_c', 'Meses', 'calendar']].map(vista),
        props: [{ id: 'title', name: 'Nombre', type: 'title' }, { id: 'p_e', name: 'Estado', type: 'status', opts: [op('o_a', 'Pendiente', 'todo'), op('o_b', 'Hecho', 'done')] }, { id: 'p_n', name: 'Notas', type: 'text' }, { id: 'p_f', name: 'Fecha', type: 'date' }]
      } });
      const filas = ['Calle Mayor', 'Calle Luna'].map((t) => { const r = P.create({ title: t, parent: db.id, kind: 'row' }); P.setProp(r.id, 'p_e', 'o_a'); P.setProp(r.id, 'p_f', td); return r.id; });
      let n = 0;
      Object.assign(window, { base: db.id, fila: filas[0] });
      window.llega = {
        fila: () => { const m = JSON.parse(JSON.stringify(P.get(filas[1]))); m.props.p_n = 'Cambio ' + ++n; m.at = Date.now() + 1; P.applyMeta(m); },
        tarea: () => { const x = JSON.parse(JSON.stringify(S.snapshot())); x.tasks[1].note = 'Cambio ' + ++n; x.tasks[1].updatedAt = Date.now(); S.applySnapshot(x, 'sync'); },
        nube: () => { document.dispatchEvent(new CustomEvent('whider:pagesync')); }
      };
      // El clic se anota y no hace nada: así no se sale de la pantalla. Con «frena», deja la página ocupada ese tiempo
      window.addEventListener('click', (e) => {
        window.clic = e.target;
        if (!window.anota) return;
        e.stopImmediatePropagation(); e.preventDefault();
        if (window.frena) { window.clics.push(e.target.closest('button') ? 'botón' : e.target.className); const t = performance.now(); while (performance.now() - t < window.frena); }
      }, true);
      // Un botón de cada clase, de los que están a la vista
      window.botones = (raiz) => {
        const vistos = {};
        return [...document.querySelectorAll(raiz)].flatMap((r) => [...(r.matches('button') ? [r] : []), ...r.querySelectorAll('button, .dbv-td, .dbv-card, .dbv-li')]).filter((e) => {
          const c = e.getBoundingClientRect(), x = c.left + c.width / 2, y = c.top + c.height / 2, t = document.elementFromPoint(x, y);
          if (!t || !e.contains(t) || vistos[e.className]) return false;
          return (vistos[e.className] = true);
        }).map((e) => { const c = e.getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height / 2, clase: e.className.split(' ')[0] }; });
      };
    });
    const pulsa = async (donde, cambio, raiz) => {
      // Con el ordenador cargado tarda en pintarse: se espera a que los botones estén, y quietos
      let bs = [], antes = '';
      for (let i = 0; i < 40; i++) {
        await sleep(225);
        bs = await p.evaluate((r) => window.botones(r), raiz);
        if (bs.length && JSON.stringify(bs) === antes) break;
        antes = JSON.stringify(bs);
      }
      await p.evaluate(() => { window.anota = true; });
      const perdidos = [];
      for (const q of bs) {
        await p.evaluate(() => { window.clic = null; });
        await p.mouse.move(q.x, q.y); await p.mouse.down();
        await p.evaluate((k) => window.llega[k](), cambio); await sleep(80);
        await p.mouse.up(); await sleep(15);
        if (!(await p.evaluate((c) => !!(window.clic && window.clic.closest && window.clic.closest('.' + c)), q.clase))) perdidos.push(q.clase);
      }
      await p.evaluate(() => { window.anota = false; });
      ok(bs.length > 0 && !perdidos.length, donde + ': cada botón responde aunque llegue un cambio con él pulsado', [bs.length, perdidos]);
    };
    await p.evaluate(() => { Whider.Router.go('notes'); Whider.Notes.openPage(window.base); });
    for (const v of ['Tabla', 'Tablero', 'Galería', 'Lista', 'Meses']) {
      // En la que ya está abierta, un clic abriría sus opciones
      if (v !== 'Tabla') await p.locator('.dbv-tab', { hasText: v }).click(CLIC);
      await pulsa('base de datos, ' + v, 'fila', '.dbv');
    }
    // Dos clics seguidos con el ordenador apurado: al pulsar el segundo, lo que esperaba al primero aún está por redibujar
    const nueva = await p.evaluate(() => { window.anota = true; window.frena = 200; window.clics = []; return window.botones('.dbv .btn.primary')[0]; });
    await p.mouse.move(nueva.x, nueva.y); await p.mouse.down();
    await p.evaluate(() => window.llega.fila()); await sleep(80);
    await Promise.all([p.mouse.up(), p.mouse.down()]); await sleep(60);
    await p.mouse.up(); await sleep(60);
    const seguidos = await p.evaluate(() => { window.anota = false; window.frena = 0; return window.clics; });
    ok(seguidos.join() === 'botón,botón', 'dos clics seguidos llegan los dos aunque el ordenador vaya apurado', seguidos);
    await p.evaluate(() => { Whider.Notes.openPage(window.fila); });
    await pulsa('la ficha de una fila', 'fila', '.dbv-rowprops');
    await pulsa('la sincronización de una página', 'nube', '.pg-sync');
    await p.evaluate(() => { Whider.Router.go('tasks'); Whider.Select.toggle(Whider.State.tasks[0].id); });
    await pulsa('la barra de elegir varias', 'tarea', '.bulkbar');
    ok(!p.errs.length, 'lo que se redibuja: sin errores', p.errs);
    await ctx.close();
  };

  /* ---------- Con el dedo puesto: en el iPhone, si cambia algo que se pueda tocar antes del clic, Safari se queda el toque ---------- */
  const conElDedo = async () => {
    const { ctx, p } = await abrir(b, MOVIL);
    const cdp = await ctx.newCDPSession(p);
    const dedo = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    // Lo que cambia se pinta en el fotograma siguiente, que en un equipo apurado tarda: se espera a verlo
    const espera = (fn, dato, timeout = 5000) => p.waitForFunction(fn, dato, { timeout, polling: 20 }).then((h) => h.jsonValue(), () => null);
    await p.evaluate(() => {
      const S = Whider.State, td = Whider.U.today();
      for (const t of ['Coser', 'Leer', 'Correr']) S.addTask({ text: t, date: td });
      const otra = S.tasks.find((t) => t.text === 'Pedir cita').id;
      let n = 0, sitio = '';
      // De otro dispositivo llega el nombre de una tarea y sale un aviso
      window.llega = () => {
        const x = JSON.parse(JSON.stringify(S.snapshot())), t = x.tasks.find((y) => y.id === otra);
        t.text = 'Cambio ' + ++n;
        t.updatedAt = Date.now();
        S.applySnapshot(x, 'sync');
        Whider.Toast.show('Aviso ' + n);
      };
      window.esta = () => document.querySelector('.screen.active').textContent.includes('Cambio ' + n) && document.getElementById('toastRoot').textContent.includes('Aviso ' + n);
      const seToca = (x) => x.nodeType === 1 && (x.matches('button, .toast, img') || x.querySelector('button, .toast, img'));
      new MutationObserver((l) => { for (const m of l) for (const x of m.addedNodes) if (seToca(x)) window.nuevos++; }).observe(document.body, { childList: true, subtree: true });
      window.addEventListener('click', (e) => { window.clic = { enLoTocado: e.target === window.tocado, nuevos: window.nuevos }; }, true);
      // Dónde poner el dedo: cuando lo que se busca está, se ha quedado quieto y no lo tapa nada
      window.pon = (sel, texto) => {
        const e = [...document.querySelectorAll(sel)].find((x) => x.offsetParent && (!texto || (x.closest('.task') || x).textContent.includes(texto)));
        if (!e) return null;
        e.scrollIntoView({ block: 'center' });
        const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, tocado = document.elementFromPoint(x, y), quieto = sitio === [sel, x, y].join();
        sitio = [sel, x, y].join();
        if (!quieto || !e.contains(tocado)) return null;
        Object.assign(window, { nuevos: 0, clic: null, tocado });
        return [x, y];
      };
    });
    const pon = async (sel, texto) => {
      const d = await espera(([s, t]) => window.pon(s, t), [sel, texto]);
      if (!d) throw new Error('no se puede tocar ' + (texto || sel));
      return d;
    };
    const nuevos = () => p.evaluate(() => window.nuevos), esta = () => p.evaluate(() => window.esta()), sale = () => espera(() => window.esta());
    const hecha = (t) => espera((x) => Whider.State.tasks.find((y) => y.text === x).done, t);
    // Un toque, con el cambio en medio: no se dibuja nada hasta el clic, el clic es en lo tocado y, después, sale lo que ha llegado
    const toques = [['.screen.active .task .check', 'Coser'], ['.tab[data-go="calendar"]'], ['.screen.active .task .check', 'Leer'], ['.tab[data-go="home"]']], mal = [];
    for (const [sel, texto] of toques) {
      const [x, y] = await pon(sel, texto);
      await dedo('touchStart', x, y);
      await p.evaluate(() => window.llega()); await sleep(120);
      await dedo('touchEnd');
      const r = { clic: await espera(() => window.clic), sale: await sale(), hecha: !texto || (await hecha(texto)) };
      if (!r.clic || !r.clic.enLoTocado || r.clic.nuevos || !r.sale || !r.hecha) mal.push([texto || sel, r]);
    }
    ok(!mal.length, 'con el dedo puesto no se redibuja nada: el toque llega y, después, sale lo que ha llegado', mal);
    // Al deslizar una tarea para completarla, la tarjeta sigue siendo la misma hasta el final
    const [x, y] = await pon('.screen.active .task .task-title', 'Correr');
    await dedo('touchStart', x, y);
    for (let i = 1; i <= 4; i++) { await dedo('touchMove', x + i * 12, y); await sleep(16); }
    await p.evaluate(() => window.llega()); await sleep(80);
    for (let i = 5; i <= 14; i++) { await dedo('touchMove', x + i * 12, y); await sleep(16); }
    const desliza = { nuevos: await nuevos(), antes: await esta() };
    await dedo('touchEnd');
    Object.assign(desliza, { sale: await sale(), hecha: await hecha('Correr') });
    ok(!desliza.nuevos && !desliza.antes && desliza.sale && desliza.hecha, 'al deslizar una tarea, tampoco: se completa, y lo que ha llegado sale al levantar el dedo', desliza);
    // Un dedo que se queda puesto no deja la pantalla parada
    await dedo('touchStart', ...(await pon('.screen.active h1')));
    await p.evaluate(() => window.llega()); await sleep(1000);
    const quieto = { antes: await esta(), sale: await sale() };
    await dedo('touchEnd');
    ok(!quieto.antes && quieto.sale, 'con el dedo quieto, lo que ha llegado sale a los tres segundos', quieto);
    // Las fotos del Cuaderno llegan cuando terminan de bajar: con el dedo puesto en otro sitio, también esperan
    await p.evaluate(() => {
      const P = Whider.Pages, foto = (n) => P.block('img', '', { f: 'foto-' + n, n: n + '.gif' });
      const pagina = P.create({ title: 'Viaje', blocks: [P.block('p', 'Tren'), foto('mar')] });
      const db = P.create({ title: 'Sitios', kind: 'db', db: { views: [{ id: 'v_g', name: 'Galería', type: 'gallery' }] } });
      P.create({ title: 'Cala', parent: db.id, blocks: [foto('cala')] });
      let baja = null;
      Whider.Files.url = () => { window.pedidas++; return baja.then(() => 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'); };
      window.abre = (cual) => {
        window.pedidas = 0;
        baja = new Promise((f) => { window.terminan = f; });
        Whider.Router.go('notes');
        Whider.Notes.openPage(cual === 'galería' ? db.id : pagina.id);
      };
    });
    for (const [cual, sel] of [['página', '.bk-img-box'], ['galería', '.dbv-g-cover']]) {
      await p.evaluate((x) => window.abre(x), cual);
      await espera((s) => window.pedidas && document.querySelector(s), '.screen.active ' + sel); await sleep(400);
      await dedo('touchStart', 206, 6);
      await p.evaluate(() => { window.nuevos = 0; window.terminan(); }); await sleep(120);
      const r = { nuevos: await nuevos() };
      await dedo('touchEnd');
      r.sale = await espera((s) => document.querySelectorAll(s).length === 1, '.screen.active ' + sel + ' img');
      ok(!r.nuevos && r.sale, 'una foto que termina de bajar (' + cual + ') espera a que se levante el dedo', r);
    }
    ok(!p.errs.length, 'con el dedo: sin errores', p.errs);
    await ctx.close();
  };

  /* ---------- Una ventana con algo escrito no se cierra sin preguntar ---------- */
  const ventanas = async (donde, opts) => {
    const { ctx, p } = await abrir(b, opts);
    const campo = p.locator('.sheet-layer.open textarea').first(), abiertas = () => p.locator('.sheet-layer.open').count();
    for (const [que, abre] of [['«Nueva tarea»', () => Whider.QuickAdd.open({})], ['«Enviar comentarios»', () => Whider.Help.feedback('idea')]]) {
      await p.evaluate(abre);
      await sleep(600);
      await p.mouse.click(8, 60);
      await sleep(550);
      ok(!(await abiertas()), donde + ' · ' + que + ': vacía, se cierra al tocar fuera', await abiertas());
      await p.evaluate(abre);
      await sleep(600);
      await campo.click();
      await p.keyboard.type('Pedir presupuesto');
      const preguntas = [];
      for (const cierra of [() => p.mouse.click(8, 60), () => p.evaluate(() => { Whider.App.handleBack(); }), () => p.locator('.sheet-layer.open .sh-trail button').click()]) {
        await cierra();
        await sleep(400);
        preguntas.push(await p.locator('.alert-layer.open').count());
        if (preguntas[preguntas.length - 1]) await p.locator('.alert-layer.open .btn.ghost').click();
        await sleep(350);
      }
      const texto = (await abiertas()) ? await campo.inputValue() : null;
      ok(preguntas.join() === '1,1,1' && texto === 'Pedir presupuesto', donde + ' · ' + que + ': al tocar fuera, con Atrás o con ✕, pregunta, y se puede seguir escribiendo', [preguntas, texto]);
      if (await abiertas()) {
        await p.evaluate(() => { Whider.App.handleBack(); });
        await sleep(400);
        await p.locator('.alert-layer.open .danger-fill').click();
        await sleep(550);
      }
      ok(!(await abiertas()) && !(await hay(p, 'Pedir presupuesto')).length, donde + ' · ' + que + ': «Descartar» la cierra sin guardar nada');
    }
    ok(!p.errs.length, donde + ', ventanas: sin errores', p.errs);
    await ctx.close();
  };

  await Promise.all([ordenador(), movil()]);
  await Promise.all([tareas(), calendario(), cuaderno()]);
  await Promise.all([barra(), redibujados(), conElDedo(), ventanas('ordenador', PC), ventanas('móvil', MOVIL)]);
  await b.close();

  /* ---------- La hora, escrita número a número (con reloj de 24 horas) ---------- */
  const e = await chromium.launch({ args: ['--lang=es-ES'], env: Object.assign({}, process.env, { LANG: 'es_ES.UTF-8', LANGUAGE: 'es' }) });
  const { p } = await abrir(e, PC);
  await p.evaluate(() => { Whider.QuickAdd.open({}); });
  await sleep(450);
  await p.keyboard.type('Llamar al taller');
  await escribeHora(p, '09:30');
  await p.locator('.sheet-layer.open .btn.primary').click(CLIC);
  await sleep(400);
  const h = await hay(p, 'Llamar al taller');
  ok(h.length === 1 && h[0].time === '09:30' && h[0].date === (await p.evaluate(() => Whider.U.today())), '«Nueva tarea»: la hora escrita con el teclado es la que se guarda', h);
  await e.close();

  console.log(fails ? '\n' + fails + ' FALLOS' : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e); process.exit(2); });
