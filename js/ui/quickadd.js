/**
 * WHIDER · Creación rápida de tareas (botón + del dock).
 * La tarea se escribe en una línea — "Llamar a Ana mañana a las 10 #trabajo !!" — y se detectan
 * la fecha, la hora, la lista, la prioridad y la repetición. Con Intro se añade y queda listo
 * para la siguiente; "Más detalles" abre el editor completo con lo escrito.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  var current = null;
  var KIND_ICON = { date: 'calendar', time: 'clock', list: 'list', prio: 'flag', repeat: 'repeat' };

  function dayLabel(ds) {
    if (!ds) return W.t('Sin fecha');
    var td = U.today();
    return ds === td ? W.t('Hoy') : ds === U.addDays(td, 1) ? W.t('Mañana') : U.fmtShort(ds);
  }

  function chip(icon, label, on, onTap, extra) {
    var b = U.el('button.chip' + (on ? '.on' : ''), { attrs: { type: 'button' } }, [extra || U.icon(icon), U.el('span', { text: label })]);
    b.addEventListener('click', function () { onTap(b); });
    return b;
  }

  /**
   * Los botones con lo que se puede decir de la tarea que se escribe. Lo que se elige con uno manda sobre lo que diga el texto.
   * chipRow({ value: fn(k), set: fn(k, v), days: fn(repeat), kinds, done }) → { el, draw }
   *  - kinds: cuáles y en qué orden (todos). done: al terminar de elegir (para volver al campo)
   */
  function chipRow(o) {
    var st = S(), chips = U.el('div.chips'), value = o.value, done = o.done || function () {};
    var draw = function () {
      var back = W.UI.trail();
      U.clear(chips);
      var date = value('date'), time = value('time'), listId = value('listId'), hl = value('highlight'), repeat = value('repeat');
      var l = listId ? st.getList(listId) : null, made = {};
      made.date = function () {
        return chip('calendar', dayLabel(date), !!date, function (b) {
          var opts = [{ value: U.today(), label: W.t('Hoy'), icon: 'sun' }, { value: U.addDays(U.today(), 1), label: W.t('Mañana'), icon: 'calendar' },
            { value: U.addDays(U.today(), (8 - new Date().getDay()) % 7 || 7), label: W.t('Próximo lunes'), icon: 'week' },
            { value: '', label: W.t('Sin fecha'), icon: 'inbox' }, { value: 'pick', label: W.t('Elegir día…'), icon: 'today', gap: true }];
          W.Menu.open(b, opts.map(function (x) { return Object.assign({ on: x.value === (date || '') }, x); })).then(function (v) {
            if (v === undefined) return;
            if (v === 'pick') { pickDate(date, function (ds) { o.set('date', ds); draw(); done(); }); return; }
            o.set('date', v || null); if (!v) o.set('time', null); draw(); done();
          });
        });
      };
      // Con lo nuevo, con el selector de WHIDER (js/ui/timepicker.js); si no, con el del sistema
      made.time = function () {
        return W.Next.on() ? chip('clock', time ? U.fmtTime(time) : W.t('Hora'), !!time, function (b) {
          W.UI.pickTime({ anchor: b, value: value('time'), date: value('date'), clear: value('time') ? W.t('Quitar la hora') : '', onPick: function (hm) { setTime(hm, b); } });
        }) : systemTime(time);
      };
      made.list = function () {
        return chip(l ? W.Lists.icon(l) : 'list', l ? l.name : o.kinds ? W.t('Categoría') : W.t('Sin categoría'), !!l, function (b) {
          W.Menu.open(b, [{ value: '', label: W.t('Sin categoría'), on: !l }].concat(st.lists.map(function (x) { return { value: x.id, label: x.name, on: x.id === listId }; })))
            .then(function (v) { if (v !== undefined) { o.set('listId', v || null); draw(); done(); } });
        });
      };
      made.prio = function () {
        var prio = W.Editor.PRIO_OPTS.filter(function (x) { return x.value === hl; })[0] || W.Editor.PRIO_OPTS[0];
        return chip('flag', hl === 'none' ? W.t('Prioridad') : prio.label, hl !== 'none', function (b) {
          W.Menu.open(b, W.Editor.PRIO_OPTS.map(function (x) { return Object.assign({ prio: x.value }, x, { on: x.value === hl }); }))
            .then(function (v) { if (v) { o.set('highlight', v); draw(); done(); } });
        }, hl !== 'none' ? W.UI.prio(hl) : null);
      };
      made.repeat = function () {
        return chip('repeat', repeat === 'none' ? W.t('Repetir') : W.Schema.repeatLabel({ repeat: repeat, days: o.days(repeat) }, st.settings.weekStart), repeat !== 'none', function (b) {
          W.Menu.open(b, Object.keys(st.REPEATS).map(function (k) { return { value: k, label: k === 'none' ? W.t('Nunca') : st.REPEATS[k], on: k === repeat }; }))
            .then(function (v) { if (v) { o.set('repeat', v); draw(); done(); } });
        });
      };
      (o.kinds ? o.kinds() : ['date', 'time', 'list', 'prio', 'repeat']).forEach(function (k) { var b = made[k](); b.setAttribute('data-kind', k); chips.appendChild(b); });
      back();
    };

    /**
     * Pone la hora elegida. Cada toque en el selector (y cada número que se escribe en él) ya es un cambio: los botones se
     * ponen al día sin volver a crearlos, porque el selector se cerraría a medio elegir («10:03» en vez de «10:30»)
     */
    var setTime = function (hm, timeChip) {
      var dayChip = chips.querySelector('[data-kind="date"]');
      o.set('time', hm || null);
      timeChip.querySelector('span').textContent = hm ? U.fmtTime(hm) : W.t('Hora');
      timeChip.classList.toggle('on', !!hm);
      if (!hm || value('date')) return;
      o.set('date', U.today());
      if (!dayChip) return;
      dayChip.querySelector('span').textContent = dayLabel(U.today());
      dayChip.classList.add('on');
    };
    var systemTime = function (time) {
      var timeChip = U.el('span.chip' + (time ? '.on' : ''), [U.icon('clock'), U.el('span', { text: time ? U.fmtTime(time) : W.t('Hora') })]);
      var ti = U.el('input.overlay-input', { attrs: { type: 'time', 'aria-label': W.t('Hora') } });
      ti.value = time || '';
      ti.addEventListener('click', function () { try { if (ti.showPicker) ti.showPicker(); } catch (e) { /* lo abre el sistema */ } });
      ti.addEventListener('change', function () { setTime(ti.value, timeChip); });
      timeChip.appendChild(ti);
      return timeChip;
    };
    return { el: chips, draw: draw };
  }
  function pickDate(cur, onPick) {
    var picker = W.UI.datePicker(cur || U.today(), function (ds) { onPick(ds); ps.close(); });
    var ps = W.Sheet.open({ title: W.t('Elegir día'), body: [U.el('div.group', [U.el('div.cell.col', [picker])])] });
  }

  var QuickAdd = {
    isOpen: function () { return !!current; },

    /**
     * Campo para añadir sin abrir nada (ordenador): se escribe, Intro y queda creada.
     * Entiende fecha, hora, #lista y prioridad; lo que no se escriba sale de `preset`.
     */
    inline: function (preset, placeholder) {
      if (W.Next.on()) return QuickAdd.line({ preset: preset, placeholder: placeholder });
      var st = S();
      var input = U.el('input', { attrs: { type: 'text', maxlength: 200, placeholder: placeholder || W.t('Añadir una tarea…'), enterkeyhint: 'done', 'aria-label': placeholder || W.t('Añadir una tarea') } });
      // Lo escrito a medias (uno por lista) sigue ahí al repintar o al volver
      var drafts = st.ui.drafts, key = 'add:' + (placeholder || '');
      input.value = drafts[key] || '';
      input.addEventListener('input', function () { drafts[key] = input.value; });
      var add = function () {
        var raw = input.value.trim();
        if (!raw) return;
        var p = W.Parse.task(raw, { lists: st.lists });
        if (!p.text) return;
        // Vacío desde ya: un doble Intro no la añade dos veces (la pantalla tarda un instante en volver a pintarse)
        input.value = drafts[key] = '';
        st.addTask({
          text: p.text, date: p.date !== undefined ? p.date : (preset.date !== undefined ? preset.date : null),
          time: p.time || null, listId: p.listId || preset.listId || st.defaultListId(),
          highlight: p.highlight || preset.highlight || 'none', repeat: p.repeat || preset.repeat || 'none', days: p.days,
          warn: st.settings.defaultWarn, notes: '', subtasks: []
        });
        W.Audio.vibrate([8]);
        // La pantalla se vuelve a pintar: el foco vuelve al campo para seguir escribiendo
        var sel = '.screen.active .inline-add input', release = U.holdKeyboard();
        requestAnimationFrame(function () { requestAnimationFrame(function () { var i = U.$(sel); if (i) i.focus(); release(); }); });
      };
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      return U.el('label.inline-add', [U.icon('plus'), input, U.el('span.ia-hint', [U.el('kbd', { text: W.t('Intro') })])]);
    },

    /**
     * La línea para apuntar (con lo nuevo, en Inicio, Tareas y Calendario): se escribe y, con Intro, queda creada y lista para la
     * siguiente. Debajo, lo que ha entendido —el día, la hora, la importancia y la categoría—, que ahí mismo se cambia; sin nada
     * escrito no está.
     * line({ preset: { date, listId, highlight, repeat }, placeholder, label, here: fn(tarea) })
     *  - here: si la tarea creada se ve en la pantalla (si no, se dice dónde ha quedado)
     */
    line: function (o) {
      var st = S(), preset = o.preset || {}, label = o.label || o.placeholder || W.t('Nueva tarea');
      var base = { date: preset.date !== undefined ? preset.date : null, time: null, listId: preset.listId || st.defaultListId(), highlight: preset.highlight || 'none', repeat: preset.repeat || 'none' };
      // Lo escrito y lo elegido a medias (uno por sitio) siguen ahí al repintar o al volver
      var key = 'line:' + label, d = st.ui.drafts[key] || (st.ui.drafts[key] = { text: '', manual: {}, open: false }), parsed = null;
      var value = function (k) { return d.manual[k] !== undefined ? d.manual[k] : parsed && parsed[k] !== undefined ? parsed[k] : base[k]; };
      var read = function () { var raw = input.value.trim(); parsed = raw ? W.Parse.task(raw, { lists: st.lists }) : null; return parsed; };
      var input = U.el('input', { attrs: { type: 'text', maxlength: 200, autocomplete: 'off', placeholder: o.placeholder || W.t('Añade algo por hacer'), enterkeyhint: 'done', 'aria-label': label } });
      input.value = d.text;
      var row = chipRow({
        value: value, set: function (k, v) { d.manual[k] = v; }, days: function (repeat) { return parsed && parsed.repeat === repeat ? parsed.days : null; },
        // La repetición solo si se ha escrito: las rutinas tienen su sitio
        kinds: function () { return ['date', 'time', 'prio'].concat(st.lists.length ? ['list'] : [], value('repeat') !== 'none' ? ['repeat'] : []); },
        done: function () { if (!W.Sheet.isOpen()) input.focus(); }
      });
      var busy = function () { return !!input.value.trim() || Object.keys(d.manual).length > 0 || box.contains(document.activeElement) || W.Sheet.isOpen(); };
      var settle = function () { d.open = busy(); box.classList.toggle('open', d.open); };
      var add = function () {
        var p = read();
        if (!p || !p.text) { input.focus(); return; }
        var f = { text: p.text, date: value('date'), time: value('time'), listId: value('listId'), highlight: value('highlight'), repeat: value('repeat'),
          days: p.repeat && p.repeat === value('repeat') ? p.days : undefined, warn: st.settings.defaultWarn, notes: '', subtasks: [] };
        if (f.time && !f.date) f.date = U.today();
        // Vacía desde ya: un doble Intro no la añade dos veces (la pantalla tarda un instante en volver a pintarse)
        input.value = '';
        st.ui.drafts[key] = d = { text: '', manual: {}, open: true };
        var t = st.addTask(f);
        W.Audio.vibrate([8]);
        if (t && o.here && !o.here(t)) W.Toast.show({ text: t.date ? W.t('Apuntada: {day}', { day: U.inline(dayLabel(t.date)) }) : W.t('Apuntada, sin fecha'), icon: 'check', action: { label: W.t('Abrir'), fn: function () { W.Editor.open(t.id); } } });
        // La pantalla se vuelve a pintar: el foco vuelve al campo para seguir escribiendo
        var release = U.holdKeyboard();
        requestAnimationFrame(function () { requestAnimationFrame(function () { var i = U.$('.screen.active .al input'); if (i) i.focus(); release(); }); });
      };
      input.addEventListener('input', function () { d.text = input.value; read(); settle(); row.draw(); });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      var box = U.el('div.al' + (d.open ? '.open' : ''), [
        U.el('div.al-row', [U.icon('plus'), input, U.el('button.al-send', { attrs: { type: 'button', 'aria-label': W.t('Añadir'), title: W.t('Añadir (Intro)') }, on: { click: add } }, [U.icon('arrow-up')])]),
        U.el('div.al-more', [U.el('div', [row.el])])
      ]);
      box.addEventListener('focusin', settle);
      // Al salir se pliega, pero nunca a medio clic: lo de debajo se movería justo cuando lo estás tocando
      box.addEventListener('focusout', function () { setTimeout(function () { W.UI.afterPress(settle); }, 0); });
      read();
      row.draw();
      return box;
    },

    /** open({ date, time, listId, highlight, repeat }) — valores de partida según la pantalla */
    open: function (preset) {
      if (current) return current;
      preset = preset || {};
      var st = S();
      var base = {
        date: preset.date !== undefined ? preset.date : st.settings.newTaskDate === 'none' ? null : U.today(),
        time: preset.time || null,
        listId: preset.listId || st.defaultListId(),
        highlight: preset.highlight || 'none',
        repeat: preset.repeat || 'none'
      };
      if (base.listId && !st.getList(base.listId)) base.listId = null;
      var manual = {};          // lo que el usuario fijó con los botones (manda sobre lo detectado)
      var ignore = {};          // detecciones descartadas
      var parsed = null, added = 0;

      var input = U.el('textarea.qa-input', { attrs: { rows: 1, maxlength: 200, placeholder: preset.placeholder || W.t('Escribe una tarea'), enterkeyhint: 'send', 'aria-label': W.t('Nueva tarea') } });
      var detected = U.el('div.qa-detected', { attrs: { 'aria-live': 'polite' } });
      var help = U.el('p.qa-help', [W.t('Ej.: '), U.el('code', { text: W.t('Llamar a Ana mañana a las 10 #trabajo !!') }), U.el('br'),
        W.t('Fecha y hora en el texto · # categoría · ! a !!! prioridad · «cada semana» repite.')]);
      var addedNote = U.el('span.qa-added');
      var addBtn = U.el('button.btn.primary', { text: W.t('Añadir'), on: { click: function () { submit(true); } } });

      var value = function (k) {
        if (manual[k] !== undefined) return manual[k];
        if (parsed && parsed[k] !== undefined) return parsed[k];
        return base[k];
      };
      var autosize = function () { input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px'; };

      var reparse = function () {
        parsed = input.value.trim() ? W.Parse.task(input.value, { lists: st.lists, ignore: ignore }) : null;
        U.clear(detected);
        (parsed ? parsed.found : []).forEach(function (f) {
          detected.appendChild(U.el('span.qa-tag', [U.icon(KIND_ICON[f.kind] || 'note'), f.label,
            U.el('button', { attrs: { 'aria-label': W.t('Descartar {label}', { label: f.label }), type: 'button' }, on: { click: function () { ignore[f.key] = true; reparse(); input.focus(); } } }, [U.icon('close')])]));
        });
        help.style.display = input.value.trim() ? 'none' : '';
        addBtn.disabled = !input.value.trim();
        drawChips();
      };

      var row = chipRow({
        value: value, set: function (k, v) { manual[k] = v; },
        days: function (repeat) { return parsed && parsed.repeat === repeat ? parsed.days : null; }
      }), chips = row.el, drawChips = row.draw;

      /** Crea la tarea; con `close`, cierra al terminar (si no, queda lista para la siguiente) */
      var submit = function (close) {
        var raw = input.value.trim();
        if (!raw) { if (close) sheet.close(); return; }
        var p = W.Parse.task(raw, { lists: st.lists, ignore: ignore });
        var fields = {
          text: p.text, date: value('date'), time: value('time'), listId: value('listId'),
          highlight: value('highlight'), repeat: value('repeat'), days: p.repeat && p.repeat === value('repeat') ? p.days : undefined, warn: st.settings.defaultWarn, notes: '', subtasks: []
        };
        if (fields.time && !fields.date) fields.date = U.today();
        var t = st.addTask(fields);
        if (!t) return;
        added++;
        W.Audio.vibrate([8]);
        if (t.warn && t.date && W.Notify.permission() === 'default') W.Notify.request();
        if (close) { sheet.close(); W.Toast.show({ text: W.t('Tarea añadida: {text}', { text: t.text }), type: 'success', icon: 'check' }); return; }
        input.value = ''; manual = {}; ignore = {}; autosize(); reparse();
        addedNote.textContent = U.plural(added, 'tarea añadida', 'tareas añadidas');
        input.focus();
      };

      input.addEventListener('input', function () { autosize(); reparse(); });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !W.UI.shiftEnter(e)) { e.preventDefault(); submit(false); } });

      var more = U.el('button.btn.ghost', { text: W.t('Más detalles'), on: { click: function () {
        var raw = input.value.trim(), p = raw ? W.Parse.task(raw, { lists: st.lists, ignore: ignore }) : { text: '' };
        var draft = { text: p.text || '', date: value('date'), time: value('time'), listId: value('listId'), highlight: value('highlight'), repeat: value('repeat'), days: p.repeat && p.repeat === value('repeat') ? p.days : undefined };
        sheet.close();
        setTimeout(function () { W.Editor.open(null, draft); }, 300);
      } } });

      var sheet = W.Sheet.open({
        title: W.t('Nueva tarea'), className: 'quick-add',
        body: [U.el('div.qa-box', [input, detected]), chips, help, addedNote],
        foot: [more, addBtn],
        guard: function () { return !!input.value.trim(); }, discard: W.t('¿Descartar la tarea nueva?'),
        onClose: function () { current = null; var f = document.getElementById('fab'); if (f) f.classList.remove('open'); }
      });
      current = sheet;
      var fab = document.getElementById('fab');
      if (fab) fab.classList.add('open');
      reparse();
      U.focusLater(input, W.Layout.desktop ? 30 : 380);
      return sheet;
    }
  };

  W.QuickAdd = QuickAdd;
})(window.Whider);
