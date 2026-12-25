// Las herramientas que usa Claude (servidor/herramientas.js) sobre la lógica real de la app (servidor/nucleo.js):
// fechas en la zona horaria de la persona, tareas de cada día, repeticiones, borrados que no vuelven, fusión con lo
// que guarda otro dispositivo a la vez y errores claros. Con una nube de mentira (tests/unit/_claude.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const nucleo = require('../../servidor/nucleo.js');
const nube = require('../../servidor/nube.js');
const H = require('../../servidor/herramientas.js');
const { ENV, relojFijo, nubeFalsa, tarea } = require('./_claude.js');

/** Como lo recibe Claude (JSON): sin objetos del contexto aislado de la app */
const ejecutar = async (nombre, args, cuenta, deps) => {
  const r = await H.ejecutar(nombre, args, cuenta, deps);
  return r === null ? null : JSON.parse(JSON.stringify(r));
};

// Miércoles 16 de diciembre de 2026, 10:30 en Madrid
const RELOJ = relojFijo('2026-12-16T09:30:00Z');
const RT = 'token-de-renovacion-de-prueba-1';
const RT_VACIA = 'token-de-renovacion-de-prueba-2';
const RT_SIN_VERIFICAR = 'token-de-renovacion-de-prueba-3';
const RT_GRANDE = 'token-de-renovacion-de-prueba-4';
const CUENTAS = {
  [RT]: { uid: 'U1', email: 'cuenta@example.com' },
  [RT_VACIA]: { uid: 'U2', email: 'otra@example.com', provider: 'microsoft.com' },
  [RT_SIN_VERIFICAR]: { uid: 'U3', email: 'sin-verificar@example.com', provider: 'password', verified: false },
  [RT_GRANDE]: { uid: 'U4', email: 'grande@example.com', provider: 'apple.com' }
};

/** El documento tal como lo guarda la app (se normaliza con la propia app, el lunes 14) */
function documento(parcial) {
  const W = nucleo.enZona('Europe/Madrid', () =>
    nucleo.abrirApp('es', parcial, { Date: relojFijo('2026-12-14T09:00:00Z') })
  );
  const d = JSON.parse(JSON.stringify(W.State.snapshot()));
  delete d.notes;
  d.updatedAt = 5000;
  d.device = 'android';
  return d;
}
const BASE = () =>
  documento({
    v: 1,
    tasks: [
      tarea({ id: 't_pan', text: 'Comprar pan', date: '2026-12-15' }),
      tarea({ id: 't_med', text: 'Meditar', date: '2026-12-14', repeat: 'daily' }),
      tarea({
        id: 't_inf',
        text: 'Informe trimestral',
        date: '2026-12-18',
        time: '10:00',
        highlight: 'danger',
        listId: 'l_trab'
      }),
      tarea({ id: 't_correo', text: 'Revisar el correo', date: '2026-12-16', time: '08:00', listId: 'l_trab' }),
      tarea({
        id: 't_libro',
        text: 'Leer un libro',
        listId: 'l_casa',
        notes: 'Algo de ciencia ficción',
        subtasks: [{ id: 's_1', text: 'Elegir libro', done: false }]
      }),
      tarea({
        id: 't_luz',
        text: 'Pagar la luz',
        date: '2026-12-15',
        listId: 'l_casa',
        done: true,
        doneOn: '2026-12-15',
        doneAt: Date.parse('2026-12-15T18:00:00Z')
      })
    ],
    lists: [
      { id: 'l_trab', name: 'Trabajo', color: 'iris', icon: 'list' },
      { id: 'l_casa', name: 'Casa', color: 'iris', icon: 'list' }
    ],
    sync: { deleted: {}, listsAt: 5 },
    doneLog: { '2026-12-15': 3, '2026-12-14': 1 }
  });

function preparar(extra) {
  nube._sesiones.clear();
  const red = nubeFalsa({ cuentas: CUENTAS, datos: Object.assign({ U1: BASE() }, extra || {}) });
  const deps = { fetch: red.fetch, env: ENV, Date: RELOJ };
  const cuenta = { uid: 'U1', rt: RT, tz: 'Europe/Madrid', lang: 'es' };
  return { red, deps, cuenta, run: (nombre, args, c) => ejecutar(nombre, args, c || cuenta, deps) };
}
const textos = (lista) => lista.map((t) => t.text);

