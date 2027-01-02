// Las rutinas (js/core/routines.js): cómo se juntan con su historial, cómo se marca cada día y qué pasa con dos dispositivos.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

/** Un reloj que solo se mueve cuando lo dice la prueba */
function reloj(iso) {
  let ahora = new Date(iso).getTime();
  class R extends Date {
    constructor(...a) {
      if (a.length) super(.../** @type {[any]} */ (a));
      else super(ahora);
    }
    static now() {
      return ahora;
    }
  }
  return {
    Date: R,
    a(fecha) {
      ahora = new Date(fecha).getTime();
    }
  };
}
const ARCHIVOS = [
  'js/core/i18n.js',
  'js/core/util.js',
  'js/core/next.js',
  'js/core/schema.js',
  'js/core/parse.js',
  'js/core/store.js',
  'js/core/sync.js',
  'js/core/routines.js'
];
/** Un jueves a las 9:00 (la semana: del lunes 11 al domingo 17 de enero de 2027) */
function app(fecha = '2027-01-14T09:00:00') {
  const r = reloj(fecha);
  const W = cargar(ARCHIVOS, { ventana: { Date: r.Date, WHIDER_CONFIG: { next: true } } });
  return { r, W, S: W.State, R: W.Routines };
}
const plano = (x) => JSON.parse(JSON.stringify(x));
/** La semana como se ve en la tabla: «✓✓/·· » */
const fila = (R, id, atras = 0) => {
  const r = R.get(id);
  return R.week(atras)
    .map((d) => ({ done: '✓', due: '/', missed: '-', next: '.', '': ' ' })[R.state(r, d)])
    .join('');
};
const abre = (S, ds) => {
  S.rollRoutines();
  return ds;
};

test('los días: cada día, de lunes a viernes, los que elijas o uno solo', () => {
  const { R } = app();
  assert.deepEqual(plano(R.repeatFrom([0, 1, 2, 3, 4, 5, 6])), { repeat: 'daily', days: null });
  assert.deepEqual(plano(R.repeatFrom([5, 4, 3, 2, 1])), { repeat: 'weekdays', days: null });
  assert.deepEqual(plano(R.repeatFrom([3, 1])), { repeat: 'weekly', days: [1, 3] });
  const a = R.create({ text: 'Leer', days: [0, 1, 2, 3, 4, 5, 6] });
  const b = R.create({ text: 'Correo', days: [1, 2, 3, 4, 5], time: '09:30' });
  const c = R.create({ text: 'Correr', days: [1, 3, 5] });
  const d = R.create({ text: 'Limpieza', days: [6] });
  assert.deepEqual(
    [a, b, c, d].map((t) => R.when(R.get(t.id))),
    ['Cada día', 'De lunes a viernes', 'Lunes, miércoles y viernes', 'Sábado']
  );
  assert.equal(c.date, '2027-01-15', 'empieza el primer día que toca');
  assert.equal(R.list()[0].name, 'Correo', 'primero las que tienen hora');
  assert.equal(fila(R, d.id), '     . ');
});

test('hoy se marca y se desmarca sin que se pierda ni se repita nada', () => {
  const { R, S } = app();
  const t = R.create({ text: 'Leer', days: [0, 1, 2, 3, 4, 5, 6], time: '21:00' });
  assert.equal(fila(R, t.id), '   /...');
  assert.equal(R.mark(t.id, '2027-01-14', true), true);
  let r = R.list()[0];
  assert.equal(R.list().length, 1, 'sigue siendo una rutina');
  assert.equal(r.task.date, '2027-01-15');
  assert.equal(fila(R, r.id), '   ✓...');
  assert.equal(S.doneByDay()['2027-01-14'], 1);
  assert.equal(R.mark(r.id, '2027-01-14', true), false, 'marcarla otra vez no hace nada');
  // Se le cambia el nombre y la hora, y luego se desmarca hoy: vale lo último
  S.updateTask(r.id, { text: 'Leer un rato', time: '22:00' });
  assert.equal(R.mark(r.id, '2027-01-14', false), true);
  r = R.list()[0];
  assert.equal(S.tasks.length, 1);
  assert.deepEqual(
    [r.task.text, r.task.time, r.task.date, r.task.done],
    ['Leer un rato', '22:00', '2027-01-14', false]
  );
  assert.equal(S.doneByDay()['2027-01-14'], undefined);
});

