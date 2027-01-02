/**
 * WHIDER · La tabla de las rutinas (lo que son y cómo se marcan: js/core/routines.js).
 *
 *  - Una fila por rutina y una columna por día de la semana, con hoy destacado. Cada día que toca lleva un trazo «/»; al hacerla se
 *    convierte en «✓». Un toque en el día lo marca (también uno que ya pasó) y otro lo desmarca.
 *  - El nombre abre la rutina: cómo es y cómo vas, semana a semana.
 *  - «Añadir rutina» la escribe ahí mismo («Leer de lunes a viernes a las 21:00»), con los días justo debajo de sus columnas.
 *  - Con el teclado se entra en el nombre y en el día de hoy; con las flechas se va a los demás.
 *
 * W.RoutineTable = { table(opciones), section(), open(id), add(texto), twinNotice(lista) }
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, R = W.Routines, S = function () { return W.State; };
  var ALL = [0, 1, 2, 3, 4, 5, 6];
  /** En Inicio, con más rutinas que estas solo salen las de hoy (todas, en Tareas → Rutinas) */
  function most() { return W.Layout.desktop ? 9 : 6; }
  /** Lo último que se ha marcado, para que su ✓ se dibuje al volver a pintar: { id, ds, at } */
  var fresh = null;

  function dayName(ds) { return U.fmtLong(ds); }

  /* ---------- Un día ---------- */
  function toggle(r, ds) {
    var on = !r.marks[ds];
    fresh = { id: r.id, ds: ds, at: Date.now() };
    if (!R.mark(r.id, ds, on)) { fresh = null; return; }
    if (on) { W.Audio.success(); W.Audio.vibrate([12]); } else W.Audio.select();
    if (W.Tips) W.Tips.mark('routines');
  }
  function isFresh(r, ds) {
    return !!fresh && fresh.ds === ds && Date.now() - fresh.at < 700 && (r.id === fresh.id || (r.marks[ds] || []).indexOf(fresh.id) >= 0);
  }
  var STATE_TEXT = { done: W.t('Hecha'), due: W.t('Por hacer'), missed: W.t('Sin hacer'), next: W.t('Toca') };
  /** La marca de un día: un botón si se puede cambiar; si no, solo se ve */
  function cell(r, ds) {
    var s = R.state(r, ds), td = U.today(), cls = 'td.rut-day' + (ds === td ? '.today' : '');
    if (!s) return U.el(cls);
    var mark = s === 'done' ? W.Mark.tick(isFresh(r, ds)) : W.Mark.slash();
    if (!R.canMark(r, ds)) {
      return U.el(cls, [U.el('span.rut-mark.' + s, { attrs: { title: U.cap(dayName(ds)) + ': ' + U.inline(STATE_TEXT[s]) } }, [mark, U.el('span.sr-only', { text: STATE_TEXT[s] })])]);
    }
    // El nombre no cambia al marcarla: así el foco del teclado sigue en su sitio, y lo que cambia es si está pulsado
    return U.el(cls, [U.el('button.rut-mark.' + s, {
      attrs: { type: 'button', tabindex: ds === td ? null : '-1', 'aria-pressed': s === 'done' ? 'true' : 'false', 'aria-label': r.name + ', ' + dayName(ds), title: U.cap(dayName(ds)) + ': ' + U.inline(STATE_TEXT[s]) },
      on: { click: function () { toggle(r, ds); } }
    }, [mark])]);
  }

  /* ---------- La tabla ---------- */
  function headRow(days, o) {
    var td = U.today(), sums = o.full ? [U.el('th.rut-sum', { attrs: { scope: 'col' }, text: W.t('Semana') }), U.el('th.rut-sum', { attrs: { scope: 'col', title: W.t('Lo cumplido en las últimas cuatro semanas') }, text: W.t('4 semanas') })] : [];
    return U.el('thead', [U.el('tr', [U.el('th.rut-name', { attrs: { scope: 'col' } }, [o.title || U.el('span.sr-only', { text: W.t('Rutina') })])].concat(days.map(function (ds) {
      return U.el('th.rut-day' + (ds === td ? '.today' : ''), { attrs: { scope: 'col', 'aria-current': ds === td ? 'date' : null } }, [
        U.el('span', { attrs: { 'aria-hidden': 'true' }, text: U.WEEKDAYS_LETTER[U.weekday(ds)] }),
        o.full ? U.el('small', { attrs: { 'aria-hidden': 'true' }, text: String(+ds.slice(8)) }) : null,
        U.el('span.sr-only', { text: dayName(ds) })
      ]);
    }), sums))]);
  }

  function row(r, days, full) {
    var t = r.task, st = S(), td = U.today(), wk = full ? R.inWeek(r, days) : null, last = full ? R.stats(r, U.addDays(td, -27), td) : null, list = full && t.listId ? st.getList(t.listId) : null;
    var week = wk && wk.due ? W.t('{done} de {total}', { done: wk.done, total: wk.due }) : '—';
    var meta = [
      t.highlight === 'danger' || t.highlight === 'purple' ? U.el('span.rut-imp.p-' + t.highlight, { text: st.PRIORITIES[t.highlight].label }) : null,
      t.time ? U.el('span', { text: U.fmtTime(t.time) }) : null,
      list ? W.Mark.cat(list) : null,
      full ? U.el('span.rut-wk', { text: week }) : null
    ].filter(Boolean);
    var open = U.el('button.rut-open', { attrs: { type: 'button', title: r.name + ' · ' + R.when(r) }, on: {
      click: function () { openRoutine(r.id); },
      contextmenu: function (e) { e.preventDefault(); menu(r, { x: e.clientX, y: e.clientY }); }
    } }, [U.el('span.rut-t', { text: r.name }), meta.length ? U.el('span.rut-m', meta) : null]);
    return U.el('tr.rut-row.' + (R.state(r, td) || 'off'), { attrs: { 'data-routine': r.id } }, [U.el('th.rut-name', { attrs: { scope: 'row' } }, [open])]
      .concat(days.map(function (ds) { return cell(r, ds); }))
      .concat(full ? [U.el('td.rut-sum', { text: week }), U.el('td.rut-sum', { text: last.due ? last.pct + ' %' : '—' })] : []));
  }

  /** Lo cumplido cada día, debajo de su columna */
  function footRow(list, days) {
    var td = U.today();
    return U.el('tfoot', [U.el('tr', [U.el('th.rut-name', { attrs: { scope: 'row' }, text: W.t('Hechas cada día') })].concat(days.map(function (ds) {
      var c = R.day(ds, list), on = ds <= td && c.due;
      return U.el('td.rut-day' + (ds === td ? '.today' : ''), on ? { text: c.done + '/' + c.due, attrs: { title: W.t('{done} de {total} hechas', { done: c.done, total: c.due }) } } : {});
    }), [U.el('td.rut-sum'), U.el('td.rut-sum')]))]);
  }

  /** Las flechas: de un día a otro de la misma rutina, y a la de arriba o la de abajo. Inicio y Fin, al primero y al último de la fila */
  function arrows(e) {
    var at = e.target.closest('td, th'), tr = at && at.parentNode, move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], to = null;
    if (!tr || !tr.classList.contains('rut-row') || (!move && e.key !== 'Home' && e.key !== 'End')) return;
    var col = Array.prototype.indexOf.call(tr.children, at), btn = function (c) { return c && c.querySelector('button'); };
    if (!move) { var all = Array.prototype.filter.call(tr.children, btn); to = btn(e.key === 'Home' ? all[0] : all[all.length - 1]); }
    else if (move[0]) for (var i = col + move[0]; i >= 0 && i < tr.children.length && !to; i += move[0]) to = btn(tr.children[i]);
    else for (var x = move[1] > 0 ? tr.nextSibling : tr.previousSibling; x && !to; x = move[1] > 0 ? x.nextSibling : x.previousSibling) if (x.classList.contains('rut-row')) to = btn(x.children[col]);
    e.preventDefault(); e.stopPropagation();
    if (to) to.focus();
  }

  /**
   * table({ list, title, back, full, foot }): las rutinas de `list` (todas) en la semana de hace `back` semanas.
   *  - title: lo que va en la cabecera, encima de los nombres. foot: lo que va al lado de «Añadir rutina»
   *  - full: con los números de los días y lo cumplido (Tareas → Rutinas)
   */
  function table(o) {
    o = o || {};
    var days = R.week(o.back || 0), list = o.list || R.list(), d = S().ui.drafts.routine;
    var body = U.el('tbody', list.map(function (r) { return row(r, days, o.full); }).concat(d && d.open ? form(days, o.full) : [adder(!list.length, o)]));
    return U.el('div.rut' + (o.full ? '.full' : ''), [U.el('table.rut-table', { on: { keydown: arrows } }, [
      U.el('caption.sr-only', { text: o.back ? W.t('Rutinas de la semana del {day}', { day: dayName(days[0]) }) : W.t('Rutinas de esta semana') }),
      U.el('colgroup', [U.el('col')].concat(days.map(function () { return U.el('col.rut-c'); }), o.full ? [U.el('col.rut-cs'), U.el('col.rut-cs')] : [])),
      headRow(days, o), body, o.full && list.length ? footRow(list, days) : null
    ])]);
  }

  /* ---------- Añadir ---------- */
  /** En las filas que van de lado a lado, las columnas de lo cumplido van aparte (en el móvil no están) */
  function rest(full) { return full ? U.el('td.rut-sum', { attrs: { colspan: 2 } }) : null; }
  function adder(first, o) {
    return U.el('tr.rut-adder', [U.el('td', { attrs: { colspan: 8 } }, [
      first ? U.el('p.rut-none', { text: W.t('Lo que haces cada día o varios días a la semana: leer, entrenar, revisar el correo…') }) : null,
      U.el('div.rut-foot', [U.el('button.rut-add', { attrs: { type: 'button' }, on: { click: function () { add(); } } }, [U.icon('plus', 'sm'), W.t('Añadir rutina')]), o.foot || null])
    ]), rest(o.full)]);
  }
  /** Abre la fila para escribir una rutina (con `text` ya puesto, si se da) */
  function add(text) {
    var p = text ? read(text) : null, at = S().activeScreen;
    S().ui.drafts.routine = { open: true, text: text || '', days: (p && p.days) || ALL.slice(), time: (p && p.time) || null, own: {} };
    if (at !== 'routines' && !(at === 'home' && (S().settings.homeSections || {}).daily !== false)) W.Router.go('routines'); else W.Router.refresh();
    focusForm();
  }
  function focusForm() {
    var release = U.holdKeyboard();
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      var i = U.$('.screen.active .rut-in');
      if (i) { i.focus({ preventScroll: true }); i.scrollIntoView({ block: 'nearest' }); }
      release();
    }); });
  }

  // «los lunes y jueves» se entiende como «todos los lunes y jueves»
  var LOS = /(^|\s)(?:los|el)\s+(?=(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?)(?:\s|,|$))/i;
  // Y «on Mondays and Thursdays», como «every Monday and Thursday»
  var ON = /(^|\s)on\s+((?:mon|tue|wed|thu|fri|sat|sun).*)$/i, MANY = /\b((?:mon|tues|wednes|thurs|fri|satur|sun)day)s\b/gi;
  /** Lo que dice el texto: { text, days, time, listId, highlight } (days y time, solo si los dice) */
  function read(raw) {
    var st = S(), opts = { lists: st.lists }, p = W.Parse.task(raw, opts);
    if (!p.repeat) {
      var more = raw.replace(LOS, '$1todos los ').replace(ON, function (m, gap, rest) { return gap + 'every ' + rest.replace(MANY, '$1'); });
      if (more !== raw) { var q = W.Parse.task(more, opts); if (q.repeat) { p = q; raw = more; } }
    }
    // Un día suelto o «cada mes» no son de una rutina: se quedan en el nombre
    var skip = {}, any = false;
    (p.found || []).forEach(function (f) { if ((f.kind === 'date' && !p.repeat) || (f.kind === 'repeat' && p.repeat === 'monthly')) { skip[f.key] = true; any = true; } });
    if (any) p = W.Parse.task(raw, { lists: st.lists, ignore: skip });
    var days = p.repeat === 'daily' ? ALL.slice() : p.repeat === 'weekdays' ? [1, 2, 3, 4, 5] : p.repeat === 'weekly' ? (p.days && p.days.length ? p.days.slice() : p.date ? [U.weekday(p.date)] : null) : null;
    return { text: p.text, days: days, time: p.time || null, listId: p.listId, highlight: p.highlight };
  }

  /** Los siete días para elegir, debajo de sus columnas */
  function dayToggle(ds, isOn, onTap) {
    var wd = U.weekday(ds);
    return U.el('button.rut-pick' + (isOn ? '.on' : ''), { attrs: { type: 'button', 'aria-pressed': isOn ? 'true' : 'false', 'aria-label': U.cap(U.WEEKDAYS[wd]), title: U.cap(U.WEEKDAYS[wd]) },
      on: { click: function () { onTap(wd); } } }, [U.el('span', { text: U.WEEKDAYS_LETTER[wd] })]);
  }
  function flip(days, wd) {
    var i = days.indexOf(wd), next = days.slice();
    if (i < 0) next.push(wd); else if (next.length > 1) next.splice(i, 1);
    return next.sort();
  }

  function form(days, full) {
    var d = S().ui.drafts.routine;
    var input = U.el('input.rut-in', { attrs: { type: 'text', maxlength: 160, autocomplete: 'off', enterkeyhint: 'done', placeholder: W.t('Leer, de lunes a viernes a las 21:00'), 'aria-label': W.t('Nueva rutina') } });
    input.value = d.text;
    var picks = U.el('tr.rut-picks'), draw = function () {
      U.clear(picks);
      picks.appendChild(U.el('th.rut-name', [U.el('button.chip.rut-time' + (d.time ? '.on' : ''), { attrs: { type: 'button' }, on: { click: function (e) {
        W.UI.pickTime({ anchor: e.currentTarget, value: d.time, plain: true, clear: d.time ? W.t('Quitar la hora') : '', onPick: function (hm) { d.time = hm; d.own.time = true; draw(); } });
      } } }, [U.icon('clock', 'xs'), d.time ? U.fmtTime(d.time) : W.t('Hora')])]));
      days.forEach(function (ds) {
        picks.appendChild(U.el('td.rut-day', [dayToggle(ds, d.days.indexOf(U.weekday(ds)) >= 0, function (wd) { var back = W.UI.trail(); d.days = flip(d.days, wd); d.own.days = true; W.Audio.select(); draw(); back(); })]));
      });
      if (full) picks.appendChild(rest(true));
    };
    input.addEventListener('input', function () {
      d.text = input.value;
      // Lo que dice el texto va pasando a los días y a la hora, salvo lo que ya se ha elegido a mano
      var p = read(input.value), was = JSON.stringify([d.days, d.time]);
      if (!d.own.days) d.days = p.days || ALL.slice();
      if (!d.own.time) d.time = p.time;
      if (JSON.stringify([d.days, d.time]) !== was) draw();
    });
    var close = function () { S().ui.drafts.routine = null; W.Router.refresh(); };
    var save = function () {
      var p = read(input.value.trim());
      if (!p.text) { input.focus(); return; }
      input.value = '';
      R.create({ text: p.text, days: d.days, time: d.time, listId: p.listId, highlight: p.highlight });
      // Queda abierta, para escribir la siguiente
      S().ui.drafts.routine = { open: true, text: '', days: ALL.slice(), time: null, own: {} };
      W.Audio.vibrate([8]);
      W.Router.refresh();
      focusForm();
    };
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    });
    draw();
    return [
      U.el('tr.rut-form', [U.el('td', { attrs: { colspan: 8 } }, [U.el('div.rut-write', [
        input,
        U.el('button.circle-btn', { attrs: { type: 'button', 'aria-label': W.t('Cerrar'), title: W.t('Cerrar') }, on: { click: close } }, [U.icon('close', 'xs')]),
        U.el('button.cp-send', { attrs: { type: 'button', 'aria-label': W.t('Añadir'), title: W.t('Añadir (Intro)') }, on: { click: save } }, [U.icon('arrow-up')])
      ])]), rest(full)]),
      picks
    ];
  }

  /* ---------- En Inicio ---------- */
  /** Las rutinas en Inicio: todas si son pocas; si son muchas, las de hoy */
  function section() {
    var all = R.list(), td = U.today(), c = R.day(td), today = all.filter(function (r) { return !!R.state(r, td); });
    var list = all.length <= most() ? all : today.length ? today : all.slice(0, most());
    var title = U.el('span.rut-h', [U.el('b', { text: W.t('Rutinas') }), c.due ? U.el('small', { text: W.t('{done} de {total}', { done: c.done, total: c.due }), attrs: { title: W.t('{done} de {total} hechas hoy', { done: c.done, total: c.due }) } }) : null]);
    var foot = all.length ? U.el('button.link-btn', { attrs: { type: 'button' }, text: all.length > list.length ? W.t('Ver las {n}', { n: all.length }) : W.t('Ver todo'), on: { click: function () { W.Router.go('routines'); } } }) : null;
    var hint = all.length && W.Tips && W.Tips.show('routines') ? U.el('p.hint', { text: W.t('Toca un día para marcarlo. El nombre abre la rutina.') }) : null;
    return U.el('div.sec.rut-sec', [table({ list: list, title: title, foot: foot }), hint, twinNotice(list)]);
  }
  /** Dos rutinas iguales en todo: se dice y se ofrece quitar una (no se quita sola: a lo mejor es a propósito) */
  function twinNotice(list) {
    var pair = null;
    list.some(function (r) { var o = W.Tips && W.Tips.show('twin-' + r.id) ? R.twin(r) : null; if (o) pair = [r, o]; return !!o; });
    if (!pair) return null;
    return U.el('p.hint.rut-twin', [
      W.t('«{name}» está dos veces.', { name: pair[0].name }) + ' ',
      U.el('button.link-btn', { attrs: { type: 'button' }, text: W.t('Quitar una'), on: { click: function () {
        // Se queda la que tiene más historial
        var n = function (r) { return Object.keys(r.marks).length; };
        remove(n(pair[0]) >= n(pair[1]) ? pair[1].id : pair[0].id);
      } } }), ' · ',
      U.el('button.link-btn', { attrs: { type: 'button' }, text: W.t('Está bien así'), on: { click: function () { pair.forEach(function (r) { W.Tips.mark('twin-' + r.id); }); W.Router.refresh(); } } })
    ]);
  }

  /* ---------- Una rutina ---------- */
  function remove(id) {
    var snap = S().removeTask(id);
    if (!snap) return;
    W.Audio.select();
    W.Toast.show({ text: W.t('Rutina eliminada'), icon: 'trash', action: { label: W.t('Deshacer'), fn: function () { S().restoreTask(snap); } } });
  }
  function confirmRemove(id) {
    var r = R.get(id);
    if (!r) return Promise.resolve(false);
    return W.Sheet.confirm({ title: W.t('¿Eliminar la rutina?'), text: W.t('«{name}» deja de repetirse. Lo que ya hiciste sigue en Resultados.', { name: r.name }), ok: W.t('Eliminar'), danger: true })
      .then(function (ok) { if (ok) remove(id); return ok; });
  }
  function duplicate(id) {
    var copy = W.TaskCard.actions.duplicate(id, true);
    if (!copy) return;
    S().updateTask(copy.id, { text: W.t('{name} (copia)', { name: copy.text }) });
    W.Toast.show({ text: W.t('Rutina duplicada'), icon: 'layers', action: { label: W.t('Abrir'), fn: function () { openRoutine(copy.id); } } });
    return copy;
  }
  /** Clic derecho en una rutina */
  function menu(r, at) {
    var due = R.state(r, U.today()) === 'due', run = due && W.Doing.is(r.task);
    W.Menu.open(at, [
      due ? { value: 'done', label: W.t('Marcar hoy'), icon: 'check' } : null,
      due ? { value: 'do', label: run ? W.t('Pausar') : W.t('Hacerla ahora'), icon: run ? 'pause' : 'play' } : null,
      { value: 'open', label: W.t('Abrir'), icon: 'edit', gap: due },
      { value: 'dup', label: W.t('Duplicar'), icon: 'layers' },
      { value: 'del', label: W.t('Eliminar'), icon: 'trash', danger: true, gap: true }
    ].filter(Boolean), { title: r.name }).then(function (v) {
      if (v === 'done') toggle(r, U.today());
      else if (v === 'do') W.Doing.toggle(r.id);
      else if (v === 'open') openRoutine(r.id);
      else if (v === 'dup') duplicate(r.id);
      else if (v === 'del') confirmRemove(r.id);
    });
  }

  /** La ficha de una rutina: cómo es (se guarda sola) y cómo vas */
  function openRoutine(id) {
    var r = R.get(id) || R.of(id);
    if (!r) return W.Editor.open(id, null, true);
    var st = S(), cur = r.id, sheet = null, off = null;
    /** La rutina ahora: al marcar hoy, la pendiente pasa a ser la siguiente */
    var now = function () { var x = R.get(cur) || R.of(cur); if (x) cur = x.id; return x; };
    var set = function (f) { if (now()) st.updateTask(cur, f); };
    var autosize = function (t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };

    /* Nombre y descripción */
    var field = function (cls, key, max, label) {
      var t = U.el('textarea.cell-input.' + cls, { attrs: { rows: 1, maxlength: max, placeholder: label, 'aria-label': label, enterkeyhint: key === 'text' ? 'done' : null } });
      t.value = r.task[key] || '';
      var save = function () { var v = t.value.trim(), x = now(); if (x && (v || key !== 'text') && v !== (x.task[key] || '')) { var f = {}; f[key] = v; set(f); } };
      var soon = U.debounce(save, 500);
      t.addEventListener('input', function () { autosize(t); soon(); });
      t.addEventListener('blur', function () { save(); if (key === 'text' && !t.value.trim() && now()) t.value = now().task.text; });
      if (key === 'text') t.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); t.blur(); } });
      return t;
    };
    var title = field('title', 'text', 160, W.t('Nombre')), notes = field('note', 'notes', 2000, W.t('Descripción'));

    /* Cuándo */
    var whenText = U.el('span.cell-sub'), picks = U.el('div.rut-days', { attrs: { role: 'group', 'aria-label': W.t('Días de la semana') } });
    var timeRow = W.UI.cell({ icon: 'clock', title: W.t('Hora'), value: '', onTap: function (e, node) {
      var t = now().task;
      W.UI.pickTime({ anchor: node.querySelector('.cell-value'), value: t.time, plain: true, clear: t.time ? W.t('Quitar la hora') : '', onPick: function (hm) { set({ time: hm }); draw(); } });
    } });
    var warn = W.UI.toggle(!!r.task.warn, function (v) { set({ warn: v }); }, W.t('Avisarme a su hora'));
    var warnRow = U.el('div.cell.has-icon', [W.UI.cellIcon('bell'), U.el('span.cell-main', [U.el('span.cell-title', { text: W.t('Avisarme a su hora') })]), warn]);
    var listRow = W.UI.cell({ icon: 'list', title: W.t('Categoría'), value: '', onTap: function (e, node) {
      var opts = [{ value: '', label: W.t('Sin categoría') }].concat(st.lists.map(function (l) { return { value: l.id, label: l.name, icon: W.Lists.icon(l) }; }));
      W.Sheet.choose({ anchor: node.querySelector('.cell-value'), title: W.t('Categoría'), value: now().task.listId || '', options: opts }).then(function (v) { if (v !== undefined) { set({ listId: v || null }); draw(); } });
    } });

    /* Cómo vas */
    var progress = U.el('div.rut-progress');
    var drawProgress = function () {
      var x = now(), td = U.today(), back = W.UI.trail();
      if (!x) return;
      var wk = R.inWeek(x, R.week(0)), last = R.stats(x, U.addDays(td, -27), td), run = R.streak(x);
      var fig = function (n, text) { return U.el('div.rut-fig', [U.el('b', { text: n }), U.el('small', { text: text })]); };
      var weeks = [0, 1, 2, 3, 4, 5].filter(function (b) { return !b || R.week(b)[6] >= x.since; });
      U.clear(progress);
      progress.appendChild(U.el('div.rut-figs', [
        fig(W.t('{done} de {total}', { done: wk.done, total: wk.due }), W.t('esta semana')),
        last.due ? fig(last.pct + ' %', W.t('en cuatro semanas')) : null,
        run > 1 ? fig(String(run), W.t('veces seguidas')) : null
      ]));
      progress.appendChild(U.el('div.rut', [U.el('table.rut-table', { on: { keydown: arrows } }, [
        U.el('caption.sr-only', { text: W.t('Las últimas semanas') }),
        U.el('colgroup', [U.el('col')].concat(ALL.map(function () { return U.el('col.rut-c'); }))),
        headRow(R.week(0), {}),
        U.el('tbody', weeks.map(function (b) {
          var days = R.week(b), w = R.stats(x, days[0], days[6]);
          return U.el('tr.rut-row', [U.el('th.rut-name', { attrs: { scope: 'row' } }, [
            U.el('span.rut-t', { text: b ? U.fmtRange(days[0], days[6]) : W.t('Esta semana') }),
            b && w.due ? U.el('span.rut-m', { text: W.t('{done} de {total}', { done: w.done, total: w.due }) }) : null
          ])].concat(days.map(function (ds) { return cell(x, ds); })));
        }))
      ])]));
      back();
    };

    /* Hacerla ahora, con su contador */
    var doRow = U.el('div.cell.has-icon');
    var draw = function () {
      var x = now();
      if (!x) return;
      var t = x.task, l = t.listId ? st.getList(t.listId) : null, due = R.state(x, U.today()) === 'due', on = W.Doing.is(t);
      whenText.textContent = R.when(x);
      U.clear(picks);
      R.week(0).forEach(function (ds) {
        picks.appendChild(dayToggle(ds, x.days.indexOf(U.weekday(ds)) >= 0, function (wd) { var back = W.UI.trail(); R.setDays(now().id, flip(now().days, wd)); W.Audio.select(); draw(); back(); }));
      });
      timeRow.querySelector('.cell-value > span').textContent = t.time ? U.fmtTime(t.time) : W.t('Sin hora');
      warnRow.style.display = t.time ? '' : 'none';
      listRow.querySelector('.cell-value > span').textContent = l ? l.name : W.t('Ninguna');
      doRow.style.display = due ? '' : 'none';
      U.clear(doRow);
      doRow.appendChild(W.UI.cellIcon(on ? 'timer' : 'play'));
      doRow.appendChild(U.el('span.cell-main', [U.el('span.cell-title', { text: on ? W.t('Haciendo') : W.t('Hacerla ahora') }), on ? W.Doing.counter(t) : null]));
      doRow.appendChild(U.el('button.btn.sm.soft', { attrs: { type: 'button' }, on: { click: function () { W.Doing.toggle(now().id); draw(); } } }, [U.icon(on ? 'pause' : 'play', 'sm'), on ? W.t('Pausar') : W.t('Empezar')]));
      drawProgress();
    };

    var more = function (e) {
      W.Menu.open(e.currentTarget, [
        { value: 'dup', label: W.t('Duplicar'), icon: 'layers' },
        { value: 'edit', label: W.t('Importancia, subtareas y avisos…'), icon: 'sliders' },
        { value: 'del', label: W.t('Eliminar'), icon: 'trash', danger: true, gap: true }
      ]).then(function (v) {
        if (v === 'dup') { sheet.close(); duplicate(now().id); }
        else if (v === 'edit') { sheet.close(); W.Editor.open(now().id, null, true); }
        else if (v === 'del') confirmRemove(now().id).then(function (ok) { if (ok) sheet.close(); });
      });
    };
    draw();
    sheet = W.Sheet.open({
      title: W.t('Rutina'), className: 'routine',
      body: [
        U.el('div.rut-what', [title, notes]),
        U.el('div.group', [U.el('div.cell.col', [U.el('span.cell-row', [W.UI.cellIcon('repeat'), U.el('span.cell-main', [U.el('span.cell-title', { text: W.t('Qué días') }), whenText])]), picks]), timeRow, warnRow, listRow, doRow]),
        W.UI.section({ title: W.t('Cómo vas'), items: progress })
      ],
      foot: [U.el('button.btn.soft', { attrs: { type: 'button' }, on: { click: more } }, [U.icon('ellipsis', 'sm'), W.t('Más')]), U.el('button.btn.primary', { attrs: { type: 'button' }, text: W.t('Listo'), on: { click: function () { sheet.close(); } } })],
      onClose: function () { if (off) off(); }
    });
    [title, notes].forEach(autosize);
    // Lo que cambie en otro sitio (otro dispositivo, otra pestaña) se ve también aquí
    off = st.subscribe(function (reason) { if (reason !== 'social' && reason !== 'chats') setTimeout(function () { if (now()) draw(); }, 0); });
    return sheet;
  }

  W.RoutineTable = { table: table, section: section, open: openRoutine, add: add, read: read, twinNotice: twinNotice };
})(window.Whider);