test('definiciones: nueve herramientas con esquema, título y anotaciones', () => {
  const d = H.definiciones();
  assert.deepEqual(
    d.map((h) => h.name),
    [
      'get_overview',
      'list_tasks',
      'get_task',
      'create_tasks',
      'update_tasks',
      'complete_tasks',
      'delete_tasks',
      'create_category',
      'get_stats'
    ]
  );
  d.forEach((h) => {
    assert.equal(h.inputSchema.type, 'object', h.name);
    assert.ok(h.title && h.description.length > 40, h.name);
    assert.equal(typeof h.annotations.readOnlyHint, 'boolean', h.name);
    assert.ok(!('fn' in h) && !('modo' in h), 'sin lo interno: ' + h.name);
  });
  const leen = d.filter((h) => h.annotations.readOnlyHint).map((h) => h.name);
  assert.deepEqual(leen, ['get_overview', 'list_tasks', 'get_task', 'get_stats']);
  assert.equal(d.find((h) => h.name === 'delete_tasks').annotations.destructiveHint, true);
});

test('get_overview: el día en la zona de la persona, vencidas, hoy, la semana y las categorías', async () => {
  const { red, run } = preparar();
  const o = await run('get_overview', {});
  assert.equal(o.today, '2026-12-16');
  assert.equal(o.now, '2026-12-16T10:30');
  assert.equal(o.weekday, 'Wednesday');
  assert.equal(o.timezone, 'Europe/Madrid');
  assert.equal(o.app_language, 'es');
  assert.equal(o.week_starts_on, 'monday');
  assert.equal(o.account.email, 'cuenta@example.com');
  assert.deepEqual(textos(o.overdue), ['Comprar pan', 'Revisar el correo']);
  // La tarea de cada día que se saltó ayer y anteayer pasa a hoy (como al abrir la app), sin quedar vencida
  assert.ok(textos(o.today_tasks).includes('Meditar'));
  assert.equal(o.today_tasks.find((t) => t.text === 'Meditar').date, '2026-12-16');
  assert.ok(!textos(o.overdue).includes('Meditar'));
  assert.deepEqual(o.next_7_days, [
    {
      id: 't_inf',
      text: 'Informe trimestral',
      date: '2026-12-18',
      time: '10:00',
      status: 'pending',
      priority: 'urgent',
      category: 'Trabajo'
    }
  ]);
  assert.deepEqual(o.categories, [
    { id: 'l_trab', name: 'Trabajo', pending: 2 },
    { id: 'l_casa', name: 'Casa', pending: 1 }
  ]);
  assert.equal(o.counts.pending, 5);
  assert.equal(o.counts.overdue, 2);
  assert.equal(o.counts.no_date, 1);
  assert.equal(o.notice, undefined);
  assert.equal(red.estado.escrituras, 0, 'consultar no guarda nada');
});

test('zona horaria: el mismo instante es otro día en Nueva York; una zona desconocida usa la de Madrid', async () => {
  const { deps, cuenta } = preparar();
  deps.Date = relojFijo('2026-12-16T03:30:00Z');
  const madrid = await ejecutar('get_overview', {}, cuenta, deps);
  const ny = await ejecutar('get_overview', {}, Object.assign({}, cuenta, { tz: 'America/New_York' }), deps);
  const marte = await ejecutar('get_overview', {}, Object.assign({}, cuenta, { tz: 'Marte/Base' }), deps);
  assert.equal(madrid.today, '2026-12-16');
  assert.equal(madrid.now, '2026-12-16T04:30');
  assert.equal(ny.today, '2026-12-15');
  assert.equal(ny.now, '2026-12-15T22:30');
  assert.equal(ny.weekday, 'Tuesday');
  assert.equal(ny.timezone, 'America/New_York');
  assert.equal(marte.timezone, 'Europe/Madrid');
  assert.equal(marte.today, '2026-12-16');
});

