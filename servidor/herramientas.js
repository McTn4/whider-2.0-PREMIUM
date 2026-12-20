// @ts-check
/**
 * WHIDER · Conexión con Claude: las herramientas (tools) del servidor MCP.
 *
 * Cada herramienta trabaja con la app abierta en el servidor (servidor/nucleo.js) y usa sus funciones: addTask,
 * updateTask, setDone (que crea la siguiente repetición), removeTask (que deja constancia del borrado para que no
 * vuelva desde otro dispositivo), occurrences, streak, Parse.task… Lo que devuelven es JSON con nombres en inglés,
 * pensado para Claude (las descripciones también van en inglés; los títulos, que ve la persona, en español).
 *
 *   get_overview     el día de hoy en tu zona horaria: vencidas, hoy, próximos 7 días y categorías
 *   list_tasks       tareas con filtros (pendientes, hoy, vencidas, próximas, sin fecha, completadas…)
 *   get_task         una tarea con todo (notas completas, subtareas, fechas de creación y edición)
 *   create_tasks     crea una o varias (con fecha, hora, categoría, prioridad, repetición, subtareas…)
 *   update_tasks     cambia una o varias (también subtareas, «en curso» y completar)
 *   complete_tasks   completa o reabre una o varias
 *   delete_tasks     borra una o varias
 *   create_category  crea una categoría
 *   get_stats        completadas por día, racha y minutos de enfoque
 */
'use strict';
const nucleo = require('./nucleo.js');

/** Un error de uso (datos que faltan o no valen): se le explica a Claude para que lo corrija */
class ErrorUso extends Error {
  /** @param {string} mensaje */
  constructor(mensaje) {
    super(mensaje);
    this.code = 'uso';
  }
}
/** @param {string} m */
const uso = (m) => new ErrorUso(m);

const PRIORIDAD = { danger: 'urgent', purple: 'important', star: 'starred', none: 'normal' };
/** @type {Record<string, string>} */
const ENTRADA_PRIORIDAD = {
  urgent: 'danger',
  urgente: 'danger',
  danger: 'danger',
  important: 'purple',
  importante: 'purple',
  purple: 'purple',
  starred: 'star',
  star: 'star',
  destacada: 'star',
  destacado: 'star',
  normal: 'none',
  none: 'none'
};
const DIAS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const NOMBRE_DIA = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** @type {Record<string, number>} */
const ENTRADA_DIA = {};
[
  ['sun', 'sunday', 'dom', 'domingo', 'd'],
  ['mon', 'monday', 'lun', 'lunes', 'l'],
  ['tue', 'tuesday', 'mar', 'martes'],
  ['wed', 'wednesday', 'mie', 'miercoles', 'x'],
  ['thu', 'thursday', 'jue', 'jueves', 'j'],
  ['fri', 'friday', 'vie', 'viernes', 'v'],
  ['sat', 'saturday', 'sab', 'sabado', 's']
].forEach((nombres, n) => nombres.forEach((x) => (ENTRADA_DIA[x] = n)));
const REPETICIONES = ['none', 'daily', 'weekdays', 'weekly', 'monthly'];
/** Color de categoría (opcional) → nombre en la app (js/core/schema.js, LIST_TINTS) */
const TONOS = { green: 'verde', blue: 'azul', teal: 'turquesa', violet: 'violeta', pink: 'rosa' };
const MAX_NOTAS_LISTA = 280;

