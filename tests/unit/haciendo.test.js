// El tiempo de la tarea que se está haciendo (desde la 2.0): js/core/store.js y cómo se junta entre dispositivos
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
    /** Pasan unos minutos */
    pasan(min) {
      ahora += min * 60000;
    },
    /** Otro día, a otra hora */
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
  'js/core/store.js',
  'js/core/sync.js'
];
/** La app con lo nuevo a la vista (o la 1.0, con next: false), un viernes a las 9:40 */
function app(next = true) {
  const r = reloj('2026-11-20T09:40:00');
  const W = cargar(ARCHIVOS, { ventana: { Date: r.Date, WHIDER_CONFIG: { next } } });
  return { r, W, S: W.State };
}
const min = (S, t) => S.workedMs(t) / 60000;

test('empezar, pausar y seguir: el tiempo se suma y solo corre mientras se hace', () => {
  const { r, S } = app();
  const t = S.addTask({ text: 'Informe' });
  assert.equal(S.doingNow(), null);
  assert.equal(min(S, t), 0);
  S.startDoing(t.id);
  assert.equal(S.doingNow(), t);
  r.pasan(12);
  assert.equal(min(S, t), 12, 'mientras se hace, corre');
  assert.equal(S.isPaused(t), false);
  S.pauseDoing(t.id);
  assert.equal(S.doingNow(), null);
  assert.equal(S.isPaused(t), true);
  r.pasan(30);
  assert.equal(min(S, t), 12, 'en pausa, no');
  S.startDoing(t.id);
  r.pasan(0.5);
  assert.equal(min(S, t), 12.5, 'al seguir, continúa desde ahí');
});

test('solo se hace una a la vez: empezar otra deja la primera en pausa con su tiempo', () => {
  const { r, S } = app();
  const a = S.addTask({ text: 'Informe' }),
    b = S.addTask({ text: 'Correo' });
  assert.equal(S.startDoing(a.id), null);
  r.pasan(5);
  assert.equal(S.startDoing(b.id), a, 'dice cuál ha quedado en pausa');
  assert.equal(S.doingNow(), b);
  assert.equal(a.startedAt, null);
  assert.equal(min(S, a), 5);
  r.pasan(3);
  assert.equal(min(S, a), 5);
  assert.equal(min(S, b), 3);
  assert.equal(S.startDoing(b.id), null, 'empezar la que ya se hace no cambia nada');
  assert.equal(min(S, b), 3);
});

test('al completarla se queda con lo que se le ha dedicado; la siguiente repetición empieza de cero', () => {
  const { r, S } = app();
  const t = S.addTask({ text: 'Leer', date: '2026-11-20', repeat: 'daily' });
  S.startDoing(t.id);
  r.pasan(20);
  S.setDone(t.id, true);
  assert.equal(S.doingNow(), null);
  assert.equal(t.startedAt, null);
  assert.equal(min(S, t), 20);
  const otra = S.find(t.spawnedId);
  assert.equal(otra.startedAt, null);
  assert.equal(min(S, otra), 0);
  // Marcada sin querer: vuelve con su tiempo, en pausa
  S.setDone(t.id, false);
  assert.equal(min(S, t), 20);
  assert.equal(S.isPaused(t), true);
});

test('completada hace un rato desde el widget: cuenta hasta entonces', () => {
  const { r, S } = app();
  const t = S.addTask({ text: 'Informe' });
  S.startDoing(t.id);
  const antes = r.Date.now();
  r.pasan(50);
  S.setDone(t.id, true, antes + 10 * 60000);
  assert.equal(min(S, t), 10);
});