test('create_tasks: lenguaje natural como el campo de la app, repeticiones y hora sin fecha', async () => {
  const { red, run } = preparar();
  const r = await run('create_tasks', {
    tasks: [
      { text: 'Llamar al dentista mañana a las 10 #trabajo !!' },
      { text: 'Gimnasio', days: ['lun', 'viernes'] },
      { text: 'Llamada con el banco', time: '17:00', duration_min: 30, reminder: true, remind_before_min: 10 },
      { text: 'Preparar viaje', subtasks: ['Billetes', 'Hotel'], priority: 'starred', notes: 'Primera semana de enero' }
    ],
    parse_natural_language: true
  });
  assert.equal(r.created, 4);
  const [dentista, gym, banco, viaje] = r.tasks;
  assert.equal(dentista.text, 'Llamar al dentista');
  assert.equal(dentista.date, '2026-12-17');
  assert.equal(dentista.time, '10:00');
  assert.equal(dentista.category, 'Trabajo');
  assert.equal(dentista.priority, 'important');
  assert.equal(gym.repeat, 'weekly');
  assert.deepEqual(gym.days, ['mon', 'fri']);
  assert.equal(gym.date, '2026-12-18', 'empieza el primer día que le toca: el viernes');
  assert.equal(banco.date, '2026-12-16', 'con hora y sin fecha, es para hoy');
  assert.equal(banco.duration_min, 30);
  assert.equal(banco.reminder, true);
  assert.equal(banco.remind_before_min, 10);
  assert.deepEqual(
    viaje.subtasks.map((s) => [s.text, s.done]),
    [
      ['Billetes', false],
      ['Hotel', false]
    ]
  );
  assert.equal(viaje.priority, 'starred');
  // Se guarda una vez, como un dispositivo más, sin los apuntes (van en su propio documento)
  assert.equal(red.estado.escrituras, 1);
  const d = red.datos('U1');
  assert.equal(d.device, 'claude');
  assert.ok(d.updatedAt > 5000);
  assert.equal(d.tasks.length, 10);
  assert.ok(!('notes' in d));
  const guardada = d.tasks.find((t) => t.id === dentista.id);
  assert.equal(guardada.mine, true);
  assert.equal(guardada.listId, 'l_trab');
});

test('create_tasks: una categoría que no existe se explica (o se crea si se pide)', async () => {
  const { red, run } = preparar();
  await assert.rejects(run('create_tasks', { tasks: [{ text: 'Reservar hotel', category: 'Viajes' }] }), (e) => {
    assert.equal(e.code, 'uso');
    assert.match(e.message, /Category "Viajes" does not exist\. Existing categories: Trabajo, Casa\./);
    return true;
  });
  assert.equal(red.estado.escrituras, 0);
  const r = await run('create_tasks', {
    tasks: [{ text: 'Reservar hotel', category: 'Viajes' }],
    create_missing_categories: true
  });
  assert.equal(r.tasks[0].category, 'Viajes');
  assert.ok(red.datos('U1').lists.some((l) => l.name === 'Viajes'));
  // Sin tildes ni mayúsculas, y con #, también vale
  const r2 = await run('create_tasks', { tasks: [{ text: 'Fregar', category: '#casa' }] });
  assert.equal(r2.tasks[0].category, 'Casa');
});

test('create_tasks: datos que no valen se explican sin guardar nada', async () => {
  const { red, run } = preparar();
  const errores = [
    [{ tasks: [] }, /tasks must be a non-empty list/],
    [{ tasks: [{ text: '' }] }, /text must be a non-empty string/],
    [{ tasks: [{ text: 'X', date: '2026-02-30' }] }, /is not a valid date/],
    [{ tasks: [{ text: 'X', time: '25:00' }] }, /HH:MM/],
    [{ tasks: [{ text: 'X', priority: 'altísima' }] }, /priority must be one of/],
    [{ tasks: [{ text: 'X', days: ['lunes', 'nunca'] }] }, /Unknown day "nunca"/],
    [{ tasks: [{ text: 'X', duration_min: 1 }] }, /duration_min must be a number between 5 and 720/],
    [{ tasks: [{ text: 'X', repeat: 'yearly' }] }, /repeat must be one of/]
  ];
  for (const [args, re] of errores) {
    await assert.rejects(run('create_tasks', args), (e) => e.code === 'uso' && re.test(e.message));
  }
  assert.equal(red.estado.escrituras, 0);
});

