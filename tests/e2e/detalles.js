// Detalles que se notan al usar WHIDER cada día: buscar sin tildes (completadas y Cuaderno), duplicar una tarea mensual
// del día 31, el aviso al mover una tarea de día en la semana del ordenador, avisos que no tapan la pantalla, sitio para
// el dedo en lo pequeño, lo que se comparte con WHIDER mientras se presenta la app, dónde se desbloquean las notificaciones,
// la barra que sale al elegir varias tareas en una ventana estrecha, las filas de botones con ratón, lo que hay abierto al
// cambiar el ancho de la ventana y los móviles muy estrechos con la letra más grande.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 400) : '')); if (!c) fails++; };

async function abrir(b, opts, conf) {
  conf = conf || {};
  const ctx = await b.newContext(opts);
  await ctx.addInitScript((c) => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (c.idioma) localStorage.setItem('whider.lang', c.idioma);
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: !c.presentacion, createdAt: Date.now(), firstSteps: { hidden: true } }));
  }, conf);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP + (conf.query || ''));
  await p.waitForFunction(() => window.Whider && Whider.Pages && document.querySelector('.screen.active'));
  await sleep(500);
  return { ctx, p };
}
const MOVIL = { ...devices['Pixel 7'] }, PC = { viewport: { width: 1280, height: 860 } };

