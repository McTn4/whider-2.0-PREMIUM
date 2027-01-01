// Haciendo: la tarea en la que estás, con su contador (js/ui/doing.js). Se empieza en su fila, su menú o su ficha; se ve en la
// fila y en la píldora de arriba; solo una a la vez; y el tiempo se guarda al pausar, al completar y al cerrar la app.
const { HOY, pruebas, abrir, sleep } = require('./_nuevo');
const { ok, pasa } = pruebas('HACIENDO');

const fila = (p, k) => p.locator(`.screen.active .task[data-id="${p.ids[k]}"]`).first();
const boton = (p, k) => fila(p, k).locator('.dg-btn');
const meta = async (p, k) => (await fila(p, k).locator('.task-meta').innerText()).replace(/\s+/g, ' ').trim();
/** Los contadores a la vista, sin repetir */
const contadores = (p) => p.evaluate(() => [...new Set([...document.querySelectorAll('.dg-time')].map((n) => n.textContent))]);
const pildora = (p) => p.locator('.dg-pill:visible');
/** Los segundos que marca «12:04» */
const seg = (t) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0);
const elige = async (p, texto) => {
  await sleep(250);
  await p.locator('.menu .menu-item', { hasText: texto }).click();
  await sleep(350);
};
const TAREAS = {
  a: { text: 'Informe anual', date: HOY, highlight: 'purple' },
  b: { text: 'Correo a Marta', date: HOY },
  c: { text: 'Comprar pan', date: HOY }
};

/* 1. Ordenador · en la fila, en la píldora y en el menú */
async function ordenador(b) {
  const p = await abrir(b, { tareas: TAREAS });
  ok((await pildora(p).count()) === 0, 'sin ninguna en marcha no hay píldora');
  await boton(p, 'b').click();
  await sleep(350);
  const ini = await p.evaluate(() => ({
    primera: document.querySelector('#screen-home .todo-sec .task-title').textContent,
    marchas: document.querySelectorAll('#screen-home .task.running').length,
    boton: document.querySelector('#screen-home .task.running .dg-btn').getAttribute('aria-label')
  }));
  ok(ini.primera === 'Correo a Marta' && ini.marchas === 1, 'al empezarla pasa a ser la primera', ini);
  ok(ini.boton === 'Pausar: Correo a Marta', 'su botón pasa a ser «Pausar»', ini.boton);
  ok(/^Haciendo ?0:0\d/.test(await meta(p, 'b')), 'la fila dice «Haciendo» y el tiempo', await meta(p, 'b'));
  ok(/Haciendo\s*0:0\d/.test(await pildora(p).innerText()), 'y la píldora de arriba también', await pildora(p).innerText());

  // Corre solo, sin volver a dibujar la pantalla
  await p.evaluate(() => document.querySelectorAll('.dg-time').forEach((n) => (n.dataset.mismo = '1')));
  const t0 = seg((await contadores(p))[0]);
  await sleep(2150);
  const c = await contadores(p);
  ok(c.length === 1 && seg(c[0]) - t0 >= 2 && seg(c[0]) - t0 <= 3, 'corre segundo a segundo, igual en los dos sitios', { t0, c });
  ok((await p.locator('.dg-time[data-mismo]').count()) === 2, 'solo cambia el número: no se vuelve a dibujar nada');
  await p.adelanta(12);
  await sleep(1150);
  ok(/^12:0\d$/.test((await contadores(p))[0]), 'a los doce minutos', await contadores(p));
  ok(/^Haciendo: Correo a Marta, 12 min$/.test(await pildora(p).getAttribute('aria-label')), 'y se lee «12 min»', await pildora(p).getAttribute('aria-label'));

  // Otra: la primera queda en pausa
  await boton(p, 'a').click();
  await sleep(350);
  ok(/«Correo a Marta» queda en pausa/.test(await p.locator('.toast').last().innerText()), 'empezar otra deja la anterior en pausa, y lo dice');
  ok((await p.locator('#screen-home .task.running').count()) === 1, 'solo una a la vez');
  ok(/En pausa · 12 min/.test(await meta(p, 'b')), 'la que queda en pausa dice cuánto lleva', await meta(p, 'b'));
  ok(/^Haciendo ?0:0\d ?Importante/.test(await meta(p, 'a')), 'la nueva empieza de cero', await meta(p, 'a'));

  // La píldora: pausar
  await pildora(p).click();
  await elige(p, 'Pausar');
  ok((await pildora(p).count()) === 0 && !(await p.tarea('a')).startedAt, 'se pausa desde la píldora, que desaparece');

  // Seguir desde el menú de la fila, donde se dejó
  await fila(p, 'b').locator('.task-title').click({ button: 'right' });
  await elige(p, 'Seguir con ella');
  ok(/^12:0\d$/.test((await contadores(p))[0]), 'al seguir, continúa desde los doce minutos', await contadores(p));
  await fila(p, 'b').locator('.task-title').click({ button: 'right' });
  await sleep(250);
  const menu = (await p.locator('.menu .menu-item').allInnerTexts()).map((x) => x.trim());
  ok(menu.includes('Pausar') && !menu.some((x) => /En curso/.test(x)), 'su menú dice «Pausar», sin el «En curso» de antes', menu);
  await p.keyboard.press('Escape');
  await sleep(300);

  // Al recargar sigue contando
  await p.adelanta(3);
  await p.reload();
  await p.waitForSelector('#screen-home .task.running .dg-time');
  await sleep(200);
  ok(/^15:\d\d$/.test((await contadores(p))[0]), 'al volver a abrir la app sigue donde iba', await contadores(p));

  // Completarla guarda lo que se le ha dedicado
  await pildora(p).click();
  await elige(p, 'Completar');
  await sleep(400);
  const t = await p.tarea('b');
  ok(t.done && !t.startedAt && Math.floor(t.focusMin) === 15, 'al completarla se guardan los quince minutos', { done: t.done, min: t.focusMin });
  ok((await pildora(p).count()) === 0, 'y la píldora desaparece');
  ok(!p.errs.length, 'ordenador: sin errores', p.errs);
  await p.context().close();
}

