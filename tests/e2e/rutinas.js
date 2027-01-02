// Las rutinas en su tabla (js/ui/routines.js, js/screens/routines.js): crearlas escribiendo, marcar días con el ratón, el dedo y
// el teclado, la ficha con cómo vas, duplicar, eliminar y deshacer, las semanas de antes, y que todo siga ahí al volver a abrir.
const { HOY, pruebas, abrir, sleep } = require('./_nuevo');
const { ok, pasa } = pruebas('RUTINAS');

/** Lo que se ve en la tabla de la pantalla abierta: { Leer: '✓ / . …' } (✓ hecha, / por hacer, x sin hacer, > tocará, . no toca) */
const tabla = (p, donde = '.screen.active .rut') =>
  p.evaluate((donde) => {
    const de = { done: '✓', due: '/', missed: 'x', next: '>' };
    const out = {};
    for (const tr of document.querySelector(donde).querySelectorAll('tbody .rut-row')) {
      const dias = [...tr.querySelectorAll('.rut-day')].map((td) => {
        const m = td.querySelector('.rut-mark');
        return m ? de[Object.keys(de).find((k) => m.classList.contains(k))] : '.';
      });
      out[tr.querySelector('.rut-t').textContent] = dias.join('');
    }
    return out;
  }, donde);
/** El día (0 = lunes) de la rutina con ese nombre, en la tabla de la pantalla abierta */
const dia = (p, nombre, n, donde = '.screen.active') =>
  p.locator(donde + ' .rut-row', { hasText: nombre }).locator('.rut-day').nth(n).locator('button');
/** Guardadas de verdad: las tareas con ese texto, las pendientes y las hechas */
const guardadas = (p, texto) =>
  p.evaluate((t) => {
    const de = Whider.State.tasks.filter((x) => x.text === t);
    return { pendientes: de.filter((x) => !x.done).map((x) => x.date), hechas: de.filter((x) => x.done).map((x) => x.doneOn).sort() };
  }, texto);
/** Dos rutinas de hace dos semanas: «Leer» cada día y «Entrenar» lunes, miércoles y viernes */
async function pon(p) {
  await p.evaluate(() => {
    const R = Whider.Routines,
      S = Whider.State;
    const hace = Date.now() - 14 * 86400000;
    for (const [text, days, time] of [['Leer', [0, 1, 2, 3, 4, 5, 6], null], ['Entrenar', [1, 3, 5], '07:30']]) {
      const t = R.create({ text, days, time });
      S.updateTask(t.id, { createdAt: hace, warn: false });
    }
    Whider.Router.refresh();
  });
  await sleep(350);
}

