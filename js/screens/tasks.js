/**
 * WHIDER · Tareas, organizadas por categorías:
 *  - Vistas automáticas: Hoy · Cada día · Programadas · Prioritarias · Todas · Completadas (el seguimiento: cuántas
 *    hoy, esta semana, la racha y el total, un gráfico por día o por semana y lo completado día a día)
 *  - En «Todas», en cada categoría y en cada filtro se elige cómo se agrupan: por fecha, prioridad, categoría o nada
 *  - Mis categorías (las que crees: al empezar no hay ninguna), cada una con su icono
 *  - Filtros guardados (varias categorías, prioridades, fechas o un texto)
 * Cada una abre su propia página; la búsqueda filtra todas las tareas.
 * En el ordenador, a la izquierda un panel con las vistas, tus categorías y tus filtros (se pueden soltar tareas en
 * ellos), y a su lado la vista elegida («Todas», si no has elegido ninguna).
 */
window.Whider = window.Whider || {};
window.Whider.Screens = window.Whider.Screens || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  var SMART = {
    today: { title: W.t('Hoy'), icon: 'sun' },
    // Las tareas que se repiten (cada día, laborables o algunos días): las mismas que salen en Inicio
    daily: { title: W.t('Cada día'), icon: 'repeat' },
    scheduled: { title: W.t('Programadas'), icon: 'calendar' },
    flagged: { title: W.t('Prioritarias'), icon: 'flag' },
    all: { title: W.t('Todas'), icon: 'tray' },
    done: { title: W.t('Completadas'), icon: 'check' }
  };
  var SORTS = [
    { value: 'smart', label: W.t('Fecha') },
    { value: 'priority', label: W.t('Prioridad') },
    { value: 'created', label: W.t('Más recientes') },
    { value: 'alpha', label: W.t('Título') }
  ];
  var showDone = {}, homeScroll = 0, rootEl = null;
  /** Las vistas automáticas. Con lo nuevo, las de cada día son las rutinas, que tienen su pantalla */
  function smartIds() { return Object.keys(SMART).filter(function (id) { return id !== 'daily' || !W.Next.on(); }); }
  /** La vista de Tareas en el ordenador cuando no has elegido otra */
  var DEFAULT_VIEW = { type: 'smart', id: 'all' };

  /* ---------- Consejos que se muestran una sola vez ---------- */
  W.Tips = {
    show: function (k) { var t = S().meta.tips || {}; return !t[k]; },
    mark: function (k) { var t = Object.assign({}, S().meta.tips || {}); if (t[k]) return; t[k] = true; S().setMeta('tips', t); }
  };

  /* ---------- Categorías: crear, editar y eliminar ---------- */
  var CAT_ICONS = ['list', 'user', 'briefcase', 'heart', 'home', 'book', 'cart', 'wallet', 'dumbbell', 'send', 'music', 'code', 'paw', 'gift', 'leaf', 'star', 'target', 'coffee', 'camera', 'flag'];
  function listIcon(l) { return l && l.icon ? l.icon : 'list'; }
  /** Color opcional de la categoría: { name, hex } o null */
  function listTint(l) { return l && l.tint ? S().LIST_TINTS[l.tint] || null : null; }
  /** Punto de color de la categoría de una tarea (o nada si no tiene color) */
  function listDot(listId) {
    var tint = listTint(listId ? S().getList(listId) : null);
    return tint ? U.el('i.tint-dot', { style: { '--tint': tint.hex }, attrs: { 'aria-hidden': 'true' } }) : null;
  }
  /** Colorea el icono de un elemento que representa la categoría */
  function paint(node, l) {
    var tint = listTint(l);
    if (!tint || !node) return node;
    node.classList.add('tinted');
    node.style.setProperty('--tint', tint.hex);
    return node;
  }
  function editList(list, after, afterRemove) {
    var st = S(), icon = list ? listIcon(list) : 'list', tint = list && list.tint ? list.tint : null;
    var name = U.el('input.list-name', { attrs: { type: 'text', maxlength: 24, placeholder: W.t('Nombre de la categoría'), enterkeyhint: 'done', 'aria-label': W.t('Nombre de la categoría') } });
    name.value = list ? list.name : '';
    var picker = U.el('div.icon-pick.cat-pick', CAT_ICONS.map(function (ic) {
      var b = U.el('button' + (ic === icon ? '.active' : ''), { attrs: { type: 'button', 'aria-label': W.t('Icono {ic}', { ic: ic }) } }, [U.icon(ic)]);
      b.addEventListener('click', function () { icon = ic; U.$$('button', picker).forEach(function (x) { x.classList.toggle('active', x === b); }); W.Audio.select(); });
      return b;
    }));
    // Color opcional: «Ninguno» deja la categoría en blanco y negro, como el resto de la app
    var tints = [{ id: null, name: W.t('Ninguno'), hex: null }].concat(Object.keys(st.LIST_TINTS).map(function (k) { return { id: k, name: st.LIST_TINTS[k].name, hex: st.LIST_TINTS[k].hex }; }));
    var tintPick = U.el('div.tint-pick', { attrs: { role: 'radiogroup', 'aria-label': W.t('Color de la categoría') } }, tints.map(function (c) {
      var b = U.el('button.tint-opt' + (c.id === tint ? '.active' : '') + (c.id ? '' : '.none'), {
        attrs: { type: 'button', role: 'radio', 'aria-checked': c.id === tint ? 'true' : 'false', 'aria-label': c.name, title: c.name },
        style: c.hex ? { '--tint': c.hex } : null
      }, [U.el('i'), U.el('span', { text: c.name })]);
      b.addEventListener('click', function () {
        tint = c.id;
        U.$$('button', tintPick).forEach(function (x) { var on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-checked', on ? 'true' : 'false'); });
        W.Audio.select();
      });
      return b;
    }));
    var ok = function () {
      var v = name.value.trim();
      if (!v) { name.focus(); name.classList.add('shake'); setTimeout(function () { name.classList.remove('shake'); }, 450); return; }
      var res = list ? (st.updateList(list.id, { name: v, icon: icon, tint: tint }), list) : st.addList(v, null, icon, tint);
      s.close();
      if (after) after(res);
    };
    name.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
    var s = W.Sheet.open({
      title: list ? W.t('Editar categoría') : W.t('Nueva categoría'),
      lead: { text: W.t('Cancelar'), onTap: function () { s.close(); } },
      trail: { text: W.t('OK'), bold: true, onTap: ok },
      body: [
        name,
        W.UI.section({ header: W.t('Icono'), items: U.el('div.group', [U.el('div.cell.col', [picker])]) }),
        W.UI.section({ header: W.t('Color'), items: U.el('div.group', [U.el('div.cell.col', [tintPick])]), footer: W.t('Opcional. Se ve como un punto junto al nombre de la categoría.') }),
        list ? U.el('div.group', [W.UI.cell({ title: W.t('Eliminar la categoría'), center: true, danger: true, onTap: function () {
          removeList(list, function () { s.close(); if (afterRemove) afterRemove(); });
        } })]) : null
      ]
    });
    if (!list) U.focusLater(name, W.Layout.desktop ? 30 : 420);
  }
  function removeList(list, after) {
    var st = S();
    W.Sheet.confirm({ title: W.t('¿Eliminar «{name}»?', { name: list.name }), text: W.t('Sus tareas no se borran: quedarán sin categoría.'), ok: W.t('Eliminar'), danger: true })
      .then(function (ok) { if (ok) { st.removeList(list.id); if (after) after(); } });
  }
  W.Lists = { edit: editList, remove: removeList, icon: listIcon, tint: listTint, dot: listDot, paint: paint, ICONS: CAT_ICONS };

  /* ---------- Filtrado, orden y agrupación ---------- */
  function matches(t, q) {
    var fold = W.Parse.fold;
    q = fold(q);
    return fold(t.text).indexOf(q) >= 0 || fold(t.notes || '').indexOf(q) >= 0 || t.subtasks.some(function (s) { return fold(s.text).indexOf(q) >= 0; });
  }
  function sorter(st) {
    switch (st.settings.sort) {
      case 'priority': return st.comparePriority;
      case 'created': return function (a, b) { return b.createdAt - a.createdAt; };
      case 'alpha': return function (a, b) { return a.text.localeCompare(b.text, 'es', { sensitivity: 'base' }); };
      default: return st.compareDeadline;
    }
  }
  function smartCount(st, id) {
    var td = U.today();
    // Completadas: las de hoy
    if (id === 'done') return st.doneByDay()[td] || 0;
    return st.tasks.filter(function (t) {
      if (t.done) return false;
      if (id === 'today') return t.date === td || st.isOverdue(t);
      if (id === 'daily') return W.Schema.isRoutine(t);
      if (id === 'scheduled') return !!t.date;
      if (id === 'flagged') return t.highlight !== 'none';
      return true;
    }).length;
  }
  function viewTitle(st, v) {
    if (v.type === 'list') return (st.getList(v.id) || {}).name || W.t('Categoría');
    if (v.type === 'filter') return (st.getFilter(v.id) || {}).name || W.t('Filtro');
    return SMART[v.id].title;
  }

  var GROUPS = [{ value: 'date', label: W.t('Fecha') }, { value: 'priority', label: W.t('Prioridad') }, { value: 'list', label: W.t('Categoría') }, { value: 'none', label: W.t('Sin agrupar') }];
  /** ¿Se puede elegir cómo se agrupa esta página? (las automáticas ya tienen su forma: hoy, cada día, por fechas…) */
  function canGroup(v) { return v.type === 'list' || v.type === 'filter' || v.id === 'all'; }
  /** Cómo se agrupa esta página (en una categoría, «Categoría» no tiene sentido: por fecha) */
  function groupBy(st, v) {
    var g = st.settings.taskGroup;
    if (!canGroup(v) || (g === 'list' && v.type === 'list')) return 'date';
    return g === 'priority' || g === 'list' || g === 'none' ? g : 'date';
  }
  /** Grupos de una página: [{ title, red, items, ctx }] + completadas */
  function buildGroups(st, v) {
    var td = U.today(), tm = U.addDays(td, 1), wk = U.addDays(td, 7), cmp = sorter(st);
    var inView = function (t) { return v.type === 'list' ? t.listId === v.id : v.id === 'flagged' ? t.highlight !== 'none' : v.id === 'daily' ? W.Schema.isRoutine(t) : true; };
    var flt = v.type === 'filter' ? st.getFilter(v.id) : null;
    var pool = flt ? st.filterTasks(flt) : st.tasks.filter(inView);
    var pend = pool.filter(function (t) { return !t.done; });
    var over = pend.filter(function (t) { return st.isOverdue(t); }).sort(cmp);
    var rest = pend.filter(function (t) { return !st.isOverdue(t); });
    var G = function (title, items, extra) { return Object.assign({ title: title, items: items.sort(cmp) }, extra || {}); };
    var groups = [];
    if (v.id === 'flagged') {
      groups = [G(W.t('Urgentes'), pend.filter(function (t) { return t.highlight === 'danger'; })),
        G(W.t('Importantes'), pend.filter(function (t) { return t.highlight === 'purple'; })),
        G(W.t('Destacadas'), pend.filter(function (t) { return t.highlight === 'star'; }))];
    } else if (v.id === 'daily') {
      // Una fila por tarea de cada día (la próxima vez que toca); las hechas hoy, abajo
      groups = [G(W.t('Hoy'), pend.filter(function (t) { return !t.date || t.date <= td; }), { ctx: 'today' }),
        G(W.t('Mañana'), pend.filter(function (t) { return t.date === tm; }), { ctx: 'day' }),
        G(W.t('Más adelante'), pend.filter(function (t) { return t.date > tm; }))];
    } else if (v.id === 'today') {
      groups = [G(W.t('Vencidas'), over, { red: true, ctx: 'alerts' }), G(W.t('Hoy'), rest.filter(function (t) { return t.date === td; }), { ctx: 'today' })];
    } else if (v.id === 'scheduled') {
      groups.push(G(W.t('Vencidas'), over, { red: true, ctx: 'alerts' }));
      var byDate = {};
      rest.filter(function (t) { return t.date; }).forEach(function (t) { (byDate[t.date] = byDate[t.date] || []).push(t); });
      Object.keys(byDate).sort().forEach(function (ds) {
        var diff = U.diffDays(td, ds);
        groups.push(G(diff <= 1 ? U.fmtDay(ds) : U.fmtLong(ds), byDate[ds], { ctx: 'day' }));
      });
    } else if (groupBy(st, v) === 'priority') {
      groups = [['danger', W.t('Urgentes')], ['purple', W.t('Importantes')], ['star', W.t('Destacadas')], ['none', W.t('Sin prioridad')]].map(function (p) {
        return G(p[1], pend.filter(function (t) { return t.highlight === p[0]; }));
      });
    } else if (groupBy(st, v) === 'list') {
      groups = st.lists.map(function (l) { return G(l.name, pend.filter(function (t) { return t.listId === l.id; }), { ctx: 'list' }); })
        .concat([G(W.t('Sin categoría'), pend.filter(function (t) { return !t.listId; }), { ctx: 'list' })]);
    } else if (groupBy(st, v) === 'none') {
      groups = [G(W.t('Pendientes'), pend.slice())];
    } else {
      groups = [
        G(W.t('Vencidas'), over, { red: true, ctx: 'alerts' }),
        G(W.t('Hoy'), rest.filter(function (t) { return t.date === td; }), { ctx: 'today' }),
        G(W.t('Mañana'), rest.filter(function (t) { return t.date === tm; }), { ctx: 'day' }),
        G(W.t('Próximos 7 días'), rest.filter(function (t) { return t.date > tm && t.date <= wk; })),
        G(W.t('Más adelante'), rest.filter(function (t) { return t.date > wk; })),
        G(W.t('Sin fecha'), rest.filter(function (t) { return !t.date; }))
      ];
    }
    groups = groups.filter(function (g) { return g.items.length; });
    var done = v.id === 'scheduled' || (st.settings.hideCompleted && !(flt && flt.status === 'done')) ? [] : pool.filter(function (t) { return t.done && ((v.id !== 'today' && v.id !== 'daily') || t.doneOn === td || t.date === td); })
      .sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); });
    return { groups: groups, done: done };
  }

  /* ---------- Tablero (ordenador): columnas por categoría, prioridad o fecha ---------- */
  var BOARD_BY = [{ value: 'list', label: W.t('Categoría') }, { value: 'priority', label: W.t('Prioridad') }, { value: 'date', label: W.t('Fecha') }];
  function boardColumns(st, pend, by) {
    var td = U.today(), tm = U.addDays(td, 1), wk = U.addDays(td, 7), cmp = st.compareDeadline;
    var col = function (key, title, icon, items, drop, extra) { return Object.assign({ key: key, title: title, icon: icon, items: items.sort(cmp), drop: drop }, extra || {}); };
    if (by === 'priority') {
      return [['danger', W.t('Urgente')], ['purple', W.t('Importante')], ['star', W.t('Destacada')], ['none', W.t('Normal')]].map(function (p) {
        return col(p[0], p[1], null, pend.filter(function (t) { return t.highlight === p[0]; }), { highlight: p[0] }, { prio: p[0] });
      });
    }
    if (by === 'date') {
      var late = pend.filter(function (t) { return st.isOverdue(t); }), rest = pend.filter(function (t) { return !st.isOverdue(t); });
      return [
        col('late', W.t('Vencidas'), 'alert', late, null, { red: true }),
        col('today', W.t('Hoy'), 'sun', rest.filter(function (t) { return t.date === td; }), { date: td }),
        col('tomorrow', W.t('Mañana'), 'calendar', rest.filter(function (t) { return t.date === tm; }), { date: tm }),
        col('week', W.t('Próximos 7 días'), 'week', rest.filter(function (t) { return t.date > tm && t.date <= wk; }), { date: U.addDays(td, 2) }),
        col('later', W.t('Más adelante'), 'agenda', rest.filter(function (t) { return t.date > wk; }), { date: U.addDays(td, 8) }),
        col('none', W.t('Sin fecha'), 'tray', rest.filter(function (t) { return !t.date; }), { date: null, time: null })
      ];
    }
    return st.lists.map(function (l) { return col(l.id, l.name, listIcon(l), pend.filter(function (t) { return t.listId === l.id; }), { listId: l.id }); })
      .concat(pend.some(function (t) { return !t.listId; }) ? [col('-', W.t('Sin categoría'), 'tray', pend.filter(function (t) { return !t.listId; }), { listId: null })] : []);
  }
  function boardCard(st, t) {
    var check = U.el('button.check.sm' + (t.highlight !== 'none' ? '.p-' + t.highlight : ''), { attrs: { 'aria-label': W.t('Completar: {text}', { text: t.text }) } });
    check.appendChild(U.svg('svg', { viewBox: '0 0 24 24' }, [U.svg('path', { d: 'm5 12.6 4.5 4.5L19 7.6' })]));
    check.addEventListener('click', function (e) { e.stopPropagation(); check.classList.add('on'); W.TaskCard.actions.toggle(t.id, true); });
    var meta = W.TaskCard.metaLine(t, 'board');
    var card = U.el('div.bd-card' + (st.isOverdue(t) ? '.late' : ''), { attrs: { 'data-id': t.id, tabindex: '0', role: 'button' } }, [
      check, U.el('div.bd-main', [U.el('span.bd-title', { text: t.text }), meta]), t.highlight !== 'none' ? W.UI.prio(t.highlight) : null
    ]);
    card.draggable = true;
    card.addEventListener('dragstart', function (e) { e.dataTransfer.setData(W.Sidebar.DRAG_TYPE, t.id); e.dataTransfer.setData('text/plain', t.text); e.dataTransfer.effectAllowed = 'move'; card.classList.add('drag-src'); });
    card.addEventListener('dragend', function () { card.classList.remove('drag-src'); });
    card.addEventListener('click', function () { W.Editor.open(t.id); });
    card.addEventListener('keydown', function (e) { if (e.key === 'Enter') W.Editor.open(t.id); });
    card.addEventListener('contextmenu', function (e) { e.preventDefault(); W.TaskCard.actions.menu(t.id, { x: e.clientX, y: e.clientY }); });
    return card;
  }
  function board(st, pend, by, preset) {
    var cols = boardColumns(st, pend, by);
    return U.el('div.board', cols.map(function (c) {
      var body = U.el('div.bd-body', c.items.map(function (t) { return boardCard(st, t); }));
      if (!c.items.length) body.appendChild(U.el('div.bd-empty', { text: c.drop ? W.t('Suelta aquí') : W.t('Nada') }));
      var add = c.drop ? U.el('button.bd-add', { attrs: { type: 'button', title: W.t('Nueva tarea en «{title}»', { title: c.title }) }, on: { click: function () { W.QuickAdd.open(Object.assign({}, preset, c.drop)); } } }, [U.icon('plus', 'xs')]) : null;
      var colEl = U.el('section.bd-col' + (c.red ? '.red' : ''), [
        U.el('div.bd-head', [c.prio ? W.UI.prio(c.prio) : c.icon ? U.icon(c.icon, 'sm') : null, U.el('strong', { text: c.title }), U.el('small', { text: c.items.length }), add]),
        body
      ]);
      if (c.drop) W.Sidebar.dropTarget(colEl, function (id) {
        var t = st.find(id); if (!t) return;
        st.updateTask(id, c.drop);
        W.Toast.show({ text: '«' + t.text + '» → ' + c.title, icon: c.icon || 'flag' });
      });
      return colEl;
    }));
  }


  /* ---------- Completadas: el seguimiento de lo que has hecho ---------- */
  /*
   * Arriba, cuatro cifras (hoy frente a tu objetivo diario, esta semana frente a los mismos días de la anterior, la
   * racha y el total). Debajo, con un solo filtro de periodo para todo lo que sigue: un gráfico de columnas (una por
   * día, o por semana en «12 semanas»; la de hoy resaltada y la línea de tu objetivo), su tabla y la lista de lo
   * completado, día a día, para buscar y reabrir. El recuento sale del historial permanente (también de las tareas ya
   * borradas o archivadas); la lista, de las que siguen en este dispositivo.
   */
  var DONE_RANGES = [{ value: '7d', label: W.t('7 días') }, { value: '30d', label: W.t('30 días') }, { value: '12w', label: W.t('12 semanas') }];
  function niceTop(n) {
    if (n <= 5) return 5;
    var steps = [10, 20, 25, 50, 100, 200, 250, 500, 1000];
    for (var i = 0; i < steps.length; i++) if (n <= steps[i]) return steps[i];
    return Math.ceil(n / 1000) * 1000;
  }
  /** Columnas del periodo: [{ key, label, long, n, now }] */
  function donePoints(st, range) {
    var td = U.today(), log = st.doneByDay(), out = [];
    if (range === '12w') {
      var ws = st.settings.weekStart, cur = U.addDays(td, -((U.weekday(td) - ws + 7) % 7));
      for (var w = 11; w >= 0; w--) {
        var from = U.addDays(cur, -7 * w), n = 0;
        for (var k = 0; k < 7; k++) n += log[U.addDays(from, k)] || 0;
        out.push({ key: from, label: U.fmtDayMon(from), long: W.t('Semana del {day}', { day: U.fmtLong(from) }), n: n, now: w === 0 });
      }
      return out;
    }
    var days = range === '30d' ? 30 : 7;
    for (var i = days - 1; i >= 0; i--) {
      var ds = U.addDays(td, -i), d = U.parse(ds);
      out.push({ key: ds, label: days === 7 ? U.WEEKDAYS_SHORT[d.getDay()] + ' ' + d.getDate() : String(d.getDate()), long: U.cap(U.fmtLong(ds)), n: log[ds] || 0, now: i === 0,
        tick: days === 7 || i === 0 || i % 5 === 0 });
    }
    return out;
  }
  /**
   * Gráfico de columnas: una sola serie (sin leyenda: lo dice el título), la columna actual en tinta y las demás en
   * gris, la línea discontinua del objetivo (con su nombre y su número), las cifras en el eje y la de la columna actual
   * sobre ella. Cada columna es un botón: al pasar el ratón o con el teclado, su fecha y su número.
   */
  function doneChart(points, goal) {
    var max = points.reduce(function (m, p) { return Math.max(m, p.n); }, 0);
    var top = niceTop(Math.max(max, goal || 0, 1)), ticks = top % 2 === 0 ? [0, top / 2, top] : [0, top];
    var pct = function (v) { return Math.min(100, v / top * 100) + '%'; };
    var tip = U.el('div.dc-tip', { attrs: { role: 'status', 'aria-live': 'polite' } });
    var plot = U.el('div.dc-plot', ticks.map(function (v) {
      return U.el('div.dc-grid' + (v === 0 ? '.base' : ''), { style: { bottom: pct(v) } }, [U.el('span.dc-tick', { text: String(v) })]);
    }));
    if (goal) plot.appendChild(U.el('div.dc-goal', { style: { bottom: pct(goal) } }, [U.el('span', { text: W.t('Objetivo · {n}', { n: goal }) })]));
    var cols = U.el('div.dc-cols', points.map(function (p) {
      var col = U.el('button.dc-col' + (p.now ? '.now' : ''), { attrs: { type: 'button', 'aria-label': p.long + ': ' + U.plural(p.n, 'completada', 'completadas') } }, [
        p.now && p.n ? U.el('span.dc-val', { style: { bottom: pct(p.n) }, text: String(p.n) }) : null,
        U.el('span.dc-bar', { style: { height: p.n ? pct(p.n) : '0' } })
      ]);
      var show = function () {
        U.clear(tip);
        tip.appendChild(U.el('strong', { text: String(p.n) }));
        tip.appendChild(U.el('span', { text: p.long }));
        tip.classList.add('show');
        var r = col.getBoundingClientRect(), host = cols.getBoundingClientRect();
        tip.style.left = Math.max(0, Math.min(host.width - 150, r.left - host.left + r.width / 2 - 75)) + 'px';
        col.classList.add('hl');
      };
      var hide = function () { tip.classList.remove('show'); col.classList.remove('hl'); };
      col.addEventListener('pointerenter', show); col.addEventListener('focus', show);
      col.addEventListener('pointerleave', hide); col.addEventListener('blur', hide);
      return col;
    }));
    plot.appendChild(cols);
    var xs = U.el('div.dc-x', points.map(function (p) { return U.el('span' + (p.now ? '.now' : ''), { text: p.tick === false ? '' : p.label }); }));
    return U.el('div.dc', [U.el('div.dc-area', [plot, tip]), xs]);
  }
  /** La misma información en una tabla (el gráfico no es la única forma de leerla) */
  function doneTable(points, range) {
    var rows = points.slice().reverse().map(function (p) { return U.el('tr', [U.el('th', { attrs: { scope: 'row' }, text: p.long }), U.el('td', { text: String(p.n) })]); });
    var table = U.el('table.dc-table', [U.el('thead', [U.el('tr', [U.el('th', { attrs: { scope: 'col' }, text: range === '12w' ? W.t('Semana') : W.t('Día') }), U.el('th', { attrs: { scope: 'col' }, text: W.t('Completadas') })])]), U.el('tbody', rows)]);
    return U.el('details.dc-details', [U.el('summary', { text: W.t('Ver los datos en una tabla') }), table]);
  }
  /** Tarjeta de una cifra: nombre, número y, si la hay, una línea con el contexto */
  function statTile(label, value, note, cls) {
    return U.el('div.dt-tile' + (cls ? '.' + cls : ''), [U.el('span.dt-label', { text: label }), U.el('strong.dt-value', { text: value }), note ? U.el('span.dt-note', { text: note }) : null]);
  }
  /** Las completadas que siguen en este dispositivo (y las archivadas), de la más reciente a la más antigua */
  function doneList(st, from) {
    var seen = {}, out = [];
    st.tasks.concat(st.archived()).forEach(function (t) {
      if (!t || !t.done || seen[t.id]) return;
      var day = t.doneOn || (t.doneAt ? U.ymd(new Date(t.doneAt)) : null);
      if (!day || day < from) return;
      seen[t.id] = true;
      out.push({ t: t, day: day, live: !!st.find(t.id) });
    });
    return out.sort(function (a, b) { return (b.t.doneAt || 0) - (a.t.doneAt || 0) || (a.day < b.day ? 1 : -1); });
  }
  function doneView(root) {
    var st = S(), td = U.today(), log = st.doneByDay(), goal = Math.max(1, Math.min(50, st.settings.dailyGoal || 5));
    var range = st.ui.doneRange || '7d';
    var sum = function (from, to) { var n = 0; Object.keys(log).forEach(function (d) { if (d >= from && d <= to) n += log[d]; }); return n; };
    var ws = st.settings.weekStart, weekFrom = U.addDays(td, -((U.weekday(td) - ws + 7) % 7));
    var today = log[td] || 0, week = sum(weekFrom, td), before = sum(U.addDays(weekFrom, -7), U.addDays(td, -7));
    var total = Object.keys(log).reduce(function (n, d) { return n + log[d]; }, 0), streak = st.streak();
    var delta = week - before;
    var tiles = U.el('div.dt-tiles', [
      statTile(W.t('Hoy'), String(today), today >= goal ? W.t('Objetivo cumplido ({n})', { n: goal }) : W.t('De tu objetivo de {n}', { n: goal }), today >= goal ? 'good' : null),
      statTile(W.t('Esta semana'), String(week), before || week ? (delta > 0 ? W.t('{n} más que la semana pasada', { n: delta }) : delta < 0 ? W.t('{n} menos que la semana pasada', { n: -delta }) : W.t('Igual que la semana pasada')) : W.t('Aún nada esta semana')),
      statTile(W.t('Racha'), U.plural(streak, 'día', 'días'), streak ? W.t('Seguidos completando algo') : W.t('Completa algo hoy para empezar')),
      statTile(W.t('En total'), String(total), W.t('Desde que usas WHIDER'))
    ]);
    var head = W.UI.header({ title: W.t('Completadas'), sub: W.t('{today} hoy · {week} esta semana', { today: today, week: week }),
      back: W.Layout.desktop ? null : { label: W.t('Tareas'), onTap: function () { Screen.back(); } }, account: false });
    var points = donePoints(st, range);
    var from = points[0].key;
    var seg = W.UI.segmented(DONE_RANGES, range, function (val) { st.ui.doneRange = val; Screen.render(rootEl); }, { mini: true });
    var input = U.el('input.input', { attrs: { type: 'search', placeholder: W.t('Buscar en las completadas'), 'aria-label': W.t('Buscar en las completadas'), enterkeyhint: 'search', autocomplete: 'off' } });
    input.value = st.ui.doneQuery || '';
    var listHost = U.el('div.dt-list');
    var items = doneList(st, from);
    var drawList = function () {
      U.clear(listHost);
      var qq = input.value.trim();
      var shown = qq ? items.filter(function (x) { return matches(x.t, qq); }) : items;
      if (!shown.length) { listHost.appendChild(W.UI.empty('check', qq ? W.t('Sin resultados') : W.t('Nada completado en este periodo'), qq ? W.t('Ninguna completada coincide con «{q}».', { q: input.value.trim() }) : W.t('Lo que completes aparecerá aquí, día a día.'), null, true)); return; }
      var byDay = {}, order = [];
      shown.forEach(function (x) { if (!byDay[x.day]) { byDay[x.day] = []; order.push(x.day); } byDay[x.day].push(x); });
      order.slice(0, 120).forEach(function (d, i) {
        var live = byDay[d].filter(function (x) { return x.live; }).map(function (x) { return st.find(x.t.id); });
        var gone = byDay[d].filter(function (x) { return !x.live; });
        var ul = live.length ? W.TaskCard.list(live, { ctx: 'done' }) : U.el('ul.tasks');
        gone.forEach(function (x) {
          var l = x.t.listId ? st.getList(x.t.listId) : null;
          ul.appendChild(U.el('li.task.archived', [U.el('div.task-body', [U.el('span.check.on', { attrs: { 'aria-hidden': 'true' } }, [U.svg('svg', { viewBox: '0 0 24 24' }, [U.svg('path', { d: 'm5 12.6 4.5 4.5L19 7.6' })])]),
            U.el('div.task-main', [U.el('span.task-title', { text: x.t.text }), U.el('div.task-meta', [U.el('span', { text: W.t('Archivada') }), l ? U.el('span.sep', { text: '·' }) : null, l ? U.el('span', { text: l.name }) : null])])])]));
        });
        var n = log[d] || byDay[d].length;
        listHost.appendChild(W.UI.section({ title: d === td ? W.t('Hoy') : d === U.addDays(td, -1) ? W.t('Ayer') : U.cap(U.fmtLong(d)), first: i === 0, side: U.el('small', { text: String(n) }), items: ul }));
      });
    };
    var drawSoon = U.debounce(drawList, 120);
    input.addEventListener('input', function () { st.ui.doneQuery = input.value; drawSoon(); });
    drawList();
    var chartCard = U.el('div.group.dt-card', [
      U.el('div.dt-card-head', [U.el('strong', { text: range === '12w' ? W.t('Completadas por semana') : W.t('Completadas por día') }),
        U.el('small', { text: range === '12w' ? W.t('{n} en 12 semanas', { n: points.reduce(function (a, p) { return a + p.n; }, 0) }) : W.t('{n} en {d} días', { n: points.reduce(function (a, p) { return a + p.n; }, 0), d: points.length }) })]),
      doneChart(points, range === '12w' ? 0 : goal),
      doneTable(points, range)
    ]);
    var content = [tiles, U.el('div.dt-filters', [seg]), chartCard, U.el('label.search.dt-search', [U.icon('search'), input]), listHost];
    if (!W.Layout.desktop && W.Tips.show('done-track')) { W.Tips.mark('done-track'); content.push(U.el('p.hint', { text: W.t('Toca la casilla de una tarea completada para volver a dejarla pendiente.') })); }
    W.UI.mount(root, head, content);
  }

  /* ---------- Página de una lista ---------- */
  function detail(root, v) {
    if (v.type === 'smart' && v.id === 'done') return doneView(root);
    var st = S(), key = v.type + ':' + v.id;
    var list = v.type === 'list' ? st.getList(v.id) : null;
    var flt = v.type === 'filter' ? st.getFilter(v.id) : null;
    if ((v.type === 'list' && !list) || (v.type === 'filter' && !flt)) { st.ui.taskView = null; return W.Layout.desktop ? detail(root, DEFAULT_VIEW) : home(root); }
    var title = viewTitle(st, v);
    var b = buildGroups(st, v);
    var preset = list ? { listId: list.id } : v.id === 'flagged' ? { highlight: 'star' } : v.id === 'daily' ? { date: U.today(), repeat: 'daily' } : flt ? {}
      : v.id === 'all' && st.settings.newTaskDate === 'none' ? {} : { date: U.today() };
    if (flt) {
      if (flt.lists.length === 1 && flt.lists[0]) preset.listId = flt.lists[0];
      if (flt.priorities.length === 1 && flt.priorities[0] !== 'none') preset.highlight = flt.priorities[0];
      if (flt.when === 'today' || flt.when === 'week' || flt.when === 'next7' || flt.when === 'dated') preset.date = U.today();
      if (flt.status === 'done' && showDone[key] === undefined) showDone[key] = true;
    }

    var more = function (e, btn) {
      var items = [{ value: 'sort', label: W.t('Ordenar por'), desc: (SORTS.filter(function (o) { return o.value === st.settings.sort; })[0] || SORTS[0]).label, icon: 'sort' }];
      if (canGroup(v)) items.push({ value: 'group', label: W.t('Agrupar por'), desc: (GROUPS.filter(function (o) { return o.value === groupBy(st, v); })[0] || GROUPS[0]).label, icon: 'layers' });
      if (b.groups.length || b.done.length) items.push({ value: 'select', label: W.t('Seleccionar'), desc: W.Layout.desktop ? W.t('También con {0}', { 0: W.Layout.keys('clic') }) : W.t('También manteniendo pulsada una tarea'), icon: 'check' });
      if (b.done.length) items.push({ value: 'clear', label: W.t('Borrar completadas'), icon: 'trash' });
      if (list) {
        items.push({ value: 'edit', label: W.t('Editar la categoría'), icon: 'edit', gap: true });
        items.push({ value: 'remove', label: W.t('Eliminar la categoría'), icon: 'trash', destructive: true });
      }
      if (flt) {
        items.push({ value: 'fedit', label: W.t('Editar el filtro'), icon: 'edit', gap: true });
        items.push({ value: 'fremove', label: W.t('Eliminar el filtro'), icon: 'trash', destructive: true });
      }
      W.Menu.open(btn, items).then(function (a) {
        if (a === 'sort') {
          setTimeout(function () {
            W.Menu.choose(btn, { value: st.settings.sort, options: SORTS }).then(function (s) { if (s) st.setSetting('sort', s); });
          }, 60);
        } else if (a === 'group') {
          setTimeout(function () {
            W.Menu.choose(btn, { value: groupBy(st, v), options: GROUPS.filter(function (o) { return !(v.type === 'list' && o.value === 'list'); }) }).then(function (g) { if (g) st.setSetting('taskGroup', g); });
          }, 60);
        } else if (a === 'clear') {
          W.Sheet.confirm({ title: W.t('¿Borrar las completadas?'), text: W.t('No se puede deshacer.'), ok: W.t('Borrar'), danger: true }).then(function (ok) {
            if (!ok) return;
            var ids = {}; b.done.forEach(function (t) { ids[t.id] = true; });
            st.tasks.forEach(function (t) { if (ids[t.id]) st.markDeleted(t.id); });
            st.tasks = st.tasks.filter(function (t) { return !ids[t.id]; });
            st.notify('clear');
            W.Toast.show({ text: U.plural(b.done.length, 'tarea borrada', 'tareas borradas'), icon: 'trash' });
          });
        } else if (a === 'select') { if (W.Layout.desktop) W.Select.all(); else W.Select.start(); }
        else if (a === 'edit') editList(list);
        else if (a === 'remove') removeList(list, function () { Screen.back(); });
        else if (a === 'fedit') W.Filters.edit(flt);
        else if (a === 'fremove') W.Filters.remove(flt);
      });
    };

    // En el ordenador no hace falta volver: el panel de la izquierda está siempre a la vista
    var head = W.UI.header({
      title: title,
      back: W.Layout.desktop ? null : { label: W.t('Tareas'), onTap: function () { Screen.back(); } },
      actions: [{ icon: 'dots', label: W.t('Más opciones'), onTap: more }], account: false,
      sub: flt ? W.Filters.describe(flt) : b.groups.length || b.done.length ? U.plural(b.groups.reduce(function (a, g) { return a + g.items.length; }, 0), 'pendiente', 'pendientes') + (b.done.length ? ' · ' + U.plural(b.done.length, 'completada', 'completadas') : '') : null
    });
    var content = [];
    // En el ordenador se añade escribiendo aquí mismo (con la lista o el filtro de esta página)
    var desk = W.Layout.desktop;
    var layout = desk && st.ui.taskLayout === 'board' ? 'board' : 'list';
    if (desk) {
      var by = st.ui.boardBy || (list ? 'priority' : 'list');
      if (list && by === 'list') by = 'priority';
      var tools = [W.UI.segmented([{ value: 'list', label: W.t('Lista') }, { value: 'board', label: W.t('Tablero') }], layout, function (val) {
        st.ui.taskLayout = val; Screen.render(rootEl);
      }, { mini: true })];
      if (layout === 'board') tools.push(W.UI.segmented(BOARD_BY.filter(function (o) { return !(list && o.value === 'list'); }), by, function (val) { st.ui.boardBy = val; Screen.render(rootEl); }, { mini: true }));
      else if (canGroup(v)) {
        var gBtn = U.el('button.btn.ghost.sm.group-by', { attrs: { type: 'button', title: W.t('Agrupar por') } }, [U.icon('layers', 'sm'), W.t('Agrupar: {how}', { how: (GROUPS.filter(function (o) { return o.value === groupBy(st, v); })[0] || GROUPS[0]).label.toLowerCase() }), U.icon('down', 'xs')]);
        gBtn.addEventListener('click', function () {
          W.Menu.choose(gBtn, { value: groupBy(st, v), options: GROUPS.filter(function (o) { return !(list && o.value === 'list'); }) }).then(function (g) { if (g) st.setSetting('taskGroup', g); });
        });
        tools.push(gBtn);
      }
      content.push(U.el('div.task-tools', tools));
    }
    if (desk && !(flt && flt.status === 'done')) content.push(W.QuickAdd.inline(preset, list ? W.t('Añadir a {name}…', { name: list.name }) : W.t('Añadir una tarea…')));
    if (layout === 'board') {
      var pend = b.groups.reduce(function (a, g) { return a.concat(g.items); }, []);
      content.push(board(st, pend, by, preset));
      W.UI.mount(root, head, content);
      return;
    }
    b.groups.forEach(function (g, i) {
      content.push(W.UI.section({ title: g.title, red: g.red, first: i === 0, side: U.el('small', { text: g.items.length }),
        items: W.TaskCard.list(g.items, { ctx: v.type === 'list' ? (g.ctx === 'alerts' ? 'alerts' : 'list') : g.ctx, postpone: !!g.red }) }));
    });
    if (!b.groups.length) {
      content.push(W.UI.empty(SMART[v.id] ? SMART[v.id].icon : flt ? 'filter' : listIcon(list), b.done.length ? W.t('Todo hecho') : W.t('Sin tareas'),
        b.done.length ? W.t('No queda nada pendiente aquí.') : W.Layout.desktop ? W.t('Escribe arriba para añadir una tarea.') : W.t('Pulsa + para añadir una tarea.'),
        W.Layout.desktop ? null : U.el('button.btn.sm.soft', { on: { click: function () { W.QuickAdd.open(preset); } } }, [U.icon('plus', 'sm'), W.t('Nueva tarea')])));
    }
    if (b.done.length) {
      var host = U.el('div.sec');
      var drawDone = function () {
        U.clear(host);
        host.appendChild(U.el('div.done-toggle', [U.el('span', { text: U.plural(b.done.length, 'completada', 'completadas') }),
          U.el('button.link-btn', { text: showDone[key] ? W.t('Ocultar') : W.t('Mostrar'), on: { click: function () { showDone[key] = !showDone[key]; drawDone(); } } })]));
        if (showDone[key]) host.appendChild(W.TaskCard.list(b.done.slice(0, 100), { ctx: v.type === 'list' ? 'list' : 'done' }));
      };
      drawDone();
      content.push(host);
    }
    if (b.groups.length && !W.Layout.desktop && W.Tips.show('swipe')) content.push(U.el('p.hint', { text: W.t('Desliza una tarea hacia la derecha para completarla o hacia la izquierda para eliminarla.') }));
    W.UI.mount(root, head, content);
  }

  /* ---------- Portada: búsqueda, listas inteligentes y mis listas ---------- */
  function results(host) {
    var st = S(), q = (st.ui.query || '').trim();
    U.clear(host);
    if (!q) return;
    var found = st.tasks.filter(function (t) { return matches(t, q); });
    var pend = found.filter(function (t) { return !t.done; }).sort(st.compareDeadline);
    var done = found.filter(function (t) { return t.done; }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); });
    if (!found.length) { host.appendChild(W.UI.empty('search', W.t('Sin resultados'), W.t('Ninguna tarea coincide con «{q}».', { q: q }))); return; }
    if (pend.length) host.appendChild(W.UI.section({ title: W.t('Pendientes'), side: U.el('small', { text: pend.length }), items: W.TaskCard.list(pend.slice(0, 200), {}) }));
    if (done.length) host.appendChild(W.UI.section({ title: W.t('Completadas'), side: U.el('small', { text: done.length }), items: W.TaskCard.list(done.slice(0, 100), { ctx: 'done' }) }));
  }

  function home(root) {
    var st = S();
    var pendingAll = st.tasks.filter(function (t) { return !t.done; }).length;
    var head = W.UI.header({ title: W.t('Tareas'), twins: 'tasks', sub: pendingAll ? U.plural(pendingAll, 'tarea pendiente', 'tareas pendientes') : W.Sync.missing() ? '' : W.t('Todo al día') });
    var input = U.el('input.input', { attrs: { type: 'search', placeholder: W.t('Buscar'), 'aria-label': W.t('Buscar tareas'), enterkeyhint: 'search', autocomplete: 'off' } });
    input.value = st.ui.query || '';
    var search = U.el('div.search' + (input.value ? '.has-value' : ''), [U.icon('search'), input,
      U.el('button.clear', { attrs: { 'aria-label': W.t('Borrar búsqueda') }, on: { click: function () { input.value = ''; st.ui.query = ''; update(); input.focus(); } } }, [U.icon('close')])]);
    var resHost = U.el('div');
    var browse = U.el('div');

    var grid = U.el('div.smart-grid', smartIds().map(function (id) {
      var m = SMART[id];
      return U.el('button.smart', { attrs: { type: 'button' }, on: { click: function () { Screen.open({ type: 'smart', id: id }); } } }, [
        U.el('span.smart-top', [W.UI.cellIcon(m.icon), U.el('span.smart-count', { text: smartCount(st, id) })]),
        U.el('span.smart-label', { text: m.title })
      ]);
    }));
    var lists = st.lists.map(function (l) {
      var n = st.tasks.filter(function (t) { return t.listId === l.id && !t.done; }).length;
      return paint(W.UI.cell({ icon: listIcon(l), title: l.name, value: U.el('span.list-count', { text: n }), onTap: function () { Screen.open({ type: 'list', id: l.id }); } }), l);
    });
    browse.appendChild(grid);
    lists.push(W.UI.cell({ icon: 'plus', title: W.t('Nueva categoría'), accent: true,
      onTap: function () { editList(null, function (l) { Screen.open({ type: 'list', id: l.id }); }); } }));
    browse.appendChild(W.UI.section({ title: W.t('Mis categorías'), items: lists }));
    var filters = st.filters.map(function (f) {
      return W.UI.cell({ icon: 'filter', title: f.name, sub: W.Filters.describe(f), value: U.el('span.list-count', { text: st.filterTasks(f).length }), onTap: function () { Screen.open({ type: 'filter', id: f.id }); } });
    });
    filters.push(W.UI.cell({ icon: 'plus', title: W.t('Nuevo filtro'), accent: true,
      onTap: function () { W.Filters.edit(null, function (f) { Screen.open({ type: 'filter', id: f.id }); }); } }));
    browse.appendChild(W.UI.section({ title: W.t('Filtros'), items: filters, footer: st.filters.length ? null : W.t('Reúne tareas de varias categorías, prioridades o fechas en una sola página.') }));

    var update = function () {
      var q = (st.ui.query || '').trim();
      search.classList.toggle('has-value', !!input.value);
      browse.style.display = q ? 'none' : '';
      results(resHost);
    };
    var updateSoon = U.debounce(update, 120);
    input.addEventListener('input', function () { st.ui.query = input.value; updateSoon(); });
    W.UI.mount(root, head, [search, resHost, browse]);
    update();
  }

  /* ---------- Ordenador: el panel de la izquierda ---------- */
  function paneItem(o) {
    var b = U.el('button.tp-item' + (o.on ? '.active' : ''), {
      attrs: { type: 'button', title: o.title || o.label, 'aria-current': o.on ? 'page' : null },
      on: { click: o.onTap, contextmenu: o.menu || null }
    }, [U.icon(o.icon), U.el('span.tp-label', { text: o.label }), o.count ? U.el('span.tp-count', { text: o.count > 99 ? '99+' : String(o.count) }) : null]);
    if (o.list) paint(b, o.list);
    if (o.drop) W.Sidebar.dropTarget(b, o.drop);
    return b;
  }
  function paneHead(label, addLabel, onAdd) {
    return U.el('div.tp-head', [U.el('span', { text: label }),
      U.el('button.tp-add', { attrs: { type: 'button', 'aria-label': addLabel, title: addLabel }, on: { click: onAdd } }, [U.icon('plus', 'xs')])]);
  }
  /** Las vistas automáticas, tus categorías y tus filtros (los contadores y los filtros, en Ajustes → Lo que ves) */
  function pane(st) {
    var v = st.ui.taskView || DEFAULT_VIEW, q = (st.ui.query || '').trim(), td = U.today();
    var prefs = (st.settings.desk && st.settings.desk.sidebar) || {};
    var counts = prefs.counts !== false;
    var on = function (type, id) { return !q && v.type === type && v.id === id; };
    var go = function (view) { return function () { st.ui.query = ''; Screen.open(view); }; };

    var input = U.el('input.input', { attrs: { type: 'search', placeholder: W.t('Buscar'), 'aria-label': W.t('Buscar tareas'), enterkeyhint: 'search', autocomplete: 'off' } });
    input.value = st.ui.query || '';
    var search = U.el('div.search.tp-search' + (input.value ? '.has-value' : ''), [U.icon('search'), input,
      U.el('button.clear', { attrs: { type: 'button', 'aria-label': W.t('Borrar búsqueda') }, on: { click: function () { st.ui.query = ''; Screen.render(rootEl); } } }, [U.icon('close')])]);
    // Al escribir solo cambia la lista de la derecha: el campo no se vuelve a crear (así no se pierden los acentos que
    // se escriben en dos pulsaciones). Al empezar o terminar de buscar se repinta todo, porque cambia lo marcado.
    var composing = false, was = !!q;
    var update = U.debounce(function () {
      // Si mientras tanto se ha repintado, el campo nuevo ya tiene lo escrito
      if (composing || !input.isConnected) return;
      var now = !!input.value.trim();
      var main = rootEl && rootEl.querySelector('.tasks-main');
      if (was !== now || !main) { Screen.render(rootEl); return; }
      search.classList.toggle('has-value', !!input.value);
      U.clear(main);
      if (now) searchView(main); else detail(main, st.ui.taskView || DEFAULT_VIEW);
    }, 140);
    input.addEventListener('compositionstart', function () { composing = true; });
    // Cada letra se guarda ya (si se repinta, el campo sale con ella), menos un acento a medias: cuando esté su vocal
    var keep = function () { if (!composing) st.ui.query = input.value; update(); };
    input.addEventListener('compositionend', function () { composing = false; keep(); });
    input.addEventListener('input', keep);

    var kids = [search];
    if (W.Next.on()) kids.push(paneItem({ label: W.t('Rutinas'), icon: 'repeat', onTap: function () { W.Router.go('routines'); } }));
    smartIds().forEach(function (id) {
      kids.push(paneItem({ label: SMART[id].title, icon: SMART[id].icon, count: counts ? smartCount(st, id) : 0, on: on('smart', id), onTap: go({ type: 'smart', id: id }),
        drop: id === 'today' ? function (tid) {
          var t = st.find(tid); if (!t) return;
          st.updateTask(tid, { date: td });
          W.Toast.show({ text: W.t('«{text}» pasa a hoy', { text: t.text }), icon: 'sun' });
        } : null }));
    });

    kids.push(paneHead(W.t('Categorías'), W.t('Nueva categoría'), function () { editList(null, function (l) { Screen.open({ type: 'list', id: l.id }); }); }));
    if (!st.lists.length) kids.push(U.el('button.tp-empty', { text: W.t('Crea una categoría para ordenar tus tareas'), attrs: { type: 'button' },
      on: { click: function () { editList(null, function (l) { Screen.open({ type: 'list', id: l.id }); }); } } }));
    st.lists.forEach(function (l, i) {
      var n = st.tasks.filter(function (t) { return t.listId === l.id && !t.done; }).length;
      kids.push(paneItem({ label: l.name, icon: listIcon(l), list: l, count: counts ? n : 0, on: on('list', l.id), onTap: go({ type: 'list', id: l.id }),
        menu: function (e) {
          e.preventDefault();
          W.Menu.open({ x: e.clientX, y: e.clientY }, [
            { value: 'open', label: W.t('Abrir'), icon: listIcon(l) },
            { value: 'edit', label: W.t('Editar…'), icon: 'edit' },
            { value: 'up', label: W.t('Subir'), icon: 'up', gap: true, disabled: i === 0 },
            { value: 'down', label: W.t('Bajar'), icon: 'down', disabled: i === st.lists.length - 1 },
            { value: 'remove', label: W.t('Eliminar la categoría'), icon: 'trash', destructive: true, gap: true }
          ]).then(function (a) {
            if (a === 'open') Screen.open({ type: 'list', id: l.id });
            else if (a === 'edit') editList(l);
            else if (a === 'up') st.moveList(l.id, -1);
            else if (a === 'down') st.moveList(l.id, 1);
            else if (a === 'remove') removeList(l, function () { if (on('list', l.id)) Screen.back(); });
          });
        },
        drop: function (tid) {
          var t = st.find(tid); if (!t || t.listId === l.id) return;
          st.updateTask(tid, { listId: l.id });
          W.Toast.show({ text: W.t('«{text}» movida a {name}', { text: t.text, name: l.name }), icon: 'list' });
        } }));
    });

    if (prefs.filters !== false && W.Filters) {
      var newFilter = function () { W.Filters.edit(null, function (f) { Screen.open({ type: 'filter', id: f.id }); }); };
      kids.push(paneHead(W.t('Filtros'), W.t('Nuevo filtro'), newFilter));
      if (!st.filters.length) kids.push(U.el('button.tp-empty', { text: W.t('Guarda una búsqueda como filtro'), attrs: { type: 'button' }, on: { click: newFilter } }));
      st.filters.forEach(function (f) {
        kids.push(paneItem({ label: f.name, title: f.name + ' · ' + W.Filters.describe(f), icon: 'filter', count: counts ? st.filterTasks(f).length : 0, on: on('filter', f.id),
          onTap: go({ type: 'filter', id: f.id }), menu: function (e) { e.preventDefault(); W.Filters.menu(f, { x: e.clientX, y: e.clientY }); } }));
      });
    }
    return U.el('aside.tasks-pane', { attrs: { 'aria-label': W.t('Vistas, categorías y filtros') } }, kids);
  }
  /** Ordenador: lo que coincide con la búsqueda del panel */
  function searchView(root) {
    var q = (S().ui.query || '').trim();
    var host = U.el('div');
    results(host);
    W.UI.mount(root, W.UI.header({ title: W.t('Buscar'), sub: '«' + q + '»' }), [host]);
  }

  var Screen = {
    SORTS: SORTS, GROUPS: GROUPS,
    title: W.t('Tareas'),
    open: function (v) {
      if (v && v.id === 'daily' && W.Next.on()) { W.Router.go('routines'); return; }
      homeScroll = rootEl ? rootEl.scrollTop : 0;
      S().ui.taskView = v;
      if (W.Layout.desktop) S().ui.query = '';
      W.Router.animate('push');
      if (rootEl) { Screen.render(rootEl); rootEl.scrollTop = 0; }
    },
    back: function () {
      if (!S().ui.taskView) return false;
      S().ui.taskView = null;
      W.Router.animate('pop');
      if (rootEl) { Screen.render(rootEl); rootEl.scrollTop = homeScroll; }
      return true;
    },
    /** Al volver a tocar la pestaña: vuelve a la portada */
    reset: function () { return Screen.back(); },
    render: function (root) {
      rootEl = root;
      // Al empezar a buscar o al repintar, se sigue escribiendo en el mismo campo
      W.UI.keepCaret(root, function () {
        var st = S(), v = st.ui.taskView, desk = !!W.Layout.desktop;
        root.classList.toggle('split', desk);
        if (!desk) { if (v) detail(root, v); else home(root); return; }
        // Ordenador: el panel y, a su lado, la búsqueda o la vista elegida
        U.clear(root);
        var main = U.el('div.tasks-main');
        root.appendChild(pane(st));
        root.appendChild(main);
        if ((st.ui.query || '').trim()) searchView(main); else detail(main, v || DEFAULT_VIEW);
      });
    }
  };
  W.Screens.tasks = Screen;
})(window.Whider);
