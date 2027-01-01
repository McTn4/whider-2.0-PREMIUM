/**
 * WHIDER · El recuento del día, en Inicio (desde la 2.0, en lugar del calendario del mes).
 *
 *  - Un anillo con un tramo por tarea: lo hecho, en trazo grueso; lo que queda, en trazo fino y del color de su importancia. Al
 *    completar la última se cierra.
 *  - Al lado, cuántas quedan, de qué importancia, y cuántas hay vencidas de otros días.
 *  - Debajo, la semana: cuántas tareas tiene cada día y cuántas has hecho. Tocar un día lo abre en el calendario.
 *
 * Cuenta lo mismo que el widget de Android: las tareas de hoy y las que completas hoy aunque fueran de otro día.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U;
  var KINDS = ['danger', 'purple', 'star', 'none'];
  /** Con más tareas que estas, un tramo por cada grupo (lo hecho y cada importancia) en lugar de uno por tarea */
  var MAX_SEGMENTS = 16;
  /** Lo que se vio la última vez, para que el tramo recién completado se note */
  var before = { day: '', done: 0 };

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

  /** La semana de hoy, día a día: { ds, total, done }. En los pasados, lo que hiciste ese día y lo que se quedó sin hacer */
  function week(st) {
    var td = U.today(), log = st.doneByDay(), by = {}, days = [], c = today(st);
    st.tasks.forEach(function (t) { if (t.date) { var b = by[t.date] || (by[t.date] = { done: 0, left: 0 }); if (t.done) b.done++; else b.left++; } });
    var first = U.addDays(td, -((U.weekday(td) - st.settings.weekStart + 7) % 7));
    for (var i = 0; i < 7; i++) {
      var ds = U.addDays(first, i), b = by[ds] || { done: 0, left: 0 }, done = ds < td ? log[ds] || 0 : b.done;
      days.push(ds === td ? { ds: ds, total: c.total, done: c.done } : { ds: ds, total: done + b.left, done: done });
    }
    return days;
  }

  /* ---------- El anillo ---------- */
  var R = 52, C = 60, THICK = 10;
  function at(deg) { var a = (deg - 90) * Math.PI / 180; return (C + R * Math.cos(a)).toFixed(2) + ' ' + (C + R * Math.sin(a)).toFixed(2); }
  /** Tramo de «from» a «to» (en grados, desde arriba). El hueco entre tramos cuenta con sus puntas redondas */
  function arc(from, to, cls, title) {
    var gap = (THICK + 3.5) / R * 90 / Math.PI, a = from + gap, b = Math.max(a + 0.1, to - gap);
    return U.svg('path', { 'class': 'dy-seg ' + cls, d: 'M' + at(a) + 'A' + R + ' ' + R + ' 0 ' + (b - a > 180 ? 1 : 0) + ' 1 ' + at(b) }, title ? [named(title)] : []);
  }
  function named(text) { var n = U.svg('title', {}); n.textContent = text; return n; }

  function ring(st, c) {
    var full = function (cls) { return U.svg('circle', { 'class': 'dy-seg ' + cls, cx: C, cy: C, r: R }); };
    var left = c.total - c.done, parts = [];
    if (!c.total) parts.push(full('none empty'));
    else if (!left) parts.push(full('done'));
    else if (c.total === 1) parts.push(full(KINDS.filter(function (k) { return c.left[k]; })[0]));
    else {
      var fresh = before.day === U.today() ? before.done : c.done, turn = 0, each = 360 / c.total, many = c.total > MAX_SEGMENTS;
      var put = function (n, cls, title) {
        for (var i = 0; i < n; i += many ? n : 1) {
          var size = many ? n * each : each;
          parts.push(arc(turn, turn + size, cls + (cls === 'done' && !many && i >= fresh ? ' new' : ''), title(n)));
          turn += size;
        }
      };
      put(c.done, 'done', function (n) { return U.plural(n, 'hecha', 'hechas'); });
      KINDS.forEach(function (k) { put(c.left[k], k, function (n) { return kindText(k, n); }); });
    }
    before = { day: U.today(), done: c.done };
    return U.el('div.dy-ring', { attrs: { 'aria-hidden': 'true' } }, [
      U.svg('svg', { viewBox: '0 0 120 120', focusable: 'false' }, parts),
      U.el('span.dy-num', [U.el('b', { text: String(c.done) }), U.el('small', { text: c.total ? W.t('de {total}', { total: c.total }) : W.t('tareas') })])
    ]);
  }

  function kindText(k, n) {
    return k === 'danger' ? U.plural(n, 'urgente', 'urgentes') : k === 'purple' ? U.plural(n, 'importante', 'importantes')
      : k === 'star' ? U.plural(n, 'destacada', 'destacadas') : U.plural(n, 'normal', 'normales');
  }

  /* ---------- La semana ---------- */
  function dayButton(st, d) {
    var td = U.today();
    var label = U.cap(U.fmtLong(d.ds)) + ': ' + (!d.total ? W.t('sin tareas') : d.ds > td && !d.done ? U.plural(d.total, 'tarea', 'tareas') : W.t('{done} de {total} hechas', { done: d.done, total: d.total }));
    var all = d.total > 0 && d.done >= d.total;
    var day = U.el('button.dy-day' + (d.ds === td ? '.today' : '') + (all ? '.all' : '') + (d.total ? '' : '.none'), {
      attrs: { type: 'button', title: label, 'aria-label': label, 'aria-current': d.ds === td ? 'date' : null },
      on: { click: function () {
        var p = U.parse(d.ds);
        st.ui.calSelected = d.ds;
        st.ui.calMonth = { y: p.getFullYear(), m: p.getMonth() };
        W.Router.go('calendar');
      } }
    }, [
      U.el('span.dy-mini', [
        U.svg('svg', { viewBox: '0 0 36 36', 'aria-hidden': 'true', focusable: 'false' }, [
          U.svg('circle', { 'class': 'dy-track', cx: 18, cy: 18, r: 15.5 }),
          d.done ? U.svg('circle', { 'class': 'dy-part', cx: 18, cy: 18, r: 15.5, pathLength: 100, 'stroke-dasharray': all ? '100 0' : Math.round(d.done / d.total * 100) + ' 100' }) : null
        ].filter(Boolean)),
        d.total ? U.el('b', { text: String(d.total) }) : null
      ])
    ]);
    // La letra va encima del botón, no dentro: su nombre ya dice el día entero (y así empieza por lo que se ve en él)
    return U.el('div.dy-cell', [day, U.el('span.dy-wd' + (d.ds === td ? '.today' : ''), { attrs: { 'aria-hidden': 'true' }, text: U.WEEKDAYS_LETTER[U.weekday(d.ds)] })]);
  }

  function card() {
    var st = W.State, c = today(st), left = c.total - c.done;
    var head = !c.total ? W.t('Nada para hoy') : left ? W.tn(left, 'Te queda {n} hoy', 'Te quedan {n} hoy') : W.t('Todo hecho por hoy');
    var kinds = KINDS.filter(function (k) { return c.left[k]; });
    // Si ninguna tiene importancia, decir «5 normales» no añade nada
    var lines = kinds.length === 1 && kinds[0] === 'none' ? [] : kinds.map(function (k) {
      return U.el('li', [U.el('i.imp-dot.imp-' + k, { attrs: { 'aria-hidden': 'true' } }), U.el('span', { text: kindText(k, c.left[k]) })]);
    });
    if (c.late) lines.push(U.el('li', [U.el('button.dy-late', { attrs: { type: 'button' }, on: { click: function () { st.ui.taskView = { type: 'smart', id: 'today' }; W.Router.go('tasks'); } } },
      [U.icon('alert', 'xs'), U.el('span', { text: U.plural(c.late, 'vencida', 'vencidas') })])]));
    return U.el('section.dy', { attrs: { 'aria-label': W.t('Recuento del día') } }, [
      U.el('div.dy-top', [
        ring(st, c),
        U.el('div.dy-text', [
          U.el('p.dy-h', { text: head }),
          c.total ? U.el('p.sr-only', { text: W.t('{done} de {total} hechas', { done: c.done, total: c.total }) }) : null,
          lines.length ? U.el('ul.dy-left', lines) : null
        ])
      ]),
      U.el('div.dy-week', { attrs: { role: 'group', 'aria-label': W.t('Esta semana') } }, week(st).map(function (d) { return dayButton(st, d); }))
    ]);
  }

  W.DayCount = { today: today, week: week, card: card };
})(window.Whider);