/* 1. Ordenador: crear, marcar con el ratón y el teclado, deshacer, y la ficha */
async function ordenador(b) {
  const p = await abrir(b);
  const vacia = await p.locator('.screen.active .rut-none').innerText();
  ok(/Lo que haces cada día/.test(vacia), 'sin ninguna, la tabla dice para qué es', vacia);

  // Escribir la primera: los días y la hora salen de lo que se escribe
  await p.click('.screen.active .rut-add');
  await p.waitForFunction(() => document.activeElement && document.activeElement.classList.contains('rut-in'));
  await p.keyboard.type('Leer de lunes a viernes a las 21:00');
  const elegido = await p.evaluate(() => ({
    dias: [...document.querySelectorAll('.screen.active .rut-pick')].map((x) => (x.getAttribute('aria-pressed') === 'true' ? 1 : 0)).join(''),
    hora: document.querySelector('.screen.active .rut-time').innerText.trim()
  }));
  ok(elegido.dias === '1111100' && elegido.hora === '21:00', 'al escribir se marcan los días y la hora', elegido);
  const sitio = await p.evaluate(() => {
    const th = [...document.querySelectorAll('.screen.active .rut thead .rut-day')].map((x) => x.getBoundingClientRect());
    const pk = [...document.querySelectorAll('.screen.active .rut-pick')].map((x) => x.getBoundingClientRect());
    return Math.max(...th.map((r, i) => Math.abs(r.left + r.width / 2 - pk[i].left - pk[i].width / 2)));
  });
  ok(sitio < 2, 'los días para elegir, debajo de sus columnas', sitio);
  await p.keyboard.press('Enter');
  await sleep(400);
  ok((await tabla(p)).Leer === '..../..', 'con Intro queda en la tabla, desde hoy', await tabla(p));
  ok(await p.evaluate(() => document.activeElement.classList.contains('rut-in') && !document.activeElement.value), 'y se puede escribir la siguiente');
  await p.keyboard.type('Entrenar los lunes, miércoles y viernes');
  await p.keyboard.press('Enter');
  await sleep(400);
  await p.keyboard.press('Escape');
  await sleep(300);
  ok((await p.locator('.screen.active .rut-in').count()) === 0 && Object.keys(await tabla(p)).join() === 'Leer,Entrenar', 'Escape la cierra', await tabla(p));

  // Marcar hoy con el ratón; otro clic lo quita
  await dia(p, 'Leer', 4).click();
  await sleep(450);
  ok((await tabla(p)).Leer === '....✓..', 'un clic en hoy la marca', await tabla(p));
  let g = await guardadas(p, 'Leer');
  ok(g.pendientes.join() === '2027-01-18' && g.hechas.join() === HOY, 'y la siguiente queda para el lunes', g);
  await dia(p, 'Leer', 4).click();
  await sleep(450);
  g = await guardadas(p, 'Leer');
  ok((await tabla(p)).Leer === '..../..' && g.pendientes.join() === HOY && !g.hechas.length, 'otro clic la deja como estaba, sin repetirla', g);

  // Sin las de la tabla repetidas debajo
  const abajo = await p.evaluate(() => [...document.querySelectorAll('#screen-home .task .task-title')].map((x) => x.textContent));
  ok(!abajo.includes('Leer') && !abajo.includes('Entrenar'), 'lo que está en la tabla no se repite en «Por hacer»', abajo);

  // Con el teclado: el nombre y hoy están en el recorrido del tabulador; con las flechas, el resto
  await p.evaluate(() => {
    const S = Whider.State;
    S.tasks.filter((t) => !t.done).forEach((t) => S.updateTask(t.id, { createdAt: Date.now() - 14 * 86400000 }));
    Whider.Router.refresh();
  });
  await sleep(350);
  ok((await tabla(p)).Leer === 'xxxx/..' && (await tabla(p)).Entrenar === 'x.x./..', 'los días que ya pasaron sin hacer se ven', await tabla(p));
  await p.locator('.screen.active .rut-open').first().focus();
  await p.keyboard.press('Tab');
  const enHoy = await p.evaluate(() => document.activeElement.getAttribute('aria-label'));
  ok(/^Leer, .*15 de enero$/.test(enHoy), 'el tabulador va del nombre al día de hoy', enHoy);
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('Space');
  await sleep(450);
  ok((await tabla(p)).Leer === 'xxx✓/..', 'con la flecha se va a ayer y la barra espaciadora lo marca', await tabla(p));
  const sigue = await p.evaluate(() => document.activeElement.getAttribute('aria-label') + ' ' + document.activeElement.getAttribute('aria-pressed'));
  ok(/14 de enero true$/.test(sigue), 'sin perder el sitio', sigue);
  await p.keyboard.press('ArrowDown');
  ok(await p.evaluate(() => !!document.activeElement.closest('.rut-row')), 'la flecha hacia abajo, a otra rutina o se queda donde está');
  await p.keyboard.press('Home');
  ok(await p.evaluate(() => document.activeElement.classList.contains('rut-open')), 'Inicio lleva al nombre');
  g = await guardadas(p, 'Leer');
  ok(g.pendientes.join() === HOY && g.hechas.join() === '2027-01-14', 'marcar un día de antes no mueve la de hoy', g);

  // La ficha
  await p.locator('.screen.active .rut-open', { hasText: 'Leer' }).click();
  await p.waitForSelector('.sheet-layer.open .sheet.routine');
  await sleep(300);
  await p.locator('.sheet.routine .cell-input.title').fill('Leer un rato');
  await p.locator('.sheet.routine .cell-input.note').fill('Antes de dormir');
  await p.locator('.sheet.routine .rut-days .rut-pick').nth(5).click();
  await sleep(700);
  let t = await p.evaluate(() => {
    const r = Whider.Routines.list().find((x) => x.name === 'Leer un rato');
    return r && { dias: r.days.join(''), notas: r.task.notes, hora: r.task.time };
  });
  ok(t && t.dias === '123456' && t.notas === 'Antes de dormir' && t.hora === '21:00', 'el nombre, la descripción y los días se guardan solos', t);
  ok(/Lunes|lunes/.test(await p.locator('.sheet.routine .cell-sub').first().innerText()), 'y lo dice con palabras');
  await p.locator('.sheet.routine .cell', { hasText: 'Hora' }).first().click();
  await sleep(400);
  ok(await p.locator('.menu.clk-pop .clk').isVisible(), 'la hora se elige con el selector de WHIDER');
  await p.keyboard.press('Escape');
  await sleep(350);
  const cifras = await p.locator('.sheet.routine .rut-fig').allInnerTexts();
  ok(cifras.length >= 2 && /esta semana/.test(cifras[0]), 'cómo vas: la semana y las últimas cuatro', cifras);
  await p.locator('.sheet.routine .rut-progress .rut-row').first().locator('.rut-day').nth(2).locator('button').click();
  await sleep(450);
  ok((await p.evaluate(() => Object.keys(Whider.Routines.list().find((r) => r.name === 'Leer un rato').marks).sort().join())) === '2027-01-13,2027-01-14', 'y desde ahí se corrige un día suelto');

  // Duplicar desde la ficha y eliminar con «Deshacer»
  await p.locator('.sheet.routine .sheet-foot .btn', { hasText: 'Más' }).click();
  await p.locator('.menu-item', { hasText: 'Duplicar' }).click();
  await sleep(600);
  ok(Object.keys(await tabla(p)).includes('Leer un rato (copia)'), 'duplicar deja otra igual', Object.keys(await tabla(p)));
  await p.locator('.screen.active .rut-open', { hasText: '(copia)' }).click({ button: 'right' });
  await p.locator('.menu-item', { hasText: 'Eliminar' }).click();
  await p.locator('.alert button', { hasText: 'Eliminar' }).click();
  await sleep(500);
  ok(!Object.keys(await tabla(p)).includes('Leer un rato (copia)'), 'con el clic derecho se elimina');
  await p.locator('.toast button', { hasText: 'Deshacer' }).click();
  await sleep(450);
  ok(Object.keys(await tabla(p)).includes('Leer un rato (copia)'), 'y se puede deshacer');

  // Todo sigue al volver a abrir
  const antes = await tabla(p);
  await sleep(700);
  await p.reload();
  await p.waitForFunction(() => window.Whider && Whider.Editor && document.querySelector('.screen.active .rut-row'));
  await sleep(300);
  ok(JSON.stringify(await tabla(p)) === JSON.stringify(antes), 'al volver a abrir, la tabla sigue igual', [antes, await tabla(p)]);
  ok(!p.errs.length, 'ordenador: sin errores', p.errs);
  await p.context().close();
}