test('update_tasks: campos, null para quitar, subtareas por texto y «no encontrada»', async () => {
  const { red, run } = preparar();
  const r = await run('update_tasks', {
    updates: [
      { id: 't_pan', date: 'tomorrow', priority: 'urgente', add_subtasks: ['Integral'] },
      { id: 't_inf', time: null, notes: 'Con las cifras de noviembre' },
      { id: 't_libro', complete_subtasks: ['elegir LIBRO'], category: null },
      { id: 't_correo', date: null },
      { id: 'no_existe', text: 'Nada' }
    ]
  });
  assert.equal(r.updated, 4);
  assert.deepEqual(r.not_found, ['no_existe']);
  const [pan, inf, libro, correo] = r.tasks;
  assert.equal(pan.date, '2026-12-17');
  assert.equal(pan.priority, 'urgent');
  assert.deepEqual(
    pan.subtasks.map((s) => s.text),
    ['Integral']
  );
  assert.equal(inf.time, undefined);
  assert.equal(inf.notes, 'Con las cifras de noviembre');
  assert.equal(libro.subtasks[0].done, true);
  assert.equal(libro.category, undefined);
  assert.equal(correo.date, undefined);
  assert.equal(correo.time, undefined, 'sin fecha, la hora se quita también');
  assert.equal(red.estado.escrituras, 1);
  const d = red.datos('U1');
  const guardada = d.tasks.find((t) => t.id === 't_pan');
  assert.equal(guardada.highlight, 'danger');
  assert.ok(guardada.ft && guardada.ft.date > 1000, 'cada campo lleva su hora de edición (para fusionar)');
});

test('update_tasks: en curso, completar y una subtarea que no existe', async () => {
  const { run } = preparar();
  const r = await run('update_tasks', {
    updates: [
      { id: 't_inf', in_progress: true },
      { id: 't_pan', done: true }
    ]
  });
  assert.equal(r.tasks[0].status, 'in_progress');
  assert.equal(r.tasks[1].status, 'done');
  await assert.rejects(
    run('update_tasks', { updates: [{ id: 't_libro', remove_subtasks: ['No está'] }] }),
    /has no subtask "No está"/
  );
});

test('complete_tasks: completar una repetición crea la siguiente; reabrirla la quita', async () => {
  const { red, run } = preparar();
  const r = await run('complete_tasks', { ids: ['t_med'] });
  assert.equal(r.tasks[0].status, 'done');
  const siguiente = r.tasks[0].next_occurrence;
  assert.equal(siguiente.date, '2026-12-17');
  let d = red.datos('U1');
  assert.ok(d.tasks.some((t) => t.id === siguiente.id && !t.done && t.repeat === 'daily'));
  assert.equal(d.doneLog['2026-12-16'], 1);
  const r2 = await run('complete_tasks', { ids: ['t_med'], done: false });
  assert.equal(r2.tasks[0].status, 'pending');
  d = red.datos('U1');
  assert.ok(!d.tasks.some((t) => t.id === siguiente.id), 'la siguiente, sin tocar, desaparece');
  assert.ok(d.sync.deleted[siguiente.id], 'y queda constancia para que no vuelva desde otro dispositivo');
});

test('complete_tasks: lo que ya estaba hecho no cambia (ni se guarda)', async () => {
  const { red, run } = preparar();
  // La primera vez se guarda lo que la app pone al día al abrirse (la tarea de cada día que pasa a hoy)
  const r = await run('complete_tasks', { ids: ['t_luz', 'nope'] });
  assert.equal(r.tasks[0].unchanged, true);
  assert.deepEqual(r.not_found, ['nope']);
  assert.equal(red.datos('U1').tasks.find((t) => t.id === 't_med').date, '2026-12-16');
  const antes = red.estado.escrituras;
  await run('complete_tasks', { ids: ['t_luz'] });
  assert.equal(red.estado.escrituras, antes, 'sin cambios no se guarda nada');
});