test('un día que ya pasó se anota y se quita sin tocar la de hoy', () => {
  const { r: reloj, R, S } = app('2027-01-11T09:00:00');
  const t = R.create({ text: 'Agua', days: [0, 1, 2, 3, 4, 5, 6] });
  R.mark(t.id, '2027-01-11', true);
  reloj.a('2027-01-14T09:00:00');
  abre(S);
  let r = R.list()[0];
  assert.equal(fila(R, r.id), '✓--/...');
  assert.equal(R.mark(r.id, '2027-01-12', true), true);
  assert.equal(R.mark(r.id, '2027-01-13', true), true);
  r = R.list()[0];
  assert.equal(fila(R, r.id), '✓✓✓/...');
  assert.equal(r.task.date, '2027-01-14', 'la pendiente sigue siendo la de hoy');
  assert.deepEqual([S.doneByDay()['2027-01-12'], S.doneByDay()['2027-01-13']], [1, 1]);
  const hecha = S.tasks.find((x) => x.date === '2027-01-12');
  assert.deepEqual([hecha.done, hecha.doneOn], [true, '2027-01-12']);
  assert.equal(R.mark(r.id, '2027-01-12', false), true);
  assert.equal(R.mark(r.id, '2027-01-11', false), true);
  r = R.list()[0];
  assert.equal(fila(R, r.id), '--✓/...');
  assert.equal(S.doneByDay()['2027-01-12'], undefined);
  assert.equal(S.tasks.filter((x) => !x.done).length, 1, 'y no aparece otra pendiente');
  assert.equal(R.mark(r.id, '2027-01-15', true), false, 'los días que vienen no se marcan');
});

test('el historial sigue entero al cambiarle el nombre, y si la cadena se rompe se encuentra por el nombre', () => {
  const { r: reloj, R, S } = app('2027-01-11T09:00:00');
  let id = R.create({ text: 'Estirar', days: [1, 2, 3, 4, 5] }).id;
  for (const d of ['2027-01-11', '2027-01-12', '2027-01-13']) {
    reloj.a(d + 'T20:00:00');
    abre(S);
    R.mark(id, d, true);
    id = R.list()[0].id;
    if (d === '2027-01-12') S.updateTask(id, { text: 'Estirar por la mañana' });
  }
  reloj.a('2027-01-14T09:00:00');
  assert.equal(fila(R, id), '✓✓✓/.  ');
  // Se elimina la del martes desde «Completadas»: la del lunes, que llevaba el nombre de antes, se queda sin enlace
  S.removeTask(S.tasks.find((t) => t.date === '2027-01-12').id);
  assert.equal(fila(R, id), ' -✓/.  ');
  // Con el mismo nombre, vuelve a ser suya (la del miércoles lo era por la cadena)
  S.updateTask(id, { text: 'estirar' });
  assert.equal(fila(R, id), '✓-✓/.  ');
});

test('dos que se llaman igual a distinta hora no se mezclan', () => {
  const { r: reloj, R, S } = app('2027-01-13T07:00:00');
  const a = R.create({ text: 'Medicación', days: [0, 1, 2, 3, 4, 5, 6], time: '08:00' });
  const b = R.create({ text: 'Medicación', days: [0, 1, 2, 3, 4, 5, 6], time: '20:00' });
  R.mark(a.id, '2027-01-13', true);
  reloj.a('2027-01-14T09:00:00');
  abre(S);
  const [m, n] = R.list();
  assert.deepEqual([m.task.time, fila(R, m.id), n.task.time, fila(R, n.id)], ['08:00', '  ✓/...', '20:00', '  -/...']);
  assert.equal(R.twin(m), null);
  assert.ok(b);
});

test('completar la misma en dos dispositivos sin conexión no la duplica', () => {
  const A = app();
  const t = A.R.create({ text: 'Leer', days: [0, 1, 2, 3, 4, 5, 6] });
  A.S.updateTask(t.id, { notes: 'Diez páginas' });
  const antes = plano(A.S.snapshot());
  const B = app();
  B.S.applySnapshot(plano(antes), 'sync');
  A.r.a('2027-01-14T10:00:00');
  A.S.setDone(t.id, true);
  // En el otro, a la hora siguiente… y además adelanta la de mañana
  B.r.a('2027-01-14T11:00:00');
  B.S.setDone(t.id, true);
  const manana = B.R.list()[0].id;
  A.r.a('2027-01-14T10:30:00');
  A.S.setDone(A.R.list()[0].id, true);
  const junto = B.W.Sync.merge(plano(B.S.snapshot()), plano(A.S.snapshot()));
  B.S.applySnapshot(plano(junto), 'sync');
  const mias = B.S.tasks.filter((x) => x.text === 'Leer');
  assert.equal(mias.filter((x) => !x.done).length, 1, 'queda una sola por hacer');
  assert.equal(mias.filter((x) => x.id === manana).length, 1);
  assert.equal(B.S.find(manana).done, true, 'lo que se completó en el otro sigue completado');
  assert.equal(B.R.list().length, 1);
  assert.equal(B.R.list()[0].task.date, '2027-01-16');
  assert.equal(B.R.list()[0].task.notes, 'Diez páginas');
});