/* 2. Móvil: con el dedo; cabe; y Tareas → Rutinas con las semanas de antes */
async function movil(b) {
  const p = await abrir(b, { movil: true });
  await pon(p);
  const m = await p.evaluate(() => {
    const t = document.querySelector('.screen.active .rut-table').getBoundingClientRect();
    const d = [...document.querySelectorAll('.screen.active .rut-day button')].map((x) => x.getBoundingClientRect());
    return {
      cabe: t.left >= 0 && t.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth,
      ancho: Math.min(...d.map((r) => r.width)),
      alto: Math.min(...d.map((r) => r.height)),
      corta: [...document.querySelectorAll('.screen.active .rut-t')].filter((x) => x.scrollWidth > x.clientWidth + 1).length
    };
  });
  ok(m.cabe && !m.corta, 'la semana entera cabe en el móvil', m);
  ok(m.ancho >= 30 && m.alto >= 44, 'y cada día se toca bien', m);
  await dia(p, 'Leer', 4).tap();
  await sleep(450);
  ok((await tabla(p)).Leer === 'xxxx✓>>', 'un toque marca hoy', await tabla(p));

  await p.evaluate(() => Whider.Router.go('tasks'));
  await sleep(450);
  await p.locator('.screen.active .twin', { hasText: 'Rutinas' }).tap();
  await sleep(500);
  ok(await p.evaluate(() => Whider.State.activeScreen === 'routines' && document.querySelector('.tab[data-go="tasks"]').classList.contains('active')), 'Tareas y Rutinas son pantallas hermanas');
  const pie = await p.locator('.screen.active .rut tfoot .rut-day').allInnerTexts();
  ok(pie.join('|') === '0/2|0/1|0/2|0/1|1/2||', 'debajo, lo hecho cada día', pie);
  await p.locator('.screen.active .rut-steps button').first().tap();
  await sleep(450);
  ok(/semana pasada/i.test(await p.locator('.screen.active .rut-nav b').innerText()), 'se puede ir a la semana pasada');
  ok((await tabla(p)).Entrenar === 'x.x.x..', 'con lo que se hizo y lo que no', await tabla(p));
  await dia(p, 'Entrenar', 0).tap();
  await sleep(450);
  ok((await tabla(p)).Entrenar === '✓.x.x..' && (await guardadas(p, 'Entrenar')).hechas.join() === '2027-01-04', 'y apuntar lo de un día de esa semana', await tabla(p));
  await p.goBack().catch(() => {});
  await sleep(500);
  ok(/Esta semana/.test(await p.locator('.screen.active .rut-nav b').innerText()), 'Atrás vuelve a esta semana');

  // El «+» del centro, en Rutinas, escribe una rutina
  await p.locator('#fab').tap();
  await sleep(500);
  ok((await p.locator('.screen.active .rut-in').count()) === 1, 'aquí el «+» añade una rutina');
  await p.locator('.screen.active .rut-in').fill('Estirar los martes y jueves a las 8');
  await sleep(200);
  await p.locator('.screen.active .rut-write .cp-send').tap();
  await sleep(450);
  const e = await p.evaluate(() => {
    const r = Whider.Routines.list().find((x) => x.name === 'Estirar');
    return r && r.days.join('') + ' ' + r.task.time;
  });
  ok(e === '24 08:00', '«los martes y jueves a las 8» se entiende', e);
  ok(!p.errs.length, 'móvil: sin errores', p.errs);
  await p.context().close();
}