(async () => {
  const b = await chromium.launch();

  const buscar = async () => {
    const { ctx, p } = await abrir(b, PC);
    const r = await p.evaluate(() => {
      const S = Whider.State, P = Whider.Pages;
      const t = S.addTask({ text: 'Reunión con el gestor' }); S.setDone(t.id, true);
      const u = S.addTask({ text: 'Otra cosa', notes: 'Año nuevo' }); S.setDone(u.id, true);
      P.create({ title: 'Diseño de la web', blocks: [P.block('p', 'Colores')] });
      P.create({ title: 'Lista', blocks: [P.block('p', 'Comprar café y jamón')] });
      return { titulo: P.search('diseno').map((x) => x.page.title), texto: P.search('CAFE').map((x) => [x.page.title, x.hit]) };
    });
    ok(r.titulo.join() === 'Diseño de la web' && r.texto.length === 1 && /café/.test(r.texto[0][1]), 'el Cuaderno encuentra «Diseño» con «diseno» y «café» con «CAFE»', r);
    await p.evaluate(() => { Whider.State.ui.taskView = { type: 'smart', id: 'done' }; Whider.Router.go('tasks'); });
    await sleep(400);
    const caja = p.locator('input[aria-label="Buscar en las completadas"]');
    await caja.fill('reunion'); await sleep(400);
    let vistas = await p.locator('.dt-list .task, .dt-list li').allInnerTexts();
    ok(vistas.length === 1 && /Reunión/.test(vistas[0]), 'y las completadas, «Reunión» con «reunion»', vistas);
    await caja.fill('ano nuevo'); await sleep(400);
    vistas = await p.locator('.dt-list .task, .dt-list li').allInnerTexts();
    ok(vistas.length === 1 && /Otra cosa/.test(vistas[0]), 'también en las notas', vistas);

    // Duplicar una tarea del día 31 de cada mes
    const d = await p.evaluate(() => {
      const S = Whider.State, t = S.addTask({ text: 'Alquiler', date: '2027-01-31', repeat: 'monthly' });
      const feb = Object.assign({}, S.find(t.id)), n = Whider.Schema.nextDate ? Whider.Schema.nextDate(feb) : null;
      S.updateTask(t.id, { date: '2027-02-28' }); const x = S.find(t.id); x.dom = 31;
      const c = Whider.TaskActions ? Whider.TaskActions.duplicate(t.id, true) : Whider.TaskCard.actions.duplicate(t.id, true);
      return { n, dom: S.find(c.id).dom, sig: Whider.Schema.nextDate(S.find(c.id)) };
    }).catch((e) => ({ error: e.message.slice(0, 200) }));
    ok(d.dom === 31 && d.sig === '2027-03-31', 'la copia de una tarea del día 31 sigue siendo del 31', d);
    ok(!p.errs.length, 'sin errores', p.errs);
    await ctx.close();
  };

  const semana = async () => {
    const { ctx, p } = await abrir(b, PC);
    await p.evaluate(() => { const td = Whider.U.today(); Whider.State.setSetting('weekStart', Whider.U.parse(td).getDay()); Whider.State.addTask({ text: 'Mover', date: td, time: '10:00', duration: 60 }); Whider.State.ui.calView = 'week'; Whider.State.ui.calSelected = td; Whider.Router.go('calendar'); });
    await sleep(700);
    const blk = p.locator('.wg-blk', { hasText: 'Mover' }).first();
    await blk.scrollIntoViewIfNeeded(); await sleep(200);
    const c = await blk.boundingBox();
    const otra = await p.locator('.wg-col[data-date="' + (await p.evaluate(() => Whider.U.addDays(Whider.U.today(), 2))) + '"]').boundingBox();
    await p.mouse.move(c.x + 20, c.y + 10); await p.mouse.down(); await p.mouse.move(otra.x + otra.width / 2, c.y + 12, { steps: 8 }); await p.mouse.up(); await sleep(300);
    const r = await p.evaluate(() => ({ t: Whider.State.tasks[0].date, toca: Whider.U.addDays(Whider.U.today(), 2), aviso: [...document.querySelectorAll('.toast')].map((x) => x.innerText).join(' '), dia: Whider.U.fmtLong(Whider.U.addDays(Whider.U.today(), 2)) }));
    ok(r.t === r.toca && r.aviso.toLowerCase().includes(r.dia.toLowerCase()), 'al llevar una tarea a otro día de la semana, el aviso dice el día', r);
    await ctx.close();
  };

  const movil = async () => {
    const { ctx, p } = await abrir(b, { ...MOVIL, viewport: { width: 360, height: 740 } });
    const largo = await p.evaluate(() => { const n = Whider.Toast.show({ text: '«' + 'Palabra larga '.repeat(11) + '» eliminada', icon: 'trash', action: { label: 'Deshacer', fn() {} }, duration: 900 }); return n.getBoundingClientRect().height; });
    ok(largo < 150, 'un aviso con un título larguísimo no tapa media pantalla', largo);
    // Lo que ocupa de verdad para el dedo cada botón pequeño: se tantea alrededor con elementFromPoint
    await p.evaluate(() => { const P = Whider.Pages; const m = P.create({ title: 'Toques', blocks: [P.block('todo', 'Pan'), P.block('p', 'Entre medias'), P.block('callout', 'Aviso'), P.block('code', 'x = 1')] }); Whider.Notes.openPage(m.id); });
    await p.waitForSelector('#screen-notes .bk-check'); await sleep(600);
    const zona = (sel, fijo) => p.evaluate(([q, quieto]) => {
      const e = [...document.querySelectorAll(q)].filter((x) => x.getBoundingClientRect().width)[0]; if (!e) return null;
      if (!quieto) e.scrollIntoView({ block: 'center' });
      const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const es = (x, y) => { const k = document.elementFromPoint(x, y); return !!k && (k === e || e.contains(k)); };
      let w = 0, h = 0; for (let d = -30; d <= 30; d++) { if (es(cx + d, cy)) w++; if (es(cx, cy + d)) h++; }
      return { w, h };
    }, [sel, !!fijo]);
    for (const [sel, nom, w, h] of [['#screen-notes .bk-check', 'la casilla del Cuaderno', 36, 28], ['#screen-notes .bk-callout-ic', 'el icono del aviso', 40, 40], ['#screen-notes .bk-copy', '«Copiar» del código', 38, 36]]) {
      const z = await zona(sel);
      ok(!!z && z.w >= w && z.h >= h, nom + ' tiene sitio para el dedo (al menos ' + w + '×' + h + ')', z);
    }
    await p.evaluate(() => Whider.Settings.open('data')); await sleep(700);
    const cerrar = await zona('.sheet-layer.open .circle-btn', true);
    ok(!!cerrar && cerrar.w >= 40 && cerrar.h >= 40, 'y la X de las hojas también', cerrar);
    await p.evaluate(() => { while (Whider.Sheet.closeTop()); Whider.State.addTask({ text: 'Vencida', date: Whider.U.addDays(Whider.U.today(), -2) }); Whider.State.ui.calView = 'agenda'; Whider.Router.go('calendar'); }); await sleep(700);
    const hueco = await p.evaluate(() => { const s = document.querySelector('#screen-calendar .cal-tools + .sec'); return s ? Math.round(s.getBoundingClientRect().top - s.previousElementSibling.getBoundingClientRect().bottom) : null; });
    ok(hueco >= 16, 'en la agenda, «Vencidas» no va pegada a los filtros', hueco);
    await p.evaluate(() => { Whider.Router.go('home'); Whider.State.ui.calView = 'month'; Whider.Router.go('calendar'); });
    await sleep(500);
    const nombre = await p.locator('#screen-calendar .cal-new input').first().getAttribute('aria-label');
    ok(/^Nueva tarea el [a-záé]+, \d+ de [a-z]+$/.test(nombre), 'en el calendario, el campo del día le dice su fecha al lector de pantalla', nombre);
    ok(!p.errs.length, 'móvil: sin errores', p.errs);
    await ctx.close();
  };

  const compartir = async () => {
    // Web instalada: algo compartido la primera vez que se abre. Primero la presentación, y después la tarea
    const { ctx, p } = await abrir(b, MOVIL, { presentacion: true, query: '?title=' + encodeURIComponent('Receta de croquetas') + '&text=' + encodeURIComponent('Mira esto') + '&url=' + encodeURIComponent('https://example.com/croquetas') });
    await sleep(1200);
    ok(await p.evaluate(() => Whider.Onboarding.isOpen() && !document.querySelector('.sheet-layer.open')), 'lo compartido espera a que acabe la presentación');
    await p.locator('#onboardingRoot .nav-btn', { hasText: 'Omitir' }).click();
    await p.waitForSelector('.sheet-layer.open', { timeout: 5000 }).catch(() => {});
    const r = await p.evaluate(() => { const s = document.querySelector('.sheet-layer.open'); return s ? [...s.querySelectorAll('input,textarea')].map((x) => x.value).filter(Boolean) : []; });
    ok(r.some((x) => x === 'Receta de croquetas') && r.some((x) => /https:\/\/example\.com\/croquetas/.test(x)), 'y después se abre la tarea nueva con todo', r);
    ok(!p.errs.length, 'compartir: sin errores', p.errs);
    await ctx.close();
  };

  const bloqueadas = async () => {
    // Sin permiso para notificar: dónde se activan depende de dónde se use WHIDER
    for (const [como, opts, donde] of [['en el ordenador', PC, 'del navegador'], ['en el móvil', MOVIL, 'del teléfono']]) {
      const { ctx, p } = await abrir(b, opts);
      await p.evaluate(() => { Whider.Notify.permission = () => 'denied'; Whider.Settings.open('alerts'); });
      await sleep(600);
      const t = await p.evaluate(() => (document.querySelector('.sheet-layer.open').innerText.match(/Están bloqueadas:[^\n]*/) || [''])[0]);
      ok(t.includes('en los ajustes ' + donde), 'notificaciones bloqueadas, ' + como + ': se activan en los ajustes ' + donde, t);
      await ctx.close();
    }
  };

  const seleccion = async () => {
    // Una ventana de 1000 píxeles (un portátil pequeño, una tableta apaisada): los últimos botones quedaban cortados
    const { ctx, p } = await abrir(b, { viewport: { width: 1000, height: 700 } });
    await p.evaluate(() => {
      for (let i = 1; i <= 24; i++) Whider.State.addTask({ text: 'Tarea ' + i, date: Whider.U.today() });
      Whider.Router.go('tasks');
      Whider.Screens.tasks.open({ type: 'smart', id: 'all' });
    });
    await sleep(400);
    for (const i of [0, 1]) await p.locator('#screen-tasks .task').nth(i).click({ modifiers: ['Control'], position: { x: 220, y: 14 } });
    await p.locator('.bulkbar.show .bb-btn.danger').waitFor();
    await sleep(500);
    const r = await p.evaluate(() => {
      const barra = document.querySelector('.bulkbar.show'), caja = barra.querySelector('.bb-acts').getBoundingClientRect();
      const cortados = Array.from(barra.querySelectorAll('.bb-btn')).filter((x) => x.getBoundingClientRect().right > caja.right + 1).map((x) => x.textContent);
      const s = document.getElementById('screen-tasks');
      s.scrollTop = s.scrollHeight;
      const ultima = Array.from(s.querySelectorAll('.task')).pop().getBoundingClientRect();
      const fin = { ultima: Math.round(ultima.bottom), barra: Math.round(barra.getBoundingClientRect().top) };
      s.scrollTop = 0;
      return { cortados, fin };
    });
    ok(!r.cortados.length, 'en una ventana estrecha se ven todos los botones de la barra de selección', r.cortados);
    ok(r.fin.ultima <= r.fin.barra, 'y la última tarea de la lista queda por encima de la barra', r.fin);
    await p.locator('.bulkbar .bb-btn.danger').click();
    await p.locator('.alert-layer .danger-fill').click();
    await sleep(400);
    ok(await p.evaluate(() => Whider.State.tasks.length) === 22, 'el último, «Eliminar», quita las dos elegidas');
    ok(!p.errs.length, 'selección: sin errores', p.errs);
    await ctx.close();
  };

  const filas = async () => {
    // Las filas de botones se deslizan con el dedo. Con un ratón no: lo que no cabía quedaba fuera, sin que se notara
    const largo = 'Entregar el trabajo final mañana a las 18:30 cada semana !!! #Estudios';
    for (const [como, opts] of [['en el ordenador', PC], ['en media pantalla de un portátil', { viewport: { width: 683, height: 720 } }], ['en el móvil', MOVIL]]) {
      const { ctx, p } = await abrir(b, opts);
      const fila = async (sel) => {
        await p.locator(sel).waitFor();
        return p.evaluate((sel) => {
          const f = document.querySelector(sel), c = f.getBoundingClientRect(), l = Array.from(f.children).map((x) => x.getBoundingClientRect());
          return { fuera: l.filter((x) => x.right > c.right + 1).length, filas: new Set(l.map((x) => Math.round(x.top))).size, botones: l.length };
        }, sel);
      };
      await p.evaluate(() => { Whider.State.addList('Estudios de la universidad'); Whider.Router.go('notes'); Whider.Notes.newPage(); });
      const plantillas = await fila('.pg-start .chips');
      await sleep(500);
      // Las vistas de una base de datos: doce, y una con un nombre larguísimo
      await p.evaluate(() => {
        const P = Whider.Pages, m = P.newDb('Lecturas');
        P.setDb(m.id, (d) => { for (let i = d.views.length; i < 12; i++) d.views.push(Object.assign({}, d.views[0], { id: 'v_' + i, name: i === 5 ? 'Una vista con un nombre que no cabe en ninguna pantalla, ni en la de un ordenador, por ancha que sea' : 'Vista ' + i })); });
        Whider.Notes.openPage(m.id);
      });
      const vistas = await fila('.dbv-tabs');
      if (opts === MOVIL) ok(vistas.botones === 13 && vistas.filas === 1, como + ', las vistas de una base de datos siguen en una línea', vistas);
      else {
        await p.locator('.dbv-tab.add').click({ timeout: 4000 });
        ok(vistas.botones === 13 && !vistas.fuera && await p.locator('.menu').first().isVisible(), como + ' se ven todas las vistas de una base de datos, y su «+» abre el menú', vistas);
        await p.keyboard.press('Escape');
        await sleep(300);
      }
      await p.evaluate(() => { document.activeElement.blur(); Whider.Router.go('home'); Whider.QuickAdd.open(); });
      await p.locator('.sheet-layer.open .qa-input').fill(largo);
      await p.waitForFunction(() => /Cada semana/.test(document.querySelector('.sheet-layer.open .quick-add .chips').textContent));
      const tarea = await fila('.sheet-layer.open .quick-add .chips');
      if (opts === MOVIL) ok(plantillas.filas === 1 && tarea.filas === 1, como + ', las filas de botones siguen en una línea, que se desliza con el dedo', { plantillas, tarea });
      else {
        ok(plantillas.botones === 6 && !plantillas.fuera, como + ' se ven todas las plantillas de una página en blanco', plantillas);
        ok(!tarea.fuera, 'y todos los botones de «Nueva tarea», por largos que sean', tarea);
        await p.locator('.sheet-layer.open .quick-add .chips .chip').last().click({ timeout: 4000 });
        ok(await p.locator('.menu').first().isVisible(), 'el último («Cada semana») abre su menú');
      }
      ok(!p.errs.length, 'filas de botones, ' + como + ': sin errores', p.errs);
      await ctx.close();
    }
  };

  /* ---------- 8. Nada encima de otra cosa: el título de las páginas de Ajustes en el móvil y los avisos en un chat ---------- */
  const encima = async () => {
    for (const [idioma, padre, hija] of [['es', 'Calendario', 'Calendarios suscritos'], ['en', 'Reminders', 'Sounds and vibration']]) {
      const { ctx, p } = await abrir(b, { ...MOVIL, viewport: { width: 360, height: 740 } }, { idioma });
      await p.evaluate(() => Whider.Settings.open());
      const cab = () => p.evaluate(() => {
        const s = document.querySelector('.sheet-layer.open .sheet'), h = s.querySelector('.sheet-head h3'), b = s.querySelector('.sh-lead .nav-btn'), r = document.createRange();
        r.selectNodeContents(h); const t = r.getBoundingClientRect(); r.selectNodeContents(b.lastChild); const n = r.getBoundingClientRect(), c = b.getBoundingClientRect(), f = b.querySelector('.ic').getBoundingClientRect();
        return { titulo: h.textContent, volver: n.top < c.bottom - 1 ? b.textContent : '', hueco: Math.round(t.left - (n.top < c.bottom - 1 ? n.right : f.right)), flecha: f.top >= c.top && f.bottom <= c.bottom && f.width > 15 };
      });
      await p.click(`.sheet-layer.open .cell:has(.cell-title:text-is("${padre}"))`); await p.waitForFunction(t => document.querySelector('.sheet-layer.open .sheet-head h3').textContent === t, padre);
      const uno = await cab();
      await p.click(`.sheet-layer.open .cell:has(.cell-title:text-is("${hija}")), .sheet-layer.open .cell:has(.cell-title:text-is("Reminder sounds"))`); await p.waitForFunction(t => document.querySelector('.sheet-layer.open .sheet-head h3').textContent === t, hija);
      const dos = await cab();
      ok(uno.volver && uno.hueco > 4 && uno.flecha, 'Ajustes en el móvil (' + idioma + '): se ve el título y a qué página se vuelve', uno);
      ok(!dos.volver && dos.hueco > 4 && dos.flecha, 'con un título largo queda solo la flecha, sin tocarlo', dos);
      ok(!p.errs.length, 'títulos de Ajustes: sin errores', p.errs);
      await ctx.close();
    }
    const { ctx, p } = await abrir(b, PC);
    const aviso = await p.evaluate(async () => {
      document.body.setAttribute('data-screen', 'chats'); Whider.Toast.show({ text: 'No se pudo enviar. Toca el mensaje para reintentar.', type: 'danger' }); await new Promise(r => setTimeout(r, 500));
      return innerHeight - document.querySelector('.toast').getBoundingClientRect().bottom;
    });
    ok(aviso >= 70, 'en un chat del ordenador, los avisos salen por encima del campo donde se escribe', aviso);
    await ctx.close();
  };

  /* ---------- 9. Al cambiar el ancho de la ventana (o girar una tableta), lo que está abierto se adapta ---------- */
  const ancho = async () => {
    const { ctx, p } = await abrir(b, PC);
    const mide = async (w) => { await p.setViewportSize({ width: w, height: 800 }); await sleep(900); };
    const pagina = () => p.evaluate(() => ({ ancho: Math.round(document.querySelector('#screen-notes .pg-pane').getBoundingClientRect().width), arbol: !!document.querySelector('#screen-notes .pg-tree'), texto: document.querySelector('#screen-notes .bk-editor').innerText.trim() }));
    await p.evaluate(() => { const P = Whider.Pages, m = P.create({ title: 'Notas' }); P.setBlocks(m.id, [P.block('p', 'Escrito antes')]); Whider.Notes.openPage(m.id); });
    await p.locator('#screen-notes .bk-editor [contenteditable="true"]').first().click(); await p.keyboard.press('End'); await p.keyboard.type(' y justo ahora');
    await mide(390); const estrecha = await pagina(); await mide(1280); const otra = await pagina();
    ok(estrecha.ancho === 390 && !estrecha.arbol && estrecha.texto === 'Escrito antes y justo ahora', 'al estrechar la ventana, la página abierta del Cuaderno la ocupa entera y no pierde lo que se estaba escribiendo', estrecha);
    ok(otra.arbol && otra.ancho > 900 && otra.texto === estrecha.texto, 'y al ensancharla vuelve a estar al lado del árbol', otra);
    const ajustes = () => p.evaluate(() => { const s = document.querySelectorAll('.sheet-layer.open .sheet'), h = s.length === 1 && (s[0].querySelector('.st-title') || s[0].querySelector('.sheet-head h3')), e = [...document.querySelectorAll('.sheet-layer.open .sheet *')].filter(x => x.getBoundingClientRect().right > innerWidth + 1); return { ventanas: s.length, columnas: !!document.querySelector('.sheet-layer.open .settings-desk'), titulo: h && h.textContent, atras: !!document.querySelector('.sheet-layer.open .nav-btn.back'), fuera: e.length }; });
    await p.evaluate(() => Whider.Settings.open('privacy')); await sleep(600); await p.click('.sheet-layer.open .cell:has-text("Personas bloqueadas")'); await sleep(500);
    await mide(390); const a1 = await ajustes(); await mide(1280); const a2 = await ajustes();
    ok(a1.ventanas === 1 && !a1.columnas && a1.titulo === 'Personas bloqueadas' && a1.atras && !a1.fuera, 'Ajustes sigue en la misma página, con la forma del móvil', a1);
    ok(a2.ventanas === 1 && a2.columnas && a2.titulo === 'Personas bloqueadas' && a2.atras && !a2.fuera, 'y otra vez con dos columnas al ensancharla', a2);
    await p.keyboard.press('Escape'); await sleep(300); await p.keyboard.press('Escape'); await sleep(700);
    ok(!(await p.evaluate(() => Whider.Settings.isOpen() || Whider.Sheet.isOpen())), 'y se cierra como siempre');
    await p.evaluate(() => Whider.Settings.open()); await sleep(500); const busca = '.sheet-layer.open .st-search input'; await p.fill(busca, 'idioma');
    const hallado = async () => [await p.inputValue(busca), await p.evaluate(() => [...document.querySelectorAll('.sheet-layer.open .st-index .st-item-t, .sheet-layer.open .st-results .cell-title')].map((e) => e.textContent).join())];
    await mide(390); const b1 = await hallado(); await mide(1280); const b2 = await hallado();
    ok(b1.join('|') === 'idioma|Idioma' && b2.join('|') === 'idioma|Idioma', 'lo que se busca en los ajustes tampoco se pierde', { b1, b2 });
    await p.keyboard.press('Escape'); await sleep(600); await p.evaluate(() => Whider.Settings.open()); await sleep(500);
    ok((await p.inputValue(busca)) === '', 'y al volver a abrirlos el buscador está vacío');
    ok(!p.errs.length, 'cambiar el ancho: sin errores', p.errs);
    await ctx.close();
  };

  /* ---------- 10. Un móvil muy estrecho (o con todo ampliado) y la letra más grande: nada cortado ---------- */
  const estrecho = async () => {
    const enlace = 'https://ejemplo.com/articulos/' + 'a'.repeat(90);
    for (const [w, letra] of [[320, 'xl'], [320, 'l'], [360, 'xl'], [360, 'm']]) {
      const { ctx, p } = await abrir(b, { ...MOVIL, viewport: { width: w, height: 780 } }), donde = w + ' px, letra «' + letra + '»: ';
      await p.evaluate(([l, e]) => { const W = Whider, h = W.U.today(); W.State.setSetting('textSize', l); W.State.addTask({ text: 'Leer ' + e, date: h, time: '10:00' }); W.State.ui.calView = 'month'; W.Router.go('calendar'); W.Router.refresh(); }, [letra, enlace]);
      await sleep(500);
      /** Cuánto se sale lo de dentro (o su texto) de la caja */
      const fuera = (caja, dentro) => p.evaluate(([c, d]) => { const g = document.querySelector(c).getBoundingClientRect(), x = [...document.querySelectorAll(c + ' ' + d)]; return x.length ? Math.round(Math.max(...x.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.max(e.getBoundingClientRect().right, r.getBoundingClientRect().right) - g.right; }))) : 999; }, [caja, dentro]);
      const mes = await fuera('#screen-calendar .cal', '.cal-num');
      await p.evaluate(() => { Whider.State.ui.calView = 'week'; Whider.Router.refresh(); }); await sleep(500);
      const hora = await fuera('#screen-calendar .blk', 'b');
      await p.evaluate(() => { Whider.Router.go('tasks'); Whider.Editor.open(Whider.State.tasks[0].id); }); await sleep(600);
      const importancia = await fuera('.sheet-layer.open .group:has(.prio-row)', '.prio-opt');
      ok(mes <= 0 && hora <= 0 && importancia <= 0, donde + 'el mes, una tarea con un enlace largo y las cuatro opciones de importancia caben enteros', { mes, hora, importancia });
      await p.keyboard.press('Escape'); await sleep(600);
      await p.evaluate((e) => { Whider.State.addList('MWMWMWMWMWMWMWMWMWMWMWMW', 'iris'); Whider.QuickAdd.open(); Whider.Toast.show({ text: 'Página «' + e + '» en la papelera' }); }, enlace); await sleep(500);
      const aviso = await p.evaluate(() => { const r = document.querySelector('.toast').getBoundingClientRect(); return Math.round(Math.max(r.right - innerWidth, -r.left)); });
      await p.locator('.sheet-layer.open .chip:has-text("Sin categoría")').click(); await sleep(400);
      const menu = await fuera('.menu', '.mi-label'), vacia = await p.locator('.menu .mi-label').first().innerText();
      ok(aviso <= 0 && menu <= 0 && vacia === 'Sin categoría', donde + 'un aviso con un enlace largo y una categoría de un solo nombre larguísimo no se salen', { aviso, menu, vacia });
      await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await sleep(600);
      await p.evaluate(() => { const m = Whider.Pages.create({ title: 'Presupuesto de la reforma' }); Whider.Pages.remove(m.id); Whider.Router.go('notes'); }); await sleep(500);
      await p.locator('.screen.active button:has-text("Papelera")').last().click(); await sleep(500);
      const papelera = await p.evaluate(() => { const c = [...document.querySelectorAll('.sheet-layer.open .cell')].find(x => /Presupuesto/.test(x.textContent)), g = c.getBoundingClientRect(), t = c.querySelector('.cell-title').getBoundingClientRect(), b = [...c.querySelectorAll('.btn')].map(x => x.getBoundingClientRect()); return { nombre: Math.round(100 * t.width / g.width), dentro: b.length === 2 && b.every(r => r.left >= g.left && r.right <= g.right && r.bottom <= g.bottom) }; });
      ok(papelera.nombre >= 55 && papelera.dentro, donde + 'en la papelera, el nombre de la página tiene sitio y sus botones quedan debajo', papelera);
      ok(!p.errs.length, donde + 'sin errores', p.errs); await ctx.close();
    }
  };

  await Promise.all([buscar(), semana(), movil(), compartir(), bloqueadas(), seleccion(), filas(), encima(), ancho(), estrecho()]);
  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