/* 2. Ordenador · la ficha: empezar, pausar y seguir sin que cuente como un cambio; y «Empezar al crearla» */
async function ficha(b) {
  const p = await abrir(b, { tareas: TAREAS });
  await p.evaluate((id) => Whider.Editor.open(id), p.ids.a);
  await sleep(450);
  const f = p.locator('.sheet-layer.open .dg-row');
  ok(/Hacerla ahora/.test(await f.innerText()) && /Cuenta el tiempo/.test(await f.innerText()), 'la ficha propone hacerla ahora', await f.innerText());
  await f.locator('button').click();
  await sleep(250);
  ok(/Haciendo/.test(await f.innerText()) && (await f.locator('.dg-time').count()) === 1, 'y enseña el contador', await f.innerText());
  await p.adelanta(65);
  await sleep(1150);
  ok(/^1:05:0\d$/.test(await f.locator('.dg-time').innerText()), 'pasada la hora: «1:05:00»', await f.locator('.dg-time').innerText());
  await f.locator('button').click();
  await sleep(250);
  ok(/Le has dedicado 1 h 5 min/.test(await f.innerText()) && /Seguir/.test(await f.innerText()), 'en pausa dice lo dedicado', await f.innerText());
  await p.keyboard.press('Escape');
  await sleep(500);
  ok((await p.locator('.sheet-layer.open').count()) === 0, 'al cerrarla no pregunta si se guarda nada');

  // «Nueva tarea» completa
  await p.evaluate(() => Whider.Editor.open(null));
  await sleep(450);
  await p.locator('.sheet-layer.open textarea, .sheet-layer.open input[type="text"]').first().fill('Ordenar el escritorio');
  await p.locator('.sheet-layer.open .cell:has-text("Empezar al crearla") .switch').click();
  await p.locator('.sheet-layer.open .btn.primary').last().click();
  await sleep(500);
  const n = await p.evaluate(() => {
    const t = Whider.State.doingNow();
    return t && t.text;
  });
  ok(n === 'Ordenar el escritorio', '«Empezar al crearla» la deja en marcha', n);
  ok(!p.errs.length, 'ficha: sin errores', p.errs);
  await p.context().close();
}

