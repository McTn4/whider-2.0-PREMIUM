/**
 * WHIDER · Haciendo: la tarea en la que estás ahora, con el tiempo que le llevas dedicado (con lo nuevo de la 1.0: js/core/next.js).
 *
 *  - Se empieza con ▶ en su fila (o desde su menú o su ficha) y se ve en tres sitios: la propia fila, con «Haciendo» y el contador;
 *    una píldora arriba, en todas las secciones; y su ficha. Pausar guarda lo que llevabas; al seguir, continúa desde ahí.
 *  - Solo se hace una a la vez: empezar otra deja en pausa la anterior (y se dice).
 *  - Las cuentas están en js/core/store.js (doingNow, workedMs, startDoing, pauseDoing). Aquí solo se enseñan.
 *  - El contador es un texto que cambia cada segundo, sin volver a dibujar nada más, y se para con la app en segundo plano.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  var timer = null, shown = null, fresh = null;

  function on() { return W.Next.on(); }
  /** La que se está haciendo, o null */
  function now() { return on() ? S().doingNow() : null; }
  /** ¿Es esta? (se pregunta por cada fila: solo se busca entre todas si está empezada) */
  function is(t) { return !!(t && t.startedAt && !t.done && now() === t); }

  /** «4:05» o, desde la hora, «1:02:34» */
  function clock(ms) {
    var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return (h ? h + ':' + U.pad(m) : m) + ':' + U.pad(s % 60);
  }
  /** «12 min» o «1 h 5 min» */
  function words(ms) {
    var min = Math.floor(ms / 60000), h = Math.floor(min / 60);
    if (!min) return W.t('menos de un minuto');
    return h ? h + ' h' + (min % 60 ? ' ' + min % 60 + ' min' : '') : min + ' min';
  }

  /* ---------- El contador ---------- */
  function counter(t) { return U.el('span.dg-time', { attrs: { role: 'timer', 'data-id': t.id }, text: clock(S().workedMs(t)) }); }
  function pillName(t) { return W.t('Haciendo: {task}, {time}', { task: t.text, time: words(S().workedMs(t)) }); }

  /** Pone al día todos los contadores a la vista y se vuelve a llamar justo cuando toca el segundo siguiente */
  function tick() {
    clearTimeout(timer); timer = null;
    var t = now(), id = t ? t.id : null;
    // Se quedó puesta tantas horas que ya no cuenta: deja de verse en marcha
    if (shown && !id && S().find(shown) && S().find(shown).startedAt) W.Router.refresh();
    shown = id;
    if (!t || document.hidden) return;
    var ms = S().workedMs(t), text = clock(ms);
    U.$$('.dg-time').forEach(function (n) { if (n.getAttribute('data-id') === id && n.textContent !== text) n.textContent = text; });
    U.$$('.dg-pill').forEach(function (n) { var name = pillName(t); if (n.getAttribute('aria-label') !== name) n.setAttribute('aria-label', name); });
    timer = setTimeout(tick, 1000 - (ms % 1000) + 10);
  }

  /* ---------- Empezar y pausar ---------- */
  function start(id) {
    // La píldora solo «entra» al empezar, no cada vez que se vuelve a dibujar la pantalla
    fresh = id; setTimeout(function () { fresh = null; }, 400);
    var was = S().startDoing(id);
    W.Audio.select(); W.Audio.vibrate([8]);
    if (was) W.Toast.show({ text: W.t('«{text}» queda en pausa', { text: was.text }), icon: 'pause' });
  }
  function pause(id) { S().pauseDoing(id); W.Audio.select(); }
  function toggle(id) { if (is(S().find(id))) pause(id); else start(id); }

  /* ---------- Lo que se ve ---------- */
  /** ▶ o ⏸ de una fila (quiet: con el ratón, ▶ sale al pasar por encima) */
  function button(t, quiet) {
    var run = is(t);
    return U.el('button.dg-btn' + (run ? '.on' : quiet ? '.quiet' : ''), {
      attrs: { type: 'button', title: run ? W.t('Pausar') : W.t('Empezar'), 'aria-label': run ? W.t('Pausar: {task}', { task: t.text }) : W.t('Empezar: {task}', { task: t.text }) },
      on: { click: function (e) { e.stopPropagation(); toggle(t.id); } }
    }, [U.icon(run ? 'pause' : 'play')]);
  }
  /** Lo que dice la línea de detalles de una fila: { text, cls } o null */
  function state(t) {
    if (is(t)) return { text: W.t('Haciendo'), cls: '.live' };
    if (S().isPaused(t)) return { text: W.t('En pausa · {time}', { time: words(S().workedMs(t)) }), cls: '.off' };
    return S().isDoing(t) ? { text: W.t('En curso'), cls: '' } : null;
  }
  /** El tiempo dedicado, si llega al minuto («32 min»): en las hechas y en las que se dejaron otro día */
  function spent(t) { var ms = on() ? S().workedMs(t) : 0; return ms >= 60000 ? words(ms) : ''; }

  function menu(anchor) {
    var t = now();
    if (!t) return;
    W.Menu.open(anchor, [
      { value: 'pause', label: W.t('Pausar'), icon: 'pause' },
      { value: 'done', label: W.t('Completar'), icon: 'check' },
      { value: 'open', label: W.t('Abrir la tarea'), icon: 'edit', gap: true }
    ], { title: t.text }).then(function (v) {
      if (v === 'pause') pause(t.id);
      else if (v === 'done') { if (!t.done) W.TaskCard.actions.toggle(t.id, false); }
      else if (v === 'open') W.Editor.open(t.id);
    });
  }
  /** La píldora de arriba: en el móvil, a la izquierda de la barra; en el ordenador, con el nombre de la tarea. null si no haces ninguna */
  function pill() {
    var t = now();
    if (!t) return null;
    return U.el('button.dg-pill' + (fresh === t.id ? '.in' : ''), { attrs: { type: 'button', 'aria-haspopup': 'menu', 'aria-label': pillName(t), title: t.text }, on: { click: function (e) { menu(e.currentTarget); } } }, [
      U.el('i.dg-dot', { attrs: { 'aria-hidden': 'true' } }), U.el('span.dg-word', { text: W.t('Haciendo') }), counter(t), U.el('span.dg-name', { text: t.text })
    ]);
  }

  W.Doing = {
    on: on, now: now, is: is, clock: clock, words: words, counter: counter, start: start, pause: pause, toggle: toggle,
    button: button, state: state, spent: spent, pill: pill,
    init: function () {
      if (!on()) return;
      // Al cambiar algo, lo que se vuelve a dibujar ya sale con su tiempo: aquí solo se pone (o se quita) en marcha
      S().subscribe(function () { setTimeout(tick, 0); });
      document.addEventListener('visibilitychange', tick);
      tick();
    }
  };
})(window.Whider);
