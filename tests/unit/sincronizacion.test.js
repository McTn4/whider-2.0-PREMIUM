// Fusión de la sincronización (Sync.merge, función pura): lo que decide qué versión sobrevive cuando
// dos dispositivos cambian los mismos datos. Estas pruebas fijan el comportamiento actual.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

const W = cargar(['js/core/i18n.js', 'js/core/util.js', 'js/core/schema.js', 'js/core/store.js', 'js/core/sync.js'], {
  ahora: '2026-11-16T09:40:00'
});
const merge = (a, b) => JSON.parse(JSON.stringify(W.Sync.merge(a, b)));
const t = (id, text, updatedAt, extra) => Object.assign({ id, text, createdAt: 1000, updatedAt }, extra);
const snap = (fields) => Object.assign({ v: 1, tasks: [], sync: { deleted: {} } }, fields);

test('si falta una de las dos versiones, gana la otra tal cual', () => {
  const a = snap({ tasks: [t('t1', 'A', 5)] });
  assert.equal(W.Sync.merge(a, null), a);
  assert.equal(W.Sync.merge(null, a), a);
});

test('las tareas se unen y, si coinciden, gana la editada más tarde', () => {
  const a = snap({ tasks: [t('t1', 'Viejo', 10), t('t2', 'Solo en A', 10)] });
  const b = snap({ tasks: [t('t1', 'Nuevo', 20), t('t3', 'Solo en B', 10)] });
  const m = merge(a, b);
  assert.deepEqual(m.tasks.map((x) => x.id).sort(), ['t1', 't2', 't3']);
  assert.equal(m.tasks.find((x) => x.id === 't1').text, 'Nuevo');
  // Simétrica: da igual qué lado sea el local
  assert.equal(merge(b, a).tasks.find((x) => x.id === 't1').text, 'Nuevo');
});

test('una tarea borrada no vuelve… salvo que se edite después del borrado', () => {
  const borrada = snap({ tasks: [], sync: { deleted: { t1: 50 } } });
  assert.equal(merge(borrada, snap({ tasks: [t('t1', 'Antes', 40)] })).tasks.length, 0);
  assert.equal(merge(borrada, snap({ tasks: [t('t1', 'Después', 60)] })).tasks.length, 1);
  // El registro de borrados se conserva (el más reciente de cada lado)
  const m = merge(snap({ sync: { deleted: { t1: 50, t9: 5 } } }), snap({ sync: { deleted: { t1: 70 } } }));
  assert.equal(m.sync.deleted.t1, 70);
  assert.equal(m.sync.deleted.t9, 5);
});

test('ajustes, listas y perfil: gana el lado cambiado más tarde', () => {
  const a = snap({ settings: { sound: true }, sync: { deleted: {}, settingsAt: 100 } });
  const b = snap({ settings: { sound: false }, sync: { deleted: {}, settingsAt: 200 } });
  assert.equal(merge(a, b).settings.sound, false);
  assert.equal(merge(b, a).settings.sound, false);
  assert.equal(merge(a, b).sync.settingsAt, 200);
});

test('hábitos por elemento y registro diario por la marca más reciente', () => {
  const a = snap({
    habits: [{ id: 'h1', name: 'Agua', updatedAt: 5 }],
    habitLog: { h1: { '2026-11-15': { n: 1, at: 10 }, '2026-11-16': { n: 1, at: 30 } } }
  });
  const b = snap({
    habits: [{ id: 'h1', name: 'Beber agua', updatedAt: 9 }],
    habitLog: { h1: { '2026-11-16': { n: 3, at: 20 } } }
  });
  const m = merge(a, b);
  assert.equal(m.habits.length, 1);
  assert.equal(m.habits[0].name, 'Beber agua');
  assert.equal(m.habitLog.h1['2026-11-15'].n, 1);
  assert.equal(m.habitLog.h1['2026-11-16'].n, 1); // la marca de las 30 es posterior a la de las 20
});

test('enfoque y tareas hechas por día: se queda el máximo, no la suma', () => {
  const a = snap({ focus: { '2026-11-16': { min: 25, sessions: 1 } }, doneLog: { '2026-11-16': 3 } });
  const b = snap({ focus: { '2026-11-16': { min: 50, sessions: 2 } }, doneLog: { '2026-11-16': 2 } });
  const m = merge(a, b);
  assert.deepEqual(m.focus['2026-11-16'], { min: 50, sessions: 2 });
  assert.equal(m.doneLog['2026-11-16'], 3);
});

