// El recuento del día en Inicio (js/ui/daycount.js), en lugar del calendario del mes: cuántas llevas, cuántas te quedan y de qué
// importancia, lo vencido y la semana.
const { HOY, pruebas, abrir, sleep } = require('./_nuevo');
const { ok, pasa } = pruebas('RECUENTO');

const mira = (p) =>
  p.evaluate(() => {
    const d = document.querySelector('.screen.active .dy');
    if (!d) return null;
    const cl = [...d.querySelectorAll('.dy-seg')].map((x) => x.getAttribute('class').replace('dy-seg ', ''));
    return {
      num: d.querySelector('.dy-num').innerText.replace(/\s+/g, ' '),
      dice: d.querySelector('.dy-h').textContent,
      leido: (d.querySelector('.sr-only') || {}).textContent,
      lineas: [...d.querySelectorAll('.dy-left li')].map((x) => x.textContent),
      tramos: cl.map((x) => x.split(' ')[0]).join(' '),
      nuevos: cl.filter((x) => / new/.test(x)).length,
      semana: [...d.querySelectorAll('.dy-day')].map((x) => x.getAttribute('aria-label')),
      dias: [...d.querySelectorAll('.dy-wd')].map((x) => x.textContent).join(''),
      hoy: [...d.querySelectorAll('.dy-day')].findIndex((x) => x.getAttribute('aria-current') === 'date')
    };
  });

/** Hoy: dos hechas (una era de otro día) y cinco por hacer. El lunes, tres hechas y una sin hacer. El sábado, dos */
async function pon(p) {
  await p.evaluate((hoy) => {
    const S = Whider.State,
      U = Whider.U;
    S.batch(() => {
      for (const [text, highlight] of [['Informe', 'danger'], ['Presupuesto', 'purple'], ['Llamar', 'star'], ['Pan', 'none'], ['Correo', 'none']])
        S.addTask({ text, highlight, date: hoy });
      S.setDone(S.addTask({ text: 'Regar', date: hoy }).id, true);
      S.setDone(S.addTask({ text: 'Del miércoles', date: '2027-01-13' }).id, true);
      for (const n of [1, 2, 3]) S.setDone(S.addTask({ text: 'Lunes ' + n, date: '2027-01-11' }).id, true, U.parse('2027-01-11').getTime() + 10 * 3600000);
      S.addTask({ text: 'Se quedó', date: '2027-01-11' });
      S.addTask({ text: 'Sábado 1', date: '2027-01-16' });
      S.addTask({ text: 'Sábado 2', date: '2027-01-16' });
    });
    Whider.Router.refresh();
  }, HOY);
  await sleep(350);
}
const completa = (p, texto) => p.locator('#screen-home .task', { hasText: texto }).locator('.check').click();

