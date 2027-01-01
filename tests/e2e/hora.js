// La hora de las tareas con el selector de WHIDER (js/ui/timepicker.js), en todos los sitios donde se elige: la ficha, «Nueva
// tarea», varias a la vez y las horas de silencio. Con toques, escribiéndola y con el teclado; con reloj de 24 y de 12 horas.
const { pruebas, abrir, sleep } = require('./_nuevo');
const { ok, pasa } = pruebas('HORA');

const MANANA = '2027-01-16';
/** Lo que enseña el selector que está a la vista */
const mira = (p) =>
  p.evaluate(() => {
    const c = [...document.querySelectorAll('.clk')].filter((x) => x.offsetParent)[0];
    if (!c) return null;
    const t = (s) => [...c.querySelectorAll(s)].map((x) => x.textContent.trim());
    return {
      hora: c.querySelectorAll('.clk-field')[0].value + ':' + c.querySelectorAll('.clk-field')[1].value,
      elegida: t('.clk-n:not(.min).selected'),
      minutos: t('.clk-n.min.selected'),
      aro: t('.clk-n.today'),
      pasadas: t('.clk-n.past').length,
      nota: c.querySelector('.clk-note').textContent,
      mitad: t('.clk-half button.on')
    };
  });
const hora = (p, n) => p.locator('.clk:visible .clk-n:not(.min)').nth(n);
const minuto = (p, n) => p.locator('.clk:visible .clk-n.min').nth(n / 5);
const foco = (p) => p.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.className);