test('un «restablecer datos» posterior manda sobre los registros del otro dispositivo', () => {
  const reiniciado = snap({ doneLog: {}, sync: { deleted: {}, resetAt: 500 } });
  const viejo = snap({ doneLog: { '2026-11-01': 9 }, sync: { deleted: {}, resetAt: 0 } });
  assert.deepEqual(merge(reiniciado, viejo).doneLog, {});
  assert.equal(merge(viejo, reiniciado).sync.resetAt, 500);
});

test('chats: lo leído es lo máximo de los dos lados', () => {
  const a = snap({ social: { chats: { c1: { at: 10, read: 300, muted: false } } } });
  const b = snap({ social: { chats: { c1: { at: 20, read: 200, muted: true } } } });
  const c = merge(a, b).social.chats.c1;
  assert.equal(c.read, 300);
  assert.equal(c.muted, true);
});

test('la huella no cambia por el orden de las claves', () => {
  const x = snap({ tasks: [t('t1', 'A', 5)], settings: { a: 1, b: 2 } });
  const y = JSON.parse(JSON.stringify(x));
  y.settings = { b: 2, a: 1 };
  assert.equal(W.Sync.fingerprint(x), W.Sync.fingerprint(y));
});

test('comparar dos versiones: lo mismo que comparar las huellas (el orden y la hora de subida no cuentan)', () => {
  const x = snap({ tasks: [t('t1', 'A', 5), t('t2', 'B', 6)], settings: { a: 1, b: 2 } });
  const copia = () => JSON.parse(JSON.stringify(x));
  const casos = [
    [copia(), true, 'idénticas'],
    [Object.assign(copia(), { settings: { b: 2, a: 1 } }), true, 'otro orden de claves'],
    [Object.assign(copia(), { tasks: copia().tasks.reverse() }), true, 'otro orden de tareas'],
    [Object.assign(copia(), { updatedAt: 9, device: 'web' }), true, 'la marca de la subida'],
    [Object.assign(copia(), { settings: { a: 1, b: 3 } }), false, 'un ajuste'],
    [Object.assign(copia(), { tasks: [t('t1', 'A', 5), t('t2', 'C', 6)] }), false, 'el texto de una tarea'],
    [Object.assign(copia(), { tasks: [t('t1', 'A', 5)] }), false, 'una tarea menos']
  ];
  for (const [y, igual, que] of casos) {
    assert.equal(W.Sync.same(x, y), igual, que);
    assert.equal(W.Sync.fingerprint(x) === W.Sync.fingerprint(y), igual, que);
  }
});

test('dos dispositivos cambian campos distintos de la misma tarea: se conservan los dos cambios', () => {
  // A cambia la fecha (más tarde en general); B la completa antes pero su campo «done» es más nuevo que el de A
  const base = { id: 't1', text: 'Informe', createdAt: 1000 };
  const a = snap({
    tasks: [Object.assign({}, base, { date: '2026-11-20', done: false, updatedAt: 300, ft: { date: 300 } })]
  });
  const b = snap({
    tasks: [
      Object.assign({}, base, {
        date: '2026-11-18',
        done: true,
        doneOn: '2026-11-18',
        doneAt: 250,
        updatedAt: 250,
        ft: { done: 250 }
      })
    ]
  });
  for (const m of [merge(a, b), merge(b, a)]) {
    const t = m.tasks[0];
    assert.equal(t.date, '2026-11-20', 'la fecha nueva de A');
    assert.equal(t.done, true, 'y la tarea completada en B');
    assert.equal(t.doneOn, '2026-11-18');
    assert.equal(t.ft.date, 300);
    assert.equal(t.ft.done, 250);
  }
});

test('si los dos cambian el mismo campo, gana la edición más reciente de ese campo', () => {
  const a = snap({ tasks: [t('t1', 'Texto de A', 500, { ft: { text: 200 } })] });
  const b = snap({ tasks: [t('t1', 'Texto de B', 400, { ft: { text: 400 } })] });
  assert.equal(merge(a, b).tasks[0].text, 'Texto de B');
  assert.equal(merge(b, a).tasks[0].text, 'Texto de B');
});

test('versiones sin hora por campo (de una app anterior): gana la más reciente, como antes', () => {
  const a = snap({ tasks: [t('t1', 'Vieja', 100)] });
  const b = snap({ tasks: [t('t1', 'Nueva', 200)] });
  assert.equal(merge(a, b).tasks[0].text, 'Nueva');
  assert.equal(merge(a, b).tasks[0].ft, undefined);
});

test('el tiempo de enfoque dedicado se queda con el mayor', () => {
  const a = snap({ tasks: [t('t1', 'X', 500, { focusMin: 25 })] });
  const b = snap({ tasks: [t('t1', 'X', 400, { focusMin: 50 })] });
  assert.equal(merge(a, b).tasks[0].focusMin, 50);
});