test('delete_tasks: se borran con constancia del borrado', async () => {
  const { red, run } = preparar();
  const r = await run('delete_tasks', { ids: ['t_pan', 'nope'] });
  assert.deepEqual(r, { deleted: 1, tasks: [{ id: 't_pan', text: 'Comprar pan' }], not_found: ['nope'] });
  const d = red.datos('U1');
  assert.ok(!d.tasks.some((t) => t.id === 't_pan'));
  assert.ok(d.sync.deleted.t_pan > 1000);
  await assert.rejects(run('delete_tasks', { ids: [] }), /ids must be a non-empty list/);
});

test('list_tasks: vistas, filtros (sin tildes ni mayúsculas), repeticiones futuras y límite', async () => {
  const { run } = preparar();
  const hoy = await run('list_tasks', { view: 'today' });
  assert.deepEqual(textos(hoy.tasks).sort(), ['Meditar', 'Revisar el correo']);
  const vencidas = await run('list_tasks', { view: 'overdue' });
  assert.deepEqual(textos(vencidas.tasks), ['Comprar pan', 'Revisar el correo']);
  const proximas = await run('list_tasks', { view: 'upcoming' });
  assert.deepEqual(textos(proximas.tasks), ['Informe trimestral']);
  assert.equal(proximas.recurring_occurrences.length, 14);
  assert.deepEqual(proximas.recurring_occurrences[0], {
    task_id: 't_med',
    text: 'Meditar',
    date: '2026-12-17',
    repeat: 'daily'
  });
  assert.deepEqual(textos((await run('list_tasks', { query: 'FICCION' })).tasks), ['Leer un libro']);
  assert.deepEqual(
    textos((await run('list_tasks', { query: 'elegir' })).tasks),
    ['Leer un libro'],
    'busca en las subtareas'
  );
  assert.deepEqual(textos((await run('list_tasks', { category: 'trabajo' })).tasks), [
    'Revisar el correo',
    'Informe trimestral'
  ]);
  assert.deepEqual(textos((await run('list_tasks', { priority: 'urgent' })).tasks), ['Informe trimestral']);
  const hechas = await run('list_tasks', { view: 'done' });
  assert.deepEqual(hechas.tasks, [
    { id: 't_luz', text: 'Pagar la luz', date: '2026-12-15', status: 'done', category: 'Casa', done_on: '2026-12-15' }
  ]);
  const sinFecha = await run('list_tasks', { view: 'no_date' });
  assert.deepEqual(textos(sinFecha.tasks), ['Leer un libro']);
  const rango = await run('list_tasks', { view: 'all', from: '2026-12-15', to: '2026-12-16' });
  assert.deepEqual(textos(rango.tasks).sort(), ['Comprar pan', 'Meditar', 'Pagar la luz', 'Revisar el correo']);
  const uno = await run('list_tasks', { limit: 1 });
  assert.equal(uno.count, 1);
  assert.equal(uno.total, 5);
  assert.equal(uno.truncated, true);
  await assert.rejects(run('list_tasks', { view: 'mañana' }), /view must be one of/);
  await assert.rejects(run('list_tasks', { limit: 0 }), /limit must be a number between 1 and 200/);
});