/* 1. Ordenador · la ficha de la tarea: se toca, se escribe y se mueve con las flechas */
async function ficha(b) {
  const p = await abrir(b, {
    tareas: {
      a: { text: 'Informe', date: '2027-01-15' },
      b: { text: 'Médico', date: '2027-01-15', time: '12:30', highlight: 'purple' },
      c: { text: 'Llamar', date: '2027-01-15', time: '12:00' },
      d: { text: 'Leer', date: '2027-01-10', time: '22:00', repeat: 'daily' },
      e: { text: 'Otra cosa', date: MANANA, time: '18:00', highlight: 'danger' }
    }
  });
  await p.evaluate((id) => Whider.Editor.open(id), p.ids.a);
  await sleep(450);
  ok((await p.locator('.sheet-layer.open input[type="time"]').count()) === 0, 'la ficha no usa el selector del navegador');
  ok((await mira(p)) === null, 'sin hora, el selector no ocupa sitio');
  await p.click('.sheet-layer.open .time-row .cell-main');
  await sleep(350);
  let m = await mira(p);
  ok(m && m.elegida.length === 1 && m.minutos.length === 1, 'al pedir la hora sale con una ya puesta', m);
  ok(m.aro.join() === '10' && m.pasadas === 10, 'la de ahora lleva un aro y las pasadas van en gris', m);
  ok((await foco(p)) === 'Hora', 'y queda lista para escribirla', await foco(p));
  const puntos = await p.evaluate(() =>
    [...document.querySelectorAll('.clk .clk-n:not(.min)')]
      .map((x, h) => [h, [...x.querySelectorAll('.cal-dots i')].map((i) => i.className).join(' '), x.getAttribute('aria-label')])
      .filter((x) => x[1] !== '' || /ya tienes/.test(x[2]))
  );
  ok(
    JSON.stringify(puntos.map((x) => x[0])) === '[12,22]' && /imp-purple/.test(puntos[0][1]) && /Médico · Llamar/.test(puntos[0][2]),
    'las horas con algo ese día llevan su punto (también lo que se repite), lo importante delante',
    puntos
  );

  await hora(p, 17).click();
  await minuto(p, 25).click();
  m = await mira(p);
  ok(m.hora === '17:25' && m.elegida.join() === '17' && m.minutos.join() === '25', 'un toque para la hora y otro para los minutos', m);
  ok(m.nota === 'En 7 h 5 min', 'dice cuánto falta', m.nota);
  ok((await p.textContent('.sheet-layer.open .time-row .cell-sub')).includes('17:25'), 'y la fila de la ficha se pone al día');
  await hora(p, 8).click();
  ok((await mira(p)).nota === 'Ya ha pasado', 'una hora que ya ha pasado se dice', await mira(p));

  // Escrita: los dos números seguidos, sin tocar nada más
  await p.click('.clk:visible .clk-field >> nth=0');
  await sleep(60);
  await p.keyboard.type('1723');
  m = await mira(p);
  ok(m.hora === '17:23' && m.elegida.join() === '17' && !m.minutos.length, 'se escribe «1723» y son las 17:23', m);
  await p.click('.clk:visible .clk-field >> nth=0');
  await sleep(60);
  await p.keyboard.type('945');
  ok((await mira(p)).hora.replace(/^0/, '') === '9:45', '«945» son las 9:45', await mira(p));
  await p.keyboard.press('ArrowUp');
  ok((await mira(p)).hora.endsWith(':46'), 'la flecha de arriba sube un minuto', await mira(p));
  // Deprisa y con la página ocupada: seleccionar todo al entrar en un campo llega tarde, y no puede borrar lo ya escrito
  await p.evaluate(() => { const st = window.setTimeout; window.__deprisa = () => { window.setTimeout = st; }; window.setTimeout = (f, ms, ...x) => st.call(window, f, ms || 80, ...x); });
  for (const [teclas, queda] of [['1942', '19:42'], ['257', '2:57']]) {
    await p.click('.clk:visible .clk-field >> nth=0');
    await sleep(150);
    await p.keyboard.type(teclas, { delay: 50 });
    await sleep(120);
    ok((await mira(p)).hora.replace(/^0/, '') === queda, 'con la página ocupada, «' + teclas + '» son las ' + queda, await mira(p));
  }
  await p.evaluate(() => window.__deprisa());
  await p.click('.clk:visible .clk-field >> nth=0');
  await sleep(60);
  await p.keyboard.type('23');
  await p.keyboard.press('Shift+Tab');
  await sleep(60);
  await p.keyboard.press('ArrowUp');
  ok((await mira(p)).hora.startsWith('00:'), 'después de las 23 vienen las 0', await mira(p));

  // Y otra vez en el campo donde ya se está (el ratón quita la selección, y en dos números no cabe otro)
  await p.click('.clk:visible .clk-field >> nth=1');
  await p.click('.clk:visible .clk-field >> nth=1');
  await sleep(60);
  await p.keyboard.type('05');
  await p.keyboard.press('End');
  await p.keyboard.type('38');
  ok((await mira(p)).hora === '00:38', 'un segundo clic en el campo deja escribir igual', await mira(p));

  // Con las flechas por la cuadrícula: se entra en ella con un solo tabulador
  await hora(p, 14).click();
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('ArrowDown');
  ok((await foco(p)).startsWith('21:00'), 'las flechas mueven por las horas', await foco(p));
  ok((await mira(p)).elegida.join() === '14', 'sin cambiarla hasta pulsar', await mira(p));
  await p.keyboard.press('Space');
  ok((await mira(p)).elegida.join() === '21', 'con la barra espaciadora se elige', await mira(p));
  const paradas = await p.evaluate(() => document.querySelectorAll('.clk .clk-n[tabindex="0"]').length);
  ok(paradas === 2, 'solo dos paradas del tabulador: las horas y los minutos', paradas);

  // Otro día: sin horas pasadas ni «en… h», con los puntos de ese día
  await p.evaluate(() => document.activeElement.blur());
  await p.click('.sheet-layer.open .cell:has(.cell-title:text-is("Fecha")) .cell-main');
  await sleep(300);
  await p.locator('.sheet-layer.open .cal-day:visible', { hasText: /^16$/ }).first().click();
  await sleep(250);
  if (!(await mira(p))) await p.click('.sheet-layer.open .time-row .cell-main');
  await sleep(350);
  m = await mira(p);
  ok(m.pasadas === 0 && !m.aro.length && m.nota === 'Mañana', 'para mañana no hay horas pasadas y dice el día', m);
  ok((await hora(p, 18).getAttribute('aria-label')).includes('Otra cosa'), 'y los puntos son los de ese día');

  // Intro cierra el selector y guarda
  await p.click('.clk:visible .clk-field >> nth=0');
  await sleep(60);
  await p.keyboard.type('1723');
  await p.keyboard.press('Enter');
  await sleep(200);
  ok((await mira(p)) === null && (await p.locator('.sheet-layer.open').count()) === 1, 'Intro cierra el selector, no la ficha');
  await p.locator('.sheet-layer.open button.btn.primary', { hasText: 'Guardar' }).click();
  await sleep(450);
  let t = await p.tarea('a');
  ok(t.time === '17:23' && t.date === MANANA, 'queda guardada', { time: t.time, date: t.date });
  await p.evaluate((id) => Whider.Editor.open(id), p.ids.a);
  await sleep(450);
  await p.click('.sheet-layer.open .time-row .switch');
  await p.locator('.sheet-layer.open button.btn.primary', { hasText: 'Guardar' }).click();
  await sleep(450);
  t = await p.tarea('a');
  ok(t.time === null && t.date === MANANA, 'con el interruptor se quita', { time: t.time, date: t.date });
  ok(!p.errs.length, 'ficha: sin errores', p.errs);
  await p.context().close();
}