test('la marca de archivo saca de la copia lo completado antes de ella (y no lo que sigue pendiente)', () => {
  const a = snap({
    tasks: [
      t('t1', 'Vieja hecha', 10, { done: true, doneAt: 100 }),
      t('t2', 'Reciente hecha', 10, { done: true, doneAt: 900 }),
      t('t3', 'Pendiente', 10, { done: false })
    ],
    sync: { deleted: {}, archivedBefore: 500 }
  });
  const b = snap({ tasks: [t('t1', 'Vieja hecha', 10, { done: true, doneAt: 100 })] });
  const m = merge(b, a);
  assert.deepEqual(m.tasks.map((x) => x.id).sort(), ['t2', 't3']);
  assert.equal(m.sync.archivedBefore, 500);
});

test('los fallos de la nube se explican y solo se reintentan cuando tiene sentido', () => {
  const c = (code, ctx, message) => W.Sync.classify({ code, message }, ctx);
  assert.equal(c('unavailable').kind, 'connection');
  assert.equal(c('unavailable').retry, true);
  assert.equal(c(undefined, { offline: true }).kind, 'connection');
  assert.equal(c('unauthenticated').kind, 'auth');
  assert.equal(c('unauthenticated').retry, false);
  assert.equal(c('permission-denied', { verified: false }).kind, 'unverified');
  assert.equal(c('permission-denied', { verified: true }).kind, 'permissions');
  assert.equal(c('aborted').kind, 'conflict');
  assert.equal(c('resource-exhausted').slow, true);
  assert.equal(c('size').kind, 'size');
  assert.equal(c('invalid-argument', {}, 'Document exceeds the maximum allowed size').kind, 'size');
  assert.equal(c('internal').kind, 'server');
  for (const k of ['unavailable', 'unauthenticated', 'aborted', 'internal', 'size'])
    assert.ok(c(k).text.length > 20, k);
});

test('reintentos cada vez más espaciados, con tope de 5 minutos', () => {
  const b = (n, slow) => W.Sync.backoff(n, slow, 0.5);
  assert.equal(b(0), 2000);
  assert.equal(b(1), 4000);
  assert.equal(b(3), 16000);
  assert.equal(b(20), 300000);
  assert.equal(b(0, true), 60000);
  assert.ok(W.Sync.backoff(0, false, 0) >= 1600 && W.Sync.backoff(0, false, 1) <= 2400, 'con ±20 % de azar');
});

test('sin tocar la app se mira la nube cada vez menos', () => {
  assert.equal(W.Sync.pollEvery(10000), 15000);
  assert.equal(W.Sync.pollEvery(5 * 60000), 60000);
  assert.equal(W.Sync.pollEvery(60 * 60000), 300000);
});

test('los días de una repetición semanal viajan con la repetición', () => {
  // Un dispositivo cambia los días (lunes y jueves) y otro, después, el texto: se conservan los dos cambios
  const a = t('t1', 'Gimnasio', 10, {
    date: '2026-11-16',
    repeat: 'weekly',
    days: [1, 4],
    ft: { repeat: Date.now() - 5000 }
  });
  const b = t('t1', 'Gimnasio y sauna', 20, { date: '2026-11-16', repeat: 'weekly', ft: { text: Date.now() - 1000 } });
  const m = JSON.parse(JSON.stringify(W.Sync.mergeTask(a, b)));
  assert.equal(m.text, 'Gimnasio y sauna');
  assert.deepEqual(m.days, [1, 4]);
});

/* ---------- Categorías creadas o quitadas en dos dispositivos ---------- */
const lista = (id, name) => ({ id, name, color: 'iris', icon: 'tag' });
const conListas = (lists, listsAt, extra) =>
  snap({
    lists,
    tasks: (extra && extra.tasks) || [],
    sync: { listsAt, deleted: Object.assign({ 'list:*': listsAt }, extra && extra.deleted) }
  });
const idsDe = (m) => m.lists.map((l) => l.id);