test('al desmarcar y volver a marcar no se pierde la siguiente (su identificador ya estaba borrado)', () => {
  const { R, S } = app();
  const t = R.create({ text: 'Leer', days: [0, 1, 2, 3, 4, 5, 6] });
  S.setDone(t.id, true);
  const primera = S.find(t.id).spawnedId;
  S.setDone(t.id, false);
  S.setDone(t.id, true);
  const segunda = S.find(t.id).spawnedId;
  assert.notEqual(segunda, primera);
  assert.ok(S.find(segunda) && !S.syncMeta.deleted[segunda]);
});

test('una de un día a la semana que se quedó sin hacer se marca en su día', () => {
  const { r: reloj, R, S } = app('2027-01-04T09:00:00');
  const t = R.create({ text: 'Basura', days: [2], time: '20:00' });
  assert.equal(t.date, '2027-01-05');
  reloj.a('2027-01-14T09:00:00');
  abre(S);
  assert.equal(S.find(t.id).date, '2027-01-05', 'sigue vencida, como siempre');
  assert.equal(R.mark(t.id, '2027-01-12', true), true);
  const r = R.list()[0];
  assert.equal(r.task.date, '2027-01-19');
  assert.equal(fila(R, r.id), ' ✓     ');
  const hecha = S.tasks.find((x) => x.done);
  assert.equal(new Date(hecha.doneAt).getHours(), 20, 'a la hora que tenía');
});

test('lo cumplido: sin contar los días de antes de tenerla ni hoy mientras está por hacer', () => {
  const { r: reloj, R, S } = app('2027-01-06T09:00:00');
  R.create({ text: 'Leer', days: [0, 1, 2, 3, 4, 5, 6] });
  for (const d of ['06', '07', '08', '10', '12', '13']) {
    reloj.a('2027-01-' + d + 'T21:00:00');
    abre(S);
    R.mark(R.list()[0].id, '2027-01-' + d, true);
  }
  reloj.a('2027-01-14T09:00:00');
  abre(S);
  const r = R.list()[0];
  assert.equal(r.since, '2027-01-06');
  assert.deepEqual(plano(R.stats(r, '2026-12-01', '2027-01-14')), { due: 8, done: 6, pct: 75 });
  assert.equal(R.streak(r), 2, 'las dos últimas, seguidas');
  assert.deepEqual(plano(R.inWeek(r, R.week(0))), { due: 7, done: 2 });
  assert.deepEqual(plano(R.day('2027-01-14')), { due: 1, done: 0 });
});

test('las archivadas cuentan, pero no se cambian', () => {
  const { r: reloj, R, S } = app('2026-12-28T09:00:00');
  R.create({ text: 'Leer', days: [0, 1, 2, 3, 4, 5, 6] });
  for (const d of ['2026-12-28', '2026-12-29', '2026-12-30']) {
    reloj.a(d + 'T21:00:00');
    abre(S);
    R.mark(R.list()[0].id, d, true);
  }
  reloj.a('2027-01-14T09:00:00');
  abre(S);
  S.archiveDone(new reloj.Date('2026-12-30T00:00:00').getTime());
  const r = R.list()[0];
  assert.equal(fila(R, r.id, 2), '✓✓✓----');
  assert.equal(R.canMark(r, '2026-12-28'), false);
  assert.equal(R.canMark(r, '2026-12-30'), true);
});

test('cambiar los días mueve la pendiente al primero que toque', () => {
  const { R, S } = app();
  const t = R.create({ text: 'Correr', days: [1, 3, 5] });
  R.setDays(t.id, [4, 6]);
  assert.deepEqual(plano([S.find(t.id).repeat, S.find(t.id).days, S.find(t.id).date]), [
    'weekly',
    [4, 6],
    '2027-01-14'
  ]);
  R.mark(t.id, '2027-01-14', true);
  const r = R.list()[0];
  R.setDays(r.id, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(S.find(r.id).date, '2027-01-15', 'hoy ya está hecha');
});