/* 3. Móvil · la píldora en todas las secciones; en segundo plano no gasta; y la que se quedó puesta */
async function movil(b) {
  const p = await abrir(b, {
    movil: true,
    tareas: TAREAS,
    antes: () => {
      // Para poder «mandar la app al fondo»
      let oculta = false;
      Object.defineProperty(document, 'hidden', { get: () => oculta });
      window.__fondo = (si) => {
        oculta = si;
        document.dispatchEvent(new Event('visibilitychange'));
      };
    }
  });
  const caja = await boton(p, 'a').boundingBox();
  ok(caja.width >= 40 && caja.height >= 40, 'el botón de empezar, fácil de tocar', caja);
  await boton(p, 'a').tap();
  await sleep(350);
  for (const s of ['home', 'tasks', 'calendar', 'notes']) {
    await p.evaluate((x) => Whider.Router.go(x), s);
    await sleep(350);
    const r = await pildora(p).evaluateAll((ns) =>
      ns.map((n) => {
        const r = n.getBoundingClientRect();
        return { dentro: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom < 80, alto: Math.round(r.height), t: n.innerText };
      })
    );
    ok(r.length === 1 && r[0].dentro && /0:0\d/.test(r[0].t), 'la píldora, arriba, también en ' + s, r);
  }
  await p.evaluate(() => Whider.Router.go('home'));
  await sleep(300);

  // En segundo plano no se mueve; al volver, está al día
  await p.evaluate(() => window.__fondo(true));
  const antes = (await contadores(p))[0];
  await p.adelanta(7);
  await sleep(1300);
  ok((await contadores(p))[0] === antes, 'con la app en segundo plano no trabaja', { antes, ahora: await contadores(p) });
  await p.evaluate(() => window.__fondo(false));
  await sleep(50);
  ok(/^7:0\d$/.test((await contadores(p))[0]), 'al volver está al día', await contadores(p));

  // Se queda puesta toda la noche: a las doce horas deja de contar
  await p.adelanta(12 * 60);
  await sleep(1200);
  const t = await p.tarea('a');
  ok((await pildora(p).count()) === 0 && !!t.startedAt, 'pasadas doce horas ya no es un cronómetro', { pildoras: await pildora(p).count() });
  ok(/En curso/.test(await meta(p, 'a')), 'queda «En curso»', await meta(p, 'a'));
  await p.evaluate((id) => Whider.TaskCard.actions.menu(id, { x: 200, y: 300 }), p.ids.a);
  await elige(p, 'Quitar de «En curso»');
  ok(!(await p.tarea('a')).startedAt && !/En curso/.test(await meta(p, 'a')), 'y se puede quitar');
  ok(!p.errs.length, 'móvil: sin errores', p.errs);
  await p.context().close();
}

/* 4. La 1.0 sigue igual: «En curso», sin contador */
async function antes(b) {
  const p = await abrir(b, { next: false, tareas: TAREAS });
  ok((await p.locator('.dg-btn').count()) === 0, 'en la 1.0 no hay botón de empezar');
  await fila(p, 'a').locator('.task-title').click({ button: 'right' });
  await elige(p, 'Marcar «En curso»');
  await p.adelanta(30);
  ok(/En curso/.test(await meta(p, 'a')) && (await p.locator('.dg-pill, .dg-time').count()) === 0, 'ni contador ni píldora', await meta(p, 'a'));
  await p.evaluate((id) => Whider.State.setDone(id, true), p.ids.a);
  ok((await p.tarea('a')).focusMin === 0, 'ni se guarda ningún tiempo');
  ok(!p.errs.length, '1.0: sin errores', p.errs);
  await p.context().close();
}

pasa([ordenador, ficha, movil, antes]);
