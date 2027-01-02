// @ts-check
/**
 * WHIDER · Rutinas: lo que se repite por días de la semana.
 *
 * Una rutina no es una cosa nueva que guardar: es una tarea que se repite (cada día, de lunes a viernes, o los días que elijas). La
 * pendiente lleva lo que es —nombre, descripción, días, hora, categoría y aviso—; al hacerla nace la siguiente (store.js: setDone)
 * y la hecha se queda como historial. Aquí se juntan, para verlas en una tabla y marcar cualquier día de un toque:
 *
 *  - list(): cada rutina con los días en los que está hecha. Las hechas se encuentran por la cadena que las une (`spawnedId`) y, si
 *    se ha roto, por su nombre.
 *  - mark(id, día, sí|no): hoy se completa o se deja sin hacer la tarea; en un día que ya pasó se anota (o se quita) solo ese día.
 *  - stats(): lo cumplido. Los días de antes de tenerla no cuentan, ni hoy mientras está por hacer.
 *
 * El día de una hecha es el que le tocaba, aunque la marcaras después.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, X = W.Schema, S = function () { return W.State; };
  /** Hasta cuándo se puede cambiar lo de un día que ya pasó */
  var EDIT_DAYS = 90;
  /** Lo que dice qué es la rutina (al dejar hoy sin hacer, vale lo último que hayas puesto) */
  var WHAT = ['text', 'notes', 'time', 'duration', 'listId', 'highlight', 'repeat', 'days', 'warn', 'remindBefore'];
  // Cambios de la app que no tocan el archivo de completadas: leerlo cuesta, y no hace falta hacerlo otra vez
  var LIGHT = /^(add|update|done|undone|remove|restore|habits|social|chats|permission|lists|filters|start|pause|settings.*)$/;

  /** @typedef {{ id: string, task: any, name: string, marks: Record<string, string[]>, since: string, days: number[] }} Routine */
  /** @type {Routine[] | null} */
  var cache = null;
  /** @type {any[] | null} */
  var filed = null;
  var cacheDay = '';

  /** ¿Va en la tabla? Lo que se repite por días de la semana; «cada mes» es otra cosa */
  function is(t) { return !!t && (t.repeat === 'daily' || t.repeat === 'weekdays' || t.repeat === 'weekly'); }
  /** Los días de la semana en los que toca: [1, 2, 3, 4, 5] */
  function daysOf(t) {
    if (t.repeat === 'daily') return [0, 1, 2, 3, 4, 5, 6];
    if (t.repeat === 'weekdays') return [1, 2, 3, 4, 5];
    return t.days && t.days.length ? t.days.slice() : t.date ? [U.weekday(t.date)] : [0, 1, 2, 3, 4, 5, 6];
  }
  /** Los mismos días, como los guarda una tarea: { repeat, days } */
  function repeatFrom(days) {
    var d = X.cleanDays(days) || [];
    if (!d.length || d.length === 7) return { repeat: 'daily', days: null };
    return d.join() === '1,2,3,4,5' ? { repeat: 'weekdays', days: null } : { repeat: 'weekly', days: d };
  }
  function norm(s) { return W.Parse.fold(String(s || '')).replace(/\s+/g, ' ').trim(); }
  /** El día de una hecha */
  function dayOf(t) { return t.date && X.repeatsOn(t, t.date) ? t.date : t.doneOn || t.date; }

  /** @returns {Routine[]} */
  function build() {
    var st = S(), here = {}, pend = [], done = [], prev = {}, byId = {};
    filed = filed || st.archived().filter(is);
    st.tasks.forEach(function (t) { here[t.id] = true; if (is(t)) (t.done ? done : pend).push(t); });
    filed.forEach(function (t) { if (!here[t.id]) done.push(t); });
    done.forEach(function (t) { if (t.spawnedId) (prev[t.spawnedId] = prev[t.spawnedId] || []).push(t); });

    var out = pend.map(function (t) {
      var r = { id: t.id, task: t, name: t.text, marks: {}, since: t.date || U.today(), days: daysOf(t), first: t.createdAt || 0 };
      byId[t.id] = r;
      return r;
    });
    var taken = {};
    var put = function (r, t) {
      var ds = dayOf(t);
      taken[t.id] = true;
      if (!ds) return;
      (r.marks[ds] = r.marks[ds] || []).push(t.id);
      if (ds < r.since) r.since = ds;
      if (t.createdAt && t.createdAt < r.first) r.first = t.createdAt;
    };
    // La cadena: la hecha de la que nació esta, la de antes…
    out.forEach(function (r) {
      var next = [r.id], seen = {};
      while (next.length) {
        var id = next.pop();
        (prev[id] || []).forEach(function (t) { if (!taken[t.id] && !seen[t.id]) { seen[t.id] = true; put(r, t); next.push(t.id); } });
      }
    });
    // Las sueltas: por el nombre y, si hay dos que se llaman igual, por la hora
    var named = {};
    out.forEach(function (r) { var k = norm(r.name); (named[k] = named[k] || []).push(r); });
    done.forEach(function (t) {
      if (taken[t.id]) return;
      var list = named[norm(t.text)];
      if (list) put(list.filter(function (r) { return r.task.time === t.time; })[0] || list[0], t);
    });
    // Desde cuándo la tienes: si la creaste antes del primer día hecho, desde entonces
    out.forEach(function (r) { if (r.first) { var made = U.ymd(new Date(r.first)); if (made < r.since) r.since = made; } });
    var rank = function (r) { return (st.PRIORITIES[r.task.highlight] || { rank: 3 }).rank; };
    return out.sort(function (a, b) {
      return U.cmp(a.task.time || '99', b.task.time || '99') || rank(a) - rank(b) || a.first - b.first || U.cmp(a.id, b.id);
    });
  }

  function list() {
    if (!cache || cacheDay !== U.today()) { cache = build(); cacheDay = U.today(); }
    return cache;
  }
  /** La rutina a la que pertenece una tarea, sea la pendiente o una de las hechas */
  function of(id) {
    return list().filter(function (r) { return r.id === id || Object.keys(r.marks).some(function (d) { return r.marks[d].indexOf(id) >= 0; }); })[0] || null;
  }
  function get(id) { return list().filter(function (r) { return r.id === id; })[0] || null; }
  function dueOn(r, ds) { return r.days.indexOf(U.weekday(ds)) >= 0; }

  /** Cómo está un día: 'done', 'due' (toca y está por hacer), 'missed' (tocaba y no se hizo), 'next' (tocará) o '' (no toca) */
  function state(r, ds) {
    if (r.marks[ds]) return 'done';
    if (!dueOn(r, ds)) return '';
    var td = U.today();
    return ds === td ? 'due' : ds > td ? 'next' : ds < r.since ? '' : 'missed';
  }
  /** ¿Se puede marcar o desmarcar? (los días que vienen, no; los de hace mucho, tampoco) */
  function canMark(r, ds) {
    var td = U.today();
    if (r.marks[ds]) return ds >= U.addDays(td, -EDIT_DAYS) && r.marks[ds].every(function (id) { return !!S().find(id); });
    return ds <= td && dueOn(r, ds) && ds >= U.addDays(td, -EDIT_DAYS);
  }

  /** Marca (o deja sin marcar) una rutina un día. → true si ha cambiado algo */
  function mark(id, ds, on) {
    var st = S(), r = get(id), td = U.today();
    if (!r || !canMark(r, ds) || !!r.marks[ds] === !!on) return false;
    var t = r.task;
    st.batch(function () {
      if (on) {
        if (t.date && t.date <= ds) {
          // La pendiente es la de ese día (o la de uno anterior que se quedó sin hacer)
          if (t.date !== ds) st.updateTask(t.id, { date: ds });
          var at = 0;
          if (ds < td) { var d = U.parse(ds); d.setHours(0, t.time ? U.hmToMin(t.time) : 720, 0, 0); at = d.getTime(); }
          st.setDone(t.id, true, at || undefined);
        } else st.addDone(t.id, ds);
        return;
      }
      r.marks[ds].slice().forEach(function (mid) {
        var m = st.find(mid);
        if (!m) return;
        if (ds >= td && m.spawnedId === t.id) {
          // Hoy vuelve a estar por hacer, con lo último que hayas puesto en la rutina
          var what = {};
          WHAT.forEach(function (k) { what[k] = t[k]; });
          st.setDone(mid, false);
          st.updateTask(mid, what);
        } else st.dropDone(mid);
      });
    });
    return true;
  }

  /** Deja sin hacer una hecha de la que ya ha nacido la siguiente: se quita solo ese día. → false si no es de ninguna rutina */
  function undo(id) {
    var r = of(id), ds = r && r.id !== id ? Object.keys(r.marks).filter(function (d) { return r.marks[d].indexOf(id) >= 0; })[0] : null;
    return !!ds && mark(r.id, ds, false);
  }

  /** Los siete días de la semana de hoy (o de la de hace `back` semanas), empezando por el día elegido en los ajustes */
  function week(back) {
    var td = U.today(), first = U.addDays(td, -((U.weekday(td) - S().settings.weekStart + 7) % 7) - 7 * (back || 0)), out = [];
    for (var i = 0; i < 7; i++) out.push(U.addDays(first, i));
    return out;
  }
  /** Lo de un día entre todas: { due, done } (sirve para «3 de 5 hoy») */
  function day(ds, rs) {
    var c = { due: 0, done: 0 };
    (rs || list()).forEach(function (r) { var s = state(r, ds); if (s) c.due++; if (s === 'done') c.done++; });
    return c;
  }
  /** Lo de una semana en una rutina: { due, done }. Cuenta los siete días, también los que faltan por llegar */
  function inWeek(r, days) {
    var c = { due: 0, done: 0 };
    days.forEach(function (ds) { var s = state(r, ds); if (s) c.due++; if (s === 'done') c.done++; });
    return c;
  }
  /** Lo cumplido entre dos días: { due, done, pct }. Hoy solo cuenta si ya está hecha */
  function stats(r, from, to) {
    var c = { due: 0, done: 0, pct: 0 }, td = U.today();
    if (from < r.since) from = r.since;
    if (to > td) to = td;
    for (var ds = from; ds <= to; ds = U.addDays(ds, 1)) {
      var s = state(r, ds);
      if (s === 'done') { c.due++; c.done++; } else if (s === 'missed') c.due++;
    }
    c.pct = c.due ? Math.round(c.done / c.due * 100) : 0;
    return c;
  }
  /** Las veces seguidas que va hecha (hoy no la corta mientras está por hacer) */
  function streak(r) {
    var n = 0, ds = U.today();
    if (state(r, ds) === 'due') ds = U.addDays(ds, -1);
    for (; ds >= r.since; ds = U.addDays(ds, -1)) {
      var s = state(r, ds);
      if (s === 'done') n++; else if (s === 'missed') break;
    }
    return n;
  }

  /** Crea una rutina: create({ text, notes, days: [1, 3, 5], time, listId, warn }) → la tarea */
  function create(f) {
    var st = S(), rep = repeatFrom(f.days || []), td = U.today();
    return st.addTask({
      text: f.text, notes: f.notes || '', time: f.time || null, listId: f.listId || st.defaultListId(), highlight: f.highlight || 'none',
      repeat: rep.repeat, days: rep.days, date: X.firstDue({ repeat: rep.repeat, days: rep.days, date: null }, td),
      warn: f.warn === undefined ? st.settings.defaultWarn : !!f.warn, subtasks: []
    });
  }
  /** Cambia los días: la pendiente pasa al primero que toque desde hoy (si hoy ya está hecha, desde mañana) */
  function setDays(id, days) {
    var r = get(id), rep = repeatFrom(days), td = U.today();
    if (!r || !(days || []).length) return;
    S().updateTask(id, { repeat: rep.repeat, days: rep.days, date: X.firstDue({ repeat: rep.repeat, days: rep.days, date: null }, r.marks[td] ? U.addDays(td, 1) : td) });
  }

  /** Cuándo toca, en palabras: «Cada día», «De lunes a viernes», «Lunes, miércoles y viernes» */
  function when(r) {
    var d = r.days;
    if (d.length === 7) return W.t('Cada día');
    if (d.slice().sort().join() === '1,2,3,4,5') return W.t('De lunes a viernes');
    var names = week(0).map(function (ds) { return U.weekday(ds); }).filter(function (wd) { return d.indexOf(wd) >= 0; }).map(function (wd) { return U.WEEKDAYS[wd]; });
    return U.cap(names.length < 2 ? names.join('') : W.t('{list} y {last}', { list: names.slice(0, -1).join(', '), last: names[names.length - 1] }));
  }
  /** Dos pendientes iguales (menos en los avisos): la misma rutina dos veces (pasaba al completarla en dos dispositivos a la vez). → la que sobra */
  function twin(r) {
    var key = function (x) { return JSON.stringify(WHAT.map(function (k) { return k === 'text' ? norm(x.task.text) : k === 'warn' || k === 'remindBefore' ? null : x.task[k] || null; })); }, k = key(r);
    return list().filter(function (x) { return x !== r && key(x) === k; })[0] || null;
  }

  W.Routines = {
    is: is, list: list, get: get, of: of, state: state, canMark: canMark, mark: mark, undo: undo, week: week, day: day, inWeek: inWeek, stats: stats, streak: streak,
    create: create, setDays: setDays, repeatFrom: repeatFrom, daysOf: daysOf, when: when, twin: twin
  };
  W.State.subscribe(function (reason) { cache = null; if (!LIGHT.test(reason || '')) filed = null; });
})(window.Whider);