/* 1. Ordenador */
async function ordenador(b) {
  const p = await abrir(b);
  let m = await mira(p);
  ok(m && m.dice === 'Nada para hoy' && m.num === '0 tareas' && m.tramos === 'none', 'sin tareas: «Nada para hoy»', m);
  await pon(p);
  m = await mira(p);
  ok(m.num === '2 de 7' && m.dice === 'Te quedan 5 hoy' && m.leido === '2 de 7 hechas', 'llevas 2 de 7 y te quedan 5', m);
  ok(m.lineas.join() === '1 urgente,1 importante,1 destacada,2 normales,1 vencida', 'de qué importancia son, y lo vencido', m.lineas);
  ok(m.tramos === 'done done danger purple star none none', 'un tramo por tarea, con su color', m.tramos);
  ok(m.semana.length === 7 && m.dias === 'LMXJVSD' && m.hoy === 4, 'la semana, con hoy señalado', m);
  ok(/^Lunes, 11 de enero: 3 de 4 hechas$/.test(m.semana[0]) && /: 2 tareas$/.test(m.semana[5]) && /: sin tareas$/.test(m.semana[6]), 'cada día, sus tareas', m.semana);
  const sitio = await p.evaluate(() => {
    const d = document.querySelector('.dy').getBoundingClientRect(),
      c = document.querySelector('#screen-home .composer').getBoundingClientRect();
    return { aLaDerecha: d.left > c.right, arriba: Math.round(d.top - c.top), cal: document.querySelectorAll('#screen-home .mini-cal').length };
  });
  ok(sitio.aLaDerecha && Math.abs(sitio.arriba) < 40 && !sitio.cal, 'arriba a la derecha, donde estaba el calendario', sitio);

  await completa(p, 'Informe');
  await sleep(700);
  m = await mira(p);
  ok(m.num === '3 de 7' && m.dice === 'Te quedan 4 hoy' && m.nuevos === 1, 'al completar una, el recuento sube y su tramo se nota', m);

  await p.locator('.dy-day').nth(5).click();
  await sleep(450);
  const cal = await p.evaluate(() => [Whider.State.activeScreen, Whider.State.ui.calSelected]);
  ok(cal.join() === 'calendar,2027-01-16', 'tocar un día lo abre en el calendario', cal);
  await p.evaluate(() => Whider.Router.go('home'));
  await sleep(300);
  await p.click('.dy-late');
  await sleep(450);
  ok(await p.evaluate(() => Whider.State.activeScreen === 'tasks' && /Se quedó/.test(document.querySelector('#screen-tasks').textContent)), 'y lo vencido lleva a sus tareas');

  await p.evaluate((hoy) => {
    Whider.Router.go('home');
    const S = Whider.State;
    S.batch(() => S.tasks.filter((t) => t.date === hoy && !t.done).forEach((t) => S.setDone(t.id, true)));
  }, HOY);
  await sleep(500);
  m = await mira(p);
  ok(m.dice === 'Todo hecho por hoy' && m.num === '7 de 7' && m.tramos === 'done', 'con todo hecho, el anillo se cierra', m);
  await p.evaluate((hoy) => {
    const S = Whider.State;
    S.batch(() => {
      for (let i = 0; i < 20; i++) S.addTask({ text: 'Tarea ' + i, date: hoy, highlight: i % 2 ? 'none' : 'star' });
    });
  }, HOY);
  await sleep(500);
  m = await mira(p);
  ok(m.num === '7 de 27' && m.tramos === 'done star none', 'con muchas, un tramo por grupo', m);
  ok(!p.errs.length, 'ordenador: sin errores', p.errs);
  await p.context().close();
}

/* 2. Móvil: lo primero de Inicio; la semana desde el domingo; y se puede quitar en Ajustes */
async function movil(b) {
  const p = await abrir(b, { movil: true, ajustes: { weekStart: 0 } });
  await pon(p);
  const s = await p.evaluate(() => {
    const d = document.querySelector('.dy').getBoundingClientRect(),
      c = document.querySelector('#screen-home .composer').getBoundingClientRect();
    return {
      antes: d.bottom <= c.top,
      cabe: d.left >= 0 && d.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth,
      dias: Math.min(...[...document.querySelectorAll('.dy-day')].map((x) => Math.min(x.getBoundingClientRect().width, x.getBoundingClientRect().height)))
    };
  });
  ok(s.antes && s.cabe, 'en el móvil, lo primero de Inicio', s);
  ok(s.dias >= 40, 'los días, fáciles de tocar', s.dias);
  const m = await mira(p);
  ok(m.dias === 'DLMXJVS' && m.hoy === 5, 'la semana empieza donde se haya elegido', m);
  await p.evaluate(() => Whider.Settings.open('home'));
  await sleep(600);
  const filas = (await p.locator('.sheet-layer.open .cell-title, .screen .settings .cell-title').allInnerTexts()).map((x) => x.trim());
  ok(filas.includes('Recuento del día') && !filas.includes('Calendario del mes'), 'en Ajustes → Inicio, el recuento en lugar del calendario', filas);
  await p.locator('.cell:has-text("Recuento del día") .switch').first().click();
  await p.evaluate(() => Whider.Sheet.closeTop());
  await sleep(600);
  await p.evaluate(() => Whider.Router.refresh());
  await sleep(300);
  ok((await mira(p)) === null, 'y ahí se quita');
  ok(!p.errs.length, 'móvil: sin errores', p.errs);
  await p.context().close();
}

/* 3. La 1.0 sigue igual: el calendario del mes */
async function antes(b) {
  const p = await abrir(b, { next: false });
  await pon(p);
  ok((await mira(p)) === null && (await p.locator('#screen-home .mini-cal').count()) === 1, 'en la 1.0, el calendario del mes');
  ok(!p.errs.length, '1.0: sin errores', p.errs);
  await p.context().close();
}

pasa([ordenador, movil, antes]);
