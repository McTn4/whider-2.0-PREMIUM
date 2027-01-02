// Cómo va el día, arriba en Inicio (js/ui/daycount.js): la W que se va dibujando con lo que haces, cuántas llevas y lo urgente o
// importante que queda. Y la línea para apuntar (js/ui/quickadd.js: line), que dice lo que ha entendido.
const { HOY, pruebas, abrir, sleep } = require('./_nuevo');
const { ok, pasa } = pruebas('RECUENTO');

const mira = (p) =>
  p.evaluate(() => {
    const d = document.querySelector('.screen.active .dl');
    if (!d) return null;
    const on = d.querySelector('.mk-w-now'),
      raya = on && parseFloat(getComputedStyle(on).strokeDasharray);
    return {
      n: d.querySelector('.dl-n').textContent,
      sub: d.querySelector('.dl-sub').textContent,
      queda: [...d.querySelectorAll('.dl-left span')].map((x) => x.textContent).join(', '),
      w: d.querySelector('svg') ? d.querySelector('svg').getBoundingClientRect().width > 40 : false,
      hecho: raya
    };
  });

/** Hoy: dos hechas (una era de otro día) y cinco por hacer; una vencida */
async function pon(p) {
  await p.evaluate((hoy) => {
    const S = Whider.State;
    S.batch(() => {
      for (const [text, highlight] of [
        ['Informe', 'danger'],
        ['Presupuesto', 'purple'],
        ['Llamar', 'star'],
        ['Pan', 'none'],
        ['Correo', 'none']
      ])
        S.addTask({ text, highlight, date: hoy });
      S.setDone(S.addTask({ text: 'Regar', date: hoy }).id, true);
      S.setDone(S.addTask({ text: 'Del miércoles', date: '2027-01-13' }).id, true);
      S.addTask({ text: 'Se quedó', date: '2027-01-11' });
    });
    Whider.Router.refresh();
  }, HOY);
  await sleep(350);
}
const completa = (p, texto) => p.locator('#screen-home .task', { hasText: texto }).locator('.check').click();

/* 1. Ordenador: la cuenta */
async function ordenador(b) {
  const p = await abrir(b);
  let m = await mira(p);
  ok(m && m.n === 'Nada para hoy' && /15 de enero/.test(m.sub) && m.w, 'sin tareas: «Nada para hoy» y la fecha', m);
  await pon(p);
  m = await mira(p);
  ok(m.n === '2 de 7' && m.queda === '1 urgente, 1 importante', 'llevas 2 de 7, y lo que no puede esperar', m);
  ok(/1 con retraso/.test(await p.locator('#screen-home .todo-sec').innerText()), 'lo vencido se dice en «Por hacer»');
  const antes = m.hecho;
  await completa(p, 'Informe');
  await sleep(900);
  m = await mira(p);
  ok(m.n === '3 de 7' && m.queda === '1 importante' && m.hecho !== antes, 'al completar una, la cuenta sube y la W avanza', [antes, m]);
  await p.evaluate((hoy) => {
    const S = Whider.State;
    S.batch(() => S.tasks.filter((t) => t.date === hoy && !t.done).forEach((t) => S.setDone(t.id, true)));
  }, HOY);
  await sleep(900);
  m = await mira(p);
  ok(m.n === 'Día completo' && /^7 hechas · /.test(m.sub) && !m.queda, 'con todo hecho, el día está completo', m);
  ok(!p.errs.length, 'ordenador: sin errores', p.errs);
  await p.context().close();
}

/* 2. Móvil: lo primero de Inicio, y se puede quitar en Ajustes */
async function movil(b) {
  const p = await abrir(b, { movil: true });
  await pon(p);
  const s = await p.evaluate(() => {
    const d = document.querySelector('.dl').getBoundingClientRect(),
      c = document.querySelector('#screen-home .al').getBoundingClientRect();
    return { antes: d.bottom <= c.top, cabe: d.left >= 0 && d.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth };
  });
  ok(s.antes && s.cabe, 'en el móvil, lo primero de Inicio', s);
  await p.evaluate(() => Whider.Settings.open('home'));
  await sleep(600);
  const filas = (await p.locator('.sheet-layer.open .cell-title').allInnerTexts()).map((x) => x.trim());
  ok(filas.includes('Recuento del día') && filas.includes('Rutinas') && !filas.includes('Calendario del mes'), 'en Ajustes → Inicio, el recuento y las rutinas', filas);
  await p.locator('.cell:has-text("Recuento del día") .switch').first().click();
  await p.evaluate(() => Whider.Sheet.closeTop());
  await sleep(600);
  await p.evaluate(() => Whider.Router.refresh());
  await sleep(300);
  ok((await mira(p)) === null, 'y ahí se quita');
  ok(!p.errs.length, 'móvil: sin errores', p.errs);
  await p.context().close();
}

/* 3. Apuntar: lo que se escribe se entiende, se ve y se puede cambiar a mano */
async function apuntar(b) {
  const p = await abrir(b, { movil: true });
  const chips = () => p.locator('#screen-home .al .chip').evaluateAll((l) => l.map((x) => x.getAttribute('data-kind') + ':' + x.innerText.trim() + (x.classList.contains('on') ? '*' : '')));
  const campo = p.locator('#screen-home .al input');
  await campo.tap();
  await campo.pressSequentially('Llamar a Ana mañana a las 10 !!');
  await sleep(250);
  const c = await chips();
  ok(c.includes('date:Mañana*') && c.includes('time:10:00*') && c.includes('prio:Importante*'), 'mientras escribes, dice lo que entiende', c);
  await p.locator('#screen-home .al .chip[data-kind="time"]').tap();
  await sleep(400);
  ok((await p.locator('.clk').count()) > 0, 'la hora se cambia con el selector de WHIDER');
  await p.evaluate(() => (Whider.Menu.isOpen() ? Whider.Menu.close() : Whider.Sheet.closeTop()));
  await sleep(400);
  await p.locator('#screen-home .al .al-send').tap();
  await sleep(450);
  const t = await p.evaluate(() => {
    const x = Whider.State.tasks.find((y) => y.text === 'Llamar a Ana');
    return x && [x.date, x.time, x.highlight].join(' ');
  });
  ok(t === '2027-01-16 10:00 purple', 'y así se guarda', t);
  ok(/Apuntada: mañana/.test(await p.locator('.toast').last().innerText()), 'como no es para hoy, dice dónde ha quedado');
  ok((await campo.inputValue()) === '', 'y la línea queda lista para otra');
  await campo.fill('A medias');
  await p.evaluate(() => Whider.Router.go('tasks'));
  await sleep(300);
  await p.evaluate(() => Whider.Router.go('home'));
  await sleep(300);
  ok((await p.locator('#screen-home .al input').inputValue()) === 'A medias', 'lo que dejas a medias sigue ahí al volver');
  ok(!p.errs.length, 'apuntar: sin errores', p.errs);
  await p.context().close();
}

/* 4. Con lo nuevo apagado, el calendario del mes de siempre */
async function antes(b) {
  const p = await abrir(b, { next: false });
  await pon(p);
  ok((await mira(p)) === null && (await p.locator('#screen-home .mini-cal').count()) === 1, 'apagado, el calendario del mes');
  ok(!p.errs.length, 'apagado: sin errores', p.errs);
  await p.context().close();
}

pasa([ordenador, movil, apuntar, antes]);