test('get_task: todo de una tarea, con las subtareas y sus ids', async () => {
  const { run } = preparar();
  const { task } = await run('get_task', { id: 't_libro' });
  assert.equal(task.notes, 'Algo de ciencia ficción');
  assert.deepEqual(task.subtasks, [{ id: 's_1', text: 'Elegir libro', done: false }]);
  assert.equal(task.category_id, 'l_casa');
  assert.match(task.created_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  await assert.rejects(run('get_task', { id: 'nope' }), /No task with id nope/);
});

test('create_category: crea, no duplica y valida el color', async () => {
  const { red, run } = preparar();
  const r = await run('create_category', { name: 'Salud', color: 'green' });
  assert.equal(r.created, true);
  const l = red.datos('U1').lists.find((x) => x.name === 'Salud');
  assert.equal(l.tint, 'verde');
  const otra = await run('create_category', { name: 'SALUD' });
  assert.equal(otra.created, false);
  assert.equal(otra.category.id, l.id);
  await assert.rejects(run('create_category', { name: 'Ocio', color: 'naranja' }), /color must be one of/);
});

test('get_stats: completadas por día, total, mejor día y racha', async () => {
  const { run } = preparar();
  const s = await run('get_stats', { days: 7 });
  assert.equal(s.from, '2026-12-10');
  assert.equal(s.to, '2026-12-16');
  assert.equal(s.per_day.length, 7);
  assert.deepEqual(s.per_day.slice(-3), [
    { date: '2026-12-14', done: 1 },
    { date: '2026-12-15', done: 3 },
    { date: '2026-12-16', done: 0 }
  ]);
  assert.equal(s.completed_total, 4);
  assert.deepEqual(s.best_day, { date: '2026-12-15', done: 3 });
  assert.equal(s.streak_days, 2);
  assert.deepEqual(s.completed_by_category, { Casa: 1 });
});

test('otro dispositivo guarda a la vez: se vuelve a leer, se fusiona y no se pierde nada', async () => {
  const { red, run } = preparar();
  red.estado.antesDeGuardar = (uid) =>
    red.otroDispositivo(uid, (d) => {
      d.tasks.push(tarea({ id: 't_movil', text: 'Desde el móvil', createdAt: 2000, updatedAt: 2000 }));
      d.updatedAt = 6000;
    });
  const r = await run('create_tasks', { tasks: [{ text: 'Desde Claude' }] });
  assert.equal(red.estado.conflictos, 1);
  assert.equal(red.estado.escrituras, 1);
  const d = red.datos('U1');
  assert.ok(d.tasks.some((t) => t.id === 't_movil'));
  assert.ok(d.tasks.some((t) => t.id === r.tasks[0].id));
  assert.ok(d.updatedAt > 6000);
});

test('un dispositivo con el reloj adelantado no gana a un cambio hecho después desde Claude', async () => {
  const base = BASE();
  const futuro = Date.parse('2026-12-17T09:30:00Z');
  base.tasks.find((t) => t.id === 't_pan').updatedAt = futuro;
  const { red, run } = preparar({ U1: base });
  await run('update_tasks', { updates: [{ id: 't_pan', text: 'Comprar pan y leche' }] });
  const t = red.datos('U1').tasks.find((x) => x.id === 't_pan');
  assert.equal(t.text, 'Comprar pan y leche');
  assert.ok(t.updatedAt > futuro);
});

test('cuenta sin datos en la nube: se avisa al consultar y no se crea nada', async () => {
  const { red, deps } = preparar();
  const cuenta = { uid: 'U2', rt: RT_VACIA, tz: 'Europe/Madrid', lang: 'es' };
  const o = await ejecutar('get_overview', {}, cuenta, deps);
  assert.match(o.notice, /no data in the cloud yet.*otra@example\.com/);
  assert.equal(o.counts.pending, 0);
  await assert.rejects(H.ejecutar('create_tasks', { tasks: [{ text: 'X' }] }, cuenta, deps), (e) => {
    assert.equal(e.code, 'nodata');
    assert.equal(e.email, 'otra@example.com');
    return true;
  });
  assert.equal(red.datos('U2'), null);
});

test('errores de la nube: sin permiso, sesión caducada, cuota, más de 1 MB y otra cuenta', async () => {
  const notas = 'x'.repeat(1900);
  const grande = BASE();
  for (let i = 0; i < 520; i++) grande.tasks.push(tarea({ id: 't_g' + i, text: 'Tarea ' + i, notes: notas }));
  const { red, deps } = preparar({ U4: grande });
  const run = (nombre, args, cuenta) => H.ejecutar(nombre, args, cuenta, deps);
  const codigo = (p) =>
    p.then(
      () => 'ok',
      (e) => e.code
    );
  assert.equal(await codigo(run('get_overview', {}, { uid: 'U3', rt: RT_SIN_VERIFICAR })), 'permission');
  assert.equal(await codigo(run('get_overview', {}, { uid: 'U1', rt: 'token-que-ya-no-vale-en-google' })), 'reconnect');
  assert.equal(
    await codigo(run('get_overview', {}, { uid: 'OTRA', rt: RT })),
    'reconnect',
    'el token es de otra cuenta'
  );
  red.estado.fallarFirestore = 429;
  assert.equal(await codigo(run('get_overview', {}, { uid: 'U1', rt: RT })), 'quota');
  red.estado.fallarFirestore = 503;
  assert.equal(await codigo(run('get_overview', {}, { uid: 'U1', rt: RT })), 'server');
  const cuentaGrande = { uid: 'U4', rt: RT_GRANDE };
  assert.equal((await run('get_overview', {}, cuentaGrande)).counts.pending, 525);
  assert.equal(await codigo(run('create_tasks', { tasks: [{ text: 'Una más', notes: notas }] }, cuentaGrande)), 'size');
});

test('la sesión de Google se reutiliza unos minutos y se renueva si la nube la rechaza', async () => {
  const { red, run } = preparar();
  await run('get_overview', {});
  await run('list_tasks', {});
  assert.equal(red.estado.renovaciones, 1);
});

test('en inglés: el texto se lee como en la app en inglés', async () => {
  const { run, cuenta } = preparar();
  const en = Object.assign({}, cuenta, { lang: 'en' });
  const r = await run(
    'create_tasks',
    { tasks: [{ text: 'Call the plumber tomorrow at 5pm' }], parse_natural_language: true },
    en
  );
  assert.equal(r.tasks[0].text, 'Call the plumber');
  assert.equal(r.tasks[0].date, '2026-12-17');
  assert.equal(r.tasks[0].time, '17:00');
  const o = await run('get_overview', {}, en);
  assert.equal(o.app_language, 'en');
});

test('herramienta desconocida: null (el servidor MCP lo convierte en error)', async () => {
  const { run } = preparar();
  assert.equal(await run('borrar_todo', {}), null);
});

test('con años de «Cada día» (parte del documento va como texto), Claude lo ve todo y lo guarda igual', () => {
  const habitos = Array.from({ length: 12 }, (_, i) => ({
    id: 'h_prueba' + i,
    name: 'Diaria ' + i,
    createdAt: 1000,
    updatedAt: 1000
  }));
  const habitLog = {};
  for (let d = 0; d < 1000; d++) {
    const dia = new Date(Date.UTC(2024, 2, 1 + d)).toISOString().slice(0, 10);
    habitos.forEach((h) => ((habitLog[h.id] = habitLog[h.id] || {})[dia] = { n: 1, at: 2000 + d }));
  }
  const antes = documento({
    v: 1,
    tasks: [tarea({ id: 't_pan', text: 'Comprar pan', date: '2026-12-15' })],
    habits: habitos,
    habitLog
  });
  const W = nucleo.enZona('Europe/Madrid', () => nucleo.abrirApp('es', null, { Date: RELOJ }));
  assert.ok(W.Sync.entries(antes) > 40000, 'Firestore no admite más de 40.000 entradas de índice por documento');
  const enLaNube = JSON.parse(JSON.stringify(W.Sync.shut(antes)));
  assert.equal(enLaNube.habitLog, undefined);
  const r = nucleo.enZona('Europe/Madrid', () =>
    nucleo.aplicar(
      'es',
      enLaNube,
      (w) => {
        assert.equal(Object.keys(w.State.habitLog.h_prueba3).length, 1000);
        w.State.addTask({ text: 'Llamar al taller' });
      },
      { Date: RELOJ }
    )
  );
  assert.ok(r.cambia);
  assert.ok(W.Sync.entries(r.salida) < 40000);
  const despues = JSON.parse(JSON.stringify(W.Sync.open(r.salida)));
  assert.deepEqual(despues.habitLog, antes.habitLog);
  assert.deepEqual(despues.tasks.map((t) => t.text).sort(), ['Comprar pan', 'Llamar al taller']);
  // Y una consulta no cambia nada
  const nada = nucleo.enZona('Europe/Madrid', () =>
    nucleo.aplicar('es', JSON.parse(JSON.stringify(r.salida)), () => {}, { Date: RELOJ })
  );
  assert.equal(nada.cambia, false);
});