/* 3. La rutina se abre igual desde cualquier sitio, y deshacer una hecha no deja dos */
async function desdeTodas(b) {
  const p = await abrir(b);
  await pon(p);
  await p.evaluate((hoy) => Whider.Routines.mark(Whider.Routines.list().find((r) => r.name === 'Entrenar').id, hoy, true), HOY);
  await sleep(400);
  const hecha = await p.evaluate(() => Whider.State.tasks.find((t) => t.text === 'Entrenar' && t.done).id);
  await p.evaluate((id) => Whider.Editor.open(id), hecha);
  await sleep(400);
  ok((await p.locator('.sheet-layer.open .sheet.routine .cell-input.title').inputValue()) === 'Entrenar', 'abrir una ya hecha abre su rutina');
  await p.locator('.sheet.routine .sheet-foot .btn', { hasText: 'Más' }).click();
  await p.locator('.menu-item', { hasText: 'Importancia' }).click();
  await sleep(600);
  ok((await p.locator('.sheet-layer.open .sheet.routine').count()) === 0 && (await p.locator('.sheet-layer.open').count()) === 1, '«Importancia, subtareas y avisos…» abre el editor completo');
  await p.evaluate(() => Whider.Sheet.closeTop());
  await sleep(500);
  await p.evaluate(() => Whider.Sidebar.openView({ type: 'smart', id: 'done' }));
  await sleep(500);
  await p.locator('#screen-tasks .task', { hasText: 'Entrenar' }).locator('.check').first().click();
  await sleep(700);
  const g = await guardadas(p, 'Entrenar');
  ok(g.pendientes.join() === HOY && !g.hechas.length, 'quitarle el ✓ en «Completadas» la deja otra vez para hoy, sin repetirla', g);

  // Dos iguales: se dice y se ofrece quitar una
  await p.evaluate(() => {
    Whider.Router.go('home');
    Whider.Routines.create({ text: 'Leer', days: [0, 1, 2, 3, 4, 5, 6] });
  });
  await sleep(500);
  ok(/está dos veces/.test(await p.locator('.screen.active .rut-twin').innerText()), 'si hay dos iguales, lo dice');
  await p.locator('.rut-twin .link-btn', { hasText: 'Quitar una' }).click();
  await sleep(450);
  ok((await p.evaluate(() => Whider.Routines.list().filter((r) => r.name === 'Leer').length)) === 1 && !(await p.locator('.rut-twin').count()), 'y se quita una de las dos');
  ok(!p.errs.length, 'desde cualquier sitio: sin errores', p.errs);
  await p.context().close();
}

/* 4. En inglés */
async function ingles(b) {
  const p = await abrir(b, { idioma: 'en-US' });
  await p.click('.screen.active .rut-add');
  await p.waitForFunction(() => document.activeElement && document.activeElement.classList.contains('rut-in'));
  await p.keyboard.type('Read on Mondays and Thursdays at 9pm');
  await p.keyboard.press('Enter');
  await sleep(450);
  const r = await p.evaluate(() => {
    const x = Whider.Routines.list()[0];
    return { n: x.name, d: x.days.join(''), t: x.task.time, titulo: document.querySelector('.screen.active .rut-h b').textContent };
  });
  ok(r.n === 'Read' && r.d === '14' && r.t === '21:00' && r.titulo === 'Routines', 'en inglés también se entiende lo que escribes', r);
  ok(!p.errs.length, 'inglés: sin errores', p.errs);
  await p.context().close();
}

pasa([ordenador, movil, desdeTodas, ingles]);
