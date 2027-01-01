/**
 * WHIDER · Elegir la hora, con el mismo aspecto que el calendario con el que se elige el día (desde la 2.0, en lugar del
 * selector de cada navegador o de cada móvil, que era distinto en todos).
 *
 * El día entero a la vista, en cuatro filas de seis horas —madrugada, mañana, tarde y noche—, y debajo los minutos, de cinco en
 * cinco: un toque para la hora y otro, si hace falta, para los minutos. Con el reloj de 12 horas cada fila es también su a. m. o
 * p. m., así que no hay nada más que elegir. Las horas que no son redondas («17:23») se escriben en la hora grande de arriba.
 *
 * La hora de ahora lleva un aro (como hoy en el calendario) y las que ya han pasado van en gris. Si ese día ya tienes algo a una
 * hora, debajo sale un punto con el color de su importancia.
 *
 *  - W.UI.timePicker(value, onChange, { date, skip, plain, onDone }) → el selector, para ponerlo donde haga falta (en el editor).
 *    `date`: función que da el día; `skip`: la tarea que se está cambiando, que no sale en los puntos; `plain`: solo la hora, sin
 *    nada que dependa del día (las horas de silencio, o varias tareas de días distintos).
 *  - W.UI.pickTime({ anchor, value, … }) → lo mismo en un panel junto al botón (ordenador) o en una hoja (móvil).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  /** Las partes del día: una fila de seis horas cada una */
  var PARTS = [W.t('madrugada'), W.t('mañana'), W.t('tarde'), W.t('noche')].map(U.cap);
  var STEP = 5;

  function hm(h, m) { return U.pad(h) + ':' + U.pad(m); }
  function split(v) { return v ? { h: +v.slice(0, 2), m: +v.slice(3, 5) } : null; }

  /** Lo que ya tienes ese día, por horas (también lo que se repite y lo de tus calendarios): { 17: [{ text, rank, kind }] } */
  function busy(date, skip) {
    var st = S(), out = {};
    if (!date) return out;
    var put = function (time, text, prio) {
      var h = +time.slice(0, 2);
      (out[h] = out[h] || []).push({ text: text, prio: prio, rank: (st.PRIORITIES[prio] || { rank: 3 }).rank });
    };
    st.tasks.forEach(function (t) {
      if (t.done || !t.time || t.id === skip) return;
      if (t.date === date || (t.date && t.date < date && st.occurrences(t, date, date, 1).length)) put(t.time, t.text, t.highlight);
    });
    var ev = W.Calendars ? W.Calendars.byDate(date, date)[date] : null;
    (ev || []).forEach(function (e) { if (!e.allDay && e.time) put(e.time, W.CalSubs ? W.CalSubs.title(e) : e.title || '', 'none'); });
    Object.keys(out).forEach(function (h) { out[h].sort(function (a, b) { return a.rank - b.rank; }); });
    return out;
  }

  /** Cuánto falta (si es hoy) o qué día es: se lee junto a la hora */
  function when(value, date) {
    if (!value) return '';
    var td = U.today();
    if (date && date !== td) return U.fmtDay(date);
    var ms = U.deadlineTs(td, value) - Date.now();
    return ms > 0 ? U.cap(U.fmtRel(ms)) : W.t('Ya ha pasado');
  }

  function timePicker(value, onChange, o) {
    o = o || {};
    var h12 = S().settings.timeFormat === '12';
    var cur = split(value), now = new Date();
    var dateOf = function () { return o.date ? o.date() : null; };

    /* ---------- La hora escrita ---------- */
    var field = function (label) {
      return U.el('input.clk-field', { attrs: { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 2, autocomplete: 'off', placeholder: '––', 'aria-label': label } });
    };
    var fh = field(W.t('Hora')), fm = field(U.cap(W.t('minutos')));
    var half = h12 ? ['a', 'p'].map(function (k, i) {
      return U.el('button', { attrs: { type: 'button', 'aria-pressed': 'false' }, text: U.fmtHour(i * 12).replace(/^\d+\s*/, ''),
        on: { click: function () { var c = cur || { h: 0, m: 0 }; W.Audio.select(); set(c.h % 12 + i * 12, c.m); } } });
    }) : [];
    var note = U.el('span.clk-note');

    /* ---------- Las horas y los minutos ---------- */
    var hours = [], mins = [], grid = U.el('div.clk-grid');
    var cell = function (text, onTap) {
      var dots = U.el('span.cal-dots');
      var b = U.el('button.clk-n', { attrs: { type: 'button', tabindex: '-1', 'aria-pressed': 'false' }, on: { click: function () { W.Audio.select(); onTap(); } } }, [U.el('span.cal-num', { text: text }), dots]);
      b._dots = dots;
      return b;
    };
    PARTS.forEach(function (name, p) {
      grid.appendChild(U.el('span.clk-lbl', { text: name, attrs: { 'aria-hidden': 'true' } }));
      for (var i = 0; i < 6; i++) (function (h) {
        var b = cell(h12 ? String(h % 12 || 12) : U.pad(h), function () { set(h, cur ? cur.m : 0); });
        hours.push(b); grid.appendChild(b);
      })(p * 6 + i);
    });
    grid.appendChild(U.el('span.clk-rule', { attrs: { 'aria-hidden': 'true' } }));
    for (var i = 0; i < 60; i += STEP) (function (m) {
      if (m % 30 === 0) grid.appendChild(U.el('span.clk-lbl', { text: m ? '' : U.cap(W.t('minutos')), attrs: { 'aria-hidden': 'true' } }));
      var b = cell(U.pad(m), function () { set(cur ? cur.h : nextHour(), m); });
      b.classList.add('min');
      mins.push(b); grid.appendChild(b);
    })(i);

    function nextHour() { return o.plain || (dateOf() && dateOf() !== U.today()) ? 9 : Math.min(23, new Date().getHours() + 1); }

    /* ---------- Cambiarla ---------- */
    function set(h, m) {
      if (cur && cur.h === h && cur.m === m) return;
      cur = { h: h, m: m };
      paint();
      onChange(hm(h, m));
    }
    /** Lo escrito en cada campo, mientras no se esté escribiendo en él */
    function write(el, text) { if (document.activeElement !== el) el.value = text; }
    function shownHour() { return h12 ? String(cur.h % 12 || 12) : U.pad(cur.h); }
    function paint() {
      write(fh, cur ? shownHour() : ''); write(fm, cur ? U.pad(cur.m) : '');
      half.forEach(function (b, i) { var on = !!cur && (cur.h >= 12 ? 1 : 0) === i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      mark(hours, cur ? cur.h : -1, nextHour());
      mark(mins, cur && cur.m % STEP === 0 ? cur.m / STEP : -1, 0);
      note.textContent = o.plain ? '' : when(cur ? hm(cur.h, cur.m) : null, dateOf());
    }
    /** El elegido, relleno. Con el tabulador se entra en él (o en el de partida) y las flechas mueven por los demás */
    function mark(list, on, start) {
      var held = list.indexOf(document.activeElement);
      list.forEach(function (b, i) {
        b.classList.toggle('selected', i === on);
        b.setAttribute('aria-pressed', i === on ? 'true' : 'false');
        b.tabIndex = i === (held >= 0 ? held : on >= 0 ? on : start) ? 0 : -1;
      });
    }
    /** Lo que depende del día: los puntos, la hora de ahora y las que ya han pasado */
    function drawDay() {
      var date = dateOf(), td = U.today(), today = !o.plain && (!date || date === td), all = o.plain ? {} : busy(date || td, o.skip);
      now = new Date();
      hours.forEach(function (b, h) {
        var list = all[h] || [], top = list[0];
        b.classList.toggle('today', today && h === now.getHours());
        b.classList.toggle('past', today ? h < now.getHours() : !o.plain && date < td);
        U.clear(b._dots);
        list.slice(0, 3).forEach(function (x) { b._dots.appendChild(U.el('i' + (x.prio && x.prio !== 'none' ? '.imp-' + x.prio : ''))); });
        var names = list.map(function (x) { return x.text; }).join(' · ');
        b.title = names;
        b.setAttribute('aria-label', U.fmtHour(h) + (top ? ', ' + W.t('ya tienes: {names}', { names: names }) : ''));
      });
    }
    mins.forEach(function (b, i) { b.setAttribute('aria-label', U.plural(i * STEP, 'minuto', 'minutos')); });

    /* ---------- Con el teclado ---------- */
    grid.addEventListener('keydown', function (e) {
      var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 }[e.key];
      if (!step) return;
      var all = hours.concat(mins), i = all.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      var b = all[i + step];
      if (!b) return;
      (hours.indexOf(b) >= 0 ? hours : mins).forEach(function (x) { x.tabIndex = x === b ? 0 : -1; });
      b.focus();
    });
    /** La hora que dicen los números escritos (con el reloj de 12 horas, en la mitad del día que esté puesta) */
    function toHour(n) { return !h12 ? n : n % 12 + (cur && cur.h >= 12 ? 12 : 0); }
    // Al entrar en un campo se selecciona todo, un instante después (el propio clic pone el cursor). Si ya se está escribiendo,
    // no: con prisa, esa selección tardía borraría el número recién escrito
    var wait = 0;
    function soon(f) { clearTimeout(wait); wait = setTimeout(function () { wait = 0; if (document.activeElement === f) f.select(); }, 0); }
    function typing() { clearTimeout(wait); wait = 0; }
    fh.addEventListener('input', function () {
      typing();
      var t = fh.value.replace(/\D/g, ''), max = h12 ? 12 : 23, rest = '';
      // «25» no es una hora: es un 2 y el principio de los minutos
      if (t.length === 2 && +t > max) { rest = t[1]; t = t[0]; }
      fh.value = t;
      if (!t) return;
      set(toHour(+t), cur ? cur.m : 0);
      // Con dos números, o con uno que ya no puede llevar otro detrás, se pasa a los minutos
      if (t.length === 2 || rest || +t > Math.floor(max / 10)) { fm.focus(); if (rest) { fm.value = rest; typedMin(); fm.setSelectionRange(1, 1); } else fm.select(); }
    });
    function typedMin() {
      typing();
      var t = fm.value.replace(/\D/g, '');
      if (t.length === 2 && +t > 59) t = t[1];
      fm.value = t;
      if (t) set(cur ? cur.h : nextHour(), +t);
    }
    fm.addEventListener('input', typedMin);
    [fh, fm].forEach(function (f) {
      // Al entrar, todo seleccionado: lo que se escriba lo sustituye. También con otro toque en el campo donde ya se está, y al
      // escribir con el cursor detrás de los dos números (no caben más, y no entraría nada)
      f.addEventListener('focus', function () { soon(f); });
      f.addEventListener('click', function () { soon(f); });
      f.addEventListener('beforeinput', function (e) { if (e.data && (wait || (f.value.length > 1 && f.selectionStart === f.selectionEnd))) f.select(); typing(); });
      f.addEventListener('blur', paint);
      // «17:30» pegado entero, en cualquiera de los dos
      f.addEventListener('paste', function (e) {
        var m = /(\d{1,2})\s*[:.h]\s*(\d{2})\s*(a|p)?/i.exec((e.clipboardData && e.clipboardData.getData('text')) || '');
        if (!m || +m[1] > 23 || +m[2] > 59) return;
        e.preventDefault();
        var h = +m[1];
        if (m[3] && h <= 12) h = h % 12 + (/p/i.test(m[3]) ? 12 : 0);
        f.blur();
        set(h, +m[2]);
      });
      f.addEventListener('keydown', function (e) {
        var up = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
        if (up) {
          e.preventDefault();
          var t = ((cur ? cur.h * 60 + cur.m : nextHour() * 60) + up * (f === fh ? 60 : 1) + 1440) % 1440;
          set(Math.floor(t / 60), t % 60);
          f.value = f === fh ? shownHour() : U.pad(cur.m);
          f.select();
        } else if (e.key === 'Enter') {
          e.preventDefault(); f.blur();
          if (o.onDone) o.onDone();
        } else if (f === fh && (e.key === ':' || e.key === '.' || e.key === ' ')) { e.preventDefault(); fm.focus(); }
        else if (f === fm && e.key === 'Backspace' && !fm.value) { e.preventDefault(); fh.focus(); }
        else if (h12 && /^[ap]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); half[/p/i.test(e.key) ? 1 : 0].click(); }
      });
    });

    var wrap = U.el('div.clk', { attrs: { role: 'group', 'aria-label': W.t('Hora') } }, [
      U.el('div.clk-top', [fh, U.el('span.clk-colon', { text: ':', attrs: { 'aria-hidden': 'true' } }), fm, h12 ? U.el('span.clk-half', half) : null, note]),
      grid
    ]);
    /** Otra hora (o ninguna), otro día: se vuelve a dibujar lo que cambia */
    wrap.setValue = function (v) { cur = split(v); drawDay(); paint(); };
    drawDay(); paint();
    return wrap;
  }

  /**
   * pickTime({ anchor, title, value, date, skip, plain, onPick, clear, ok }) — en un panel junto a `anchor` (ordenador) o en una
   * hoja. Sin `ok`, cada cambio llega a onPick al momento. Con `ok` («Aplicar»), solo al pulsarlo. `clear` («Quitar la hora») añade
   * un botón para quedarse sin hora: onPick(null).
   */
  function pickTime(o) {
    var value = o.value || null, box = null;
    var close = function () { if (box) box.close(); };
    var done = function () { if (o.ok && !value) return; close(); if (o.ok) o.onPick(value); };
    var off = o.clear ? U.el('button.btn.ghost', { attrs: { type: 'button' }, text: o.clear, on: { click: function () { close(); o.onPick(null); } } }) : null;
    var yes = U.el('button.btn.primary', { attrs: { type: 'button' }, text: o.ok || W.t('Listo'), on: { click: done } });
    yes.disabled = !!o.ok && !value;
    var tp = timePicker(value, function (v) { value = v; yes.disabled = false; if (!o.ok) o.onPick(v); }, { date: function () { return o.date || null; }, skip: o.skip, plain: o.plain, onDone: done });
    var title = o.title || W.t('Elegir la hora');
    if (o.anchor && W.Layout.desktop) {
      if (off) off.classList.add('sm');
      yes.classList.add('sm');
      box = W.Menu.panel(o.anchor, U.el('div.clk-box', [tp, U.el('div.clk-foot', [off, yes])]), { title: title, cls: 'clk-pop' });
      // Con teclado, la hora queda lista para escribirla
      if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) tp.querySelector('input').focus({ preventScroll: true });
    } else box = W.Sheet.open({ title: title, className: 'clk-sheet', body: [U.el('div.group', [U.el('div.cell.col', [tp])])], foot: [off, yes].filter(Boolean) });
    return box;
  }

  W.UI.timePicker = timePicker;
  W.UI.pickTime = pickTime;
})(window.Whider);