test('categorías: las creadas a la vez en dos dispositivos se conservan las dos, con sus tareas', () => {
  const movil = conListas([lista('l_casa', 'Casa'), lista('l_gym', 'Gimnasio')], 200, {
    tasks: [t('t1', 'Piernas', 200, { listId: 'l_gym' })]
  });
  const ordenador = conListas([lista('l_casa', 'Hogar'), lista('l_curso', 'Curso')], 300, {
    tasks: [t('t2', 'Tema 1', 300, { listId: 'l_curso' })]
  });
  for (const m of [merge(movil, ordenador), merge(ordenador, movil)]) {
    assert.deepEqual(idsDe(m), ['l_casa', 'l_curso', 'l_gym']);
    assert.equal(m.lists[0].name, 'Hogar', 'el nombre, el del cambio más reciente');
    assert.equal(m.tasks.find((x) => x.id === 't1').listId, 'l_gym');
    assert.ok(m.sync.listsAt > 300, 'lo juntado va por delante de los dos lados');
    // Y no cambia más: cada dispositivo, al volver a juntarse con el resultado, se queda igual
    assert.deepEqual(idsDe(merge(movil, m)), idsDe(m));
    assert.equal(merge(movil, m).sync.listsAt, m.sync.listsAt);
    assert.equal(merge(m, ordenador).sync.listsAt, m.sync.listsAt);
  }
});

test('categorías: la que se quita en un dispositivo no vuelve desde el otro', () => {
  const quitada = conListas([lista('l_casa', 'Casa')], 400, { deleted: { 'list:l_gym': 400 } });
  const antes = conListas([lista('l_casa', 'Casa'), lista('l_gym', 'Gimnasio'), lista('l_nueva', 'Nueva')], 350);
  assert.deepEqual(idsDe(merge(quitada, antes)), ['l_casa', 'l_nueva']);
  assert.deepEqual(idsDe(merge(antes, quitada)), ['l_casa', 'l_nueva']);
  // Aunque el otro haya cambiado algo después (un color)
  const despues = conListas([lista('l_casa', 'Casa'), lista('l_gym', 'Gimnasio')], 500);
  assert.deepEqual(idsDe(merge(quitada, despues)), ['l_casa']);
});

test('categorías: si el último cambio es de una versión anterior (sin marcas), manda su lista entera', () => {
  const nueva = conListas([lista('l_casa', 'Casa'), lista('l_gym', 'Gimnasio')], 200);
  const vieja = snap({ lists: [lista('l_casa', 'Casa')], sync: { deleted: { 'list:*': 200 }, listsAt: 300 } });
  const m = merge(nueva, vieja);
  assert.deepEqual(idsDe(m), ['l_casa']);
  assert.equal(m.sync.deleted['list:l_gym'], 300, 'queda anotado que se quitó');
  // Un dispositivo recién estrenado, sin categorías y sin haberlas tocado, no aporta ni quita nada
  assert.deepEqual(idsDe(merge(snap({ lists: [], sync: { deleted: {}, listsAt: 0 } }), nueva)), ['l_casa', 'l_gym']);
});

test('tareas hechas por día: desmarcar una también llega a los demás dispositivos', () => {
  const ahora = new Date('2026-11-16T09:40:00').getTime();
  const nube = snap({ doneLog: { '2026-11-16': 3, '2026-11-15': 2 } });
  const aqui = snap({
    doneLog: { '2026-11-16': 2, '2026-11-15': 1 },
    sync: { deleted: {}, doneLogAt: { '2026-11-16': ahora } }
  });
  for (const m of [merge(aqui, nube), merge(nube, aqui)]) {
    assert.equal(m.doneLog['2026-11-16'], 2, 'el día desmarcado, lo que dice quien lo desmarcó');
    assert.equal(m.doneLog['2026-11-15'], 2, 'los demás días, el más alto');
    assert.equal(m.sync.doneLogAt['2026-11-16'], ahora);
  }
  // Las marcas de hace meses no se guardan para siempre
  const viejo = snap({ doneLog: { '2026-01-01': 1 }, sync: { deleted: {}, doneLogAt: { '2026-01-01': 5 } } });
  assert.equal(merge(viejo, nube).sync.doneLogAt, undefined);
});

test('un hábito que vuelve de una copia conserva su historial aunque tuviera marca de borrado', () => {
  const vuelve = snap({
    habits: [{ id: 'h1', name: 'Agua', updatedAt: 900 }],
    habitLog: { h1: { '2026-11-10': { n: 1, at: 100 } } }
  });
  const nube = snap({ sync: { deleted: { 'habit:h1': 500 } } });
  const m = merge(vuelve, nube);
  assert.equal(m.habits.length, 1);
  assert.equal(m.habitLog.h1['2026-11-10'].n, 1);
  // Y si sigue borrado, el historial se va con él
  const viejo = snap({
    habits: [{ id: 'h1', name: 'Agua', updatedAt: 400 }],
    habitLog: { h1: { '2026-11-10': { n: 1, at: 100 } } }
  });
  assert.deepEqual(merge(viejo, nube).habitLog, {});
});