/* 2. Móvil · «Nueva tarea»: en una hoja; sin día, la pone para hoy; y se puede quitar */
async function nueva(b) {
  const p = await abrir(b, { movil: true });
  await p.evaluate(() => Whider.QuickAdd.open());
  await sleep(500);
  await p.fill('.quick-add input[type="text"], .quick-add textarea', 'Comprar pan');
  const chip = p.locator('.quick-add .chips .chip').nth(1);
  ok((await chip.innerText()).trim() === 'Hora', 'botón «Hora»', await chip.innerText());
  await chip.click();
  await sleep(450);
  ok((await p.locator('.clk-sheet .clk').count()) === 1, 'se abre en una hoja');
  const caben = await p.evaluate(() => {
    const cs = [...document.querySelectorAll('.clk-sheet .clk-n')].map((x) => x.getBoundingClientRect());
    return {
      n: cs.length,
      ancho: Math.min(...cs.map((r) => r.width)),
      alto: Math.min(...cs.map((r) => r.height)),
      fuera: cs.filter((r) => r.left < 0 || r.right > innerWidth || r.bottom > innerHeight).length,
      teclado: document.activeElement.tagName
    };
  });
  ok(caben.n === 36 && caben.ancho >= 40 && caben.alto >= 40 && !caben.fuera, 'las 24 horas y los minutos, enteros y fáciles de tocar', caben);
  ok(caben.teclado !== 'INPUT', 'sin sacar el teclado', caben.teclado);
  await hora(p, 19).tap();
  await minuto(p, 30).tap();
  await p.locator('.clk-sheet button', { hasText: 'Listo' }).tap();
  await sleep(450);
  const botones = (await p.locator('.quick-add .chips .chip').allInnerTexts()).map((x) => x.trim());
  ok(botones[0] === 'Hoy' && botones[1] === '19:30', 'sin día, es para hoy', botones);
  await chip.click();
  await sleep(450);
  await p.locator('.clk-sheet button', { hasText: 'Quitar la hora' }).tap();
  await sleep(450);
  ok((await chip.innerText()).trim() === 'Hora', '«Quitar la hora»', await chip.innerText());
  await chip.click();
  await sleep(450);
  await hora(p, 20).tap();
  await p.locator('.clk-sheet button', { hasText: 'Listo' }).tap();
  await sleep(450);
  await p.locator('.quick-add input[type="text"], .quick-add textarea').first().press('Enter');
  await sleep(450);
  const t = await p.evaluate(() => Whider.State.tasks.filter((x) => x.text === 'Comprar pan').map((x) => [x.date, x.time])[0]);
  ok(JSON.stringify(t) === '["2027-01-15","20:00"]', 'la tarea se crea con esa hora', t);
  ok(!p.errs.length, 'nueva tarea: sin errores', p.errs);
  await p.context().close();
}

