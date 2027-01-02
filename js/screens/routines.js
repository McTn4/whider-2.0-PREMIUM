/**
 * WHIDER · Tareas → Rutinas: todas, en su tabla (js/ui/routines.js), semana a semana. Aquí se ven también las que hoy no tocan, lo
 * cumplido en la semana y en las últimas cuatro, y las semanas de antes.
 */
window.Whider = window.Whider || {};
window.Whider.Screens = window.Whider.Screens || {};

(function (W) {
  'use strict';
  var U = W.U, R = W.Routines;
  /** Hasta dónde se puede volver: lo mismo que se puede marcar (90 días) */
  var WEEKS = 12;
  var back = 0;

  function move(by) {
    var to = Math.max(0, Math.min(WEEKS, back + by));
    if (to === back) return;
    back = to;
    W.Audio.select();
    W.Router.refresh();
  }
  /** «Esta semana» o de qué día a qué día, con las flechas para ir a las de antes */
  function weekNav(days) {
    var step = function (by, icon, label, off) {
      return U.el('button.circle-btn', { attrs: { type: 'button', 'aria-label': label, title: label, disabled: off ? '' : null }, on: { click: function () { move(by); } } }, [U.icon(icon, 'sm')]);
    };
    return U.el('div.rut-nav', [
      U.el('b', { attrs: { 'aria-live': 'polite' }, text: !back ? W.t('Esta semana') : back === 1 ? W.t('La semana pasada') : U.fmtRange(days[0], days[6]) }),
      back > 1 ? U.el('button.link-btn', { attrs: { type: 'button' }, text: W.t('Volver a esta'), on: { click: function () { move(-back); } } }) : null,
      U.el('span.rut-steps', [step(1, 'left', W.t('Semana anterior'), back >= WEEKS), step(-1, 'right', W.t('Semana siguiente'), !back)])
    ]);
  }
  /** Sin ninguna todavía: con qué se puede empezar, ya escrito */
  function starters() {
    return U.el('div.rut-start', [U.el('p.hint', { text: W.t('Empieza con una de estas y cámbiala a tu gusto:') }),
      U.el('div.chips.wrap', [W.t('Leer 20 minutos cada día'), W.t('Entrenar los lunes, miércoles y viernes'), W.t('Revisar el correo de lunes a viernes a las 9:00')].map(function (text) {
        return U.el('button.chip', { attrs: { type: 'button' }, on: { click: function () { W.RoutineTable.add(text); } } }, [U.el('span', { text: text })]);
      }))]);
  }

  W.Screens.routines = {
    title: W.t('Rutinas'),
    render: function (root, full) {
      if (full) back = 0;
      var list = R.list(), days = R.week(back), d = W.State.ui.drafts.routine;
      var head = W.UI.header({ title: W.t('Rutinas'), twins: 'routines' });
      W.UI.mount(root, head, [
        list.length ? weekNav(days) : null,
        W.RoutineTable.table({ full: true, back: back }),
        list.length || (d && d.open) ? W.RoutineTable.twinNotice(list) : starters()
      ].filter(Boolean));
    },
    /** Atrás: de una semana anterior, a esta */
    back: function () { if (!back) return false; move(-back); return true; },
    leave: function () { W.State.ui.drafts.routine = null; }
  };
})(window.Whider);
