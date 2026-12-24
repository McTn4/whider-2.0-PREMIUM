/**
 * WHIDER · Calendario con tres vistas:
 *  - Mes: cuadrícula con puntos (uno por tarea pendiente, uno que brilla si hay algo vencido y
 *    uno hueco para las repeticiones futuras) y el día elegido por horas con un campo para añadir.
 *  - Semana: tira de 7 días y el día por horas; toca un hueco para crear una tarea a esa hora
 *    y mantén pulsada una tarea para arrastrarla a otra hora.
 *  - Agenda: lo vencido y los próximos 30 días, con las tareas que se repiten.
 * Filtro por lista y opción de mostrar u ocultar las completadas.
 * Las tareas de cada día (cada día, laborables o varios días por semana) no llenan cada día del calendario ni se
 * esconden tras un «+N más»: van en una fila «↻ Cada día» con cuántas son (y cuántas llevas hechas), que se despliega
 * con un toque; en el día elegido se ven todas. Ajustes → Calendario: agrupadas, una a una u ocultas.
 */
window.Whider = window.Whider || {};
window.Whider.Screens = window.Whider.Screens || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  var slideDir = 0, rootEl = null;
  var HOUR_H = 56;
  var VIEWS = [{ value: 'month', label: W.t('Mes') }, { value: 'week', label: W.t('Semana') }, { value: 'agenda', label: W.t('Agenda') }];
  var DESK_VIEWS = [{ value: 'month', label: W.t('Mes') }, { value: 'week', label: W.t('Semana') }, { value: 'day', label: W.t('Día') }, { value: 'agenda', label: W.t('Agenda') }];
  function blockMin(t) { return t.duration || 45; }

  /* ---------- Tareas de cada día ---------- */
  /** Cómo se ven en el calendario: 'group' (una fila que se despliega), 'all' (una a una) o 'hide' */
  function rtMode(st) { var m = st.settings.calRoutines; return m === 'all' || m === 'hide' ? m : 'group'; }
  function isRt(t) { return !!(t && W.Schema.isRoutine && W.Schema.isRoutine(t)); }
  /** Días con las tareas de cada día desplegadas (mientras la app está abierta) */
  var rtOpen = {};
  /** Separa las tareas de cada día del resto: items = [{ t, proj }] → { other, routines } */
  function splitRt(st, items) {
    var other = [], routines = [], mode = rtMode(st);
    items.forEach(function (x) { if (x.t && !x.ev && isRt(x.t) && mode !== 'all') routines.push(x); else other.push(x); });
    return { other: other, routines: mode === 'hide' ? [] : routines, hidden: mode === 'hide' ? items.filter(function (x) { return x.t && !x.ev && isRt(x.t); }).length : 0 };
  }
  /** Cuántas tareas de cada día se completaron ese día (aunque no se vean las completadas) */
  function rtDoneOn(st, ds) { return st.tasks.filter(function (t) { return t.done && t.doneOn === ds && isRt(t) && (!st.ui.calList || t.listId === st.ui.calList); }).length; }
  /**
   * La fila «↻ Cada día» de un día: cuántas son y, hoy y en días pasados, cuántas llevas hechas. Un toque las
   * despliega (o las pliega) ahí mismo. cls: la clase de las fichas de ese sitio (mg-chip, chip…)
   */
  function rtChip(st, ds, routines, cls) {
    var td = U.today(), pend = routines.filter(function (x) { return x.proj || !x.t.done; }).length;
    var done = ds <= td ? rtDoneOn(st, ds) : 0, total = pend + done, open = !!rtOpen[ds];
    var count = done ? done + '/' + total : String(total);
    var b = U.el('button.' + cls + '.rt' + (open ? '.open' : '') + (done && !pend ? '.done' : ''), {
      attrs: { type: 'button', 'aria-expanded': open ? 'true' : 'false',
        title: open ? W.t('Plegar las tareas de cada día') : W.t('Ver las tareas de cada día') }
    }, [U.icon('repeat'), U.el('span', { text: W.t('Cada día') }),
      // A la vista, la cifra corta («1/3»); para el lector de pantalla, en palabras («Cada día: 1 de 3 hechas»)
      U.el('em.rt-n', { attrs: { 'aria-hidden': 'true' }, text: count }),
      U.el('span.sr-only', { text: ': ' + (done ? W.t('{done} de {total} hechas', { done: done, total: total }) : U.plural(total, 'tarea', 'tareas')) }),
      U.icon(open ? 'up' : 'down')]);
    b.addEventListener('click', function (e) { e.stopPropagation(); rtOpen[ds] = !open; W.Audio.select(); rerender(); });
    b.addEventListener('dblclick', function (e) { e.stopPropagation(); });
    return b;
  }
  function endLabel(t) { var e = (minutesOf(t) + (t.duration || 0)) % 1440; return U.fmtTime(U.pad(Math.floor(e / 60)) + ':' + U.pad(e % 60)); }

  /* ---------- Exportar a otros calendarios (iCalendar .ics) ---------- */
  function icsText(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function icsFold(line) { var out = []; while (line.length > 73) { out.push(line.slice(0, 73)); line = ' ' + line.slice(73); } out.push(line); return out.join('\r\n'); }
  function exportIcs(st) {
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var RR = { daily: 'FREQ=DAILY', weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' };
    var PRI = { danger: 1, purple: 3, star: 5 };
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//WHIDER//Calendario//ES', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:WHIDER'];
    var n = 0;
    st.tasks.filter(function (t) { return t.date && !t.done; }).forEach(function (t) {
      var d = t.date.replace(/-/g, ''), l = t.listId ? st.getList(t.listId) : null;
      lines.push('BEGIN:VEVENT', 'UID:' + t.id + '@whider', 'DTSTAMP:' + stamp);
      if (t.time) {
        var s = U.parse(t.date); var p = t.time.split(':'); s.setHours(+p[0], +p[1], 0, 0);
        var e = new Date(s.getTime() + (t.duration || 30) * 60000);
        var f = function (x) { return U.ymd(x).replace(/-/g, '') + 'T' + U.pad(x.getHours()) + U.pad(x.getMinutes()) + '00'; };
        lines.push('DTSTART:' + f(s), 'DTEND:' + f(e));
      } else lines.push('DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + U.addDays(t.date, 1).replace(/-/g, ''));
      lines.push(icsFold('SUMMARY:' + icsText(t.text)));
      if (t.notes) lines.push(icsFold('DESCRIPTION:' + icsText(t.notes)));
      if (l) lines.push(icsFold('CATEGORIES:' + icsText(l.name)));
      if (t.repeat === 'weekly' && t.days && t.days.length) lines.push('RRULE:FREQ=WEEKLY;BYDAY=' + t.days.map(function (x) { return ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][x]; }).join(','));
      else if (RR[t.repeat]) lines.push('RRULE:' + RR[t.repeat]);
      if (PRI[t.highlight]) lines.push('PRIORITY:' + PRI[t.highlight]);
      if (t.warn && t.time) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(t.text), 'TRIGGER:-PT' + (typeof t.remindBefore === 'number' ? t.remindBefore : st.settings.remindBefore) + 'M', 'END:VALARM');
      lines.push('END:VEVENT');
      n++;
    });
    lines.push('END:VCALENDAR');
    if (!n) { W.Toast.show({ text: W.t('No hay tareas pendientes con fecha para exportar'), icon: 'info' }); return; }
    U.saveFile('whider-calendario', lines.join('\r\n') + '\r\n', 'ics');
    if (!window.WhiderDesktop) W.Toast.show({ text: W.t('{n} · ábrelo con tu calendario', { n: U.plural(n, 'tarea exportada', 'tareas exportadas') }), icon: 'download' });
  }

  /* ---------- Estado de la vista ---------- */
  function ui(st) {
    // En el ordenador, la vista al abrir se elige en Ajustes → Personalización
    if (!st.ui.calView) st.ui.calView = W.Layout.desktop ? (st.settings.desk.calView || 'month') : /^(month|week|agenda)$/.test(st.settings.calViewMobile) ? st.settings.calViewMobile : 'month';
    if (!st.ui.calSelected) st.ui.calSelected = U.today();
    if (!st.ui.calMonth) { var n = U.parse(st.ui.calSelected); st.ui.calMonth = { y: n.getFullYear(), m: n.getMonth() }; }
    if (st.ui.calShowDone === undefined) st.ui.calShowDone = true;
    return st.ui;
  }
  function rerender() { if (!rootEl) return; var back = W.UI.trail(); W.Screens.calendar.render(rootEl); back(); }
  function select(st, ds) {
    st.ui.calSelected = ds;
    var d = U.parse(ds);
    st.ui.calMonth = { y: d.getFullYear(), m: d.getMonth() };
  }
  function weekStart(st, ds) { var ws = st.settings.weekStart; return U.addDays(ds, -((U.weekday(ds) - ws + 7) % 7)); }
  function dayName(ds) {
    var td = U.today();
    if (ds === td) return W.t('Hoy');
    if (ds === U.addDays(td, 1)) return W.t('Mañana');
    if (ds === U.addDays(td, -1)) return W.t('Ayer');
    return U.fmtLong(ds);
  }

  /* ---------- Datos: tareas reales y repeticiones previstas ---------- */
  function pool(st) {
    var f = st.ui.calList;
    return st.tasks.filter(function (t) { return (!f || t.listId === f) && (st.ui.calShowDone || !t.done); });
  }
  /**
   * { fecha: [tareas] }, { fecha: [{ base, date }] } (repeticiones previstas) y { fecha: [eventos] } de los
   * calendarios suscritos (js/core/calendars.js) para un intervalo
   */
  function collect(st, from, to) {
    var byDate = {}, proj = {}, n = 0;
    pool(st).forEach(function (t) {
      if (t.date && t.date >= from && t.date <= to) (byDate[t.date] = byDate[t.date] || []).push(t);
      if (!t.done && t.repeat !== 'none' && n < 400) {
        st.occurrences(t, from, to, 62).forEach(function (d) { (proj[d] = proj[d] || []).push({ base: t, date: d }); n++; });
      }
    });
    return { byDate: byDate, proj: proj, ev: W.Calendars ? W.Calendars.byDate(from, to) : {} };
  }
  function eventsOf(data, ds) { return (data.ev && data.ev[ds]) || []; }
  function evCount(n) { return U.plural(n, 'evento', 'eventos'); }
  /** Bloque de un evento en el día por horas o en la semana (no se arrastra: se abre su ficha) */
  function eventBlock(e, style, desk) {
    var blk = U.el('div.blk.ev' + (desk ? '.wg-blk' : ''), {
      attrs: { role: 'button', tabindex: '0', title: W.CalSubs.label(e), 'aria-label': W.t('Evento: {label}', { label: W.CalSubs.label(e) }) }, style: style
    }, [U.el('b', { text: W.CalSubs.title(e) }), U.el('small', { text: W.CalSubs.when(e) + (e.calName ? ' · ' + e.calName : '') })]);
    blk.addEventListener('click', function (ev) { ev.stopPropagation(); W.CalSubs.open(e); });
    blk.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') W.CalSubs.open(e); });
    return blk;
  }
  function sortDay(st, list) {
    return list.slice().sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (!!a.time !== !!b.time) return a.time ? -1 : 1;
      return st.compareDeadline(a, b);
    });
  }

  /* ---------- Filas (reales y previstas) ---------- */
  function projectedRow(st, p) {
    var t = p.base;
    // No se puede marcar antes de su día: en lugar de la casilla, el símbolo de repetir
    var check = U.el('span.check.rep' + (t.highlight !== 'none' ? '.p-' + t.highlight : ''), { attrs: { 'aria-hidden': 'true' } }, [U.icon('repeat')]);
    var meta = U.el('div.task-meta', [U.el('span.rep-tag', [U.icon('repeat'), W.Schema.repeatLabel(t, st.settings.weekStart)])]);
    var l = t.listId ? st.getList(t.listId) : null;
    if (l) { meta.appendChild(U.el('span.sep', { text: '·' })); meta.appendChild(U.el('span', { text: l.name })); }
    // En el móvil no hay columna de horas: la hora va delante, en la línea de detalles
    var desk = W.Layout.desktop;
    if (!desk && t.time) {
      meta.insertBefore(U.el('span.sep', { text: '·' }), meta.firstChild);
      meta.insertBefore(U.el('span.m-num', { text: U.fmtTime(t.time) }), meta.firstChild);
    }
    var body = U.el('div.task-body', [desk ? U.el('span.tl-time' + (t.time ? '' : '.none'), { text: t.time ? U.fmtTime(t.time) : '—' }) : null, check,
      U.el('div.task-main', [U.el('span.task-title', { text: t.text }), meta])]);
    body.addEventListener('click', function () { W.Editor.open(t.id); });
    return U.el('li.task.projected', { attrs: { 'aria-label': W.t('{text} (se repite)', { text: t.text }) } }, [body]);
  }
  /**
   * Las tareas de un día (la del día elegido y cada día de la agenda). Las de cada día, aparte y bajo su cabecera
   * («Cada día · 2/5»); con `fold` (agenda), plegadas hasta que se toca la cabecera.
   */
  function dayList(st, ds, real, proj, fold) {
    var items = (real || []).map(function (t) { return { t: t, proj: false }; }).concat((proj || []).map(function (p) { return { t: p.base, proj: true, p: p }; }));
    var parts = splitRt(st, items);
    var oReal = sortDay(st, parts.other.filter(function (x) { return !x.proj; }).map(function (x) { return x.t; }));
    // En el ordenador, la columna de las horas (con «—» en las que no tienen, así todos los días quedan alineados). En
    // el móvil no hay columna: cada tarea empieza en el mismo borde, también de un día a otro en la agenda, y su hora
    // va bajo el título, como en Inicio
    var desk = W.Layout.desktop;
    var tl = function (t) { return desk ? { ctx: 'day', time: t.time ? U.fmtTime(t.time) : '—' } : { ctx: 'day', timeMeta: true }; };
    var ul = W.TaskCard.list(oReal, tl);
    parts.other.filter(function (x) { return x.proj; }).forEach(function (x) { ul.appendChild(projectedRow(st, x.p)); });
    if (parts.routines.length) {
      var open = fold ? !!rtOpen[ds] : rtOpen[ds] !== false;
      var td = U.today(), rPend = parts.routines.filter(function (x) { return x.proj || !x.t.done; }).length;
      var rDone = ds <= td ? rtDoneOn(st, ds) : 0, rTotal = rPend + rDone;
      var head = U.el('li.rt-head' + (open ? '.open' : ''), [U.el('button.rt-toggle', {
        attrs: { type: 'button', 'aria-expanded': open ? 'true' : 'false' },
        on: { click: function () { rtOpen[ds] = !open; W.Audio.select(); rerender(); } }
      }, [U.icon('repeat'), U.el('strong', { text: W.t('Cada día') }),
        U.el('span', { text: rDone ? W.t('{done} de {total} hechas', { done: rDone, total: rTotal }) : U.plural(rTotal, 'tarea', 'tareas') }),
        rDone ? U.el('span.rt-bar', [U.el('i', { style: { width: Math.round(rDone / rTotal * 100) + '%' } })]) : null,
        U.icon(open ? 'up' : 'down')])]);
      ul.appendChild(head);
      if (open) {
        var rReal = sortDay(st, parts.routines.filter(function (x) { return !x.proj; }).map(function (x) { return x.t; }));
        if (rReal.length) U.$$('li', W.TaskCard.list(rReal, tl)).forEach(function (li) { li.classList.add('rt-item'); ul.appendChild(li); });
        parts.routines.filter(function (x) { return x.proj; }).forEach(function (x) { var li = projectedRow(st, x.p); li.classList.add('rt-item'); ul.appendChild(li); });
      }
    }
    if (parts.hidden) ul.appendChild(U.el('li.rt-hidden', [U.el('button', { attrs: { type: 'button' }, text: W.t('{n} de cada día ocultas · Mostrar', { n: parts.hidden }),
      on: { click: function () { st.setSetting('calRoutines', 'group'); rerender(); } } })]));
    U.$$('.tl-time', ul).forEach(function (el) { if (el.textContent === '—') el.classList.add('none'); });
    ul.classList.add('timeline');
    if (!desk) ul.classList.add('no-times');
    return ul;
  }

  /* ---------- Añadir en el propio calendario: el campo aparece justo donde tocas ---------- */
  /*
   * El calendario se pinta entero cada vez: al añadir, al marcar una tarea o cuando llega algo de otro dispositivo.
   * «reopen» dice dónde volver a abrir el campo y, si se estaba escribiendo, con qué texto y dónde iba el cursor.
   */
  var reopen = null, openBox = null, afterMount = [];
  /** Se deja el campo abierto (se abre otro): lo escrito no se pierde, se añade a su día */
  function closeInline() { if (openBox) openBox.leave(); }
  /** Antes de pintar: si se está escribiendo, se sigue después donde iba; si ya se ha salido, lo escrito se añade */
  function holdInline() {
    if (openBox && (reopen || !openBox.hold())) openBox.leave();
    openBox = null;
    afterMount = [];
  }
  /** Ya en pantalla: se abre el campo pendiente. Si su sitio no se ve (otro mes, otra vista), lo escrito se añade a su día */
  function resumeInline(st) {
    var r = reopen, list = afterMount;
    reopen = null;
    afterMount = [];
    list.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
    if (r && r.text) addInline(st, r, r.text);
  }
  /** Añade lo escrito a su día y, si es un hueco, a su hora; false si no hay nada que añadir */
  function addInline(st, o, raw) {
    var p = raw.trim() ? W.Parse.task(raw.trim(), { lists: st.lists }) : null;
    if (!p || !p.text) return false;
    st.addTask({ text: p.text, date: o.date, time: p.time || o.time || null, listId: p.listId || st.ui.calList || st.defaultListId(),
      highlight: p.highlight || 'none', repeat: p.repeat || 'none', days: p.days, warn: st.settings.defaultWarn, notes: '', subtasks: [] });
    W.Audio.vibrate([8]);
    return true;
  }
  /**
   * inlineAdd(st, host, { date, time, kind, keep, persistent, cls, style, focus })
   *  - date / time: el día (y la hora, en un hueco del día por horas) de la tarea nueva
   *  - kind: dónde está (para volver a abrirlo tras añadir) · keep: sigue abierto para añadir más
   *  - persistent: no se quita al salir de él (la fila bajo la semana en el mes del móvil)
   * Entiende lo mismo que «Nueva tarea»: hora, categoría e importancia en el propio texto.
   */
  function inlineAdd(st, host, o) {
    if (!o.persistent) closeInline();
    var day = U.inline(dayName(o.date)), date = U.inline(U.fmtLong(o.date));
    var input = U.el('input', { attrs: { type: 'text', maxlength: 200, enterkeyhint: 'done', autocomplete: 'off',
      placeholder: o.time ? W.t('{time} · Nueva tarea…', { time: U.fmtTime(o.time) }) : o.persistent ? W.t('Añadir a {day}…', { day: day }) : W.t('Nueva tarea…'),
      'aria-label': o.time ? W.t('Nueva tarea el {day} a las {time}', { day: date, time: U.fmtTime(o.time) }) : W.t('Nueva tarea el {day}', { day: date }) } });
    var box = U.el((o.persistent ? 'label' : 'div') + '.cal-new' + (o.cls ? '.' + o.cls : ''), { style: o.style || null }, [U.icon('plus', 'xs'), input]);
    var gone = false;
    var api = {
      input: input,
      close: function () {
        if (gone) return;
        if (o.persistent) { input.value = ''; input.blur(); return; }
        gone = true;
        if (box.parentNode) box.parentNode.removeChild(box);
        if (openBox === api) openBox = null;
      },
      /** Se sale del campo: lo escrito se añade; si está vacío, se cierra */
      leave: function () {
        if (gone) return;
        if (input.value.trim()) add(false); else if (!o.persistent) api.close();
      },
      /** ¿Se está escribiendo aquí? Entonces, al volver a pintar, se sigue por donde iba */
      hold: function () {
        if (gone || document.activeElement !== input) return false;
        gone = true;
        reopen = { date: o.date, time: o.time, kind: o.kind, text: input.value, from: input.selectionStart, to: input.selectionEnd };
        return true;
      },
      resume: function (r) {
        input.focus({ preventScroll: true });
        if (r.text) { input.value = r.text; input.setSelectionRange(r.from, r.to); }
      }
    };
    /** Con keepOpen el campo se queda, ya vacío, para la siguiente */
    var add = function (keepOpen) {
      if (gone || !addInline(st, o, input.value)) return false;
      if (keepOpen) { input.value = ''; return true; }
      gone = true;
      if (openBox === api) openBox = null;
      return true;
    };
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); if (!add(o.keep) && !input.value.trim()) api.close(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); api.close(); }
    });
    // Al salir del campo, lo escrito no se pierde; si está vacío, se cierra. Con el ratón pulsado, al soltarlo: así el clic
    // que saca del campo llega a su sitio (al añadir se repinta y el botón ya no sería el mismo)
    input.addEventListener('blur', function () {
      setTimeout(function () { W.UI.afterPress(function () { if (document.activeElement !== input || !document.hasFocus()) api.leave(); }); }, 150);
    });
    // Lo que se toca dentro del campo no llega al calendario (no elige otro día ni abre otro campo)
    ['click', 'pointerdown', 'pointerup', 'dblclick'].forEach(function (ev) { box.addEventListener(ev, function (e) { e.stopPropagation(); }); });
    host.appendChild(box);
    openBox = api;
    if (o.focus !== false) input.focus({ preventScroll: true });
    return api;
  }
  /** ¿Toca volver a abrir aquí el campo? En cuanto el calendario esté en pantalla: open() lo abre y lo devuelve */
  function reopenHere(kind, ds, open) {
    var r = reopen;
    if (!r || r.kind !== kind || r.date !== ds) return;
    reopen = null;
    afterMount.push(function () { open(r).resume(r); });
  }

  function dayPanel(st, ds, data) {
    var real = data.byDate[ds] || [], proj = data.proj[ds] || [], evs = eventsOf(data, ds);
    var done = real.filter(function (t) { return t.done; }).length;
    var info = real.length ? W.tn(real.length, '{done} de {n} tarea completada', '{done} de {n} tareas completadas', { done: done }) : proj.length ? U.plural(proj.length, 'tarea que se repite', 'tareas que se repiten') : evs.length ? '' : W.t('Sin tareas');
    if (evs.length) info = (info ? info + ' · ' : '') + evCount(evs.length);
    var head = U.el('div.day-head', [
      U.el('div', [U.el('strong', { text: dayName(ds) }), U.el('span', { text: (ds === U.today() || Math.abs(U.diffDays(U.today(), ds)) === 1 ? U.fmtLong(ds) + ' · ' : '') + info })]),
      real.length ? U.el('div.day-progress', [U.el('div.bar', [U.el('i', { style: { width: Math.round(done / real.length * 100) + '%' } })])]) : null
    ]);
    var body = real.length || proj.length ? dayList(st, ds, real, proj, false) : evs.length ? null
      : U.el('div.group', [W.UI.empty('calendar', W.t('Día libre'), ds < U.today() ? W.t('No hubo tareas este día.')
        : W.Layout.desktop ? W.t('Haz clic en el día, en el calendario, para añadir algo.') : W.t('Escribe arriba lo que quieras añadir a este día.'), null, true)]);
    return U.el('div.sec', [head, evs.length ? U.el('div.group.ev-group', [W.CalSubs.list(evs)]) : null, body]);
  }

  /* ---------- Vista Mes ---------- */
  function monthView(st) {
    var cm = st.ui.calMonth, td = U.today();
    var from = U.ymd(new Date(cm.y, cm.m, 1)), to = U.ymd(new Date(cm.y, cm.m + 1, 0));
    var data = collect(st, from, to);
    var grid = W.UI.monthGrid({
      y: cm.y, m: cm.m, selected: st.ui.calSelected, slide: slideDir,
      /* Hasta tres puntos: uno que brilla si hay algo vencido, uno por tarea pendiente
         (así se ve lo cargado que está el día) y uno hueco si hay repeticiones previstas. */
      mark: function (ds) {
        var real = data.byDate[ds] || [], proj = data.proj[ds] || [], evs = eventsOf(data, ds), dots = [];
        var pend = real.filter(function (t) { return !t.done; });
        var late = pend.filter(function (t) { return st.isOverdue(t); }).length;
        if (late) dots.push({ kind: 'late' });
        var room = 3 - dots.length - (proj.length ? 1 : 0) - (evs.length ? 1 : 0);
        for (var i = 0; i < Math.min(pend.length - late, room); i++) dots.push({});
        if (proj.length) dots.push({ kind: 'rep' });
        // Un rombo hueco: hay eventos de tus calendarios suscritos
        if (evs.length) dots.push({ kind: 'ev' });
        if (!pend.length && !proj.length && real.length && ds <= td) dots.push({ kind: 'done' });
        if (!dots.length) return null;
        var what = pend.length ? U.plural(pend.length, 'pendiente', 'pendientes') : proj.length ? W.t('se repite') : real.length ? W.t('completado') : '';
        return { dots: dots, label: [what, evs.length ? evCount(evs.length) : ''].filter(Boolean).join(', ') };
      },
      onPick: function (ds) {
        // Tocar otra vez el día elegido: a escribir en su fila
        if (ds === st.ui.calSelected && row) { row.input.focus(); return; }
        st.ui.calSelected = ds; W.Audio.select(); rerender();
      }
    });
    slideDir = 0;
    var row = null;
    var sx = null, sy = 0;
    grid.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; });
    grid.addEventListener('pointerup', function (e) {
      if (sx === null) return;
      var dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftMonth(st, dx < 0 ? 1 : -1);
    });
    grid.addEventListener('pointercancel', function () { sx = null; });
    var title = U.el('button.cal-title', { attrs: { type: 'button', 'aria-label': W.t('{month}, elegir mes', { month: U.fmtMonth(cm.y, cm.m) }) } }, [U.fmtMonth(cm.y, cm.m), U.icon('down')]);
    title.addEventListener('click', function () { pickMonth(st, title); });
    var card = U.el('div.group.cal', [
      U.el('div.cal-head', [title, U.el('div.cal-arrows', [
        W.UI.navBtn({ icon: 'left', label: W.t('Mes anterior'), onTap: function () { shiftMonth(st, -1); } }),
        W.UI.navBtn({ icon: 'right', label: W.t('Mes siguiente'), onTap: function () { shiftMonth(st, 1); } })
      ])]),
      grid
    ]);
    // Panel del día elegido (si está fuera del mes visible, se ve igualmente). El mes es solo la cuadrícula; lo del día
    // va junto, de arriba abajo: su nombre y lo hecho, el campo para añadirle tareas (Intro y sigue abierto) y sus tareas
    var sel = st.ui.calSelected, selData = sel >= from && sel <= to ? data : collect(st, sel, sel);
    var panel = dayPanel(st, sel, selData), holder = U.el('div.cal-add-host');
    row = inlineAdd(st, holder, { date: sel, kind: 'row', keep: true, persistent: true, cls: 'row', focus: false });
    var head = panel.querySelector('.day-head');
    panel.insertBefore(holder, head ? head.nextSibling : panel.firstChild);
    reopenHere('row', sel, function () { return row; });
    return [card, panel];
  }
  function shiftMonth(st, delta) {
    var cm = st.ui.calMonth, d = new Date(cm.y, cm.m + delta, 1);
    st.ui.calMonth = { y: d.getFullYear(), m: d.getMonth() };
    var keepDay = Math.min(U.parse(st.ui.calSelected).getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
    var today = new Date();
    st.ui.calSelected = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() ? U.today() : U.ymd(new Date(d.getFullYear(), d.getMonth(), keepDay));
    slideDir = delta;
    W.Audio.select();
    rerender();
  }
  function pickMonth(st, anchor) {
    var y = st.ui.calMonth.y, opts = [];
    for (var m = 0; m < 12; m++) opts.push({ value: y + ':' + m, label: U.cap(U.MONTHS[m]) + ' ' + y, on: m === st.ui.calMonth.m });
    opts.push({ value: (y + 1) + ':0', label: U.fmtMonth(y + 1, 0), gap: true });
    opts.push({ value: 'today', label: W.t('Ir a hoy'), icon: 'today' });
    W.Menu.open(anchor, opts).then(function (v) {
      if (!v) return;
      if (v === 'today') { select(st, U.today()); rerender(); return; }
      var p = v.split(':'); st.ui.calMonth = { y: +p[0], m: +p[1] };
      var t = new Date();
      st.ui.calSelected = +p[0] === t.getFullYear() && +p[1] === t.getMonth() ? U.today() : U.ymd(new Date(+p[0], +p[1], 1));
      rerender();
    });
  }

  /* ---------- Vista Semana ---------- */
  function weekView(st) {
    var sel = st.ui.calSelected, start = weekStart(st, sel), end = U.addDays(start, 6), td = U.today();
    var data = collect(st, start, end);
    var strip = U.el('div.week-days');
    for (var i = 0; i < 7; i++) {
      (function (ds) {
        var real = data.byDate[ds] || [], done = real.filter(function (t) { return t.done; }).length;
        var total = real.length + (data.proj[ds] || []).length, nEv = eventsOf(data, ds).length;
        var b = U.el('button.wk-day' + (ds === sel ? '.selected' : '') + (ds === td ? '.today' : '') + (ds < td ? '.past' : ''), {
          attrs: { 'aria-label': U.fmtLong(ds) + (total ? ', ' + U.plural(total, 'tarea', 'tareas') : '') + (nEv ? ', ' + evCount(nEv) : ''), 'aria-pressed': ds === sel ? 'true' : 'false' }
        }, [U.el('small', { text: U.WEEKDAYS_LETTER[U.weekday(ds)] }), U.el('b', { text: U.parse(ds).getDate() }),
          // Barra: lo completado del día (tenue si aún no hay nada hecho)
          U.el('span.wk-bar', [U.el('i', { style: !total ? { width: '0%' } : done ? { width: Math.max(12, Math.round(done / total * 100)) + '%' } : { width: '100%', opacity: '.35' } })])]);
        b.addEventListener('click', function () { st.ui.calSelected = ds; W.Audio.select(); rerender(); });
        strip.appendChild(b);
      })(U.addDays(start, i));
    }
    var sx = null, sy = 0;
    strip.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; });
    strip.addEventListener('pointerup', function (e) {
      if (sx === null) return;
      var dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftWeek(st, dx < 0 ? 1 : -1);
    });
    strip.addEventListener('pointercancel', function () { sx = null; });
    var range = U.fmtRange(start, end);
    var card = U.el('div.group.week', [
      U.el('div.cal-head', [U.el('span.cal-title', { text: U.cap(range) }), U.el('div.cal-arrows', [
        W.UI.navBtn({ icon: 'left', label: W.t('Semana anterior'), onTap: function () { shiftWeek(st, -1); } }),
        W.UI.navBtn({ icon: 'right', label: W.t('Semana siguiente'), onTap: function () { shiftWeek(st, 1); } })
      ])]),
      strip
    ]);
    return [card, dayTimeline(st, sel, data)];
  }
  function shiftWeek(st, delta) { select(st, U.addDays(st.ui.calSelected, 7 * delta)); W.Audio.select(); rerender(); }

  /** El día por horas: sin hora arriba, el resto colocado en su hora */
  function dayTimeline(st, ds, data) {
    var real = sortDay(st, data.byDate[ds] || []), proj = data.proj[ds] || [], evs = eventsOf(data, ds);
    var timed = [], untimed = [], evAllDay = [];
    real.forEach(function (t) { (t.time ? timed : untimed).push({ t: t, proj: false }); });
    proj.forEach(function (p) { (p.base.time ? timed : untimed).push({ t: p.base, proj: true }); });
    // Eventos de los calendarios suscritos: los de todo el día arriba; los demás, en su hora y con su duración
    evs.forEach(function (e) { if (e.allDay) evAllDay.push(e); else timed.push({ t: { time: e.time, duration: e.durMin || 45 }, ev: e }); });
    var mins = function (x) { var p = x.t.time.split(':'); return +p[0] * 60 + +p[1]; };
    var firstH = 7, lastH = 22;
    timed.forEach(function (x) { var m = mins(x); firstH = Math.min(firstH, Math.floor(m / 60)); lastH = Math.max(lastH, Math.min(23, Math.floor(m / 60) + 1)); });
    var nowM = new Date().getHours() * 60 + new Date().getMinutes();
    if (ds === U.today()) { firstH = Math.min(firstH, Math.floor(nowM / 60)); lastH = Math.max(lastH, Math.min(23, Math.floor(nowM / 60) + 1)); }
    var startMin = firstH * 60;

    // Sin hora
    var allday = U.el('div.allday', [U.el('span.allday-label', { text: untimed.length ? W.t('Sin hora') : evAllDay.length ? W.t('Todo el día') : W.t('Sin hora · toca aquí o en una hora para añadir') })]);
    evAllDay.forEach(function (e) { allday.appendChild(W.CalSubs.chip(e)); });
    var uParts = splitRt(st, untimed);
    var chipOf = function (x) {
      var chip = U.el('button.chip' + (x.t.done && !x.proj ? '.done' : ''), { attrs: { type: 'button' } }, [
        U.icon(x.proj || isRt(x.t) ? 'repeat' : x.t.done ? 'check' : 'clock'), U.el('span', { text: x.t.text })]);
      chip.addEventListener('click', function (e) { e.stopPropagation(); W.Editor.open(x.t.id); });
      return chip;
    };
    uParts.other.forEach(function (x) { allday.appendChild(chipOf(x)); });
    if (uParts.routines.length) {
      allday.appendChild(rtChip(st, ds, uParts.routines, 'chip'));
      if (rtOpen[ds]) uParts.routines.forEach(function (x) { allday.appendChild(chipOf(x)); });
    }

    // Horas
    var hours = U.el('div.hours');
    var h12 = st.settings.timeFormat === '12';
    for (var h = firstH; h <= lastH; h++) hours.appendChild(U.el('div.hour.half', [U.el('span', { text: h12 ? ((h % 12) || 12) + (h < 12 ? ' a. m.' : ' p. m.') : h + ':00' })]));
    // Columnas para las que coinciden en el tiempo
    timed.sort(function (a, b) { return mins(a) - mins(b); });
    var clusters = [], cur = null;
    timed.forEach(function (x) {
      var m = mins(x);
      if (!cur || m >= cur.end) { cur = { items: [], end: m + blockMin(x.t) }; clusters.push(cur); }
      cur.items.push(x); cur.end = Math.max(cur.end, m + blockMin(x.t));
    });
    clusters.forEach(function (cl) {
      var cols = [];
      cl.items.forEach(function (x) {
        var m = mins(x), placed = false;
        for (var i = 0; i < cols.length; i++) if (cols[i] <= m) { cols[i] = m + blockMin(x.t); x.col = i; placed = true; break; }
        if (!placed) { x.col = cols.length; cols.push(m + blockMin(x.t)); }
      });
      cl.items.forEach(function (x) { x.cols = cols.length; });
    });
    timed.forEach(function (x) {
      var m = mins(x);
      if (x.ev) {
        hours.appendChild(eventBlock(x.ev, { top: ((m - startMin) / 60 * HOUR_H + 1) + 'px', height: Math.max(34, Math.min(x.ev.durMin || 45, (lastH + 1) * 60 - m) / 60 * HOUR_H - 2) + 'px',
          left: 'calc(' + (x.col / x.cols * 100) + '% + ' + (x.col ? 3 : 0) + 'px)', width: 'calc(' + (100 / x.cols) + '% - ' + (x.cols > 1 ? 3 : 0) + 'px)' }, false));
        return;
      }
      var blk = U.el('div.blk' + (x.proj ? '.proj' : '') + (x.t.done && !x.proj ? '.done' : '') + (x.t.highlight !== 'none' ? '.p-' + x.t.highlight : ''), {
        attrs: { role: 'button', tabindex: '0', 'aria-label': U.fmtTime(x.t.time) + ', ' + (x.proj ? W.t('{text} (se repite)', { text: x.t.text }) : x.t.text) },
        style: { top: ((m - startMin) / 60 * HOUR_H + 1) + 'px', height: Math.max(34, HOUR_H * 0.75 - 2) + 'px',
          left: 'calc(' + (x.col / x.cols * 100) + '% + ' + (x.col ? 3 : 0) + 'px)', width: 'calc(' + (100 / x.cols) + '% - ' + (x.cols > 1 ? 3 : 0) + 'px)' }
      }, [U.el('b', [W.Lists.dot(x.t.listId), x.t.text]), U.el('small', { text: U.fmtTime(x.t.time) + (x.proj ? ' · ' + W.t('se repite') : '') })]);
      if (x.proj || x.t.done) blk.addEventListener('click', function (e) { e.stopPropagation(); W.Editor.open(x.t.id); });
      else attachDrag(st, blk, x.t, startMin);
      hours.appendChild(blk);
    });
    if (ds === U.today() && nowM >= startMin && nowM <= (lastH + 1) * 60) hours.appendChild(U.el('div.now-line', { style: { top: ((nowM - startMin) / 60 * HOUR_H) + 'px' } }));

    // Tocar un hueco: ahí mismo, un campo para la tarea nueva a esa hora
    var openSlot = function (m) {
      return inlineAdd(st, hours, { date: ds, time: U.pad(Math.floor(m / 60)) + ':' + U.pad(m % 60), kind: 'slot', cls: 'slot',
        style: { top: ((m - startMin) / 60 * HOUR_H + 1) + 'px', height: Math.max(34, HOUR_H * 0.75 - 2) + 'px' } });
    };
    hours.addEventListener('click', function (e) {
      if (e.target.closest('.blk, .ev-blk, .cal-new')) return;
      var r = hours.getBoundingClientRect(), y = e.clientY - r.top;
      var m = startMin + Math.max(0, Math.floor(y / HOUR_H * 2)) * 30;
      openSlot(Math.min(m, 23 * 60 + 30));
    });
    reopenHere('slot', ds, function (r) { return openSlot(U.hmToMin(r.time)); });
    var openAllday = function () { return inlineAdd(st, allday, { date: ds, kind: 'allday', keep: true }); };
    allday.addEventListener('click', function (e) { if (!e.target.closest('.chip, .cal-new')) openAllday(); });
    reopenHere('allday', ds, openAllday);

    var head = U.el('div.day-head', [U.el('div', [U.el('strong', { text: dayName(ds) }),
      U.el('span', { text: (real.length || proj.length ? W.t('{n} · mantén pulsada una para cambiar su hora', { n: U.plural(real.length + proj.length, 'tarea', 'tareas') }) : W.t('Toca una hora para añadir una tarea'))
        + (evs.length ? ' · ' + evCount(evs.length) : '') })])]);
    return U.el('div.sec', [head, U.el('div.group', [allday, U.el('div.hours-pad'), hours, U.el('div.hours-pad')])]);
  }

  /** Mantener pulsado y arrastrar: cambia la hora en pasos de 15 minutos */
  function attachDrag(st, blk, t, startMin) {
    var timer = null, active = false, startY = 0, origTop = 0, curMin = null, dragged = false;
    var label = blk.querySelector('small');
    var begin = function (y) {
      startY = y; origTop = blk.offsetTop; dragged = false; curMin = null;
      clearTimeout(timer);
      timer = setTimeout(function () { active = true; blk.classList.add('lifted'); W.Audio.vibrate([10]); }, 300);
    };
    var move = function (y, e) {
      if (!active) { if (Math.abs(y - startY) > 8) clearTimeout(timer); return; }
      if (e.cancelable) e.preventDefault();
      var top = origTop + (y - startY);
      var m = Math.round((startMin + top / HOUR_H * 60) / 15) * 15;
      m = U.clamp(m, 0, 23 * 60 + 45);
      curMin = m; dragged = true;
      blk.style.top = ((m - startMin) / 60 * HOUR_H + 1) + 'px';
      label.textContent = U.fmtTime(U.pad(Math.floor(m / 60)) + ':' + U.pad(m % 60));
    };
    var end = function () {
      clearTimeout(timer);
      if (!active) return;
      active = false;
      blk.classList.remove('lifted');
      blk._justDragged = true;
      setTimeout(function () { blk._justDragged = false; }, 80);
      if (dragged && curMin != null) {
        var hhmm = U.pad(Math.floor(curMin / 60)) + ':' + U.pad(curMin % 60);
        if (hhmm !== t.time) { st.updateTask(t.id, { time: hhmm }); W.Toast.show({ text: W.t('Hora cambiada a las {time}', { time: U.fmtTime(hhmm) }), icon: 'clock' }); }
      }
    };
    blk.addEventListener('touchstart', function (e) { begin(e.touches[0].clientY); }, { passive: true });
    blk.addEventListener('touchmove', function (e) { move(e.touches[0].clientY, e); }, { passive: false });
    blk.addEventListener('touchend', end);
    blk.addEventListener('touchcancel', end);
    blk.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      begin(e.clientY);
      var mm = function (ev) { move(ev.clientY, ev); };
      var mu = function () { end(); window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
      window.addEventListener('mousemove', mm);
      window.addEventListener('mouseup', mu);
    });
    blk.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    blk.addEventListener('click', function (e) { e.stopPropagation(); if (blk._justDragged) return; W.Editor.open(t.id); });
    blk.addEventListener('keydown', function (e) { if (e.key === 'Enter') W.Editor.open(t.id); });
  }

  /* ---------- Vista Agenda ---------- */
  function agendaView(st) {
    var td = U.today(), to = U.addDays(td, 30), out = [];
    var data = collect(st, td, to);
    var overdue = pool(st).filter(function (t) { return st.isOverdue(t) && t.date < td; }).sort(st.compareDeadline);
    if (overdue.length) out.push(W.UI.section({ title: W.t('Vencidas'), red: true, first: true, side: U.el('small', { text: overdue.length }),
      items: W.TaskCard.list(overdue, { ctx: 'alerts', postpone: true }) }));
    var days = 0;
    for (var d = td; d <= to; d = U.addDays(d, 1)) {
      var real = data.byDate[d] || [], proj = data.proj[d] || [], evs = eventsOf(data, d);
      if (!real.length && !proj.length && !evs.length) continue;
      days++;
      var what = [real.length + proj.length ? U.plural(real.length + proj.length, 'tarea', 'tareas') : '', evs.length ? evCount(evs.length) : ''].filter(Boolean).join(' · ');
      out.push(U.el('div.ag-day', [U.el('div.ag-head' + (d === td ? '.today' : ''), [
        U.el('strong', { text: dayName(d) }), U.el('span', { text: (d === td || d === U.addDays(td, 1) ? U.fmtLong(d) + ' · ' : '') + what })]),
        evs.length ? U.el('div.group.ev-group', [W.CalSubs.list(evs)]) : null,
        real.length || proj.length ? dayList(st, d, real, proj, true) : null]));
    }
    if (!days && !overdue.length) out.push(U.el('div.sec', [U.el('div.group', [W.UI.empty('agenda', W.t('Nada en los próximos 30 días'), W.t('Las tareas con fecha aparecerán aquí, día a día.'),
      U.el('button.btn.sm.soft', { on: { click: function () { W.QuickAdd.open({ date: td }); } } }, [U.icon('plus', 'sm'), W.t('Nueva tarea')]))])]));
    else out.push(U.el('p.hint', { text: W.t('Se muestran los próximos 30 días.') }));
    return out;
  }

  /* ======================================================================
     Ordenador: mes en cuadrícula grande con las tareas dentro de cada día,
     semana con 7 columnas por horas y una barra de herramientas arriba.
     ====================================================================== */
  var MG_MAX = 8;
  var DRAG = function () { return W.Sidebar.DRAG_TYPE; };

  function timeLabel(min) { return U.fmtTime(U.pad(Math.floor(min / 60)) + ':' + U.pad(min % 60)); }
  function minutesOf(t) { var p = t.time.split(':'); return +p[0] * 60 + +p[1]; }

  /** Cambia el día de una tarea soltada (mantiene la hora) */
  function moveToDay(st, id, ds) {
    var t = st.find(id);
    if (!t || t.date === ds) return;
    st.updateTask(id, { date: ds });
    W.Toast.show({ text: W.t('«{text}» pasa al {day}', { text: t.text, day: U.inline(U.fmtLong(ds)) }), icon: 'calendar' });
  }

  /** Tarea dentro de una casilla del mes */
  function mgChip(st, x) {
    var t = x.t, late = !x.proj && st.isOverdue(t);
    var chip = U.el('button.mg-chip' + (x.proj ? '.rep' : '') + (!x.proj && t.done ? '.done' : '') + (late ? '.late' : '') + (t.highlight !== 'none' && !t.done ? '.p-' + t.highlight : ''), {
      attrs: { type: 'button', title: (t.time ? U.fmtTime(t.time) + ' · ' : '') + (x.proj ? W.t('{text} (se repite)', { text: t.text }) : t.text) }
    }, [W.Lists.dot(t.listId), t.time ? U.el('b', { text: U.fmtTime(t.time) }) : null, U.el('span', { text: t.text })]);
    chip.addEventListener('click', function (e) { e.stopPropagation(); W.Editor.open(t.id); });
    chip.addEventListener('dblclick', function (e) { e.stopPropagation(); });
    if (!x.proj) {
      chip.addEventListener('contextmenu', function (e) { e.preventDefault(); e.stopPropagation(); W.TaskCard.actions.menu(t.id, { x: e.clientX, y: e.clientY }); });
      if (!t.done) {
        chip.draggable = true;
        chip.addEventListener('dragstart', function (e) {
          e.dataTransfer.setData(DRAG(), t.id); e.dataTransfer.setData('text/plain', t.text); e.dataTransfer.effectAllowed = 'move';
          chip.classList.add('drag-src');
        });
        chip.addEventListener('dragend', function () { chip.classList.remove('drag-src'); });
      }
    }
    return chip;
  }

  /**
   * Casilla del mes: los eventos de todo el día primero y los demás, por su hora, entre las tareas con hora
   * (el orden de las tareas no cambia; las sin hora y las hechas siguen al final)
   */
  function withEvents(items, evs) {
    if (!evs.length) return items;
    var out = evs.filter(function (e) { return e.allDay; }).map(function (e) { return { ev: e }; });
    var timed = evs.filter(function (e) { return !e.allDay; }), i = 0;
    items.forEach(function (x) {
      var tm = x.t.time && !(x.t.done && !x.proj) ? x.t.time : null;
      while (i < timed.length && (!tm || timed[i].time <= tm)) out.push({ ev: timed[i++] });
      out.push(x);
    });
    while (i < timed.length) out.push({ ev: timed[i++] });
    return out;
  }

  /** ¿Se muestra este día? (los fines de semana se pueden ocultar en el ordenador) */
  function shownDay(st, ds) { var wd = U.weekday(ds); return st.settings.desk.weekends !== false || (wd !== 0 && wd !== 6); }

  function deskMonth(st) {
    var cm = st.ui.calMonth, td = U.today(), ws = st.settings.weekStart, sel = st.ui.calSelected;
    var nCols = st.settings.desk.weekends !== false ? 7 : 5;
    var first = new Date(cm.y, cm.m, 1), lead = (first.getDay() - ws + 7) % 7;
    var start = U.addDays(U.ymd(first), -lead);
    var weeks = Math.ceil((lead + new Date(cm.y, cm.m + 1, 0).getDate()) / 7);
    var data = collect(st, start, U.addDays(start, weeks * 7 - 1));
    var grid = U.el('div.mgrid' + (slideDir > 0 ? '.slide-l' : slideDir < 0 ? '.slide-r' : ''), {
      attrs: { role: 'group', 'aria-label': U.fmtMonth(cm.y, cm.m) },
      style: { gridTemplateRows: 'auto repeat(' + weeks + ', minmax(108px, auto))', gridTemplateColumns: 'repeat(' + nCols + ', minmax(0, 1fr))' }
    });
    slideDir = 0;
    for (var i = 0; i < 7; i++) { var wd = (i + ws) % 7; if (nCols === 7 || (wd !== 0 && wd !== 6)) grid.appendChild(U.el('div.mg-wd', { text: U.WEEKDAYS_SHORT[wd] })); }
    for (var k = 0; k < weeks * 7; k++) {
      if (!shownDay(st, U.addDays(start, k))) continue;
      (function (ds) {
        var d = U.parse(ds), inMonth = d.getMonth() === cm.m;
        var real = sortDay(st, data.byDate[ds] || []), proj = data.proj[ds] || [], evs = eventsOf(data, ds);
        var parts = splitRt(st, real.map(function (t) { return { t: t, proj: false }; }).concat(proj.map(function (p) { return { t: p.base, proj: true }; })));
        var items = withEvents(parts.other, evs);
        var pend = real.filter(function (t) { return !t.done; }).length;
        var cell = U.el('div.mg-cell' + (inMonth ? '' : '.out') + (ds === td ? '.today' : '') + (ds === sel ? '.selected' : '') + (ds < td ? '.past' : ''), {
          attrs: { role: 'group', 'data-date': ds, 'aria-current': ds === td ? 'date' : null,
            'aria-label': U.fmtLong(ds) + (pend ? ', ' + U.plural(pend, 'pendiente', 'pendientes') : '') + (evs.length ? ', ' + evCount(evs.length) : '') + (ds === sel ? ', ' + W.t('elegido') : '') }
        });
        cell.appendChild(U.el('div.mg-top', [U.el('span.mg-num', { text: d.getDate() === 1 ? U.fmtDayMon(ds) : d.getDate() }),
          U.el('button.mg-add', { attrs: { type: 'button', 'aria-label': W.t('Nueva tarea el {day}', { day: U.inline(U.fmtLong(ds)) }), title: W.t('Nueva tarea este día') },
            on: { click: function (e) { e.stopPropagation(); openCell(); } } }, [U.icon('plus', 'xs')])]));
        var list = U.el('div.mg-items');
        // Se ve todo: el día crece. Solo con muchísimas tareas, las primeras y «+N más», que abre el día al lado
        var cut = items.length > MG_MAX + 1 ? MG_MAX : items.length;
        items.slice(0, cut).forEach(function (x) { list.appendChild(x.ev ? W.CalSubs.chip(x.ev, 'mg-chip') : mgChip(st, x)); });
        if (items.length > cut) list.appendChild(U.el('button.mg-more', { attrs: { type: 'button', title: W.t('Ver todas las de este día') }, text: W.t('+{n} más', { n: items.length - cut }),
          on: { click: function (e) { e.stopPropagation(); select(st, ds); W.Audio.select(); rerender(); } } }));
        if (parts.routines.length) {
          list.appendChild(rtChip(st, ds, parts.routines, 'mg-chip'));
          if (rtOpen[ds]) parts.routines.forEach(function (x) { list.appendChild(mgChip(st, x)); });
        } else if (ds <= td && rtMode(st) === 'group' && rtDoneOn(st, ds)) list.appendChild(rtChip(st, ds, [], 'mg-chip'));
        cell.appendChild(list);
        // Un clic en el día: se elige y, dentro de la casilla, un campo para escribir la tarea (Intro y sigue abierto)
        var addHere = function () { return inlineAdd(st, cell, { date: ds, kind: 'cell', keep: true, cls: 'cell' }); };
        var openCell = function () {
          if (ds !== st.ui.calSelected || !inMonth) {
            reopen = { date: ds, kind: 'cell' };
            if (inMonth) st.ui.calSelected = ds; else { select(st, ds); slideDir = ds < U.ymd(first) ? -1 : 1; }
            W.Audio.select(); rerender();
            return;
          }
          addHere();
        };
        cell.addEventListener('click', function (e) { if (!e.target.closest('.cal-new')) openCell(); });
        reopenHere('cell', ds, addHere);
        W.Sidebar.dropTarget(cell, function (id) { moveToDay(st, id, ds); });
        grid.appendChild(cell);
      })(U.addDays(start, k));
    }
    var selData = sel >= start && sel <= U.addDays(start, weeks * 7 - 1) ? data : collect(st, sel, sel);
    return [U.el('div.cal-split', [U.el('div.group.mg-card', [grid]), U.el('aside.cal-side', [dayPanel(st, sel, selData), planOn(st) ? planPanel(st) : null])])];
  }

  /* ---------- Por planificar (ordenador): lo vencido y lo que no tiene fecha, para arrastrarlo al calendario ---------- */
  var PLAN_MAX = 60;
  function planOn(st) { return st.settings.desk.plan !== false; }
  /** { late: vencidas (de días anteriores), none: sin fecha }, sin hacer y con el filtro de categoría del calendario */
  function planTasks(st) {
    var td = U.today(), f = st.ui.calList;
    var rank = function (t) { return (st.PRIORITIES[t.highlight] || { rank: 3 }).rank; };
    var mine = st.tasks.filter(function (t) { return !t.done && (!f || t.listId === f); });
    return {
      late: mine.filter(function (t) { return t.date && t.date < td; })
        .sort(function (a, b) { return rank(a) - rank(b) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0); }),
      none: mine.filter(function (t) { return !t.date; })
        .sort(function (a, b) { return rank(a) - rank(b) || (b.createdAt || 0) - (a.createdAt || 0); })
    };
  }
  function planCount(st) { var p = planTasks(st); return p.late.length + p.none.length; }
  /** Una tarea del panel: se arrastra a una hora, a un día o a la fila «Sin hora»; con un clic se abre */
  function planItem(st, t, late) {
    var l = t.listId ? st.getList(t.listId) : null;
    var meta = late ? W.t('Vencida · {day}', { day: U.fmtDayMon(t.date) }) : l ? l.name : '';
    var b = U.el('button.pl-item' + (late ? '.late' : ''), {
      attrs: { type: 'button', title: W.t('Arrástrala a un día y una hora'), 'aria-label': t.text + (meta ? ', ' + meta : ''), 'data-id': t.id }
    }, [W.UI.prio(t.highlight), U.el('span.pl-main', [U.el('b', { text: t.text }), meta ? U.el('small', { text: meta }) : null]), U.icon('grip', 'sm')]);
    b.draggable = true;
    b.addEventListener('dragstart', function (e) {
      e.dataTransfer.setData(DRAG(), t.id); e.dataTransfer.setData('text/plain', t.text); e.dataTransfer.effectAllowed = 'move';
      b.classList.add('drag-src');
    });
    b.addEventListener('dragend', function () { b.classList.remove('drag-src'); });
    b.addEventListener('click', function () { W.Editor.open(t.id); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); W.TaskCard.actions.menu(t.id, { x: e.clientX, y: e.clientY }); });
    return b;
  }
  /** Quitar la fecha a una tarea soltada en el panel (las que se repiten la necesitan) */
  function unschedule(st, id) {
    var t = st.find(id);
    if (!t || !t.date) return;
    if (t.repeat && t.repeat !== 'none') { W.Toast.show({ text: W.t('Una tarea que se repite necesita una fecha'), icon: 'repeat' }); return; }
    st.updateTask(id, { date: null, time: null });
    W.Toast.show({ text: W.t('«{text}» ya no tiene fecha', { text: t.text }), icon: 'calendar' });
  }
  function planPanel(st) {
    var p = planTasks(st), total = p.late.length + p.none.length;
    var body = U.el('div.pl-body');
    var section = function (title, list, late) {
      if (!list.length) return;
      body.appendChild(U.el('div.pl-sec' + (late ? '.late' : ''), [U.el('span', { text: title }), U.el('small', { text: list.length })]));
      list.slice(0, PLAN_MAX).forEach(function (t) { body.appendChild(planItem(st, t, late)); });
      if (list.length > PLAN_MAX) body.appendChild(U.el('p.pl-more', { text: W.t('Y {n} más en Tareas', { n: list.length - PLAN_MAX }) }));
    };
    section(W.t('Vencidas'), p.late, true);
    section(W.t('Sin fecha'), p.none, false);
    if (!total) body.appendChild(U.el('div.pl-empty', [U.icon('check'), U.el('b', { text: W.t('Todo planificado') }),
      U.el('small', { text: W.t('Las tareas sin fecha aparecerán aquí para arrastrarlas al calendario.') })]));
    var hide = U.el('button.circle-btn', { attrs: { type: 'button', 'aria-label': W.t('Ocultar «Por planificar»'), title: W.t('Ocultar') },
      on: { click: function () { st.settings.desk.plan = false; st.saveSettings('settings:desk'); } } }, [U.icon('close', 'xs')]);
    var panel = U.el('section.cal-plan', { attrs: { 'aria-label': W.t('Por planificar') } }, [
      U.el('div.pl-head', [U.el('div', [U.el('strong', { text: W.t('Por planificar') }),
        U.el('small', { text: total ? W.t('Arrastra una tarea a un día y una hora') : W.t('Nada pendiente sin fecha') })]), hide]),
      body,
      U.el('p.pl-drop', { text: W.t('Suelta aquí una tarea para quitarle la fecha') })
    ]);
    W.Sidebar.dropTarget(panel, function (id) { unschedule(st, id); });
    return panel;
  }

  /** Columnas para las tareas que coinciden en el tiempo (dentro de un mismo día) */
  function placeColumns(timed) {
    timed.sort(function (a, b) { return minutesOf(a.t) - minutesOf(b.t); });
    var clusters = [], cur = null;
    timed.forEach(function (x) {
      var m = minutesOf(x.t);
      if (!cur || m >= cur.end) { cur = { items: [], end: m + 45 }; clusters.push(cur); }
      cur.items.push(x); cur.end = Math.max(cur.end, m + 45);
    });
    clusters.forEach(function (cl) {
      var cols = [];
      cl.items.forEach(function (x) {
        var m = minutesOf(x.t), placed = false;
        for (var i = 0; i < cols.length; i++) if (cols[i] <= m) { cols[i] = m + 45; x.col = i; placed = true; break; }
        if (!placed) { x.col = cols.length; cols.push(m + 45); }
      });
      cl.items.forEach(function (x) { x.cols = cols.length; });
    });
    return timed;
  }

  /** Semana (7 columnas por horas) o, con dayMode, un solo día a lo ancho */
  function deskWeek(st, dayMode) {
    var sel = st.ui.calSelected, start = dayMode ? sel : weekStart(st, sel), td = U.today(), dk = st.settings.desk;
    var days = dayMode ? [sel] : [0, 1, 2, 3, 4, 5, 6].map(function (i) { return U.addDays(start, i); }).filter(function (ds) { return shownDay(st, ds); });
    var data = collect(st, start, dayMode ? sel : U.addDays(start, 6));
    var perDay = {};
    // Horas visibles: las elegidas (Ajustes → Personalización), ampliadas si hay tareas fuera de ellas
    var firstH = U.clamp(dk.calStartH, 0, 22), lastH = U.clamp(Math.max(dk.calEndH, firstH + 1), 1, 23), nowM = new Date().getHours() * 60 + new Date().getMinutes();
    days.forEach(function (ds) {
      var real = sortDay(st, data.byDate[ds] || []), proj = data.proj[ds] || [];
      var timed = [], untimed = [], evDay = [];
      real.forEach(function (t) { (t.time ? timed : untimed).push({ t: t, proj: false }); });
      proj.forEach(function (p) { (p.base.time ? timed : untimed).push({ t: p.base, proj: true }); });
      eventsOf(data, ds).forEach(function (e) { if (e.allDay) evDay.push(e); else timed.push({ t: { time: e.time, duration: e.durMin }, ev: e }); });
      timed.forEach(function (x) { var h = Math.floor(minutesOf(x.t) / 60); firstH = Math.min(firstH, h); lastH = Math.max(lastH, Math.min(23, h + 1)); });
      perDay[ds] = { timed: placeColumns(timed), untimed: untimed, evDay: evDay };
    });
    if (days.indexOf(td) >= 0) { firstH = Math.min(firstH, Math.floor(nowM / 60)); lastH = Math.max(lastH, Math.min(23, Math.floor(nowM / 60) + 1)); }
    var startMin = firstH * 60, hoursN = lastH - firstH + 1;

    var head = U.el('div.wg-head', [U.el('div.wg-corner')].concat(days.map(function (ds) {
      var d = U.parse(ds), n = (data.byDate[ds] || []).filter(function (t) { return !t.done; }).length + (data.proj[ds] || []).length, ne = eventsOf(data, ds).length;
      var b = U.el('button.wg-day' + (ds === td ? '.today' : '') + (ds === sel ? '.selected' : '') + (ds < td ? '.past' : ''), {
        attrs: { type: 'button', 'aria-label': U.fmtLong(ds) + (n ? ', ' + U.plural(n, 'tarea', 'tareas') : '') + (ne ? ', ' + evCount(ne) : ''), 'aria-pressed': ds === sel ? 'true' : 'false' }
      }, [U.el('small', { text: U.WEEKDAYS_SHORT[d.getDay()] }), U.el('b', { text: d.getDate() })]);
      b.addEventListener('click', function () { st.ui.calSelected = ds; W.Audio.select(); rerender(); });
      W.Sidebar.dropTarget(b, function (id) { moveToDay(st, id, ds); });
      return b;
    })));

    var allday = U.el('div.wg-allday', [U.el('div.wg-label', { text: W.t('Sin hora') })].concat(days.map(function (ds) {
      var cell = U.el('div.wg-adcell', { attrs: { 'data-date': ds, title: W.t('Haz clic para añadir una tarea sin hora') } });
      perDay[ds].evDay.forEach(function (e) { cell.appendChild(W.CalSubs.chip(e, 'mg-chip')); });
      var uParts = splitRt(st, perDay[ds].untimed);
      uParts.other.forEach(function (x) { cell.appendChild(mgChip(st, x)); });
      if (uParts.routines.length) {
        cell.appendChild(rtChip(st, ds, uParts.routines, 'mg-chip'));
        if (rtOpen[ds]) uParts.routines.forEach(function (x) { cell.appendChild(mgChip(st, x)); });
      }
      var addHere = function () { return inlineAdd(st, cell, { date: ds, kind: 'adcell', keep: true, cls: 'cell' }); };
      cell.addEventListener('click', function (e) { if (!e.target.closest('.mg-chip, .cal-new')) addHere(); });
      reopenHere('adcell', ds, addHere);
      W.Sidebar.dropTarget(cell, function (id) { var t = st.find(id); if (t) { st.updateTask(id, { date: ds, time: null }); W.Toast.show({ text: W.t('«{text}» pasa al {day}, sin hora', { text: t.text, day: U.inline(U.fmtLong(ds)) }), icon: 'calendar' }); } });
      return cell;
    })));

    var hoursCol = U.el('div.wg-hours');
    for (var h = firstH; h <= lastH; h++) hoursCol.appendChild(U.el('span', { text: U.fmtHour(h) }));
    var cols = days.map(function (ds) {
      var col = U.el('div.wg-col' + (ds === td ? '.today' : '') + (ds < td ? '.past' : ''), { attrs: { 'data-date': ds } });
      perDay[ds].timed.forEach(function (x) {
        var m = minutesOf(x.t), t = x.t;
        if (x.ev) {
          col.appendChild(eventBlock(x.ev, { top: ((m - startMin) / 60 * HOUR_H + 1) + 'px', height: Math.max(26, Math.min(x.ev.durMin || 45, (lastH + 1) * 60 - m) / 60 * HOUR_H - 2) + 'px',
            left: 'calc(' + (x.col / x.cols * 100) + '% + ' + (x.col ? 2 : 3) + 'px)', width: 'calc(' + (100 / x.cols) + '% - ' + (x.cols > 1 ? 4 : 6) + 'px)', right: 'auto' }, true));
          return;
        }
        var blk = U.el('div.blk.wg-blk' + (x.proj ? '.proj' : '') + (t.done && !x.proj ? '.done' : '') + (t.highlight !== 'none' ? '.p-' + t.highlight : ''), {
          attrs: { role: 'button', tabindex: '0', title: U.fmtTime(t.time) + ' · ' + t.text, 'aria-label': U.fmtTime(t.time) + ', ' + (x.proj ? W.t('{text} (se repite)', { text: t.text }) : t.text) },
          style: { top: ((m - startMin) / 60 * HOUR_H + 1) + 'px', height: Math.max(26, blockMin(t) / 60 * HOUR_H - 2) + 'px',
            left: 'calc(' + (x.col / x.cols * 100) + '% + ' + (x.col ? 2 : 3) + 'px)', width: 'calc(' + (100 / x.cols) + '% - ' + (x.cols > 1 ? 4 : 6) + 'px)', right: 'auto' }
        }, [U.el('b', { text: t.text }), U.el('small', { text: U.fmtTime(t.time) + (t.duration ? ' – ' + endLabel(t) : '') + (x.proj ? ' · ' + W.t('se repite') : '') })]);
        if (x.proj || t.done) blk.addEventListener('click', function (e) { e.stopPropagation(); W.Editor.open(t.id); });
        else {
          gridDrag(st, blk, t, { startMin: startMin, days: days, cols: function () { return U.$$('.wg-col', blk.closest('.wg-body')); } });
          resizeDrag(st, blk, t);
        }
        if (!x.proj) blk.addEventListener('contextmenu', function (e) { e.preventDefault(); e.stopPropagation(); W.TaskCard.actions.menu(t.id, { x: e.clientX, y: e.clientY }); });
        blk.addEventListener('keydown', function (e) { if (e.key === 'Enter') W.Editor.open(t.id); });
        col.appendChild(blk);
      });
      if (ds === td && nowM >= startMin && nowM <= (lastH + 1) * 60) col.appendChild(U.el('div.now-line', { style: { top: ((nowM - startMin) / 60 * HOUR_H) + 'px' } }));
      // Un clic en un hueco: ahí mismo, un campo para la tarea nueva ese día a esa hora
      var openSlot = function (m) {
        return inlineAdd(st, col, { date: ds, time: U.pad(Math.floor(m / 60)) + ':' + U.pad(m % 60), kind: 'slot', cls: 'slot',
          style: { top: ((m - startMin) / 60 * HOUR_H + 1) + 'px', height: Math.max(26, HOUR_H * 0.75 - 2) + 'px' } });
      };
      col.addEventListener('click', function (e) {
        if (e.target.closest('.blk, .ev-blk, .cal-new')) return;
        var r = col.getBoundingClientRect(), m = startMin + Math.max(0, Math.floor((e.clientY - r.top) / HOUR_H * 2)) * 30;
        openSlot(Math.min(m, 23 * 60 + 30));
      });
      reopenHere('slot', ds, function (r) { return openSlot(U.hmToMin(r.time)); });
      // Soltar una tarea de una lista o de otro día: ese día, a la hora del punto donde se suelta
      W.Sidebar.dropTarget(col, function (id, e) {
        var t = st.find(id); if (!t) return;
        var r = col.getBoundingClientRect(), y = e ? e.clientY : r.top;
        var m = Math.round((startMin + (y - r.top) / HOUR_H * 60) / 15) * 15;
        m = U.clamp(m, 0, 23 * 60 + 45);
        var hhmm = U.pad(Math.floor(m / 60)) + ':' + U.pad(m % 60);
        st.updateTask(id, { date: ds, time: hhmm });
        W.Toast.show({ text: W.t('«{text}» pasa al {day}, {time}', { text: t.text, day: U.inline(U.fmtLong(ds)), time: U.fmtTime(hhmm) }), icon: 'clock' });
      });
      return col;
    });
    var body = U.el('div.wg-body', { style: { height: (hoursN * HOUR_H) + 'px', '--hour-h': HOUR_H + 'px' } }, [hoursCol].concat(cols));
    if (days.length !== 7) [head, allday, body].forEach(function (n) { n.style.gridTemplateColumns = '64px repeat(' + days.length + ', minmax(0, 1fr))'; });
    var grid = U.el('div.group.wg', [head, allday, body]);
    // Con «Por planificar»: las tareas sin fecha y vencidas a la derecha, para soltarlas en su hora
    return planOn(st) ? [U.el('div.cal-split.plan-split', [grid, U.el('aside.cal-side', [planPanel(st)])])] : [grid];
  }

  /** Estirar un bloque por abajo: cambia la duración (de 15 en 15 minutos) */
  function resizeDrag(st, blk, t) {
    var h = U.el('span.wg-resize', { attrs: { title: W.t('Arrastra para cambiar la duración'), 'aria-hidden': 'true' } });
    blk.appendChild(h);
    h.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      var top = blk.getBoundingClientRect().top, label = blk.querySelector('small'), dur = blockMin(t);
      document.body.classList.add('resizing'); blk.classList.add('lifted');
      var move = function (ev) {
        dur = U.clamp(Math.round((ev.clientY - top) / HOUR_H * 60 / 15) * 15, 15, 720);
        blk.style.height = Math.max(26, dur / 60 * HOUR_H - 2) + 'px';
        var e2 = (minutesOf(t) + dur) % 1440;
        label.textContent = U.fmtTime(t.time) + ' – ' + U.fmtTime(U.pad(Math.floor(e2 / 60)) + ':' + U.pad(e2 % 60)) + ' · ' + W.Editor.durLabel(dur);
      };
      var up = function () {
        window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
        document.body.classList.remove('resizing'); blk.classList.remove('lifted');
        if (dur !== t.duration) { st.updateTask(t.id, { duration: dur }); W.Toast.show({ text: W.t('«{text}» dura {time}', { text: t.text, time: W.Editor.durLabel(dur) }), icon: 'timer' }); }
        else rerender();
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    });
    h.addEventListener('click', function (e) { e.stopPropagation(); });
  }

  /** Arrastrar un bloque de la semana con el ratón: cambia de hora (15 min) y de día */
  function gridDrag(st, blk, t, ctx) {
    var label = blk.querySelector('small');
    var startX = 0, startY = 0, active = false, moved = false, target = null, curMin = null, offY = 0;
    blk.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || e.target.closest('.wg-resize')) return;
      e.preventDefault();
      startX = e.clientX; startY = e.clientY; active = true; moved = false; target = null; curMin = null;
      offY = e.clientY - blk.getBoundingClientRect().top;
      var move = function (ev) {
        if (!active) return;
        if (!moved && Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 5) return;
        if (!moved) { moved = true; blk.classList.add('lifted'); document.body.classList.add('grabbing'); }
        var cols = ctx.cols(), col = null;
        for (var i = 0; i < cols.length; i++) { var r = cols[i].getBoundingClientRect(); if (ev.clientX >= r.left && ev.clientX < r.right) { col = cols[i]; break; } }
        if (!col) col = blk.parentNode;
        var rc = col.getBoundingClientRect();
        var m = Math.round((ctx.startMin + (ev.clientY - offY - rc.top) / HOUR_H * 60) / 15) * 15;
        m = U.clamp(m, 0, 23 * 60 + 45);
        if (col !== blk.parentNode) { col.appendChild(blk); blk.style.left = '3px'; blk.style.width = 'calc(100% - 6px)'; }
        blk.style.top = ((m - ctx.startMin) / 60 * HOUR_H + 1) + 'px';
        label.textContent = timeLabel(m);
        target = col.getAttribute('data-date'); curMin = m;
      };
      var up = function () {
        window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
        document.body.classList.remove('grabbing');
        if (!active) return;
        active = false;
        blk.classList.remove('lifted');
        if (!moved) { W.Editor.open(t.id); return; }
        var hhmm = U.pad(Math.floor(curMin / 60)) + ':' + U.pad(curMin % 60);
        if (target && (target !== t.date || hhmm !== t.time)) {
          var otherDay = target !== t.date;
          st.updateTask(t.id, { date: target, time: hhmm });
          W.Toast.show({ text: otherDay ? U.cap(U.fmtLong(target)) + ', ' + U.fmtTime(hhmm) : W.t('Hora cambiada a las {time}', { time: U.fmtTime(hhmm) }), icon: 'clock' });
        } else rerender();
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    });
    blk.addEventListener('click', function (e) { e.stopPropagation(); });
  }

  /** Barra de herramientas del calendario en el ordenador */
  function deskToolbar(st, v, listChip, doneChip) {
    var td = U.today(), week = v.calView === 'week', agenda = v.calView === 'agenda', day = v.calView === 'day';
    var title;
    if (agenda) title = W.t('Próximos 30 días');
    else if (day) title = U.fmtLongYear(v.calSelected);
    else if (week) title = U.fmtRange(weekStart(st, v.calSelected), U.addDays(weekStart(st, v.calSelected), 6), true);
    else title = U.fmtMonth(v.calMonth.y, v.calMonth.m);
    var shift = function (d) { if (day) { select(st, U.addDays(v.calSelected, d)); rerender(); } else if (week) shiftWeek(st, d); else shiftMonth(st, d); };
    var left = U.el('div.ct-left', agenda ? [U.el('h2.ct-title', { text: title })] : [
      U.el('div.ct-arrows', [
        W.UI.navBtn({ icon: 'left', label: day ? W.t('Día anterior (←)') : week ? W.t('Semana anterior (←)') : W.t('Mes anterior (←)'), onTap: function () { shift(-1); } }),
        W.UI.navBtn({ icon: 'right', label: day ? W.t('Día siguiente (→)') : week ? W.t('Semana siguiente (→)') : W.t('Mes siguiente (→)'), onTap: function () { shift(1); } })
      ]),
      U.el('button.btn.ghost.sm.ct-today', { attrs: { type: 'button', title: W.t('Ir a hoy (T)') }, on: { click: function () { select(st, td); rerender(); } } }, [W.t('Hoy')]),
      week || day ? U.el('h2.ct-title', { text: U.cap(title) }) : (function () {
        var b = U.el('button.ct-title', { attrs: { type: 'button', 'aria-label': W.t('{month}, elegir mes', { month: title }) } }, [title, U.icon('down')]);
        b.addEventListener('click', function () { pickMonth(st, b); });
        return b;
      })()
    ]);
    var seg = W.UI.segmented(DESK_VIEWS, v.calView, function (val) { v.calView = val; rerender(); }, { mini: true });
    var exp = U.el('button.btn.ghost.sm.ct-export', { attrs: { type: 'button', title: W.t('Exportar las tareas con fecha a otro calendario (.ics)') }, on: { click: function () { exportIcs(st); } } }, [U.icon('download', 'sm'), W.t('Exportar')]);
    var n = planCount(st), on = planOn(st);
    var plan = agenda ? null : U.el('button.btn.ghost.sm.ct-plan' + (on ? '.on' : ''), {
      attrs: { type: 'button', 'aria-pressed': on ? 'true' : 'false', title: W.t('Mostrar u ocultar las tareas por planificar') },
      on: { click: function () { st.settings.desk.plan = !on; st.saveSettings('settings:desk'); } }
    }, [U.icon('inbox', 'sm'), n ? W.t('Por planificar ({n})', { n: n }) : W.t('Por planificar')]);
    return U.el('div.cal-toolbar', [left, U.el('div.ct-right', [listChip, doneChip, plan, calsButton(true), exp, seg])]);
  }

  /** Calendarios suscritos (Ajustes → Calendarios suscritos): botón en el ordenador, ficha en el móvil */
  function calsButton(desk) {
    var n = W.Calendars ? W.Calendars.list().filter(function (c) { return c.on; }).length : 0;
    var open = function () { W.Settings.open('calendars'); };
    var tip = W.t('Ver aquí los eventos de tus otros calendarios (Google, Outlook, Apple…)');
    if (desk) return U.el('button.btn.ghost.sm.ct-cals', { attrs: { type: 'button', title: tip }, on: { click: open } }, [U.icon('calendar', 'sm'), n ? W.t('Calendarios ({n})', { n: n }) : W.t('Calendarios')]);
    return U.el('button.chip' + (n ? '.on' : ''), { attrs: { type: 'button', title: tip }, on: { click: open } }, [U.icon('calendar'), U.el('span', { text: n ? W.t('Calendarios ({n})', { n: n }) : W.t('Calendarios') })]);
  }

  /** Teclas del calendario (en el ordenador): ← → anterior y siguiente, T hoy, M S D A vistas (en inglés, W para la semana) */
  function calendarKey(e) {
    var st = S(), v = ui(st), k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      if (v.calView === 'agenda') return false;
      var d = k === 'ArrowLeft' ? -1 : 1;
      if (v.calView === 'day') { select(st, U.addDays(v.calSelected, d)); rerender(); }
      else if (v.calView === 'week') shiftWeek(st, d); else shiftMonth(st, d);
      return true;
    }
    if (k === 't' || k === 'T') { select(st, U.today()); rerender(); return true; }
    var view = { m: 'month', M: 'month', s: 'week', S: 'week', w: 'week', W: 'week', d: 'day', D: 'day', a: 'agenda', A: 'agenda' }[k];
    if (view) { if (v.calView !== view) { v.calView = view; rerender(); } return true; }
    return false;
  }

  /* ---------- Pantalla ---------- */
  W.Screens.calendar = {
    title: W.t('Calendario'),
    key: function (e) { return W.Layout.desktop && calendarKey(e); },
    render: function (root) {
      rootEl = root;
      holdInline();
      var st = S(), v = ui(st), td = U.today();
      var cm = v.calMonth;
      var all = pool(st).filter(function (t) { return t.date && t.date.slice(0, 7) === cm.y + '-' + U.pad(cm.m + 1); });
      var nDone = all.filter(function (t) { return t.done; }).length, wk = weekNumber(weekStart(st, v.calSelected));
      var sub = v.calView === 'agenda' ? W.t('Próximos 30 días') : v.calView === 'week' ? W.t('Semana {n} · {month}', { n: wk, month: U.fmtMonth(cm.y, cm.m) })
        : U.fmtMonth(cm.y, cm.m) + (all.length ? ' · ' + W.t('{done} de {total} completadas', { done: nDone, total: all.length }) : '');
      var isToday = v.calSelected === td, desk = W.Layout.desktop;
      if (!desk && v.calView === 'day') v.calView = 'week';
      if (desk) sub = v.calView === 'agenda' ? W.t('Lo vencido y los próximos 30 días') : v.calView === 'day' ? W.t('Día · semana {n}', { n: wk }) : v.calView === 'week' ? W.t('Semana {n}', { n: wk })
        : all.length ? W.t('{done} de {total} completadas este mes', { done: nDone, total: all.length }) : W.t('Sin tareas este mes');
      var head = W.UI.header({ title: W.t('Calendario'), sub: sub,
        actions: isToday || v.calView === 'agenda' || desk ? [] : [{ text: W.t('Hoy'), label: W.t('Ir a hoy'), onTap: function () { select(st, td); rerender(); } }] });
      var list = v.calList ? st.getList(v.calList) : null;
      if (v.calList && !list) v.calList = null;
      // El filtro por categoría, solo si tienes alguna
      var listChip = st.lists.length ? U.el('button.chip' + (list ? '.on' : ''), { attrs: { type: 'button' } }, [
        U.icon(list ? W.Lists.icon(list) : 'filter'), U.el('span', { text: list ? list.name : W.t('Todas las categorías') }), U.icon('down')]) : null;
      if (listChip) listChip.addEventListener('click', function () {
        W.Menu.open(listChip, [{ value: '', label: W.t('Todas las categorías'), icon: 'layers', on: !list }].concat(st.lists.map(function (l) {
          return { value: l.id, label: l.name, icon: W.Lists.icon(l), on: list && list.id === l.id };
        }))).then(function (val) { if (val !== undefined) { v.calList = val || null; rerender(); } });
      });
      var doneChip = U.el('button.chip' + (v.calShowDone ? '.on' : ''), { attrs: { type: 'button', 'aria-pressed': v.calShowDone ? 'true' : 'false' } }, [U.icon('check'), U.el('span', { text: W.t('Completadas') })]);
      doneChip.addEventListener('click', function () { v.calShowDone = !v.calShowDone; W.Audio.select(); rerender(); });
      if (desk) {
        var deskBody = v.calView === 'week' ? deskWeek(st) : v.calView === 'day' ? deskWeek(st, true) : v.calView === 'agenda' ? [U.el('div.cal-agenda', agendaView(st))] : deskMonth(st);
        W.UI.mount(root, head, [deskToolbar(st, v, listChip, doneChip)].concat(deskBody));
        resumeInline(st);
        return;
      }
      var seg = W.UI.segmented(VIEWS, v.calView, function (val) { v.calView = val; rerender(); });
      seg.style.marginTop = '12px';
      var tools = U.el('div.chips.cal-tools', [listChip, doneChip, calsButton(false)]);
      var body = v.calView === 'week' ? weekView(st) : v.calView === 'agenda' ? agendaView(st) : monthView(st);
      var first = body[0];
      if (first && first.classList && first.classList.contains('group')) first.style.marginTop = '14px';
      W.UI.mount(root, head, [seg, tools].concat(body));
      resumeInline(st);
    }
  };

  /** Número de semana ISO */
  function weekNumber(ds) {
    var d = U.parse(ds); d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7);
    var w1 = new Date(d.getFullYear(), 0, 4);
    return 1 + Math.round(((d - w1) / 86400000 - 3 + (w1.getDay() + 6) % 7) / 7);
  }
})(window.Whider);
