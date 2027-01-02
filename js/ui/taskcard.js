/**
 * WHIDER · Fila de tarea
 *  - Tocar el círculo: completar · tocar la fila: editar
 *  - Deslizar → completar · deslizar ← eliminar (con Deshacer)
 *  - En el ordenador: clic derecho para más opciones y arrastrar la tarea a una lista,
 *    a «Hoy» o a un día del calendario
 * La prioridad se ve de tres formas a la vez: a la derecha se rellenan una, dos o tres barras
 * (destacada · importante · urgente; las vacías quedan solo con su contorno), lo urgente y lo
 * importante lo dicen también con texto, y quien lo active en Ajustes la ve además en color.
 * Una tarea empezada («en curso») lleva media casilla rellena y lo dice en su línea. Con lo nuevo, la que estás haciendo ahora
 * lleva además su contador y un botón para pausarla (js/ui/doing.js).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  var PRIO_CLS = { danger: '.p-danger', purple: '.p-purple', star: '.p-star', none: '' };
  var PRIO_NAME = { danger: W.t('urgente'), purple: W.t('importante'), star: W.t('destacada') };
  // Lo que se escribe junto a la tarea (lo destacado basta con su barra)
  var PRIO_TEXT = { danger: { cls: '.p3', text: W.t('Urgente') }, purple: { cls: '.p2', text: W.t('Importante') } };

  var Actions = {
    toggle: function (id, animated) {
      var t = S().find(id);
      if (!t) return;
      var willBeDone = !t.done;
      if (willBeDone) { W.Audio.success(); W.Audio.vibrate([12]); }
      else W.Audio.select();
      // Una rutina ya hecha tiene su siguiente esperando: volver a dejarla sin hacer solo quita lo de ese día
      var apply = function () { if (willBeDone || !W.Next.on() || !W.Routines.undo(id)) S().setDone(id, willBeDone); };
      if (animated && !U.reducedMotion()) setTimeout(apply, 280); else apply();
    },
    remove: function (id) {
      var snap = S().removeTask(id);
      if (!snap) return;
      W.Audio.select();
      W.Toast.show({ text: W.t('Tarea eliminada'), icon: 'trash', action: { label: W.t('Deshacer'), fn: function () { S().restoreTask(snap); } } });
    },
    confirmRemove: function (id) {
      if (!S().settings.confirmDelete) { Actions.remove(id); return Promise.resolve(true); }
      var t = S().find(id);
      return W.Sheet.confirm({ title: W.t('¿Eliminar la tarea?'), text: t ? '«' + t.text + '»' : '', ok: W.t('Eliminar'), danger: true })
        .then(function (ok) { if (ok) Actions.remove(id); return ok; });
    },
    /** Posponer con opciones sencillas (menú junto al botón) */
    postpone: function (id, anchor) {
      var now = new Date(), opts = [{ value: 60, label: W.t('Dentro de 1 hora'), icon: 'clock' }];
      if (now.getHours() < 17) opts.push({ value: 'evening', label: W.t('Esta tarde'), desc: W.t('Hoy a las {0}', { 0: U.fmtTime('18:00') }), icon: 'sun' });
      opts.push({ value: 'tomorrow', label: W.t('Mañana'), icon: 'calendar' });
      opts.push({ value: 'edit', label: W.t('Elegir fecha y hora…'), icon: 'edit', gap: true });
      var pick = anchor ? W.Menu.open(anchor, opts) : W.Sheet.choose({ title: W.t('Posponer'), options: opts });
      pick.then(function (v) {
        if (v === undefined) return;
        if (v === 'edit') { W.Editor.open(id); return; }
        if (v === 'tomorrow') S().moveToTomorrow(id);
        else if (v === 'evening') S().updateTask(id, { date: U.today(), time: '18:00' });
        else S().snooze(id, v);
        W.Toast.show({ text: W.t('Tarea pospuesta'), icon: 'clock' });
      });
    },
    /* ----- Funciones de cada tarea (menú del botón derecho y «⋯» de la ficha) ----- */
    /** Una copia de la tarea (sin completar y con las subtareas por hacer) */
    duplicate: function (id, quiet) {
      var st = S(), t = st.find(id); if (!t) return null;
      var copy = st.addTask({ text: t.text, notes: t.notes, date: t.date, time: t.time, duration: t.duration, listId: t.listId, highlight: t.highlight,
        repeat: t.repeat, days: t.days, dom: t.dom, warn: t.warn, remindBefore: t.remindBefore, subtasks: (t.subtasks || []).map(function (s) { return { id: U.uid('s'), text: s.text, done: false }; }) });
      if (copy && !quiet) W.Toast.show({ text: W.t('Tarea duplicada'), icon: 'layers', action: { label: W.t('Abrir'), fn: function () { W.Editor.open(copy.id); } } });
      return copy;
    },
    /** La tarea como texto: título, cuándo, categoría, notas y subtareas */
    asText: function (id) {
      var st = S(), t = st.find(id); if (!t) return '';
      var l = t.listId ? st.getList(t.listId) : null, lines = [t.text];
      var when = [t.date ? U.cap(U.fmtLong(t.date)) : '', t.time ? U.fmtTime(t.time) : ''].filter(Boolean).join(', ');
      if (when || l) lines.push([when, l ? l.name : ''].filter(Boolean).join(' · '));
      if (t.notes) lines.push('', t.notes);
      if (t.subtasks && t.subtasks.length) { lines.push(''); t.subtasks.forEach(function (s) { lines.push((s.done ? '[x] ' : '[ ] ') + s.text); }); }
      return lines.join('\n');
    },
    copy: function (id) {
      var txt = Actions.asText(id);
      if (txt) W.UI.copyText(txt, W.t('Copiada'));
    },
    /** Compartir con otra app (o, si el dispositivo no puede, copiarla) */
    share: function (id) {
      var t = S().find(id); if (!t) return;
      if (navigator.share) navigator.share({ title: t.text, text: Actions.asText(id) }).catch(function () { /* cancelado */ });
      else Actions.copy(id);
    },
    canShare: function () { return !!navigator.share; },
    /** Añade una subtarea sin abrir la ficha */
    addSubtask: function (id) {
      var st = S(), t = st.find(id); if (!t) return;
      W.Sheet.prompt({ title: W.t('Nueva subtarea'), placeholder: W.t('Qué hay que hacer'), maxLength: 120, ok: W.t('Añadir') }).then(function (v) {
        v = String(v || '').trim(); if (!v) return;
        var cur = st.find(id); if (!cur) return;
        st.updateTask(id, { subtasks: cur.subtasks.concat([{ id: U.uid('s'), text: v, done: false }]) });
        W.Toast.show({ text: W.t('Subtarea añadida'), icon: 'check' });
      });
    },
    /** Que se repita (o deje de hacerlo) */
    repeat: function (id, at) {
      var st = S(), t = st.find(id); if (!t) return;
      var opts = Object.keys(st.REPEATS).map(function (k) { return { value: k, label: st.REPEATS[k], icon: k === 'none' ? 'close' : 'repeat', on: (t.repeat || 'none') === k }; });
      W.Menu.open(at, opts, { title: W.t('Repetir') }).then(function (v) {
        if (!v || v === t.repeat) return;
        st.updateTask(id, v === 'none' ? { repeat: 'none', days: null } : { repeat: v, days: null, date: t.date || U.today() });
        W.Toast.show({ text: v === 'none' ? W.t('Ya no se repite') : W.t('Se repite: {when}', { when: opts.filter(function (o) { return o.value === v; })[0].label.toLowerCase() }), icon: 'repeat' });
      });
    },
    /** Una página del Cuaderno a partir de la tarea: su texto, sus subtareas como casillas y un enlace a la tarea */
    toPage: function (id) {
      var st = S(), t = st.find(id), P = W.Pages; if (!t || !P) return;
      var blocks = [P.block('task', '', { ref: t.id })];
      if (t.notes) t.notes.split('\n').forEach(function (line) { if (line.trim()) blocks.push(P.block('p', P.escape(line))); });
      if (t.subtasks && t.subtasks.length) {
        blocks.push(P.block('h3', W.t('Subtareas')));
        t.subtasks.forEach(function (s) { blocks.push(P.block('todo', P.escape(s.text), { c: !!s.done })); });
      }
      blocks.push(P.block('p', ''));
      var m = P.create({ title: t.text, icon: 'page', blocks: blocks });
      W.Toast.show({ text: W.t('Página creada en el Cuaderno'), icon: 'page' });
      W.Notes.openPage(m.id);
      return m;
    },
    /** Lo que se puede hacer con una tarea desde su ficha (sin tocar lo que se está editando en ella) */
    more: function (id, at, hooks) {
      hooks = hooks || {};
      var items = [
        { value: 'dup', label: W.t('Duplicar'), icon: 'layers' },
        { value: 'page', label: W.t('Crear página en el Cuaderno'), icon: 'page' },
        { value: 'copy', label: W.t('Copiar el texto'), icon: 'copy', gap: true },
        Actions.canShare() ? { value: 'share', label: W.t('Compartir…'), icon: 'share' } : null
      ].filter(Boolean);
      W.Menu.open(at, items).then(function (v) {
        if (!v) return;
        // Lo que se ha cambiado en la ficha cuenta (se guarda antes de duplicar, copiar…)
        if (hooks.before) hooks.before();
        if (v === 'dup') Actions.duplicate(id);
        else if (v === 'page') { if (hooks.leave) hooks.leave(); Actions.toPage(id); }
        else if (v === 'copy') Actions.copy(id);
        else if (v === 'share') Actions.share(id);
      });
    },
    /** Menú del botón derecho (o de la tecla de menú) */
    menu: function (id, at) {
      var st = S(), t = st.find(id);
      if (!t) return;
      var td = U.today(), next = U.addDays(td, (8 - new Date().getDay()) % 7 || 7);
      var items = [
        { value: 'toggle', label: t.done ? W.t('Marcar como pendiente') : W.t('Completar'), icon: t.done ? 'reset' : 'check' },
        { value: 'edit', label: W.t('Editar…'), icon: 'edit' }
      ];
      if (!t.done) {
        var run = W.Doing.is(t);
        if (W.Doing.on()) items.push({ value: 'work', label: run ? W.t('Pausar') : st.workedMs(t) > 0 ? W.t('Seguir con ella') : W.t('Empezar'), icon: run ? 'pause' : 'play' });
        // Empezada hace días (o en un dispositivo con la 1.0): también se puede dejar como estaba
        if (!W.Doing.on() || (t.startedAt && !run)) items.push({ value: 'doing', label: t.startedAt ? W.t('Quitar de «En curso»') : W.t('Marcar «En curso»'), icon: W.Doing.on() ? 'close' : 'play' });
        items.push({ value: 'today', label: W.t('Para hoy'), icon: 'sun', gap: true, on: t.date === td });
        items.push({ value: 'tomorrow', label: W.t('Para mañana'), icon: 'calendar', on: t.date === U.addDays(td, 1) });
        items.push({ value: 'monday', label: W.t('Para el lunes'), desc: U.fmtLong(next), icon: 'week', on: t.date === next });
        items.push({ value: 'prio', label: W.t('Prioridad…'), icon: 'flag', gap: true });
        items.push({ value: 'list', label: W.t('Cambiar de categoría…'), icon: 'list' });
        items.push({ value: 'repeat', label: W.t('Repetir…'), icon: 'repeat', desc: t.repeat && t.repeat !== 'none' ? W.Schema.repeatLabel(t, st.settings.weekStart) : null });
        items.push({ value: 'sub', label: W.t('Añadir subtarea…'), icon: 'subtask', gap: true });
      }
      items.push({ value: 'dup', label: W.t('Duplicar'), icon: 'layers', gap: !!t.done });
      items.push({ value: 'page', label: W.t('Crear página en el Cuaderno'), icon: 'page' });
      items.push({ value: 'copy', label: W.t('Copiar el texto'), icon: 'copy', gap: true });
      if (Actions.canShare()) items.push({ value: 'share', label: W.t('Compartir…'), icon: 'share' });
      items.push({ value: 'delete', label: W.t('Eliminar'), icon: 'trash', destructive: true, gap: true });
      var again = function (list) { return new Promise(function (r) { setTimeout(function () { r(W.Menu.open(at, list)); }, 40); }); };
      W.Menu.open(at, items).then(function (v) {
        if (!v) return;
        if (v === 'toggle') Actions.toggle(id, false);
        else if (v === 'edit') W.Editor.open(id);
        else if (v === 'work') W.Doing.toggle(id);
        else if (v === 'doing') st.setStarted(id, !t.startedAt);
        else if (v === 'today') st.updateTask(id, { date: td });
        else if (v === 'tomorrow') st.updateTask(id, { date: U.addDays(td, 1) });
        else if (v === 'monday') st.updateTask(id, { date: next });
        else if (v === 'prio') again(W.Editor.PRIO_OPTS.map(function (o) { return { value: o.value, label: o.label, prio: o.value, on: o.value === t.highlight }; }))
          .then(function (h) { if (h) st.updateTask(id, { highlight: h }); });
        else if (v === 'list') again([{ value: '', label: W.t('Sin categoría'), on: !t.listId }].concat(st.lists.map(function (l) { return { value: l.id, label: l.name, icon: W.Lists.icon(l), on: l.id === t.listId }; })))
          .then(function (l) { if (l !== undefined) st.updateTask(id, { listId: l || null }); });
        else if (v === 'repeat') setTimeout(function () { Actions.repeat(id, at); }, 40);
        else if (v === 'sub') Actions.addSubtask(id);
        else if (v === 'dup') Actions.duplicate(id);
        else if (v === 'page') Actions.toPage(id);
        else if (v === 'copy') Actions.copy(id);
        else if (v === 'share') Actions.share(id);
        else if (v === 'delete') Actions.confirmRemove(id);
      });
    }
  };

  /**
   * Arrastrar con el ratón (ordenador): se suelta en una categoría, en «Hoy» o en un día del calendario.
   * Si la tarea está seleccionada junto a otras, se mueven todas.
   */
  function attachDragDrop(node, t) {
    node.draggable = true;
    node.addEventListener('dragstart', function (e) {
      if (!e.dataTransfer) return;
      var many = W.Select && W.Select.has(t.id) && W.Select.count() > 1 ? W.Select.ids() : null;
      e.dataTransfer.setData(W.Sidebar.DRAG_TYPE, many ? many.join(',') : t.id);
      e.dataTransfer.setData('text/plain', many ? many.length + ' tareas' : t.text);
      e.dataTransfer.effectAllowed = 'move';
      if (many) {
        // Imagen de arrastre con el número de tareas
        var ghost = U.el('div.drag-ghost', { text: U.plural(many.length, 'tarea', 'tareas') });
        document.body.appendChild(ghost);
        try { e.dataTransfer.setDragImage(ghost, 16, 16); } catch (err) { /* sin imagen propia */ }
        setTimeout(function () { if (ghost.parentNode) ghost.parentNode.removeChild(ghost); }, 0);
        U.$$('.task.selected').forEach(function (li) { li.classList.add('drag-src'); });
      } else node.classList.add('drag-src');
      requestAnimationFrame(function () { document.body.classList.add('dnd'); });
    });
    node.addEventListener('dragend', function () {
      U.$$('.task.drag-src').forEach(function (li) { li.classList.remove('drag-src'); });
      document.body.classList.remove('dnd');
    });
  }

  /** Menú del botón derecho con varias tareas seleccionadas */
  function bulkMenu(at) {
    var n = W.Select.count();
    W.Menu.open(at, [
      { value: 'complete', label: W.t('Completar las {n}', { n: n }), icon: 'check' },
      { value: 'today', label: W.t('Todas para hoy'), icon: 'sun', gap: true },
      { value: 'tomorrow', label: W.t('Todas para mañana'), icon: 'calendar' },
      { value: 'duplicate', label: W.t('Duplicar'), icon: 'layers', gap: true },
      { value: 'delete', label: W.t('Eliminar las {n}', { n: n }), icon: 'trash', destructive: true, gap: true }
    ], { title: U.plural(n, 'tarea seleccionada', 'tareas seleccionadas') }).then(function (v) {
      var A = W.Select.actions, td = U.today();
      if (v === 'complete') A.complete();
      else if (v === 'today') A.apply({ date: td }, W.t('para hoy'), 'sun');
      else if (v === 'tomorrow') A.apply({ date: U.addDays(td, 1) }, W.t('para mañana'), 'calendar');
      else if (v === 'duplicate') A.duplicate();
      else if (v === 'delete') A.remove();
    });
  }

  /** Línea de detalles: "Mañana, 10:30 · Trabajo · 1/3 · ↻" (lo que no aporta, no se muestra) */
  /** Nombre de la categoría con su punto de color (si se le eligió uno) */
  function listLabel(list) {
    var tint = list.tint && S().LIST_TINTS[list.tint];
    return U.el('span.m-list', [tint ? U.el('i.tint-dot', { style: { '--tint': tint.hex }, attrs: { 'aria-hidden': 'true' } }) : null, list.name]);
  }

  function metaLine(t, ctx, timeMeta) {
    var parts = [], st = S(), late = st.isOverdue(t);
    var showDay = t.date && (ctx === 'alerts' || (!(ctx === 'today' && t.date === U.today()) && ctx !== 'day'));
    // En el día del calendario la hora va en su columna; sin columna (móvil), aquí, como en Inicio
    var day = showDay ? U.fmtDay(t.date) : '', time = t.time && (ctx !== 'day' || timeMeta) ? U.fmtTime(t.time) : '';
    if (t.done && t.doneOn && ctx === 'done') { day = W.t('Completada {day}', { day: U.inline(U.fmtDay(t.doneOn)) }); time = ''; }
    var pt = !t.done && PRIO_TEXT[t.highlight];
    if (pt) parts.push(U.el('span.m-prio' + pt.cls, { text: pt.text }));
    // La que estás haciendo lo dice lo primero, con su contador
    var work = W.Doing.on() ? W.Doing.state(t) : st.isDoing(t) ? { text: W.t('En curso'), cls: '' } : null;
    if (work && work.cls === '.live') parts.unshift(U.el('span.m-doing.live', [U.el('i.dg-dot', { attrs: { 'aria-hidden': 'true' } }), U.el('span', { text: work.text }), W.Doing.counter(t)]));
    else if (work) parts.push(U.el('span.m-doing' + work.cls, { text: work.text }));
    if (day || time) parts.push(U.el('span' + (late ? '.late' : ''), [day + (day && time ? ', ' : ''), time ? U.el('span.m-num', { text: time }) : null]));
    var list = t.listId ? st.getList(t.listId) : null;
    if (list && ctx !== 'list') parts.push(listLabel(list));
    if (t.subtasks.length) parts.push(U.el('span.m-num', { text: t.subtasks.filter(function (s) { return s.done; }).length + '/' + t.subtasks.length }));
    // Lo que se le ha dedicado (si no lo dice ya «Haciendo» o «En pausa»)
    var spent = !work || !work.cls ? W.Doing.spent(t) : '';
    if (spent) parts.push(U.el('span.m-spent', { attrs: { title: W.t('Tiempo dedicado') } }, [U.icon('timer', 'xs'), spent]));
    var icons = [];
    if (ctx === 'alerts') icons = null;   // en Vencidas basta con la fecha resaltada
    else if (t.repeat !== 'none') icons.push(U.icon('repeat', 'xs'));
    if (icons && t.warn && !t.done) icons.push(U.icon('bell', 'xs'));
    if (icons && t.notes) icons.push(U.icon('note', 'xs'));
    if (icons && icons.length) parts.push(U.el('span.m-icons', icons));
    if (!parts.length) return null;
    var line = U.el('div.task-meta');
    // (Detrás de «Haciendo» no hay punto: en el móvil, lo demás va en la línea de debajo)
    parts.forEach(function (p, i) { if (i) line.appendChild(parts[i - 1].classList.contains('live') ? U.el('span.m-br') : U.el('span.sep', { text: '·' })); line.appendChild(p); });
    return line;
  }

  function attachSwipe(card, body, t) {
    var sx = 0, sy = 0, dx = 0, mode = null, id = null, bgR = null, bgL = null, limit = 96;
    var ensureBg = function () {
      if (bgR) return;
      bgR = U.el('div.task-swipe-bg.right', [U.icon(t.done ? 'reset' : 'check'), U.el('span', { text: t.done ? W.t('Pendiente') : W.t('Completar') })]);
      bgL = U.el('div.task-swipe-bg.left', [U.el('span', { text: W.t('Eliminar') }), U.icon('trash')]);
      card.insertBefore(bgL, body); card.insertBefore(bgR, bgL);
    };
    body.addEventListener('pointerdown', function (e) {
      // También se puede empezar a deslizar desde el círculo (un toque sin mover sigue completando)
      if (e.button > 0 || e.target.closest('button:not(.check)')) return;
      if (W.Select && W.Select.active()) return;   // seleccionando no se desliza
      sx = e.clientX; sy = e.clientY; dx = 0; mode = 'pending'; id = e.pointerId;
    });
    body.addEventListener('pointermove', function (e) {
      if (!mode || e.pointerId !== id) return;
      var mx = e.clientX - sx, my = e.clientY - sy;
      if (mode === 'pending') {
        if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.4) {
          mode = 'drag'; ensureBg(); card.classList.add('dragging');
          limit = Math.min(110, card.offsetWidth * 0.28);
          try { body.setPointerCapture(id); } catch (err) { /* sin captura */ }
        } else if (Math.abs(my) > 10) { mode = null; return; } else return;
      }
      dx = mx;
      body.style.transform = 'translate3d(' + (dx * (Math.abs(dx) > limit ? 0.6 : 1)) + 'px,0,0)';
      bgR.style.visibility = dx > 0 ? 'visible' : 'hidden';
      bgL.style.visibility = dx < 0 ? 'visible' : 'hidden';
      var armR = dx > limit, armL = dx < -limit;
      if (armR !== bgR.classList.contains('armed') || armL !== bgL.classList.contains('armed')) W.Audio.select();
      bgR.classList.toggle('armed', armR); bgL.classList.toggle('armed', armL);
    });
    var end = function (e) {
      if (!mode || (e && e.pointerId !== id)) return;
      var wasDrag = mode === 'drag';
      mode = null;
      card.classList.remove('dragging');
      if (!wasDrag) return;
      card._swiped = true;
      setTimeout(function () { card._swiped = false; }, 60);
      if (dx > limit) {
        body.style.transform = '';
        var chk = card.querySelector('.check');
        chk.classList.toggle('on', !t.done);
        Actions.toggle(t.id, true);
        if (W.Tips) W.Tips.mark('swipe');
      } else if (dx < -limit) {
        body.style.transform = 'translate3d(-110%,0,0)';
        setTimeout(function () { Actions.remove(t.id); }, 200);
      } else {
        body.style.transform = '';
      }
    };
    body.addEventListener('pointerup', end);
    body.addEventListener('pointercancel', end);
  }

  /** create(tarea, { ctx: 'today'|'list'|'day'|'alerts'|'done', swipe, postpone, time, timeMeta }) */
  function create(t, opts) {
    opts = opts || {};
    var doing = S().isDoing(t), running = W.Doing.is(t);
    var extra = [PRIO_NAME[t.highlight], running ? W.t('haciendo') : doing ? W.t('en curso') : ''].filter(Boolean).join(', ');
    var check = U.el('button.check' + (PRIO_CLS[t.highlight] || '') + (t.done ? '.on' : '') + (doing ? '.doing' : ''), {
      attrs: { 'aria-label': (t.done ? W.t('Marcar como pendiente: {task}', { task: t.text }) : W.t('Completar: {task}', { task: t.text })) + (extra ? ' (' + extra + ')' : ''), 'aria-pressed': t.done ? 'true' : 'false' }
    });
    check.appendChild(U.svg('svg', { viewBox: '0 0 24 24' }, [U.svg('path', { d: W.Next.on() ? W.Mark.TICK : 'm5 12.6 4.5 4.5L19 7.6' })]));
    var title = U.el('span.task-title', { text: t.text });
    var main = U.el('div.task-main', [title]);
    var meta = metaLine(t, opts.ctx, opts.timeMeta);
    if (meta) main.appendChild(meta);
    var trail = [];
    if (PRIO_NAME[t.highlight] && !t.done) trail.push(W.UI.prio(t.highlight));
    if (opts.postpone && !t.done) {
      trail.push(U.el('button.btn.xs.soft', { text: W.t('Posponer'), on: { click: function (e) { e.stopPropagation(); Actions.postpone(t.id, e.currentTarget); } } }));
    }
    // Empezarla (en Inicio y, en el ordenador, al pasar por encima en cualquier lista) o pausarla
    if (W.Doing.on() && !t.done && (running || opts.ctx === 'today' || W.Layout.desktop)) trail.push(W.Doing.button(t, opts.ctx !== 'today'));
    var body = U.el('div.task-body', [
      opts.time !== undefined ? U.el('span.tl-time', { text: opts.time }) : null,
      check, main,
      trail.length ? U.el('div.task-trail', trail) : null
    ]);
    var node = U.el('li.task' + (t.done ? '.is-done' : '') + (doing ? '.doing' : '') + (running ? '.running' : '') + (S().isOverdue(t) ? '.overdue' : '') + (W.Select && W.Select.has(t.id) ? '.selected' : ''), { attrs: { 'data-id': t.id } }, [body]);
    body.setAttribute('tabindex', '-1');
    node.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      // En el móvil, mantener pulsada una tarea empieza a seleccionar
      if (!W.Layout.desktop) { W.Select.start(t.id); return; }
      if (W.Select.has(t.id) && W.Select.count() > 1) { bulkMenu({ x: e.clientX, y: e.clientY }); return; }
      Actions.menu(t.id, { x: e.clientX, y: e.clientY });
    });

    var moved = function (e) { return node._down && Math.abs(e.clientX - node._down[0]) + Math.abs(e.clientY - node._down[1]) > 12; };
    var lp = null, letGo = function () { clearTimeout(lp); lp = null; };
    body.addEventListener('pointerdown', function (e) {
      node._down = [e.clientX, e.clientY];
      // Pulsación larga con el dedo (en sistemas que no la avisan como menú contextual)
      clearTimeout(lp);
      if (e.pointerType === 'touch' && !W.Layout.desktop) lp = setTimeout(function () { if (!node.classList.contains('dragging')) W.Select.start(t.id); }, 560);
    }, true);
    body.addEventListener('pointermove', function (e) { if (lp && moved(e)) letGo(); });
    // Si llega un cambio y la lista se redibuja con el dedo puesto, a esta tarjeta solo le siguen llegando los avisos «touch»
    body.addEventListener('touchmove', function (e) { if (lp && moved(e.touches[0])) letGo(); }, { passive: true });
    ['pointerup', 'pointercancel', 'pointerleave', 'touchend', 'touchcancel'].forEach(function (ev) { body.addEventListener(ev, letGo); });
    check.addEventListener('click', function (e) {
      e.stopPropagation();
      if (moved(e)) return;
      if (!W.Layout.desktop && W.Select.active()) { W.Select.toggle(t.id); return; }
      check.classList.toggle('on', !t.done);
      check.classList.remove('pop'); void check.offsetWidth; check.classList.add('pop');
      Actions.toggle(t.id, true);
    });
    body.addEventListener('click', function (e) {
      if (node._swiped || moved(e)) return;
      if (W.Select && W.Select.click(e, t.id)) return;
      W.Editor.open(t.id);
    });
    // Con ratón se arrastra a otro sitio; con el dedo se desliza para completar o eliminar
    if (W.Layout && W.Layout.desktop) { if (!t.done) attachDragDrop(node, t); }
    else if (opts.swipe !== false) attachSwipe(node, body, t);
    return node;
  }

  /** Lista agrupada de tareas */
  function list(tasks, opts) {
    var ul = U.el('ul.task-list');
    var frag = document.createDocumentFragment();
    tasks.forEach(function (t) { frag.appendChild(create(t, typeof opts === 'function' ? opts(t) : opts)); });
    ul.appendChild(frag);
    return ul;
  }

  W.TaskCard = { create: create, list: list, actions: Actions, metaLine: metaLine, listLabel: listLabel };
})(window.Whider);