test('si se quedó puesta más de doce horas, ese rato no cuenta y se puede volver a empezar', () => {
  const { r, S } = app();
  const t = S.addTask({ text: 'Informe' });
  S.startDoing(t.id);
  r.pasan(30);
  S.pauseDoing(t.id);
  S.startDoing(t.id);
  r.pasan(11 * 60);
  assert.equal(S.doingNow(), t, 'a las once horas sigue contando');
  r.pasan(2 * 60);
  assert.equal(S.doingNow(), null);
  assert.equal(S.isDoing(t), true, 'sigue en curso, como en la 1.0');
  assert.equal(min(S, t), 30);
  S.startDoing(t.id);
  r.pasan(1);
  assert.equal(S.doingNow(), t);
  assert.equal(min(S, t), 31);
  r.pasan(13 * 60);
  S.setDone(t.id, true);
  assert.equal(min(S, t), 30, 'tampoco al completarla');
});

test('con varias empezadas (en otros dispositivos o con la 1.0) cuenta la última', () => {
  const { r, S } = app();
  const a = S.addTask({ text: 'Informe' }),
    b = S.addTask({ text: 'Correo' });
  S.setStarted(a.id, true);
  r.pasan(1);
  S.setStarted(b.id, true);
  r.pasan(4);
  assert.equal(S.doingNow(), b);
  assert.equal(min(S, a), 0);
  assert.equal(min(S, b), 4);
});

test('en una tarea de cada día el tiempo es el de ese día: lo de ayer, sin hacer, no se arrastra', () => {
  const { r, W, S } = app();
  const leer = S.addTask({ text: 'Leer', date: '2026-11-20', repeat: 'daily' }),
    informe = S.addTask({ text: 'Informe', date: '2026-11-20' });
  for (const t of [leer, informe]) {
    S.startDoing(t.id);
    r.pasan(15);
    S.pauseDoing(t.id);
  }
  const nube = JSON.parse(JSON.stringify(leer));
  r.a('2026-11-21T08:00:00');
  S.rollRoutines();
  assert.equal(leer.date, '2026-11-21');
  assert.equal(min(S, leer), 0, 'hoy no se le ha dedicado nada');
  assert.equal(S.isPaused(leer), false);
  assert.equal(min(S, informe), 15, 'una tarea normal sí conserva lo suyo');
  S.startDoing(leer.id);
  r.pasan(2);
  assert.equal(min(S, leer), 2);
  // Al sincronizar con la copia de ayer, lo de ayer no vuelve
  for (const m of [W.Sync.mergeTask(leer, nube), W.Sync.mergeTask(nube, leer)]) {
    assert.equal(m.focusMin, 0);
    assert.equal(m.startedAt, leer.startedAt);
  }
  // Y completada sin haberla empezado hoy, tampoco lo de ayer
  r.a('2026-11-22T08:00:00');
  S.pauseDoing(leer.id);
  S.rollRoutines();
  r.a('2026-11-23T08:00:00');
  S.rollRoutines();
  S.setDone(leer.id, true);
  assert.equal(min(S, leer), 0);
});

test('entre dispositivos, el tiempo de una tarea solo suma: se queda el mayor', () => {
  const { r, W, S } = app();
  const t = S.addTask({ text: 'Informe' });
  const otro = JSON.parse(JSON.stringify(t));
  S.startDoing(t.id);
  r.pasan(25);
  S.pauseDoing(t.id);
  // En el otro dispositivo, sin conexión, se cambió después el texto
  r.pasan(5);
  otro.text = 'Informe anual';
  otro.updatedAt = r.Date.now();
  otro.ft = { text: otro.updatedAt };
  const m = W.Sync.mergeTask(t, otro);
  assert.equal(m.text, 'Informe anual');
  assert.equal(m.focusMin, 25);
});

test('en la 1.0 «En curso» no mide nada', () => {
  const { r, S } = app(false);
  const t = S.addTask({ text: 'Informe' });
  S.setStarted(t.id, true);
  r.pasan(40);
  S.setStarted(t.id, false);
  assert.equal(t.focusMin, 0);
  S.setStarted(t.id, true);
  r.pasan(40);
  S.setDone(t.id, true);
  assert.equal(t.focusMin, 0);
});