/** Sin mayúsculas ni tildes, para comparar nombres */
const plegar = (s) =>
  String(s == null ? '' : s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
const pad = (n) => String(n).padStart(2, '0');

/* ---------- Lo que entra ---------- */

function texto(v, campo, max) {
  if (typeof v !== 'string' || !v.trim()) throw uso(campo + ' must be a non-empty string');
  return v.trim().slice(0, max || 160);
}
function fecha(W, v, campo) {
  if (v === null) return null;
  if (typeof v !== 'string') throw uso(campo + ' must be a date as YYYY-MM-DD (or null to remove it)');
  const s = plegar(v);
  const hoy = W.U.today();
  if (s === 'today' || s === 'hoy') return hoy;
  if (s === 'tomorrow' || s === 'manana') return W.U.addDays(hoy, 1);
  if (s === 'yesterday' || s === 'ayer') return W.U.addDays(hoy, -1);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || W.U.ymd(W.U.parse(s)) !== s)
    throw uso(campo + ' "' + v + '" is not a valid date (YYYY-MM-DD)');
  return s;
}
function hora(v, campo) {
  if (v === null) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v).trim());
  if (!m || +m[1] > 23 || +m[2] > 59)
    throw uso((campo || 'time') + ' must be HH:MM on a 24-hour clock (or null to remove it)');
  return pad(m[1]) + ':' + m[2];
}
function prioridad(v) {
  const p = ENTRADA_PRIORIDAD[plegar(v)];
  if (!p) throw uso('priority must be one of: urgent, important, starred, normal');
  return p;
}
function repeticion(v) {
  const r = v === null ? 'none' : plegar(v);
  if (REPETICIONES.indexOf(r) < 0) throw uso('repeat must be one of: ' + REPETICIONES.join(', '));
  return r;
}
function dias(v) {
  if (v === null) return null;
  if (!Array.isArray(v)) throw uso('days must be a list such as ["mon", "wed", "fri"]');
  /** @type {number[]} */
  const out = [];
  v.forEach((x) => {
    const n = typeof x === 'number' ? x : ENTRADA_DIA[plegar(x)];
    if (!(typeof n === 'number' && n >= 0 && n <= 6 && n % 1 === 0))
      throw uso('Unknown day "' + x + '" (use sun, mon, tue, wed, thu, fri, sat)');
    if (out.indexOf(n) < 0) out.push(n);
  });
  return out.length ? out.sort() : null;
}
function numero(v, campo, min, max) {
  if (v === null) return null;
  const n = Number(v);
  if (typeof v === 'boolean' || !isFinite(n) || n < min || n > max)
    throw uso(campo + ' must be a number between ' + min + ' and ' + max);
  return Math.round(n);
}
function lista(v, campo, max) {
  if (!Array.isArray(v) || !v.length) throw uso(campo + ' must be a non-empty list');
  if (v.length > max) throw uso(campo + ': at most ' + max + ' at a time');
  return v;
}
function ids(v) {
  const l = lista(v, 'ids', 100);
  l.forEach((x) => {
    if (typeof x !== 'string' || !x)
      throw uso('ids must be task ids (strings) from get_overview, list_tasks or get_task');
  });
  return l;
}