/* 3. Ordenador · varias a la vez (solo al «Aplicar») y las horas de silencio */
async function varias(b) {
  const p = await abrir(b, {
    tareas: {
      a: { text: 'Informe', date: '2027-01-15' },
      b: { text: 'Correo', date: MANANA, time: '09:00' },
      c: { text: 'Sin día' }
    }
  });
  await p.evaluate((ids) => {
    Whider.Router.go('tasks');
    Whider.Select.start(ids.a);
    Whider.Select.toggle(ids.b);
    Whider.Select.toggle(ids.c);
  }, p.ids);
  await sleep(400);
  const abre = async () => {
    await p.locator('.bulkbar button', { hasText: /^Hora$/ }).click();
    await sleep(300);
  };
  await abre();
  const aplicar = p.locator('.clk-pop button', { hasText: 'Aplicar' });
  ok(await aplicar.isDisabled(), 'sin elegir ninguna, «Aplicar» no se puede pulsar');
  const m = await mira(p);
  ok(!m.pasadas && !m.aro.length && !m.nota, 'con tareas de varios días, nada depende del día', m);
  await hora(p, 16).click();
  await minuto(p, 15).click();
  ok((await p.tarea('a')).time === null, 'nada cambia hasta aplicar');
  await aplicar.click();
  await sleep(350);
  const ts = [await p.tarea('a'), await p.tarea('b'), await p.tarea('c')].map((t) => t.date + ' ' + t.time);
  ok(ts.join() === `2027-01-15 16:15,${MANANA} 16:15,2027-01-15 16:15`, 'la hora, a las tres; la que no tenía día, hoy', ts);
  await p.evaluate((ids) => {
    Whider.Select.clear();
    Whider.Select.start(ids.a);
    Whider.Select.toggle(ids.b);
  }, p.ids);
  await sleep(300);
  await abre();
  await p.locator('.clk-pop button', { hasText: 'Sin hora' }).click();
  await sleep(300);
  ok((await p.tarea('a')).time === null && (await p.tarea('c')).time === '16:15', '«Sin hora» la quita de las elegidas');

  await p.evaluate(() => {
    Whider.Select.clear();
    Whider.State.setSetting('quietHours', Object.assign({}, Whider.State.settings.quietHours, { enabled: true }));
    Whider.Settings.open('alerts');
  });
  await sleep(600);
  const desde = p.locator('button.pill.accent').first();
  const antes = await desde.innerText();
  await desde.click();
  await sleep(300);
  await hora(p, 23).click();
  await minuto(p, 30).click();
  await p.locator('.clk-pop button', { hasText: 'Listo' }).click();
  await sleep(250);
  const q = await p.evaluate(() => Whider.State.settings.quietHours);
  ok(q.from === '23:30' && (await desde.innerText()) === '23:30', 'las horas de silencio, igual', { antes, q });
  ok(/: 23:30$/.test(await desde.getAttribute('aria-label')), 'y el botón dice qué hora es', await desde.getAttribute('aria-label'));
  ok(!p.errs.length, 'varias y silencio: sin errores', p.errs);
  await p.context().close();
}

/* 4. Con el reloj de 12 horas y en inglés */
async function doce(b) {
  const p = await abrir(b, {
    idioma: 'en-US',
    ajustes: { timeFormat: '12' },
    tareas: { a: { text: 'Report', date: '2027-01-15', time: '17:30' } }
  });
  await p.evaluate((id) => Whider.Editor.open(id), p.ids.a);
  await sleep(450);
  await p.click('.sheet-layer.open .time-row .cell-main');
  await sleep(350);
  let m = await mira(p);
  ok(m.hora === '5:30' && m.elegida.join() === '5' && m.mitad.join() === 'PM', 'las 17:30 son las 5:30 PM', m);
  const filas = await p.evaluate(() => [...document.querySelectorAll('.clk-lbl')].map((x) => x.textContent).filter(Boolean));
  ok(filas.length === 5, 'las cuatro partes del día y los minutos', filas);
  ok(!filas.some((x) => /madrugada|mañana|tarde|noche|minutos/i.test(x)), 'en inglés', filas);
  await p.locator('.clk-half button').first().click();
  ok((await mira(p)).elegida.length === 1 && (await p.locator('.clk-n.selected').first().getAttribute('aria-label')).startsWith('5 AM'), 'de PM a AM', await mira(p));
  await p.click('.clk:visible .clk-field >> nth=0');
  await sleep(60);
  await p.keyboard.type('715p');
  m = await mira(p);
  ok(m.hora === '7:15' && m.mitad.join() === 'PM', 'se escribe «715p» y son las 7:15 PM', m);
  await p.locator('.sheet-layer.open button.btn.primary', { hasText: 'Save' }).click();
  await sleep(450);
  ok((await p.tarea('a')).time === '19:15', 'guardada', (await p.tarea('a')).time);
  ok(!p.errs.length, '12 horas: sin errores', p.errs);
  await p.context().close();
}

/* 5. La 1.0 sigue igual: el selector del navegador */
async function antes(b) {
  const p = await abrir(b, { next: false, tareas: { a: { text: 'Informe', date: '2027-01-15' } } });
  await p.evaluate((id) => Whider.Editor.open(id), p.ids.a);
  await sleep(450);
  ok((await p.locator('.sheet-layer.open input[type="time"]').count()) === 1 && (await p.locator('.clk').count()) === 0, 'en la 1.0, el de siempre');
  ok(!p.errs.length, '1.0: sin errores', p.errs);
  await p.context().close();
}

pasa([ficha, nueva, varias, doce, antes]);
