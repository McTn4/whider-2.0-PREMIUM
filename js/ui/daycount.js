/**
 * WHIDER · Cómo va el día, arriba del todo en Inicio (con lo nuevo).
 *
 * La W del logotipo se va dibujando con lo que haces: cada tarea hecha la hace avanzar y, con la última, queda entera. Al lado,
 * cuántas llevas; y, si queda algo urgente o importante, cuánto.
 *
 * Cuenta lo mismo que el widget de Android: las tareas de hoy y las que completas hoy aunque fueran de otro día.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U;
  /** Lo que se vio la última vez, para que la W avance desde ahí */
  var seen = { day: '', part: 0 };

  /** Las de hoy: { total, done, left: { danger, purple, star, none }, late } */
  function today(st) {
    var td = U.today(), c = { total: 0, done: 0, left: { danger: 0, purple: 0, star: 0, none: 0 }, late: 0 };
    st.tasks.forEach(function (t) {
      if (t.date === td || (t.done && t.doneOn === td)) {
        c.total++;
        if (t.done) c.done++; else c.left[c.left[t.highlight] === undefined ? 'none' : t.highlight]++;
      } else if (!t.done && t.date && t.date < td) c.late++;
    });
    return c;
  }

  function line() {
    var c = today(W.State), td = U.today(), all = c.total > 0 && c.done >= c.total;
    var from = seen.day === td ? seen.part * c.total : 0;
    seen = { day: td, part: c.total ? c.done / c.total : 0 };
    var left = [c.left.danger ? U.el('span.p-danger', { text: U.plural(c.left.danger, 'urgente', 'urgentes') }) : null,
      c.left.purple ? U.el('span.p-purple', { text: U.plural(c.left.purple, 'importante', 'importantes') }) : null].filter(Boolean);
    return U.el('div.dl', { attrs: { role: 'group', 'aria-label': W.t('Recuento del día') } }, [
      W.Mark.w(c.done, c.total, from),
      U.el('div.dl-text', [
        U.el('p.dl-n', { text: !c.total ? W.t('Nada para hoy') : all ? W.t('Día completo') : W.t('{done} de {total}', { done: c.done, total: c.total }) }),
        U.el('p.dl-sub', { text: (all ? U.plural(c.done, 'hecha', 'hechas') + ' · ' : '') + U.fmtLong(td) })
      ]),
      left.length ? U.el('p.dl-left', left) : null
    ]);
  }

  W.DayCount = { today: today, line: line };
})(window.Whider);