// Firestore rechaza los documentos con más de 40.000 entradas de índice (dos por cada dato de un mapa)
const anios = (dias, cuantas) => {
  const habitLog = {};
  const doneLog = {};
  for (let i = 0; i < dias; i++) {
    const dia = new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
    doneLog[dia] = cuantas;
    for (let h = 0; h < cuantas; h++) (habitLog['h' + h] = habitLog['h' + h] || {})[dia] = { n: 1, at: 1000 + i };
  }
  return { habitLog, doneLog };
};

test('las entradas de índice se cuentan como en Firestore', () => {
  const e = W.Sync.entries;
  assert.equal(e('texto'), 2);
  assert.equal(e(null), 2);
  assert.equal(e(undefined), 0);
  assert.equal(e([1, 2, { a: 1, b: 2 }]), 5, 'una lista: una por elemento, sin entrar en ellos');
  assert.equal(e({ a: 1, b: { c: 2 } }), 8, 'un mapa: también lo que llevan sus mapas');
  assert.ok(W.Sync.ENTRIES < 40000);
});

const igual = (x, y, m) => assert.deepEqual(JSON.parse(JSON.stringify(x)), JSON.parse(JSON.stringify(y)), m);

test('las tareas van a la nube sin sus campos vacíos, y vuelven igual', () => {
  const [sola, llena] = W.Schema.cleanTasks([
    { id: 't1', text: 'Sola', createdAt: 5, updatedAt: 6 },
    {
      id: 't2',
      text: 'Con de todo',
      notes: 'Nota',
      date: '2026-11-30',
      time: '10:30',
      highlight: 'urgent',
      warn: true,
      remindBefore: 0,
      repeat: 'weekly',
      days: [1, 3],
      subtasks: [{ id: 's1', text: 'Paso', done: true }],
      focusMin: 25,
      duration: 30,
      createdAt: 5,
      updatedAt: 6,
      ft: { date: Date.now() }
    }
  ]);
  const doc = snap({ tasks: [sola, llena], ...anios(60, 5), updatedAt: 9 });
  const nube = W.Sync.shut(doc);
  igual(nube.tasks[0], { id: 't1', text: 'Sola', createdAt: 5, updatedAt: 6 });
  // «Avisar a la hora» es un 0 que sí significa algo
  assert.equal(nube.tasks[1].remindBefore, 0);
  assert.equal(nube.tasks[1].done, undefined);
  // Lo demás, como siempre: es lo que entienden las versiones anteriores
  igual({ ...nube, tasks: 0 }, { ...doc, tasks: 0 });
  igual(W.Sync.open(nube), doc);
  assert.equal(W.Sync.fingerprint(W.Sync.open(nube)), W.Sync.fingerprint(doc), 'no parece un cambio');
  // Una versión anterior a la 2.3.5 las lee así, y le salen las mismas
  igual(W.Schema.cleanTasks(nube.tasks), doc.tasks);
  // Y lo que esa versión escribe, con todos los campos, también se entiende
  igual(W.Sync.open(doc), doc);
  assert.equal(W.Sync.open(null), null);
});

test('con un historial enorme, el documento cabe en Firestore y vuelve tal cual', () => {
  const doc = snap({
    tasks: W.Schema.cleanTasks([t('t1', 'A', 5)]),
    ...anios(1095, 12),
    focus: { log: [] },
    sync: { deleted: { t9: 50 }, listsAt: 3 },
    updatedAt: 77
  });
  assert.ok(W.Sync.entries(doc) > 40000, 'así, Firestore lo rechazaría');
  const nube = W.Sync.shut(doc);
  assert.ok(W.Sync.entries(nube) < W.Sync.ENTRIES);
  // Solo va aparte lo que hace falta: lo demás lo siguen viendo las versiones anteriores
  assert.equal(nube.habitLog, undefined);
  assert.deepEqual(nube.sync, doc.sync);
  assert.equal(nube.updatedAt, 77);
  igual(W.Sync.open(nube), doc);
  // Y con miles de borrados, también
  const deleted = {};
  for (let i = 0; i < 18000; i++) deleted['t' + i] = i;
  const doc2 = snap({ ...anios(1095, 12), sync: { deleted } });
  const nube2 = W.Sync.shut(doc2);
  assert.ok(W.Sync.entries(nube2) < W.Sync.ENTRIES);
  igual(W.Sync.open(nube2), doc2);
});

test('si la nube dice que no caben más datos, el mensaje lo dice', () => {
  const k = (code, message) => W.Sync.classify({ code, message }, { verified: true }).kind;
  assert.equal(k('failed-precondition', 'Request failed with error: too many index entries for entity'), 'size');
  assert.equal(k('failed-precondition', 'the stored version does not match'), 'conflict');
});