/** Categoría por nombre o id (sin distinguir mayúsculas ni tildes); null la quita */
function categoria(W, v, crear) {
  const S = W.State;
  if (v === null || v === '') return null;
  if (typeof v !== 'string') throw uso('category must be the name of a category (or null to remove it)');
  const nombre = v.trim().replace(/^#/, '');
  const porId = S.getList(nombre);
  if (porId) return porId.id;
  const buscada = plegar(nombre);
  const encontrada = S.lists.find((l) => plegar(l.name) === buscada);
  if (encontrada) return encontrada.id;
  if (crear) return S.addList(nombre.slice(0, 24)).id;
  const hay = S.lists.map((l) => l.name);
  throw uso(
    'Category "' +
      nombre +
      '" does not exist. ' +
      (hay.length ? 'Existing categories: ' + hay.join(', ') + '.' : 'The user has no categories yet.') +
      ' Use an existing one, create it with create_category, or pass create_missing_categories: true.'
  );
}

/* ---------- Lo que sale ---------- */

function horaLocal(W, ts) {
  if (typeof ts !== 'number' || !isFinite(ts)) return null;
  const d = new Date(ts);
  return W.U.ymd(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/** Una tarea tal como la ve Claude */
function vista(W, t, completa) {
  const S = W.State;
  /** @type {Record<string, any>} */
  const o = { id: t.id, text: t.text };
  if (t.date) o.date = t.date;
  if (t.time) o.time = t.time;
  o.status = t.done ? 'done' : S.isOverdue(t) ? 'overdue' : S.isDoing(t) ? 'in_progress' : 'pending';
  if (t.highlight && t.highlight !== 'none') o.priority = PRIORIDAD[t.highlight];
  const l = t.listId && S.getList(t.listId);
  if (l) o.category = l.name;
  if (t.repeat && t.repeat !== 'none') {
    o.repeat = t.repeat;
    if (t.repeat === 'weekly' && t.days && t.days.length) o.days = t.days.map((d) => DIAS[d]);
  }
  if (t.duration) o.duration_min = t.duration;
  if (t.warn) {
    o.reminder = true;
    if (typeof t.remindBefore === 'number' && t.remindBefore > 0) o.remind_before_min = t.remindBefore;
  }
  if (t.subtasks && t.subtasks.length) o.subtasks = t.subtasks.map((s) => ({ id: s.id, text: s.text, done: !!s.done }));
  if (t.notes) {
    if (completa || t.notes.length <= MAX_NOTAS_LISTA) o.notes = t.notes;
    else {
      o.notes = t.notes.slice(0, MAX_NOTAS_LISTA) + '…';
      o.notes_truncated = true;
    }
  }
  if (t.done && t.doneOn) o.done_on = t.doneOn;
  if (t.focusMin) o.focus_min = Math.round(t.focusMin);
  if (completa) {
    if (l) o.category_id = l.id;
    o.created_at = horaLocal(W, t.createdAt);
    o.updated_at = horaLocal(W, t.updatedAt);
    if (t.startedAt) o.started_at = horaLocal(W, t.startedAt);
    if (t.done && t.doneAt) o.done_at = horaLocal(W, t.doneAt);
  }
  return o;
}

function ordenarPorPlazo(W, tareas) {
  return tareas.slice().sort((a, b) => W.State.compareDeadline(a, b));
}
function recortar(tareas, limite) {
  return { tasks: tareas.slice(0, limite), total: tareas.length, truncated: tareas.length > limite || undefined };
}

/* ---------- Herramientas ---------- */

function resumen(W, info, cuenta) {
  const S = W.State,
    U = W.U;
  const hoy = U.today();
  const ahora = new W.Reloj();
  const pendientes = S.tasks.filter((t) => !t.done);
  const vencidas = ordenarPorPlazo(
    W,
    pendientes.filter((t) => S.isOverdue(t))
  );
  // Todo lo de hoy (también lo hecho y lo que ya pasó de hora, que además sale en overdue)
  const deHoy = ordenarPorPlazo(
    W,
    S.tasks.filter((t) => t.date === hoy)
  );
  const fin = U.addDays(hoy, 7);
  const proximas = ordenarPorPlazo(
    W,
    pendientes.filter((t) => t.date && t.date > hoy && t.date <= fin)
  );
  const porCategoria = {};
  pendientes.forEach((t) => {
    if (t.listId) porCategoria[t.listId] = (porCategoria[t.listId] || 0) + 1;
  });
  const hechasHoy = S.doneByDay()[hoy] || 0;
  /** @type {Record<string, any>} */
  const out = {
    account: { email: info.claims.email || null, name: info.claims.name || null },
    now: U.ymd(ahora) + 'T' + pad(ahora.getHours()) + ':' + pad(ahora.getMinutes()),
    today: hoy,
    weekday: NOMBRE_DIA[ahora.getDay()],
    timezone: nucleo.zona(cuenta.tz),
    app_language: cuenta.lang === 'en' ? 'en' : 'es',
    week_starts_on: S.settings.weekStart === 0 ? 'sunday' : 'monday',
    counts: {
      pending: pendientes.length,
      overdue: vencidas.length,
      due_today: deHoy.filter((t) => !t.done).length,
      done_today: hechasHoy,
      no_date: pendientes.filter((t) => !t.date).length,
      streak_days: S.streak()
    },
    overdue: recortar(vencidas, 25).tasks.map((t) => vista(W, t)),
    today_tasks: deHoy.slice(0, 40).map((t) => vista(W, t)),
    next_7_days: proximas.slice(0, 40).map((t) => vista(W, t)),
    categories: S.lists.map((l) => ({ id: l.id, name: l.name, pending: porCategoria[l.id] || 0 }))
  };
  if (vencidas.length > 25 || deHoy.length > 40 || proximas.length > 40)
    out.note = 'Some lists were shortened: use list_tasks to see every task.';
  if (info.vacia)
    out.notice =
      'This WHIDER account has no data in the cloud yet. If the user has tasks in the app, they probably signed in to WHIDER with a different account than the one connected to Claude (connected: ' +
      (info.claims.email || 'unknown') +
      '). They can reconnect WHIDER in Claude with the right account.';
  return out;
}

function listar(W, a) {
  const S = W.State,
    U = W.U;
  const hoy = U.today();
  const vista_ = a.view === undefined ? 'pending' : String(a.view);
  const VISTAS = ['pending', 'today', 'overdue', 'upcoming', 'no_date', 'done', 'all'];
  if (VISTAS.indexOf(vista_) < 0) throw uso('view must be one of: ' + VISTAS.join(', '));
  const desde = a.from === undefined || a.from === null ? null : fecha(W, a.from, 'from');
  const hasta = a.to === undefined || a.to === null ? null : fecha(W, a.to, 'to');
  const limite = a.limit === undefined ? 50 : numero(a.limit, 'limit', 1, 200);
  let t = S.tasks.slice();
  if (vista_ === 'pending') t = t.filter((x) => !x.done);
  else if (vista_ === 'today') t = t.filter((x) => x.date === hoy);
  else if (vista_ === 'overdue') t = t.filter((x) => S.isOverdue(x));
  else if (vista_ === 'upcoming') t = t.filter((x) => !x.done && x.date && x.date > hoy);
  else if (vista_ === 'no_date') t = t.filter((x) => !x.done && !x.date);
  else if (vista_ === 'done') t = t.filter((x) => x.done);
  const campoFecha = vista_ === 'done' ? 'doneOn' : 'date';
  if (desde) t = t.filter((x) => x[campoFecha] && x[campoFecha] >= desde);
  if (hasta) t = t.filter((x) => x[campoFecha] && x[campoFecha] <= hasta);
  if (a.category !== undefined && a.category !== null) {
    const id = categoria(W, a.category, false);
    t = t.filter((x) => x.listId === id);
  }
  if (a.priority !== undefined && a.priority !== null) {
    const p = prioridad(a.priority);
    t = t.filter((x) => x.highlight === p);
  }
  if (a.query !== undefined && a.query !== null && String(a.query).trim()) {
    const q = plegar(a.query);
    t = t.filter(
      (x) =>
        plegar(x.text + ' ' + (x.notes || '') + ' ' + (x.subtasks || []).map((s) => s.text).join(' ')).indexOf(q) >= 0
    );
  }
  if (vista_ === 'done') t.sort((x, y) => (y.doneAt || 0) - (x.doneAt || 0));
  else t = ordenarPorPlazo(W, t);
  const r = recortar(t, limite);
  /** @type {Record<string, any>} */
  const out = {
    view: vista_,
    today: hoy,
    count: r.tasks.length,
    total: r.total,
    tasks: r.tasks.map((x) => vista(W, x))
  };
  if (r.truncated) out.truncated = true;
  // Próximas fechas de lo que se repite (aún no existen como tareas: se crean al completar la anterior)
  if (vista_ === 'upcoming' || (desde && hasta && vista_ !== 'done' && vista_ !== 'overdue' && vista_ !== 'no_date')) {
    const ini = desde || U.addDays(hoy, 1);
    const fin = hasta || U.addDays(hoy, 14);
    const repeticiones = [];
    S.tasks.forEach((x) => {
      if (x.done || !x.date || x.repeat === 'none') return;
      S.occurrences(x, ini, fin, 31).forEach((d) =>
        repeticiones.push({ task_id: x.id, text: x.text, date: d, time: x.time || undefined, repeat: x.repeat })
      );
    });
    repeticiones.sort((x, y) =>
      x.date < y.date ? -1 : x.date > y.date ? 1 : (x.time || '') < (y.time || '') ? -1 : 1
    );
    if (repeticiones.length) {
      out.recurring_occurrences = repeticiones.slice(0, 100);
      out.recurring_note =
        'Future dates of repeating tasks between ' +
        ini +
        ' and ' +
        fin +
        '. They are not separate tasks yet: the next one is created when the current one is completed.';
    }
  }
  return out;
}

function tarea(W, a) {
  const t = W.State.find(texto(a.id, 'id', 200));
  if (!t) throw uso('No task with id ' + a.id + '. It may have been deleted: use list_tasks to find it.');
  return { task: vista(W, t, true) };
}

/** Las subtareas tal como las acepta la app: [{ id?, text, done }] */
function subtareas(v, previas) {
  if (v === null) return [];
  if (!Array.isArray(v)) throw uso('subtasks must be a list');
  if (v.length > 50) throw uso('subtasks: at most 50');
  const porId = {};
  (previas || []).forEach((s) => (porId[s.id] = s));
  return v.map((s) => {
    if (typeof s === 'string') return { text: texto(s, 'subtask', 120), done: false };
    if (!s || typeof s !== 'object') throw uso('Each subtask must be a text or { text, done }');
    const base = s.id && porId[s.id] ? porId[s.id] : null;
    const out = {
      text: s.text === undefined && base ? base.text : texto(s.text, 'subtask text', 120),
      done: s.done === undefined ? !!(base && base.done) : !!s.done
    };
    if (base) out.id = base.id;
    return out;
  });
}

/** Si se repite y no tiene fecha, empieza el primer día que le toca desde hoy (como en la app) */
function conFechaSiSeRepite(W, campos) {
  if (campos.repeat && campos.repeat !== 'none' && !campos.date)
    campos.date = W.Schema.firstDue({ repeat: campos.repeat, days: campos.days || null, date: null }, W.U.today());
  if (campos.days && campos.days.length === 7 && campos.repeat === 'weekly') {
    campos.repeat = 'daily';
    campos.days = null;
  }
}

function crear(W, a) {
  const S = W.State;
  const entrada = lista(a.tasks, 'tasks', 50);
  const leerTexto = a.parse_natural_language === true;
  const creadas = entrada.map((it) => {
    if (!it || typeof it !== 'object') throw uso('Each item of tasks must be an object with at least "text"');
    /** @type {Record<string, any>} */
    const campos = { text: texto(it.text, 'text', 500) };
    if (leerTexto || it.parse_natural_language === true) {
      // La misma lectura que el campo «Añadir tarea» de la app: «Llamar al dentista mañana a las 10 #trabajo !!»
      const p = W.Parse.task(campos.text, { lists: S.lists });
      if (p.text && p.text.trim()) campos.text = p.text.trim();
      ['date', 'time', 'listId', 'highlight', 'repeat'].forEach((k) => {
        if (p[k] !== undefined && p[k] !== null) campos[k] = p[k];
      });
      if (p.days) campos.days = p.days;
    }
    campos.text = campos.text.slice(0, 160);
    if (it.notes !== undefined) campos.notes = it.notes === null ? '' : String(it.notes).slice(0, 2000);
    if (it.date !== undefined) campos.date = fecha(W, it.date, 'date');
    if (it.time !== undefined) campos.time = hora(it.time);
    if (it.category !== undefined) campos.listId = categoria(W, it.category, a.create_missing_categories === true);
    if (it.priority !== undefined) campos.highlight = prioridad(it.priority);
    if (it.repeat !== undefined) campos.repeat = repeticion(it.repeat);
    if (it.days !== undefined) {
      campos.days = dias(it.days);
      if (campos.days && it.repeat === undefined) campos.repeat = 'weekly';
    }
    if (it.duration_min !== undefined) campos.duration = numero(it.duration_min, 'duration_min', 5, 720);
    if (it.reminder !== undefined) campos.warn = !!it.reminder;
    if (it.remind_before_min !== undefined)
      campos.remindBefore = numero(it.remind_before_min, 'remind_before_min', 0, 10080);
    if (it.subtasks !== undefined) campos.subtasks = subtareas(it.subtasks);
    if (campos.listId === undefined) campos.listId = S.defaultListId();
    if (campos.time && !campos.date) campos.date = W.U.today();
    conFechaSiSeRepite(W, campos);
    const t = S.addTask(campos);
    if (!t) throw uso('Could not create the task "' + campos.text + '"');
    return vista(W, t);
  });
  return { created: creadas.length, tasks: creadas };
}

function actualizar(W, a) {
  const S = W.State;
  const entrada = lista(a.updates, 'updates', 100);
  const hechas = [],
    noEstan = [];
  entrada.forEach((u) => {
    if (!u || typeof u !== 'object' || typeof u.id !== 'string') throw uso('Each item of updates needs the task "id"');
    const t = S.find(u.id);
    if (!t) {
      noEstan.push(u.id);
      return;
    }
    /** @type {Record<string, any>} */
    const campos = {};
    if (u.text !== undefined) campos.text = texto(u.text, 'text', 160);
    if (u.notes !== undefined) campos.notes = u.notes === null ? '' : String(u.notes).slice(0, 2000);
    if (u.date !== undefined) {
      campos.date = fecha(W, u.date, 'date');
      // Sin fecha, la hora no significa nada
      if (campos.date === null && u.time === undefined) campos.time = null;
    }
    if (u.time !== undefined) campos.time = hora(u.time);
    if (campos.time && !(campos.date || t.date)) campos.date = W.U.today();
    if (u.category !== undefined) campos.listId = categoria(W, u.category, a.create_missing_categories === true);
    if (u.priority !== undefined) campos.highlight = prioridad(u.priority);
    if (u.repeat !== undefined) campos.repeat = repeticion(u.repeat);
    if (u.days !== undefined) {
      campos.days = dias(u.days);
      if (campos.days && u.repeat === undefined) campos.repeat = 'weekly';
    }
    if (campos.repeat !== undefined && campos.repeat !== 'none') {
      const c = Object.assign({ date: t.date, days: t.days || null }, campos);
      conFechaSiSeRepite(W, c);
      if (!t.date && c.date) campos.date = c.date;
      if (c.repeat !== campos.repeat) {
        campos.repeat = c.repeat;
        campos.days = c.days;
      }
    }
    if (u.duration_min !== undefined) campos.duration = numero(u.duration_min, 'duration_min', 5, 720);
    if (u.reminder !== undefined) campos.warn = !!u.reminder;
    if (u.remind_before_min !== undefined)
      campos.remindBefore = numero(u.remind_before_min, 'remind_before_min', 0, 10080);
    // Subtareas: sustituir la lista entera o añadir, marcar, desmarcar y quitar sueltas (por id o por texto)
    let subs = t.subtasks.map((s) => ({ id: s.id, text: s.text, done: !!s.done }));
    let tocaSubs = false;
    if (u.subtasks !== undefined) {
      subs = subtareas(u.subtasks, t.subtasks);
      tocaSubs = true;
    }
    const busca = (ref) => subs.find((s) => s.id === ref || plegar(s.text) === plegar(ref));
    const marcar = (lista_, valor) => {
      if (lista_ === undefined) return;
      if (!Array.isArray(lista_)) throw uso('Subtask changes must be lists of subtask ids or texts');
      lista_.forEach((ref) => {
        const s = busca(ref);
        if (!s) throw uso('Task ' + t.id + ' has no subtask "' + ref + '"');
        s.done = valor;
      });
      tocaSubs = true;
    };
    if (u.add_subtasks !== undefined) {
      if (!Array.isArray(u.add_subtasks)) throw uso('add_subtasks must be a list of texts');
      subs = subs.concat(u.add_subtasks.map((x) => ({ text: texto(x, 'subtask', 120), done: false })));
      tocaSubs = true;
    }
    marcar(u.complete_subtasks, true);
    marcar(u.uncomplete_subtasks, false);
    if (u.remove_subtasks !== undefined) {
      if (!Array.isArray(u.remove_subtasks)) throw uso('remove_subtasks must be a list of subtask ids or texts');
      u.remove_subtasks.forEach((ref) => {
        const s = busca(ref);
        if (!s) throw uso('Task ' + t.id + ' has no subtask "' + ref + '"');
        subs = subs.filter((x) => x !== s);
      });
      tocaSubs = true;
    }
    if (tocaSubs) {
      if (subs.length > 50) throw uso('A task can have at most 50 subtasks');
      campos.subtasks = subs;
    }
    if (Object.keys(campos).length && !S.updateTask(t.id, campos)) throw uso('Could not update task ' + t.id);
    if (u.in_progress !== undefined) S.setStarted(t.id, !!u.in_progress);
    /** @type {Record<string, any>} */
    let extra = {};
    if (u.done !== undefined) extra = completarUna(W, t.id, !!u.done);
    hechas.push(Object.assign(vista(W, S.find(t.id)), extra));
  });
  /** @type {Record<string, any>} */
  const out = { updated: hechas.length, tasks: hechas };
  if (noEstan.length) out.not_found = noEstan;
  return out;
}

function completarUna(W, id, hecha) {
  const S = W.State;
  const t = S.find(id);
  const antes = t.done;
  S.setDone(id, hecha);
  /** @type {Record<string, any>} */
  const extra = {};
  if (antes === hecha) extra.unchanged = true;
  else if (hecha && t.spawnedId) {
    const n = S.find(t.spawnedId);
    if (n) extra.next_occurrence = { id: n.id, date: n.date, time: n.time || undefined };
  }
  return extra;
}

function completar(W, a) {
  const S = W.State;
  const hecha = a.done !== false;
  const res = [],
    noEstan = [];
  ids(a.ids).forEach((id) => {
    if (!S.find(id)) {
      noEstan.push(id);
      return;
    }
    const extra = completarUna(W, id, hecha);
    res.push(Object.assign(vista(W, S.find(id)), extra));
  });
  /** @type {Record<string, any>} */
  const out = { tasks: res };
  if (noEstan.length) out.not_found = noEstan;
  return out;
}

function borrar(W, a) {
  const S = W.State;
  const hechas = [],
    noEstan = [];
  ids(a.ids).forEach((id) => {
    const r = S.removeTask(id);
    if (r) hechas.push({ id, text: r.task.text });
    else noEstan.push(id);
  });
  /** @type {Record<string, any>} */
  const out = { deleted: hechas.length, tasks: hechas };
  if (noEstan.length) out.not_found = noEstan;
  return out;
}

function crearCategoria(W, a) {
  const S = W.State;
  const nombre = texto(a.name, 'name', 60).replace(/^#/, '');
  const existe = S.lists.find((l) => plegar(l.name) === plegar(nombre));
  if (existe)
    return {
      created: false,
      category: { id: existe.id, name: existe.name },
      note: 'A category with that name already exists.'
    };
  let tono;
  if (a.color !== undefined && a.color !== null) {
    tono = TONOS[plegar(a.color)];
    if (!tono) throw uso('color must be one of: ' + Object.keys(TONOS).join(', '));
  }
  const l = S.addList(nombre.slice(0, 24), 'iris', 'list', tono);
  /** @type {Record<string, any>} */
  const out = { created: true, category: { id: l.id, name: l.name } };
  if (nombre.length > 24) out.note = 'Category names are limited to 24 characters.';
  return out;
}

function estadisticas(W, a) {
  const S = W.State,
    U = W.U;
  const dias_ = a.days === undefined ? 30 : numero(a.days, 'days', 1, 365);
  const hoy = U.today();
  const porDia = S.doneByDay();
  const enfoque = S.snapshot().focus || {};
  const serie = [];
  let total = 0,
    mejor = null,
    minutosEnfoque = 0;
  for (let i = dias_ - 1; i >= 0; i--) {
    const d = U.addDays(hoy, -i);
    const n = porDia[d] || 0;
    const f = enfoque[d] ? Math.round(enfoque[d].min || 0) : 0;
    total += n;
    minutosEnfoque += f;
    if (n && (!mejor || n > mejor.done)) mejor = { date: d, done: n };
    /** @type {Record<string, any>} */
    const fila = { date: d, done: n };
    if (f) fila.focus_min = f;
    serie.push(fila);
  }
  const desde = U.addDays(hoy, -(dias_ - 1));
  const porCategoria = {};
  S.tasks.forEach((t) => {
    if (!t.done || !t.doneOn || t.doneOn < desde) return;
    const l = t.listId && S.getList(t.listId);
    const k = l ? l.name : '(no category)';
    porCategoria[k] = (porCategoria[k] || 0) + 1;
  });
  const st = S.stats();
  return {
    from: desde,
    to: hoy,
    days: dias_,
    completed_total: total,
    completed_per_day_avg: Math.round((total / dias_) * 10) / 10,
    best_day: mejor,
    streak_days: st.streak,
    focus_min_total: minutosEnfoque,
    pending_now: st.pending,
    overdue_now: st.overdue,
    today: { due: st.todayTotal, done: st.todayDone },
    completed_by_category: porCategoria,
    category_note: 'completed_by_category only counts completed tasks that still exist (older ones may be archived).',
    per_day: serie
  };
}

/* ---------- Definiciones para MCP ---------- */

const FECHA = {
  type: ['string', 'null'],
  description: 'YYYY-MM-DD in the user\'s timezone ("today" and "tomorrow" also work). null removes it.'
};
const HORA = { type: ['string', 'null'], description: 'HH:MM, 24-hour clock. null removes it.' };
const PRIORIDADES = {
  type: 'string',
  enum: ['urgent', 'important', 'starred', 'normal'],
  description: 'urgent (red) > important > starred > normal'
};
const REPETIR = {
  type: 'string',
  enum: REPETICIONES,
  description:
    'none, daily, weekdays (Mon-Fri), weekly (same weekday as the date, or the given days) or monthly (same day of the month)'
};
const DIAS_SEMANA = {
  type: 'array',
  items: { type: 'string', enum: DIAS },
  description:
    'Only for weekly repeats on specific weekdays, e.g. ["mon","wed","fri"]. Setting days implies repeat: weekly.'
};
const CAMPOS_TAREA = {
  text: { type: 'string', description: 'Task title (max 160 characters)' },
  notes: { type: ['string', 'null'], description: 'Longer notes (max 2000 characters). null removes them.' },
  date: FECHA,
  time: HORA,
  category: { type: ['string', 'null'], description: 'Category name (as in get_overview). null removes it.' },
  priority: PRIORIDADES,
  repeat: REPETIR,
  days: DIAS_SEMANA,
  duration_min: {
    type: ['integer', 'null'],
    minimum: 5,
    maximum: 720,
    description: 'Estimated duration in minutes. null removes it.'
  },
  reminder: { type: 'boolean', description: 'Notify the user on their devices at the task time (needs date and time)' },
  remind_before_min: {
    type: 'integer',
    minimum: 0,
    maximum: 10080,
    description: 'With reminder: notify this many minutes before'
  }
};
const IDS = {
  type: 'array',
  items: { type: 'string' },
  minItems: 1,
  maxItems: 100,
  description: 'Task ids (from get_overview, list_tasks or get_task)'
};

const LEER = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const HERRAMIENTAS = [
  {
    name: 'get_overview',
    title: 'Resumen de tu día en WHIDER',
    description:
      "Start here. Returns the current date and time in the user's timezone, task counts, overdue tasks, today's tasks, the next 7 days and the user's categories. Call it before planning, before using relative dates (tomorrow, next Monday…) and to learn the category names.",
    inputSchema: { type: 'object', properties: {} },
    annotations: LEER,
    modo: 'leer',
    fn: (W, a, info, cuenta) => resumen(W, info, cuenta)
  },
  {
    name: 'list_tasks',
    title: 'Ver tareas',
    description:
      "Lists the user's tasks with filters. view: pending (default, every unfinished task), today (dated today, done or not), overdue, upcoming (dated after today; also returns the future dates of repeating tasks), no_date, done (most recent first) or all. from/to filter by date (by completion date for done). Results are sorted by deadline, then priority.",
    inputSchema: {
      type: 'object',
      properties: {
        view: { type: 'string', enum: ['pending', 'today', 'overdue', 'upcoming', 'no_date', 'done', 'all'] },
        from: { type: 'string', description: 'YYYY-MM-DD (inclusive)' },
        to: { type: 'string', description: 'YYYY-MM-DD (inclusive)' },
        category: { type: 'string', description: 'Only this category (name)' },
        priority: PRIORIDADES,
        query: {
          type: 'string',
          description: 'Text to search in titles, notes and subtasks (ignores case and accents)'
        },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Default 50' }
      }
    },
    annotations: LEER,
    modo: 'leer',
    fn: (W, a) => listar(W, a)
  },
  {
    name: 'get_task',
    title: 'Ver una tarea',
    description:
      'Returns one task with everything: full notes, subtasks with their ids, category id and creation, edit and completion times.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    annotations: LEER,
    modo: 'leer',
    fn: (W, a) => tarea(W, a)
  },
  {
    name: 'create_tasks',
    title: 'Crear tareas',
    description:
      "Creates one or more tasks (up to 50) in a single change that syncs to all the user's devices. Give explicit fields (date, time, category, priority…) computed with get_overview's date. With parse_natural_language the title is read like WHIDER's own quick-add box, in the app language (e.g. \"Llamar al dentista mañana a las 10 #trabajo !!\"); explicit fields still win. A repeating task without a date starts on its first due day from today.",
    inputSchema: {
      type: 'object',
      properties: {
        tasks: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: {
            type: 'object',
            properties: Object.assign({}, CAMPOS_TAREA, {
              subtasks: { type: 'array', items: { type: 'string' }, description: 'Checklist items' }
            }),
            required: ['text']
          }
        },
        parse_natural_language: {
          type: 'boolean',
          description: 'Read dates, times, #category, !priority and repeats from each text'
        },
        create_missing_categories: {
          type: 'boolean',
          description: 'Create categories that do not exist yet (default: error)'
        }
      },
      required: ['tasks']
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    modo: 'escribir',
    fn: (W, a) => crear(W, a)
  },
  {
    name: 'update_tasks',
    title: 'Editar tareas',
    description:
      'Changes one or more tasks (up to 100) in a single change. Only the fields you send change; null removes date, time, category, notes or duration. Subtasks: replace them all with subtasks, or use add_subtasks / complete_subtasks / uncomplete_subtasks / remove_subtasks (by subtask id or exact text). in_progress marks a task as started; done completes or reopens it (like complete_tasks).',
    inputSchema: {
      type: 'object',
      properties: {
        updates: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          items: {
            type: 'object',
            properties: Object.assign({ id: { type: 'string' } }, CAMPOS_TAREA, {
              subtasks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { id: { type: 'string' }, text: { type: 'string' }, done: { type: 'boolean' } }
                },
                description: 'Replaces the whole checklist (keep ids to keep existing items)'
              },
              add_subtasks: { type: 'array', items: { type: 'string' } },
              complete_subtasks: { type: 'array', items: { type: 'string' }, description: 'Subtask ids or texts' },
              uncomplete_subtasks: { type: 'array', items: { type: 'string' }, description: 'Subtask ids or texts' },
              remove_subtasks: { type: 'array', items: { type: 'string' }, description: 'Subtask ids or texts' },
              in_progress: { type: 'boolean' },
              done: { type: 'boolean' }
            }),
            required: ['id']
          }
        },
        create_missing_categories: { type: 'boolean' }
      },
      required: ['updates']
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    modo: 'escribir',
    fn: (W, a) => actualizar(W, a)
  },
  {
    name: 'complete_tasks',
    title: 'Completar tareas',
    description:
      'Marks tasks as done (or reopens them with done: false). Completing a repeating task creates its next occurrence, as in the app (returned as next_occurrence); reopening it removes that untouched next occurrence.',
    inputSchema: {
      type: 'object',
      properties: { ids: IDS, done: { type: 'boolean', description: 'Default true; false reopens the tasks' } },
      required: ['ids']
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    modo: 'escribir',
    fn: (W, a) => completar(W, a)
  },
  {
    name: 'delete_tasks',
    title: 'Borrar tareas',
    description:
      'Deletes tasks for good on every device (a repeating task stops repeating). Confirm with the user before deleting, unless they asked for it explicitly.',
    inputSchema: { type: 'object', properties: { ids: IDS }, required: ['ids'] },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    modo: 'escribir',
    fn: (W, a) => borrar(W, a)
  },
  {
    name: 'create_category',
    title: 'Crear una categoría',
    description: 'Creates a task category (max 24 characters). If one with the same name exists, returns it instead.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        color: { type: 'string', enum: Object.keys(TONOS), description: 'Optional color tag' }
      },
      required: ['name']
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    modo: 'escribir',
    fn: (W, a) => crearCategoria(W, a)
  },
  {
    name: 'get_stats',
    title: 'Ver tu progreso',
    description:
      'Productivity stats for the last N days (default 30): tasks completed per day, total and average, best day, current streak, focus minutes and completed tasks by category. Good for weekly reviews.',
    inputSchema: { type: 'object', properties: { days: { type: 'integer', minimum: 1, maximum: 365 } } },
    annotations: LEER,
    modo: 'leer',
    fn: (W, a) => estadisticas(W, a)
  }
];

/** La lista para tools/list (sin lo interno) */
function definiciones() {
  return HERRAMIENTAS.map((h) => ({
    name: h.name,
    title: h.title,
    description: h.description,
    inputSchema: h.inputSchema,
    annotations: Object.assign({ title: h.title }, h.annotations)
  }));
}

/**
 * Ejecuta una herramienta. Devuelve el resultado (JSON) o lanza ErrorUso / los errores de la nube.
 * @param {string} nombre
 * @param {Record<string, any>} args
 * @param {import('./nucleo.js').Cuenta} cuenta
 * @param {import('./nucleo.js').Deps} [deps]
 */
async function ejecutar(nombre, args, cuenta, deps) {
  const h = HERRAMIENTAS.find((x) => x.name === nombre);
  if (!h) return null;
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  if (h.modo === 'leer') return nucleo.leer(cuenta, (W, info) => h.fn(W, a, info, cuenta), deps);
  return nucleo.escribir(cuenta, (W) => h.fn(W, a, null, cuenta), deps);
}

module.exports = { definiciones, ejecutar, ErrorUso, _internos: { vista, plegar, ENTRADA_DIA } };
