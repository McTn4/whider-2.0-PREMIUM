// 1.1 · Widget «Hoy» de Android (puente simulado): lo que la app le manda y lo que vuelve de él
//  - Le llegan las tareas de hoy (también las hechas, para el progreso), las empezadas, las vencidas y las de la
//    próxima semana, en el orden de la app (importancia y plazo); no las que no tienen fecha ni las lejanas.
//  - Lo marcado en el widget con la app cerrada se aplica al volver, contado el día en que se marcó.
//  - Tocar una tarea la abre; el + crea una para hoy; los accesos directos abren su pantalla.
//  - Ajustes → Widget: qué tareas enseña y si se ven las hechas.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x) : '')); if (!c) fails++; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 10 * 86400000, firstSteps: { hidden: true } }));
    window.__widget = [];
    window.__queue = '[]';
    window.WhiderAndroid = {
      fontScale: () => 1,
      installer: () => 'com.android.vending',
      setLang: () => {},
      setLightBars: () => {},
      updateWidget: (j) => { window.__widget.push(JSON.parse(j)); },
      takeWidgetActions: () => { const q = window.__queue; window.__queue = '[]'; return q; }
    };
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP);
  await sleep(1600);
  await p.evaluate(() => { Whider.Notify.check = function () {}; });

  /* 1. Lo que recibe el widget */
  const ids = await p.evaluate(() => {
    const S = Whider.State, U = Whider.U, td = U.today();
    S.tasks.slice().forEach((t) => S.removeTask(t.id));
    const add = (f) => S.addTask(f).id;
    return {
      normal: add({ text: 'Regar las plantas', date: td }),
      urgent: add({ text: 'Entregar el informe', date: td, time: '23:58', highlight: 'danger' }),
      late: add({ text: 'Pagar la luz', date: U.addDays(td, -2) }),
      next: add({ text: 'Cita con el dentista', date: U.addDays(td, 2), time: '10:30' }),
      far: add({ text: 'Renovar el pasaporte', date: U.addDays(td, 40) }),
      nodate: add({ text: 'Algún día: aprender a tocar el piano', date: null }),
      done: (() => { const id = add({ text: 'Hacer la cama', date: td }); S.setDone(id, true); return id; })(),
      // Completada hace tres días (no cuenta hoy) y una de anteayer completada hoy (sí: «hechas hoy», como en Hoy)
      oldDone: (() => { const id = add({ text: 'Llamar a mamá', date: U.addDays(td, -3) }); S.setDone(id, true, Date.now() - 3 * 86400000); return id; })(),
      lateDoneToday: (() => { const id = add({ text: 'Devolver el libro', date: U.addDays(td, -2) }); S.setDone(id, true); return id; })()
    };
  });
  await sleep(1200);
  let w = await p.evaluate(() => window.__widget[window.__widget.length - 1]);
  const got = (id) => w.tasks.find((t) => t.id === id);
  ok(w && w.v === 2 && w.day === (await p.evaluate(() => Whider.U.today())), 'el widget recibe la lista (versión 2, con el día)', w && { v: w.v, day: w.day });
  ok(w.show === 'today' && w.showDone === true, 'con lo elegido en Ajustes (hoy y vencidas, con las hechas)', { show: w.show, showDone: w.showDone });
  ok(got(ids.normal) && got(ids.urgent) && got(ids.late) && got(ids.next) && got(ids.done), 'hoy, vencidas, hechas hoy y próximos días', w.tasks.map((t) => t.text));
  ok(!got(ids.far) && !got(ids.nodate) && !got(ids.oldDone), 'no las lejanas, las sin fecha ni las hechas otro día', w.tasks.map((t) => t.text));
  const urg = got(ids.urgent), nor = got(ids.normal);
  ok(urg.o < nor.o && urg.prio === 'danger' && urg.time === '23:58' && urg.tl === '23:58', 'en el orden de la app: lo urgente primero, con su hora', { urg, nor });
  ok(got(ids.done).done === true && got(ids.done).on === w.day && got(ids.next).date > w.day, 'las hechas, marcadas (con el día); las próximas, con su fecha', { done: got(ids.done), next: got(ids.next) });
  ok(got(ids.lateDoneToday) && got(ids.lateDoneToday).done && got(ids.lateDoneToday).on === w.day, 'una vencida completada hoy cuenta entre las hechas hoy', got(ids.lateDoneToday));

  /* 2. Lo marcado en el widget vuelve a la app (con el día en que se marcó) */
  const ayer = await p.evaluate(() => Whider.U.addDays(Whider.U.today(), -1));
  await p.evaluate((x) => {
    window.__queue = JSON.stringify([
      { id: x.late, done: true, at: Date.now() - 86400000 },
      { id: x.done, done: false, at: Date.now() },
      { id: 'no-existe', done: true, at: Date.now() }
    ]);
    // La app vuelve a primer plano
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, ids);
  await sleep(1200);
  const st = await p.evaluate((x) => {
    const S = Whider.State, a = S.find(x.late), d = S.find(x.done);
    return { lateDone: a.done, doneOn: a.doneOn, undone: !d.done, q: window.__queue, byDay: S.doneByDay() };
  }, ids);
  ok(st.lateDone && st.doneOn === ayer, 'completada en el widget ayer: cuenta para ayer', st);
  ok(st.undone, 'deshecha en el widget: vuelve a estar pendiente', st);
  ok(st.q === '[]', 'la cola del widget queda vacía', st.q);
  ok(st.byDay[ayer] >= 1, 'el seguimiento de completadas lo cuenta ese día', st.byDay);
  w = await p.evaluate(() => window.__widget[window.__widget.length - 1]);
  ok(got(ids.late) === undefined && got(ids.done) && got(ids.done).done === false, 'y el widget recibe la lista al día', w.tasks.map((t) => [t.text, t.done]));

  /* 3. Abrir desde el widget y los accesos directos */
  const opened = await p.evaluate((x) => {
    const out = {};
    const E = Whider.Editor.open, Q = Whider.QuickAdd.open;
    Whider.Editor.open = function (id, preset) { out.editor = id; return E.call(this, id, preset); };
    Whider.QuickAdd.open = function (preset) { out.quick = preset; return Q.call(this, preset); };
    out.task = Whider.App.openTask(x.urgent);
    return out;
  }, ids);
  await sleep(600);
  const sheet = await p.evaluate(() => { const t = document.querySelector('#sheetRoot textarea.title'); return t ? t.value : ''; });
  ok(opened.task === true && opened.editor === ids.urgent && sheet === 'Entregar el informe', 'tocar una tarea la abre', { opened, sheet });
  await p.evaluate(() => { for (let i = 0; i < 6 && Whider.Sheet.closeTop(); i++); });
  await sleep(400);
  const quick = await p.evaluate(() => {
    const out = {};
    const Q = Whider.QuickAdd.open;
    Whider.QuickAdd.open = function (preset) { out.preset = preset; return Q.call(this, preset); };
    out.r = Whider.App.openScreen('newtoday');
    return out;
  });
  ok(quick.r === true && quick.preset && quick.preset.date === (await p.evaluate(() => Whider.U.today())), 'el + del widget crea una tarea para hoy', quick);
  await p.evaluate(() => { for (let i = 0; i < 6 && Whider.Sheet.closeTop(); i++); });
  await sleep(400);
  const cal = await p.evaluate(() => ({ r: Whider.App.openScreen('calendar'), now: Whider.State.activeScreen }));
  ok(cal.r === true && cal.now === 'calendar', 'el acceso directo Calendario abre el calendario', cal);
  const gone = await p.evaluate(() => ({ r: Whider.App.openTask('borrada'), now: Whider.State.activeScreen }));
  ok(gone.r === true && gone.now === 'home', 'una tarea que ya no existe: a Hoy', gone);

  /* 4. Ajustes → Widget */
  await p.evaluate(() => Whider.Settings.open('widget'));
  await sleep(700);
  const txt = await p.evaluate(() => document.querySelector('#sheetRoot').innerText);
  ok(/Qué tareas enseña/.test(txt) && /También las próximas/.test(txt) && /Mostrar las hechas/.test(txt), 'Ajustes → Widget', txt.slice(0, 300));
  await p.evaluate(() => { Whider.State.setSetting('widget.show', 'next'); Whider.State.setSetting('widget.done', false); });
  await sleep(1200);
  w = await p.evaluate(() => window.__widget[window.__widget.length - 1]);
  ok(w.show === 'next' && w.showDone === false, 'el widget recibe lo elegido', { show: w.show, showDone: w.showDone });

  ok(!errs.length, 'sin errores', errs);
  await ctx.close();
  await b.close();
  console.log(fails ? '\n' + fails + ' FALLOS' : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
