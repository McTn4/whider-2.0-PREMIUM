/**
 * WHIDER · Bases de datos del Cuaderno: vistas de tabla, tablero, lista, calendario y galería.
 *
 *  - Propiedades: texto, número, selección, varias opciones, estado, fecha, casilla, enlace,
 *    persona, creada y editada. Se añaden, renombran, cambian de tipo, ocultan y ordenan.
 *  - Vistas guardadas con su propio filtro, orden y agrupación; búsqueda rápida.
 *  - Tablero con columnas por estado o selección (arrastrar tarjetas en el ordenador,
 *    «Mover a» en el móvil) y calendario por fecha.
 *  - Cada fila es una página: se abre a pantalla completa con sus propiedades arriba.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, P = function () { return W.Pages; };
  var CARD = 'text/x-whider-row';
  /** Número escrito a mano, con coma o con punto («12,5», «12.5», «1.234,56», «15 €», «3 h»); null si no hay ninguno */
  function readNumber(x) {
    var T = W.TableCalc, lang = W.I18n.lang, s = String(x == null ? '' : x).replace(/%\s*$/, '').trim();
    var r = T.parseNumber(s, lang) || T.parseNumber((s.match(/[-−]?\d[\d.,]*\d|[-−]?\d/) || [''])[0], lang);
    return r ? r.n : null;
  }
  /** Un número, listo para corregirlo: con la coma o el punto de tu idioma y sin separar los miles */
  function numText(n) { return W.I18n.lang === 'en' ? String(n) : String(n).replace('.', ','); }
  function notNumber() { W.Toast.show({ text: W.t('Eso no es un número. Escríbelo así: {n}', { n: numText(12.5) }), type: 'danger', icon: 'alert' }); }
  var TONES = [W.t('Gris'), W.t('Claro'), W.t('Medio'), W.t('Oscuro'), W.t('Intenso')];
  var OPS = {
    text: [['contains', W.t('contiene')], ['empty', W.t('está vacío')], ['notempty', W.t('no está vacío')]],
    title: [['contains', W.t('contiene')], ['empty', W.t('está vacío')], ['notempty', W.t('no está vacío')]],
    url: [['contains', W.t('contiene')], ['empty', W.t('está vacío')], ['notempty', W.t('no está vacío')]],
    number: [['gt', W.t('mayor que')], ['lt', W.t('menor que')], ['empty', W.t('está vacío')], ['notempty', W.t('no está vacío')]],
    select: [['is', W.t('es')], ['not', W.t('no es')], ['empty', W.t('está vacío')], ['notempty', W.t('no está vacío')]],
    status: [['is', W.t('es')], ['not', W.t('no es')], ['empty', W.t('está vacío')]],
    multi: [['is', W.t('incluye')], ['not', W.t('no incluye')], ['empty', W.t('está vacío')], ['notempty', W.t('no está vacío')]],
    date: [['today', W.t('es hoy')], ['week', W.t('próximos 7 días')], ['overdue', W.t('ya pasó')], ['before', W.t('antes de')], ['after', W.t('después de')], ['empty', W.t('está vacía')], ['notempty', W.t('tiene fecha')]],
    check: [['checked', W.t('marcada')], ['unchecked', W.t('sin marcar')]],
    person: [['is', W.t('es')], ['empty', W.t('está vacío')], ['notempty', W.t('no está vacío')]],
    created: [['before', W.t('antes de')], ['after', W.t('después de')]],
    updated: [['before', W.t('antes de')], ['after', W.t('después de')]]
  };

  /** Una etiqueta; el texto va aparte para que, si no cabe, termine en «…» */
  function tag(cls, text) { return U.el('span.dbv-chip' + cls, [U.el('span', { text: text })]); }
  function chip(p, id) {
    var o = (p.opts || []).filter(function (x) { return x.id === id; })[0];
    if (!o) return null;
    return tag('.t' + (o.tone || 0) + (p.type === 'status' ? '.status' : ''), o.name);
  }
  function visibleProps(db, view) { return db.props.filter(function (p) { return p.id === 'title' || (view.hide || []).indexOf(p.id) < 0; }); }

  /* ---------- Añadir algo a la base de datos (si ya no cabe, se dice) ---------- */
  function full(text) { W.Toast.show({ text: text, icon: 'alert' }); return null; }
  function newOption(dbId, propId, name) { return P().addOption(dbId, propId, name) || full(W.t('Una propiedad admite {n} opciones como mucho', { n: P().MAX.opts })); }
  function newProp(dbId, type, name) {
    var id = P().addProp(dbId, type, name);
    if (id && type === 'status') P().setDb(dbId, function (d) { d.props.forEach(function (p) { if (p.id === id) p.opts = [{ id: 'o_todo', name: W.t('Sin empezar'), tone: 0, group: 'todo' }, { id: 'o_doing', name: W.t('En curso'), tone: 2, group: 'doing' }, { id: 'o_done', name: W.t('Hecho'), tone: 4, group: 'done' }]; }); });
    return id || full(W.t('Una base de datos admite {n} propiedades como mucho', { n: P().MAX.props }));
  }
  /** Añade una vista y pasa a ella */
  function newView(ctx, v) {
    if (P().get(ctx.id).db.views.length >= P().MAX.views) { full(W.t('Una base de datos admite {n} vistas como mucho', { n: P().MAX.views })); return; }
    v.id = U.uid('v').replace(/[^A-Za-z0-9_-]/g, '');
    P().setDb(ctx.id, function (d) { d.views.push(v); });
    ctx.state.view = v.id; if (ctx.onView) ctx.onView(v.id);
    ctx.redraw();
  }

  /* ---------- Personas ---------- */
  /** Cómo se guarda «yo»: en un equipo, con tu identificador (con «me», cada uno se vería a sí mismo) */
  function selfId(dbId) { var m = P().get(dbId), u = W.Auth && W.Auth.user; return m && m.team && u ? u.uid : 'me'; }
  /** A quién se puede poner, sin contarte a ti: quien está en el equipo de la base de datos y tus contactos */
  function others(dbId) {
    var m = P().get(dbId), seen = {};
    return (m && m.team && W.People ? W.People.teamMembers(m.team) : []).concat(W.State.friends ? W.State.friends() : []).filter(function (f) {
      if (seen[f.uid] || P().isMe(f.uid)) return false;
      seen[f.uid] = 1; return true;
    }).map(function (f) { return { value: f.uid, label: f.name || W.t('Contacto') }; });
  }

  /* ---------- Editores de celdas ---------- */
  function editValue(rowId, p, anchor, done) {
    var row = P().get(rowId); if (!row) return;
    var dbId = row.parent, v = P().propValue(row, p);
    var finish = function () { if (done) done(); };
    if (p.type === 'check') { P().setProp(rowId, p.id, !v); finish(); return; }
    if (p.type === 'created' || p.type === 'updated') return;
    if (p.type === 'select' || p.type === 'status' || p.type === 'multi') {
      var items = (p.opts || []).map(function (o) { return { value: o.id, label: o.name, on: p.type === 'multi' ? (Array.isArray(v) && v.indexOf(o.id) >= 0) : v === o.id }; });
      if (v && p.type !== 'multi') items.push({ value: '__clear', label: W.t('Quitar'), icon: 'close', gap: true });
      items.push({ value: '__new', label: W.t('Nueva opción…'), icon: 'plus', gap: !v || p.type === 'multi' });
      W.Menu.open(anchor, items, { title: p.name, multi: p.type === 'multi' }).then(function (x) {
        if (!x) return;
        if (x === '__clear') { P().setProp(rowId, p.id, null); finish(); return; }
        var apply = function (oid) {
          if (p.type === 'multi') { var arr = Array.isArray(v) ? v.slice() : []; var k = arr.indexOf(oid); if (k >= 0) arr.splice(k, 1); else arr.push(oid); P().setProp(rowId, p.id, arr); }
          else P().setProp(rowId, p.id, oid);
          finish();
        };
        if (x === '__new') W.Sheet.prompt({ title: W.t('Nueva opción de «{name}»', { name: p.name }), placeholder: W.t('Nombre'), maxLength: 40, ok: W.t('Crear') }).then(function (name) { var oid = name && newOption(dbId, p.id, name); if (oid) apply(oid); });
        else apply(x);
      });
      return;
    }
    if (p.type === 'person') {
      var people = [{ value: selfId(dbId), label: W.t('{name} (tú)', { name: W.State.displayName() || W.t('Yo') }), icon: 'user', on: P().isMe(v) }].concat(others(dbId).map(function (f) { f.icon = 'user'; f.on = v === f.value; return f; }));
      if (v) people.push({ value: '__clear', label: W.t('Quitar'), icon: 'close', gap: true });
      W.Menu.open(anchor, people, { title: p.name }).then(function (x) { if (!x) return; P().setProp(rowId, p.id, x === '__clear' ? null : x); finish(); });
      return;
    }
    if (p.type === 'date') {
      var input = U.el('input.input', { attrs: { type: 'date', 'aria-label': p.name } });
      input.value = typeof v === 'string' ? v : '';
      var sh = W.Sheet.open({ title: p.name, body: [U.el('div.group', [U.el('label.cell', [input])]),
        U.el('div.chips.dbv-quick', [[W.t('Hoy'), U.today()], [W.t('Mañana'), U.addDays(U.today(), 1)], [W.t('En una semana'), U.addDays(U.today(), 7)]].map(function (q) { return U.el('button.chip', { text: q[0], on: { click: function () { P().setProp(rowId, p.id, q[1]); sh.close(); finish(); } } }); }))],
        foot: [U.el('button.btn.ghost', { text: W.t('Quitar fecha'), on: { click: function () { P().setProp(rowId, p.id, null); sh.close(); finish(); } } }), U.el('button.btn.primary', { text: W.t('Guardar'), on: { click: function () { P().setProp(rowId, p.id, input.value || null); sh.close(); finish(); } } })] });
      setTimeout(function () { try { input.focus(); } catch (e) { /* sin foco */ } }, 300);
      return;
    }
    // Texto, título, número y enlace
    W.Sheet.prompt({ title: p.name, value: v == null ? '' : p.type === 'number' ? numText(v) : String(v), maxLength: p.type === 'title' ? P().MAX.title : p.type === 'url' ? P().MAX.link : 600, empty: true, ok: W.t('Guardar'),
      placeholder: p.type === 'url' ? 'https://…' : p.type === 'number' ? '0' : '' }).then(function (x) {
      if (x == null) return;
      if (p.type === 'number') {
        var n = readNumber(x);
        if (n == null && x) { notNumber(); return; }
        P().setProp(rowId, p.id, n);
      } else P().setProp(rowId, p.id, x || (p.type === 'title' ? '' : null));
      finish();
    });
  }
  function cellContent(row, p) {
    var v = P().propValue(row, p);
    if (p.type === 'check') {
      var c = U.el('span.dbv-check' + (v ? '.on' : ''), { attrs: { role: 'checkbox', 'aria-checked': v ? 'true' : 'false' } });
      c.appendChild(U.svg('svg', { viewBox: '0 0 24 24' }, [U.svg('path', { d: 'm5 12.6 4.5 4.5L19 7.6' })]));
      return c;
    }
    if (p.type === 'select' || p.type === 'status') return chip(p, v) || U.el('span.dbv-none');
    if (p.type === 'multi') return U.el('span.dbv-chips', (Array.isArray(v) ? v : []).map(function (x) { return chip(p, x); }).filter(Boolean));
    if (p.type === 'url' && v) return U.el('a.dbv-url', { attrs: { href: /^https?:/.test(v) ? v : 'https://' + v, target: '_blank', rel: 'noopener noreferrer' }, text: String(v).replace(/^https?:\/\/(www\.)?/, ''), on: { click: function (e) { e.stopPropagation(); } } });
    if (p.type === 'person' && v) return U.el('span.dbv-person', [W.Avatar ? W.Avatar.small(v === 'me' ? null : v, 18, { name: P().personName(v, row.team) }) : U.icon('user', 'xs'), U.el('span', { text: P().personName(v, row.team) })]);
    if (p.type === 'date' && v) return U.el('span.dbv-date' + (v < U.today() ? '.late' : v === U.today() ? '.today' : ''), { text: U.fmtShort(v) });
    return U.el('span.dbv-txt', { text: P().propText(row, p) });
  }

  /* ---------- Totales ---------- */
  var CALC = { sum: W.t('Suma'), avg: W.t('Promedio'), min: W.t('Mínimo'), max: W.t('Máximo'), count: W.t('Cuántas'), none: W.t('Nada') };
  /** Una cuenta sobre los números de una columna ('sum', 'avg', 'min', 'max', 'count') → número o null */
  function calc(fn, vals) {
    if (fn === 'count') return vals.length;
    if (!vals.length) return null;
    var s = vals.reduce(function (a, b) { return a + b; }, 0);
    return fn === 'avg' ? s / vals.length : fn === 'min' ? Math.min.apply(null, vals) : fn === 'max' ? Math.max.apply(null, vals) : s;
  }
  /**
   * Fila de totales de la tabla (solo si hay columnas de números): cada una se suma sola, con las filas que se ven (con
   * los filtros de la vista); tocando el total se elige otra cuenta, que se guarda en la vista.
   */
  function totalsRow(ctx, props, rows) {
    if (!rows.length || !props.some(function (p) { return p.type === 'number'; })) return null;
    var chosen = ctx.view.calc || {};
    var cells = props.map(function (p) {
      if (p.type === 'title') return U.el('div.dbv-td.foot', { attrs: { role: 'cell' } }, [U.el('strong', { text: W.t('Total') })]);
      if (p.type !== 'number') return U.el('div.dbv-td.foot', { attrs: { role: 'cell' } });
      var fn = CALC[chosen[p.id]] ? chosen[p.id] : 'sum';
      var vals = rows.map(function (r) { return P().propValue(r, p); }).filter(function (v) { return typeof v === 'number' && isFinite(v); });
      var n = fn === 'none' ? null : calc(fn, vals);
      var txt = fn === 'none' ? '' : n == null ? '—' : fn === 'count' ? String(n) : P().fmtNumber(Math.round(n * 100) / 100, p.fmt);
      var kids = [fn === 'none' ? null : U.el('small', { text: CALC[fn] }), U.el('strong', { text: txt })];
      if (ctx.ro) return U.el('div.dbv-td.foot.num', { attrs: { role: 'cell' } }, kids);
      var cell = U.el('button.dbv-td.foot.num', { attrs: { type: 'button', role: 'cell', title: W.t('Qué se calcula en «{name}»', { name: p.name }) } }, kids);
      cell.addEventListener('click', function () {
        W.Menu.open(cell, Object.keys(CALC).map(function (k) { return { value: k, label: CALC[k], on: k === fn }; }), { title: p.name }).then(function (v) {
          if (!v) return;
          setView(ctx, function (vw) { var c = Object.assign({}, vw.calc || {}); if (v === 'sum') delete c[p.id]; else c[p.id] = v; vw.calc = c; });
          ctx.redraw();
        });
      });
      return cell;
    });
    return U.el('div.dbv-tr.foot', { attrs: { role: 'row' } }, cells.concat(ctx.ro ? [] : [U.el('div.dbv-td.pad.foot', { attrs: { role: 'cell' } })]));
  }

  /* ---------- Vistas ---------- */
  /**
   * Lo que mide como mínimo cada columna de la tabla. Depende de lo que tiene, con un tope, y no toca a las demás: una nota larga
   * las hacía enormes a todas y había que desplazarse varias pantallas para ver la siguiente. `foot`: la fila de totales
   */
  function colWidths(ctx, props, foot) {
    var all = P().rows(ctx.id), k = Math.max(1, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1);
    return props.map(function (p, i) {
      if (p.type === 'check') return 90;
      var n = all.reduce(function (max, r) { return Math.max(max, P().propText(r, p).length); }, Math.max(p.name.length + 2, foot ? foot.children[i].textContent.length : 0));
      if (p.type === 'title') return W.Layout.desktop ? Math.round((n > 34 ? 420 : 300) * k) : 240;
      return Math.round((n > 16 ? 240 : 150) * k);
    });
  }
  function tableView(ctx) {
    var db = ctx.db, view = ctx.view, props = visibleProps(db, view), rows = ctx.rows;
    var table = U.el('div.dbv-table', { attrs: { role: 'table' } });
    var head = U.el('div.dbv-tr.head', { attrs: { role: 'row' } }, props.map(function (p) {
      return U.el('button.dbv-th', { attrs: { type: 'button', role: 'columnheader' }, on: { click: function (e) { propMenu(ctx, p, e.currentTarget); } } }, [U.icon(P().PROPS[p.type].icon, 'xs'), U.el('span', { text: p.name })]);
    }).concat(ctx.ro ? [] : [U.el('button.dbv-th.add', { attrs: { type: 'button', 'aria-label': W.t('Añadir propiedad'), title: W.t('Añadir propiedad') }, on: { click: function (e) { addProp(ctx, e.currentTarget); } } }, [U.icon('plus', 'sm')])]));
    table.appendChild(head);
    rows.forEach(function (r) {
      var tr = U.el('div.dbv-tr', { attrs: { role: 'row', 'data-id': r.id } }, props.map(function (p) {
        var td = U.el('div.dbv-td' + (p.type === 'title' ? '.title' : ''), { attrs: { role: 'cell', tabindex: '0' } });
        if (p.type === 'title') {
          td.appendChild(U.el('span.dbv-row-ic', [U.icon(r.icon || 'page', 'xs')]));
          td.appendChild(U.el('span.dbv-row-t', { text: r.title || W.t('Sin título') }));
          td.appendChild(U.el('button.dbv-open', { attrs: { type: 'button', 'aria-label': W.t('Abrir como página'), title: W.t('Abrir') }, on: { click: function (e) { e.stopPropagation(); ctx.open(r.id); } } }, [U.icon('expand', 'xs'), U.el('span', { text: W.t('Abrir') })]));
        } else td.appendChild(cellContent(r, p));
        if (!ctx.ro) {
          td.addEventListener('click', function () { if (p.type === 'title' && !W.Layout.desktop) { ctx.open(r.id); return; } editValue(r.id, p, td, ctx.redraw); });
          td.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); editValue(r.id, p, td, ctx.redraw); } });
        } else if (p.type === 'title') td.addEventListener('click', function () { ctx.open(r.id); });
        return td;
      }).concat(ctx.ro ? [] : [U.el('div.dbv-td.pad', { attrs: { role: 'cell' } })]));
      if (!ctx.ro) tr.addEventListener('contextmenu', function (e) { e.preventDefault(); rowMenu(ctx, r, e.target); });
      table.appendChild(tr);
    });
    var foot = totalsRow(ctx, props, rows);
    if (foot) table.appendChild(foot);
    var widths = colWidths(ctx, props, foot);
    table.style.gridTemplateColumns = props.map(function (p, i) { return p.type === 'check' ? '90px' : 'minmax(' + widths[i] + 'px, ' + (p.type === 'title' ? 2 : 1) + 'fr)'; }).join(' ') + (ctx.ro ? '' : ' 44px');
    table.style.minWidth = widths.reduce(function (a, b) { return a + b; }, ctx.ro ? 0 : 44) + 'px';
    var wrap = U.el('div.dbv-scroll', [table]);
    if (!ctx.ro) wrap.appendChild(U.el('button.dbv-new-row', { attrs: { type: 'button' }, on: { click: function () { newRow(ctx, {}); } } }, [U.icon('plus', 'sm'), W.t('Nueva')]));
    if (rows.length) wrap.appendChild(U.el('div.dbv-count', { text: U.plural(rows.length, 'fila', 'filas') }));
    return wrap;
  }
  /** Pasa una fila a otra columna del tablero. Si admite varias opciones, cambia la de la columna en la que está; las demás se quedan */
  function moveTo(rowId, gp, to) {
    var row = P().get(rowId); if (!row) return;
    var rest = gp.type === 'multi' ? P().propValue(row, gp).slice(1).filter(function (o) { return o !== to; }) : null;
    P().setProp(rowId, gp.id, to === null ? null : rest ? [to].concat(rest) : to);
  }
  function boardView(ctx) {
    var db = ctx.db, view = ctx.view;
    var gp = view.group ? P().getProp(ctx.id, view.group) : null;
    if (!gp) {
      var cand = db.props.filter(function (p) { return p.type === 'status' || p.type === 'select' || p.type === 'check'; })[0];
      if (cand) { view.group = cand.id; gp = cand; }
    }
    if (!gp) return U.el('div.dbv-empty', [U.el('p', { text: W.t('Para ver el tablero, añade una propiedad de estado o de selección.') }),
      ctx.ro ? null : U.el('button.btn.sm.soft', { text: W.t('Añadir «Estado»'), on: { click: function () { var id = newProp(ctx.id, 'status', W.t('Estado')); if (id) setView(ctx, function (vw) { vw.group = id; }); } } })]);
    var groups = P().groups(ctx.id, view, ctx.rows);
    var visible = visibleProps(db, view).filter(function (p) { return p.id !== 'title' && p.id !== gp.id; }).slice(0, 3);
    var board = U.el('div.dbv-board');
    groups.forEach(function (g) {
      if (g.id === null && !g.rows.length && gp.type !== 'check') return;
      var col = U.el('div.dbv-col', { attrs: { 'data-g': g.id === null ? '' : String(g.id) } });
      col.appendChild(U.el('div.dbv-col-h', [gp.type === 'check' ? tag('', g.name) : (g.id ? chip(gp, g.id) : tag('.t0', g.name)), U.el('small', { text: String(g.rows.length) })]));
      g.rows.forEach(function (r) {
        var card = U.el('div.dbv-card', { attrs: { tabindex: '0', draggable: ctx.ro ? 'false' : 'true', 'data-id': r.id } }, [
          U.el('strong', [U.icon(r.icon || 'page', 'xs'), U.el('span', { text: r.title || W.t('Sin título') })]),
          visible.length ? U.el('div.dbv-card-props', visible.map(function (p) { var v = P().propValue(r, p); return v == null || v === '' || (Array.isArray(v) && !v.length) ? null : cellContent(r, p); })) : null
        ]);
        card.addEventListener('click', function () { ctx.open(r.id); });
        card.addEventListener('keydown', function (e) { if (e.key === 'Enter') ctx.open(r.id); });
        if (!ctx.ro) {
          card.addEventListener('dragstart', function (e) { e.dataTransfer.setData(CARD, r.id); e.dataTransfer.effectAllowed = 'move'; card.classList.add('dragging'); });
          card.addEventListener('dragend', function () { card.classList.remove('dragging'); });
          card.addEventListener('contextmenu', function (e) { e.preventDefault(); rowMenu(ctx, r, card, gp, groups); });
        }
        col.appendChild(card);
      });
      if (!ctx.ro) {
        col.appendChild(U.el('button.dbv-col-add', { attrs: { type: 'button' }, on: { click: function () { var props = {}; if (g.id !== null) props[gp.id] = gp.type === 'multi' ? [g.id] : g.id; newRow(ctx, props); } } }, [U.icon('plus', 'sm'), W.t('Nueva')]));
        col.addEventListener('dragover', function (e) { if (Array.prototype.indexOf.call(e.dataTransfer.types, CARD) < 0) return; e.preventDefault(); col.classList.add('drop'); });
        col.addEventListener('dragleave', function (e) { if (!col.contains(e.relatedTarget)) col.classList.remove('drop'); });
        col.addEventListener('drop', function (e) {
          col.classList.remove('drop');
          var id = e.dataTransfer.getData(CARD); if (!id) return;
          e.preventDefault();
          moveTo(id, gp, g.id);
          W.Audio.select(); ctx.redraw();
        });
      }
      board.appendChild(col);
    });
    return U.el('div.dbv-board-wrap', [board]);
  }
  function listView(ctx) {
    var props = visibleProps(ctx.db, ctx.view).filter(function (p) { return p.id !== 'title'; }).slice(0, 4);
    var list = U.el('div.dbv-list', ctx.rows.map(function (r) {
      var row = U.el('button.dbv-li', { attrs: { type: 'button' } }, [U.el('span.dbv-row-ic', [U.icon(r.icon || 'page', 'xs')]), U.el('span.dbv-li-t', { text: r.title || W.t('Sin título') }),
        U.el('span.dbv-li-props', props.map(function (p) { var v = P().propValue(r, p); return v == null || v === '' || (Array.isArray(v) && !v.length) ? null : cellContent(r, p); }))]);
      row.addEventListener('click', function () { ctx.open(r.id); });
      if (!ctx.ro) row.addEventListener('contextmenu', function (e) { e.preventDefault(); rowMenu(ctx, r, row); });
      return row;
    }));
    var wrap = U.el('div', [list]);
    if (!ctx.ro) wrap.appendChild(U.el('button.dbv-new-row', { attrs: { type: 'button' }, on: { click: function () { newRow(ctx, {}); } } }, [U.icon('plus', 'sm'), W.t('Nueva')]));
    return wrap;
  }
  function calendarView(ctx) {
    var db = ctx.db, view = ctx.view;
    var dp = view.date ? P().getProp(ctx.id, view.date) : null;
    if (!dp) dp = db.props.filter(function (p) { return p.type === 'date'; })[0];
    if (!dp) return U.el('div.dbv-empty', [U.el('p', { text: W.t('Para ver el calendario, añade una propiedad de fecha.') }),
      ctx.ro ? null : U.el('button.btn.sm.soft', { text: W.t('Añadir «Fecha»'), on: { click: function () { newProp(ctx.id, 'date', W.t('Fecha')); ctx.redraw(); } } })]);
    var month = ctx.state.month || U.today().slice(0, 7);
    var y = +month.slice(0, 4), m = +month.slice(5, 7) - 1;
    var first = new Date(y, m, 1), ws = W.State.settings.weekStart === 0 ? 0 : 1;
    var start = U.addDays(U.ymd(first), -((first.getDay() - ws + 7) % 7));
    var byDay = {};
    ctx.rows.forEach(function (r) { var d = r.props[dp.id]; if (typeof d === 'string') (byDay[d] = byDay[d] || []).push(r); });
    var grid = U.el('div.dbv-cal');
    for (var k = 0; k < 7; k++) grid.appendChild(U.el('div.dbv-cal-h', { text: U.WEEKDAYS_LETTER[(k + ws) % 7] }));
    for (var i = 0; i < 42; i++) {
      var d = U.addDays(start, i), inMonth = +d.slice(5, 7) - 1 === m;
      var items = byDay[d] || [];
      var cell = U.el('div.dbv-cal-d' + (inMonth ? '' : '.out') + (d === U.today() ? '.today' : ''), { attrs: { 'data-d': d } }, [U.el('span.dbv-cal-n', { text: String(+d.slice(8)) })]);
      items.slice(0, 3).forEach(function (r) { cell.appendChild(U.el('button.dbv-cal-i', { attrs: { type: 'button' }, text: r.title || W.t('Sin título'), on: { click: function (e) { e.stopPropagation(); ctx.open(r.id); } } })); });
      if (items.length > 3) cell.appendChild(U.el('small.dbv-cal-more', { text: '+' + (items.length - 3) }));
      if (!ctx.ro) (function (day) { cell.addEventListener('click', function () { var props = {}; props[dp.id] = day; newRow(ctx, props); }); })(d);
      grid.appendChild(cell);
      if (i >= 34 && +U.addDays(start, i + 1).slice(5, 7) - 1 !== m && i % 7 === 6) break;
    }
    var nav = U.el('div.dbv-cal-nav', [
      U.el('button.nav-icon', { attrs: { 'aria-label': W.t('Mes anterior') }, on: { click: function () { ctx.state.month = U.addMonths(month + '-01', -1).slice(0, 7); ctx.redraw(); } } }, [U.icon('left')]),
      U.el('strong', { text: U.fmtMonth(y, m) }),
      U.el('button.nav-icon', { attrs: { 'aria-label': W.t('Mes siguiente') }, on: { click: function () { ctx.state.month = U.addMonths(month + '-01', 1).slice(0, 7); ctx.redraw(); } } }, [U.icon('right')]),
      U.el('button.btn.xs.ghost', { text: W.t('Hoy'), on: { click: function () { ctx.state.month = U.today().slice(0, 7); ctx.redraw(); } } })
    ]);
    return U.el('div', [nav, grid]);
  }
  /** La primera foto de la fila. Las añadidas desde un dispositivo están en W.Files: mientras se traen (o si no se puede), su icono */
  function coverOf(r) {
    var b = P().content(r.id).blocks.filter(function (x) { return x.t === 'img' && (x.f || x.src); })[0];
    var box = U.el('div.dbv-g-cover.cv-' + (r.cover || 'paper'), [U.icon(r.icon || 'page')]);
    var show = function (src) { U.clear(box); box.className = 'dbv-g-cover'; box.appendChild(U.el('img', { attrs: { src: src, alt: '', loading: 'lazy' } })); };
    if (!b) return box;
    var src = b.f ? W.Files.peekUrl(b.f) : b.src;
    if (src) { show(src); return box; }
    var load = function () { W.Files.url(b.f, W.Files.scopeOf(r.id)).then(function (src) { W.UI.afterPress(function () { show(src); }); }, function () { /* se queda el icono */ }); };
    // Solo las que se van viendo: una galería larga no descarga todas sus fotos de golpe
    if (!window.IntersectionObserver) { load(); return box; }
    var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); load(); } }, { rootMargin: '200px' });
    io.observe(box);
    return box;
  }
  function galleryView(ctx) {
    var props = visibleProps(ctx.db, ctx.view).filter(function (p) { return p.id !== 'title'; }).slice(0, 3);
    var grid = U.el('div.dbv-gallery', ctx.rows.map(function (r) {
      var card = U.el('button.dbv-g', { attrs: { type: 'button' } }, [coverOf(r), U.el('strong', { text: r.title || W.t('Sin título') }),
        U.el('div.dbv-card-props', props.map(function (p) { var v = P().propValue(r, p); return v == null || v === '' || (Array.isArray(v) && !v.length) ? null : cellContent(r, p); }))]);
      card.addEventListener('click', function () { ctx.open(r.id); });
      if (!ctx.ro) card.addEventListener('contextmenu', function (e) { e.preventDefault(); rowMenu(ctx, r, card); });
      return card;
    }));
    if (!ctx.ro) grid.appendChild(U.el('button.dbv-g.add', { attrs: { type: 'button' }, on: { click: function () { newRow(ctx, {}); } } }, [U.icon('plus'), U.el('span', { text: W.t('Nueva') })]));
    return grid;
  }

  /* ---------- Acciones ---------- */
  function newRow(ctx, props) {
    // Los filtros de la vista se respetan en la fila nueva (para que no desaparezca)
    (ctx.view.filter || []).forEach(function (f) { if (f.op === 'is' && f.v != null && props[f.p] === undefined) { var p = P().getProp(ctx.id, f.p); if (p) props[f.p] = p.type === 'multi' ? [f.v] : p.type === 'person' && P().isMe(f.v) ? selfId(ctx.id) : f.v; } if (f.op === 'checked') props[f.p] = true; });
    var r = P().addRow(ctx.id, props, '');
    W.Audio.select();
    if (W.Layout.desktop && ctx.view.type === 'table') {
      ctx.redraw();
      setTimeout(function () {
        var title = P().getProp(ctx.id, 'title'), td = ctx.el.querySelector('.dbv-tr[data-id="' + r.id + '"] .dbv-td.title');
        // Si con los filtros o con lo que se busca no sale en la tabla, se abre: si no, parecería que no se ha creado
        if (td && title) editValue(r.id, title, td, ctx.redraw); else if (ctx.el.isConnected && P().get(r.id)) ctx.open(r.id, { focusTitle: true });
      }, 40);
    } else ctx.open(r.id, { focusTitle: true });
  }
  function rowMenu(ctx, r, anchor, gp, groups) {
    var items = [{ value: 'open', label: W.t('Abrir como página'), icon: 'expand' }, { value: 'dup', label: W.t('Duplicar'), icon: 'copy' }];
    if (gp && groups) groups.forEach(function (g) { if (g.id !== null) items.push({ value: 'g:' + g.id, label: W.t('Mover a «{name}»', { name: g.name }), icon: 'right' }); });
    items.push({ value: 'del', label: W.t('Eliminar'), icon: 'trash', destructive: true, gap: true });
    W.Menu.open(anchor, items, { title: r.title || W.t('Sin título') }).then(function (v) {
      if (!v) return;
      if (v === 'open') ctx.open(r.id);
      else if (v === 'dup') { P().duplicate(r.id); ctx.redraw(); }
      else if (v === 'del') { P().remove(r.id); W.Toast.show({ text: W.t('Fila en la papelera'), icon: 'trash', action: { label: W.t('Deshacer'), fn: function () { P().restore(r.id); ctx.redraw(); } } }); ctx.redraw(); }
      else if (v.indexOf('g:') === 0) { var gid = v.slice(2); moveTo(r.id, gp, gp.type === 'check' ? gid === 'true' : gid); ctx.redraw(); }
    });
  }
  function addProp(ctx, anchor) {
    var types = ['text', 'number', 'select', 'multi', 'status', 'date', 'check', 'url', 'person', 'created', 'updated'];
    W.Menu.open(anchor, types.map(function (t) { return { value: t, label: P().PROPS[t].label, icon: P().PROPS[t].icon }; }), { title: W.t('Nueva propiedad') }).then(function (t) {
      if (!t) return;
      W.Sheet.prompt({ title: W.t('Nombre de la propiedad'), value: P().PROPS[t].label, maxLength: 40, ok: W.t('Añadir') }).then(function (name) {
        if (!name) return;
        newProp(ctx.id, t, name);
        ctx.redraw();
      });
    });
  }
  /* ---------- Cambiar el tipo de una propiedad o sus opciones ---------- */
  /** Las filas de la base de datos, con las que están en la papelera (pueden volver) */
  function everyRow(dbId) { return P().rows(dbId).concat(P().all({ trash: true }).filter(function (r) { return r.parent === dbId; })); }
  /** Las vistas se quedan con lo que sigue valiendo para esa propiedad: sus filtros, las columnas del tablero y la fecha del calendario */
  function tidyViews(d, id) {
    var p = d.props.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var ops = (OPS[p.type] || []).map(function (o) { return o[0]; }), ids = isList(p.type) ? (p.opts || []).map(function (o) { return o.id; }) : [];
    d.views.forEach(function (vw) {
      vw.filter = (vw.filter || []).filter(function (f) { return f.p !== id || (ops.indexOf(f.op) >= 0 && ((f.op !== 'is' && f.op !== 'not') || ids.indexOf(f.v) >= 0)); });
      if (vw.group === id && !isList(p.type) && p.type !== 'check') vw.group = null;
      if (vw.date === id && p.type !== 'date') vw.date = null;
    });
  }
  function isList(t) { return t === 'select' || t === 'status' || t === 'multi'; }
  /** Lo que se lee en una celda, de forma que se pueda volver a leer: los números sin separar los miles y las fechas AAAA-MM-DD */
  function asText(r, p) {
    var v = P().propValue(r, p);
    if (p.type === 'check') return v ? W.t('Sí') : W.t('No');
    if (v == null || v === '') return '';
    if (p.type === 'number') return numText(v);
    if (p.type === 'created' || p.type === 'updated') return U.ymd(new Date(v));
    return p.type === 'date' ? String(v) : P().propText(r, p);
  }
  /** Un valor, en otro tipo → { v, whole }: `whole` es falso si algo de lo escrito no cabe en él. En las listas, `v` son nombres */
  function convert(dbId, p, t, r) {
    var txt = asText(r, p).trim(), v = null, fold = W.Parse.fold, x = fold(txt);
    // Una casilla sin marcar solo es «No» donde se puede escribir
    if (!txt || (p.type === 'check' && !P().propValue(r, p) && t !== 'text' && t !== 'url' && !isList(t))) return { v: null, whole: true };
    if (t === 'text' || t === 'url') return { v: txt, whole: true };
    if (t === 'date') { v = /^\d{4}-\d{2}-\d{2}$/.test(txt) ? txt : null; return { v: v, whole: v != null }; }
    // «750 €» o «3 h» son números; en «Tiene 3 habitaciones» se perdería el resto
    if (t === 'number') { v = readNumber(txt); return { v: v, whole: v != null && /^\D{0,4}$/.test(txt.replace(/[-−]?\d[\d.,]*/, '').trim()) }; }
    if (t === 'check') {
      var yes = /^(si|yes|true|1)$/.test(x), no = /^(no|false|0)$/.test(x), o = p.type === 'status' ? p.opts.filter(function (y) { return y.id === P().propValue(r, p); })[0] : null;
      return { v: o ? o.group === 'done' : !no, whole: yes || no };
    }
    if (t === 'person') {
      if (x === fold(P().personName('me'))) v = selfId(dbId);
      else others(dbId).forEach(function (f) { if (v == null && fold(f.label) === x) v = f.value; });
      return { v: v, whole: v != null };
    }
    var parts = (t === 'multi' ? txt.split(',') : [txt]).map(function (s) { return s.trim(); }).filter(Boolean);
    return { v: parts.map(function (s) { return s.slice(0, 40).trim(); }), whole: parts.every(function (s) { return s.length <= 40; }) };
  }
  /**
   * Cambia el tipo de una propiedad y pasa al nuevo lo que hay en cada fila. Si en alguna se perdería algo (un texto que no es un
   * número, un nombre de más de 40 letras en una opción…), antes lo dice y pregunta: no se puede deshacer.
   */
  function changeType(ctx, p, t) {
    var label = P().PROPS[t].label, lost = P().rows(ctx.id).filter(function (r) { return !convert(ctx.id, p, t, r).whole; }).length;
    var names = function () {
      var out = (p.opts || []).map(function (o) { return o.name; });
      if (isList(t)) everyRow(ctx.id).forEach(function (r) { (convert(ctx.id, p, t, r).v || []).forEach(function (n) { out.push(n); }); });
      return out.filter(function (n, i) { return out.indexOf(n) === i; });
    };
    if (isList(t) && names().length > P().MAX.opts) { full(W.t('Hay más de {n} valores distintos: no caben como opciones', { n: P().MAX.opts })); return; }
    var sure = lost ? W.Sheet.confirm({ title: W.t('¿Cambiar «{name}» a {type}?', { name: p.name, type: W.I18n.lang === 'en' ? label : label.toLowerCase() }),
      text: W.t('Lo que hay en {rows} no se puede pasar a este tipo: se perderá, entero o en parte.', { rows: U.plural(lost, 'fila', 'filas') }), ok: W.t('Cambiar'), danger: true }) : Promise.resolve(true);
    sure.then(function (ok) {
      p = P().getProp(ctx.id, p.id); if (!ok || !p) return;
      // (Se lee todo otra vez: mientras se preguntaba ha podido llegar un cambio)
      var list = names(), to = everyRow(ctx.id).map(function (r) { return { id: r.id, had: r.props[p.id], v: convert(ctx.id, p, t, r).v }; });
      P().setDb(ctx.id, function (d) { d.props.forEach(function (x) { if (x.id === p.id) { x.type = t; x.opts = x.opts || []; } }); tidyViews(d, p.id); });
      var ids = list.map(function (n) {
        if (!isList(t)) return null;
        var hit = (P().getProp(ctx.id, p.id).opts || []).filter(function (o) { return o.name === n; })[0];
        return hit ? hit.id : P().addOption(ctx.id, p.id, n);
      });
      to.forEach(function (x) {
        var v = x.v;
        if (v && isList(t)) { v = v.map(function (n) { return ids[list.indexOf(n)]; }).filter(Boolean); if (t !== 'multi') v = v[0] || null; }
        if (x.had !== v && !(x.had == null && v == null)) P().setProp(x.id, p.id, v);
      });
      ctx.redraw();
    });
  }
  function propMenu(ctx, p, anchor) {
    var items = [
      { value: 'asc', label: W.t('Ordenar de menor a mayor'), icon: 'up' },
      { value: 'desc', label: W.t('Ordenar de mayor a menor'), icon: 'down' },
      { value: 'filter', label: W.t('Filtrar por esta propiedad'), icon: 'filter' }
    ];
    if (!ctx.ro) {
      items.push({ value: 'rename', label: W.t('Cambiar el nombre'), icon: 'edit', gap: true });
      if (p.type !== 'title') items.push({ value: 'type', label: W.t('Cambiar el tipo ({type})', { type: (W.I18n.lang === 'en' ? P().PROPS[p.type].label : P().PROPS[p.type].label.toLowerCase()) }), icon: 'swap' });
      if (p.opts) items.push({ value: 'opts', label: W.t('Editar las opciones'), icon: 'list' });
      if (p.type === 'number') items.push({ value: 'fmt', label: W.t('Formato del número'), icon: 'hash' });
      if (p.type !== 'title') items.push({ value: 'hide', label: W.t('Ocultar en esta vista'), icon: 'eye' });
      if (p.type !== 'title') items.push({ value: 'del', label: W.t('Eliminar la propiedad'), icon: 'trash', destructive: true });
    }
    W.Menu.open(anchor, items, { title: p.name }).then(function (v) {
      if (!v) return;
      if (v === 'asc' || v === 'desc') { setView(ctx, function (vw) { vw.sort = [{ p: p.id, d: v === 'asc' ? 1 : -1 }]; }); }
      else if (v === 'filter') filterSheet(ctx, p);
      else if (v === 'rename') W.Sheet.prompt({ title: W.t('Nombre de la propiedad'), value: p.name, maxLength: 40, ok: W.t('Guardar') }).then(function (n) { if (n) { P().setDb(ctx.id, function (d) { d.props.forEach(function (x) { if (x.id === p.id) x.name = n; }); }); ctx.redraw(); } });
      else if (v === 'type') {
        var types = ['text', 'number', 'select', 'multi', 'status', 'date', 'check', 'url', 'person'];
        W.Menu.open(anchor, types.map(function (t) { return { value: t, label: P().PROPS[t].label, icon: P().PROPS[t].icon, on: t === p.type }; }), { title: W.t('Tipo') }).then(function (t) {
          if (t && t !== p.type) changeType(ctx, p, t);
        });
      }
      else if (v === 'opts') optionsSheet(ctx, p);
      else if (v === 'fmt') W.Menu.open(anchor, [{ value: 'plain', label: W.t('Número') }, { value: 'euro', label: W.t('Euros (€)') }, { value: 'percent', label: W.t('Porcentaje (%)') }].map(function (x) { x.on = (p.fmt || 'plain') === x.value; return x; })).then(function (f) { if (f) { P().setDb(ctx.id, function (d) { d.props.forEach(function (x) { if (x.id === p.id) x.fmt = f; }); }); ctx.redraw(); } });
      else if (v === 'hide') setView(ctx, function (vw) { vw.hide = (vw.hide || []).concat([p.id]); });
      else if (v === 'del') W.Sheet.confirm({ title: W.t('¿Eliminar «{name}»?', { name: p.name }), text: W.t('Se borrará de todas las filas.'), ok: W.t('Eliminar'), danger: true }).then(function (ok) {
        if (!ok) return;
        P().setDb(ctx.id, function (d) { d.props = d.props.filter(function (x) { return x.id !== p.id; }); d.views.forEach(function (vw) { if (vw.group === p.id) vw.group = null; vw.sort = (vw.sort || []).filter(function (s) { return s.p !== p.id; }); vw.filter = (vw.filter || []).filter(function (f) { return f.p !== p.id; }); }); });
        ctx.redraw();
      });
    });
  }
  /** Quita una opción: de la lista, de las filas que la tienen (antes, pregunta) y de los filtros que la buscan */
  function dropOption(dbId, p, o) {
    var has = function (r) { var v = r.props[p.id]; return Array.isArray(v) ? v.indexOf(o.id) >= 0 : v === o.id; };
    var n = P().rows(dbId).filter(has).length;
    var sure = n ? W.Sheet.confirm({ title: W.t('¿Quitar «{name}»?', { name: o.name }), text: W.t('Se quitará también de {rows}.', { rows: U.plural(n, 'fila', 'filas') }), ok: W.t('Quitar'), danger: true }) : Promise.resolve(true);
    return sure.then(function (ok) {
      if (!ok) return;
      P().setDb(dbId, function (d) { d.props.forEach(function (x) { if (x.id === p.id) x.opts = (x.opts || []).filter(function (y) { return y.id !== o.id; }); }); tidyViews(d, p.id); });
      everyRow(dbId).filter(has).forEach(function (r) { var v = r.props[p.id]; P().setProp(r.id, p.id, Array.isArray(v) ? v.filter(function (x) { return x !== o.id; }) : null); });
    });
  }
  function optionsSheet(ctx, p) {
    var host = U.el('div');
    var draw = function () {
      U.clear(host);
      var cur = P().getProp(ctx.id, p.id); if (!cur) return;
      host.appendChild(W.UI.section({ header: W.t('Opciones'), items: (cur.opts || []).map(function (o) {
        return W.UI.cell({ lead: chip(cur, o.id), title: '', right: U.el('span.cell-row', [
          U.el('button.btn.xs.soft', { text: W.t('Tono'), on: { click: function (e) { W.Menu.open(e.currentTarget, TONES.map(function (t, i) { return { value: String(i), label: t, on: (o.tone || 0) === i }; })).then(function (t) { if (t == null) return; P().setDb(ctx.id, function (d) { d.props.forEach(function (x) { if (x.id === p.id) x.opts.forEach(function (y) { if (y.id === o.id) y.tone = +t; }); }); }); draw(); }); } } }),
          U.el('button.btn.xs.soft', { text: W.t('Nombre'), on: { click: function () { W.Sheet.prompt({ title: W.t('Nombre de la opción'), value: o.name, maxLength: 40, ok: W.t('Guardar') }).then(function (n) { if (!n) return; P().setDb(ctx.id, function (d) { d.props.forEach(function (x) { if (x.id === p.id) x.opts.forEach(function (y) { if (y.id === o.id) y.name = n; }); }); }); draw(); }); } } }),
          U.el('button.circle-btn', { attrs: { 'aria-label': W.t('Quitar la opción') }, on: { click: function () { dropOption(ctx.id, p, o).then(draw); } } }, [U.icon('close')])
        ]) });
      }).concat([W.UI.cell({ icon: 'plus', title: W.t('Nueva opción'), accent: true, chevron: false, onTap: function () { W.Sheet.prompt({ title: W.t('Nueva opción'), maxLength: 40, ok: W.t('Añadir') }).then(function (n) { if (n) { newOption(ctx.id, p.id, n); draw(); } }); } })]) }));
    };
    draw();
    W.Sheet.open({ title: p.name, body: [host], onClose: function () { ctx.redraw(); } });
  }
  function setView(ctx, fn) {
    P().setDb(ctx.id, function (d) { d.views.forEach(function (v) { if (v.id === ctx.view.id) fn(v); }); });
    ctx.redraw();
  }
  function filterSheet(ctx, focusProp) {
    var host = U.el('div');
    var draw = function () {
      U.clear(host);
      var m = P().get(ctx.id); if (!m) return;
      var view = m.db.views.filter(function (v) { return v.id === ctx.view.id; })[0] || ctx.view;
      var items = (view.filter || []).map(function (f, i) {
        var p = P().getProp(ctx.id, f.p); if (!p) return null;
        var op = (OPS[p.type] || []).filter(function (x) { return x[0] === f.op; })[0];
        var val = f.v == null ? '' : p.opts ? P().optName(p, f.v) : p.type === 'person' ? P().personName(f.v, m.team) : typeof f.v === 'string' && /^\d{4}-/.test(f.v) ? U.fmtShort(f.v) : p.type === 'number' ? numText(f.v) : String(f.v);
        return W.UI.cell({ icon: 'filter', title: p.name + ' ' + (op ? op[1] : f.op) + (val ? ' «' + val + '»' : ''), right: U.el('button.circle-btn', { attrs: { 'aria-label': W.t('Quitar el filtro') }, on: { click: function () { setView(ctx, function (vw) { vw.filter.splice(i, 1); }); draw(); } } }, [U.icon('close')]) });
      }).filter(Boolean);
      items.push(W.UI.cell({ icon: 'plus', title: W.t('Añadir un filtro'), accent: true, chevron: false, onTap: function (e, node) { pickFilter(ctx, node, null, draw); } }));
      host.appendChild(W.UI.section({ header: W.t('Filtros de «{name}»', { name: ctx.view.name }), items: items, footer: W.t('Se cumplen todos a la vez.') }));
    };
    draw();
    W.Sheet.open({ title: W.t('Filtrar'), body: [host] });
    if (focusProp) setTimeout(function () { pickFilter(ctx, host, focusProp, draw); }, 350);
  }
  function pickFilter(ctx, anchor, prop, done) {
    var m = P().get(ctx.id); if (!m) return;
    var step2 = function (p) {
      W.Menu.open(anchor, (OPS[p.type] || OPS.text).map(function (o) { return { value: o[0], label: p.name + ' ' + o[1] }; })).then(function (op) {
        if (!op) return;
        var add = function (v) { if ((ctx.view.filter || []).length >= 8) { full(W.t('Una vista admite {n} filtros como mucho', { n: 8 })); return; } setView(ctx, function (vw) { vw.filter = (vw.filter || []).concat([{ p: p.id, op: op, v: v }]); }); if (done) done(); };
        if (['empty', 'notempty', 'checked', 'unchecked', 'today', 'week', 'overdue'].indexOf(op) >= 0) { add(null); return; }
        if (p.opts) { W.Menu.open(anchor, p.opts.map(function (o) { return { value: o.id, label: o.name }; })).then(function (v) { if (v) add(v); }); return; }
        if (p.type === 'person') { W.Menu.open(anchor, [{ value: 'me', label: W.t('Yo') }].concat(others(ctx.id))).then(function (v) { if (v) add(v); }); return; }
        if (p.type === 'date' || p.type === 'created' || p.type === 'updated') { W.Sheet.prompt({ title: W.t('Fecha'), type: 'date', value: U.today(), ok: W.t('Añadir') }).then(function (v) { if (v) add(v); }); return; }
        W.Sheet.prompt({ title: W.t('Valor'), maxLength: 60, ok: W.t('Añadir') }).then(function (v) {
          if (!v) return;
          if (p.type !== 'number') { add(v); return; }
          var n = readNumber(v);
          if (n == null) notNumber(); else add(String(n));
        });
      });
    };
    if (prop) { step2(prop); return; }
    W.Menu.open(anchor, m.db.props.map(function (p) { return { value: p.id, label: p.name, icon: P().PROPS[p.type].icon }; }), { title: W.t('Filtrar por') }).then(function (pid) { if (pid) step2(P().getProp(ctx.id, pid)); });
  }
  function viewMenu(ctx, anchor) {
    var m = P().get(ctx.id), view = ctx.view;
    var items = [
      { value: 'rename', label: W.t('Cambiar el nombre'), icon: 'edit' },
      { value: 'type', label: W.t('Tipo de vista: {type}', { type: (W.I18n.lang === 'en' ? P().VIEWS[view.type].label : P().VIEWS[view.type].label.toLowerCase()) }), icon: P().VIEWS[view.type].icon },
      view.type === 'board' ? { value: 'group', label: W.t('Agrupar por…'), icon: 'board' } : null,
      view.type === 'calendar' ? { value: 'date', label: W.t('Fecha que se usa…'), icon: 'calendar' } : null,
      { value: 'sort', label: W.t('Ordenar…'), icon: 'sort' },
      { value: 'filter', label: W.t('Filtros') + (view.filter && view.filter.length ? ' (' + view.filter.length + ')' : ''), icon: 'filter' },
      { value: 'props', label: W.t('Propiedades visibles…'), icon: 'eye' },
      { value: 'dup', label: W.t('Duplicar la vista'), icon: 'copy', gap: true },
      m.db.views.length > 1 ? { value: 'del', label: W.t('Eliminar la vista'), icon: 'trash', destructive: true } : null
    ].filter(Boolean);
    W.Menu.open(anchor, items, { title: view.name }).then(function (v) {
      if (!v) return;
      if (v === 'rename') W.Sheet.prompt({ title: W.t('Nombre de la vista'), value: view.name, maxLength: 40, ok: W.t('Guardar') }).then(function (n) { if (n) setView(ctx, function (vw) { vw.name = n; }); });
      else if (v === 'type') W.Menu.open(anchor, Object.keys(P().VIEWS).map(function (k) { return { value: k, label: P().VIEWS[k].label, icon: P().VIEWS[k].icon, on: k === view.type }; })).then(function (t) { if (t) setView(ctx, function (vw) { vw.type = t; }); });
      else if (v === 'group') W.Menu.open(anchor, m.db.props.filter(function (p) { return p.type === 'status' || p.type === 'select' || p.type === 'check' || p.type === 'multi'; }).map(function (p) { return { value: p.id, label: p.name, on: view.group === p.id }; })).then(function (g) { if (g) setView(ctx, function (vw) { vw.group = g; }); });
      else if (v === 'date') W.Menu.open(anchor, m.db.props.filter(function (p) { return p.type === 'date'; }).map(function (p) { return { value: p.id, label: p.name, on: view.date === p.id }; })).then(function (g) { if (g) setView(ctx, function (vw) { vw.date = g; }); });
      else if (v === 'sort') W.Menu.open(anchor, m.db.props.map(function (p) { return { value: p.id, label: p.name, icon: P().PROPS[p.type].icon, on: (view.sort[0] || {}).p === p.id }; }).concat([{ value: '__none', label: W.t('Sin orden (manual)'), gap: true }]), { title: W.t('Ordenar por') }).then(function (pid) {
        if (!pid) return;
        if (pid === '__none') { setView(ctx, function (vw) { vw.sort = []; }); return; }
        W.Menu.open(anchor, [{ value: '1', label: W.t('De menor a mayor (A→Z)') }, { value: '-1', label: W.t('De mayor a menor (Z→A)') }]).then(function (d) { if (d) setView(ctx, function (vw) { vw.sort = [{ p: pid, d: +d }]; }); });
      });
      else if (v === 'filter') filterSheet(ctx);
      else if (v === 'props') {
        var host = U.el('div');
        var draw = function () {
          U.clear(host);
          var cur = (P().get(ctx.id).db.views.filter(function (x) { return x.id === view.id; })[0] || view);
          host.appendChild(W.UI.section({ header: W.t('Se ven en «{name}»', { name: view.name }), items: m.db.props.filter(function (p) { return p.id !== 'title'; }).map(function (p) {
            return W.UI.cell({ icon: P().PROPS[p.type].icon, title: p.name, right: W.UI.toggle((cur.hide || []).indexOf(p.id) < 0, function (on) { setView(ctx, function (vw) { vw.hide = (vw.hide || []).filter(function (x) { return x !== p.id; }); if (!on) vw.hide.push(p.id); }); }, p.name) });
          }) }));
        };
        draw();
        W.Sheet.open({ title: W.t('Propiedades'), body: [host] });
      }
      else if (v === 'dup') newView(ctx, Object.assign(JSON.parse(JSON.stringify(view)), { name: W.t('{name} (copia)', { name: view.name }) }));
      else if (v === 'del') { P().setDb(ctx.id, function (d) { d.views = d.views.filter(function (x) { return x.id !== view.id; }); }); ctx.state.view = null; ctx.redraw(); }
    });
  }
  function addView(ctx, anchor) {
    W.Menu.open(anchor, Object.keys(P().VIEWS).map(function (k) { return { value: k, label: P().VIEWS[k].label, icon: P().VIEWS[k].icon }; }), { title: W.t('Nueva vista') }).then(function (t) {
      if (!t) return;
      var m = P().get(ctx.id);
      var group = t === 'board' ? (m.db.props.filter(function (p) { return p.type === 'status' || p.type === 'select'; })[0] || {}).id || null : null;
      var date = t === 'calendar' ? (m.db.props.filter(function (p) { return p.type === 'date'; })[0] || {}).id || null : null;
      newView(ctx, { name: P().VIEWS[t].label, type: t, group: group, date: date });
    });
  }

  /* ---------- Componente ---------- */
  var states = {};
  // Guarda el nombre que se está escribiendo en una base de datos insertada (si lo hay)
  var flushTitle = null;
  /** render(dbId, { inline, view, readOnly, onOpenPage, onView }) → elemento que se repinta solo */
  function render(dbId, o) {
    o = o || {};
    var st = states[dbId + (o.inline ? ':i' : '')] || (states[dbId + (o.inline ? ':i' : '')] = { view: o.view || null, q: '', month: null });
    var host = U.el('div.dbv' + (o.inline ? '.inline' : ''), { attrs: { 'data-db': dbId } });
    var ctx = { id: dbId, el: host, state: st, ro: !!o.readOnly, onView: o.onView,
      open: function (id, opts) { if (o.onOpenPage) o.onOpenPage(id, opts); },
      redraw: function () { draw(); } };
    // Llega un cambio (de aquí, de otro dispositivo o del equipo): se repinta sin cortar a quien busca; si se está
    // escribiendo el título, al salir de él; y si se está pulsando algo, al soltarlo (si no, ese clic se perdería)
    var repaint = function () { if (host.isConnected) W.UI.keepCaret(host, draw); };
    var behind = false, again = function () {
      var a = document.activeElement;
      if (a && a.classList.contains('dbv-title') && host.contains(a)) { behind = true; return; }
      W.UI.afterPress(repaint);
    };
    var unsub = P().subscribe(function (r) {
      if (!host.isConnected) { unsub(); return; }
      if (r.props || r.create || r.schema || r.trash || r.restore || r.destroy || r.remote || r.index || r.meta || r.move) again();
    });
    // Los nombres de quienes están en el equipo llegan con él, quizá después de pintar la base de datos
    var off = (P().get(dbId) || {}).team && W.People ? W.People.subscribe(function (r) { if (!host.isConnected) off(); else if (r === 'team') again(); }) : null;
    function draw() {
      var m = P().get(dbId);
      U.clear(host);
      if (!m || !m.db) { host.appendChild(U.el('div.dbv-empty', { text: W.t('Esta base de datos ya no existe.') })); return; }
      var db = m.db;
      var view = db.views.filter(function (v) { return v.id === st.view; })[0] || db.views[0];
      st.view = view.id;
      ctx.db = db; ctx.view = JSON.parse(JSON.stringify(view));
      ctx.rows = P().viewRows(dbId, view, (st.q || '').trim());
      // Cabecera: título (en las insertadas), pestañas de vistas y herramientas
      if (o.inline) {
        var title = U.el('div.dbv-title', { attrs: { contenteditable: ctx.ro ? 'false' : 'true', translate: ctx.ro ? null : 'no', 'data-ph': W.t('Base de datos sin título'), spellcheck: 'false' }, text: m.title || '' });
        title.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } e.stopPropagation(); });
        var typed = false, timer = null;
        // Como el título de una página: se guarda también mientras se escribe. Si solo se guardara al salir del campo, al cerrar
        // la app sin tocar nada más se perdería
        var syncTitle = function () {
          clearTimeout(timer); flushTitle = null;
          var now = P().get(dbId), t = typed && now ? W.UI.titleText(title, P().MAX.title) : '';
          // Solo si se ha escrito aquí: si no, desharía el nombre que le ha puesto otro dispositivo
          if (typed && now && t !== (now.title || '')) P().update(dbId, { title: t }, { reason: 'title' });
          typed = false;
        };
        title.addEventListener('input', function () { typed = true; clearTimeout(timer); timer = setTimeout(syncTitle, 300); flushTitle = syncTitle; });
        title.addEventListener('blur', function () {
          syncTitle();
          if (behind) { behind = false; W.UI.afterPress(draw); }
        });
        host.appendChild(U.el('div.dbv-head', [U.el('span.dbv-head-ic', [U.icon(m.icon || 'database')]), title,
          U.el('button.nav-icon', { attrs: { 'aria-label': W.t('Abrir a pantalla completa'), title: W.t('Abrir a pantalla completa') }, on: { click: function () { ctx.open(dbId); } } }, [U.icon('expand')])]));
      }
      var tabs = U.el('div.dbv-tabs', db.views.map(function (v) {
        var b = U.el('button.dbv-tab' + (v.id === view.id ? '.on' : ''), { attrs: { type: 'button' } }, [U.icon(P().VIEWS[v.type].icon, 'xs'), U.el('span', { text: v.name })]);
        b.addEventListener('click', function (e) { if (v.id === view.id) { if (!ctx.ro) viewMenu(ctx, e.currentTarget); return; } st.view = v.id; if (o.onView) o.onView(v.id); draw(); });
        return b;
      }));
      if (!ctx.ro) tabs.appendChild(U.el('button.dbv-tab.add', { attrs: { type: 'button', 'aria-label': W.t('Nueva vista'), title: W.t('Nueva vista') }, on: { click: function (e) { addView(ctx, e.currentTarget); } } }, [U.icon('plus', 'xs')]));
      var search = U.el('input.dbv-search', { attrs: { type: 'search', placeholder: W.t('Buscar'), 'aria-label': W.t('Buscar en la base de datos') } });
      search.value = st.q || '';
      var find = U.debounce(function () { W.UI.afterPress(repaint); }, 200);
      // A mitad de un acento (´ y después la letra) no se repinta: se rompería. En el móvil toda palabra se compone, y allí sí
      search.addEventListener('input', function (e) { st.q = search.value; if (!e.isComposing || !W.Layout.desktop) find(); });
      search.addEventListener('compositionend', find);
      search.addEventListener('keydown', function (e) { e.stopPropagation(); });
      var nf = (view.filter || []).length;
      var tools = U.el('div.dbv-tools', [search,
        U.el('button.btn.xs.ghost' + (nf ? '.on' : ''), { attrs: { title: W.t('Filtrar') }, on: { click: function () { filterSheet(ctx); } } }, [U.icon('filter', 'sm'), nf ? String(nf) : null]),
        U.el('button.btn.xs.ghost' + ((view.sort || []).length ? '.on' : ''), { attrs: { title: W.t('Ordenar'), 'aria-label': W.t('Ordenar') }, on: { click: function (e) { var a = e.currentTarget; ctx.view = view; viewMenuSort(ctx, a); } } }, [U.icon('sort', 'sm')]),
        ctx.ro ? null : U.el('button.btn.xs.primary', { on: { click: function () { newRow(ctx, {}); } } }, [U.icon('plus', 'sm'), W.t('Nueva')])
      ]);
      host.appendChild(U.el('div.dbv-bar', [tabs, tools]));
      var body;
      switch (view.type) {
        case 'board': body = boardView(ctx); break;
        case 'list': body = listView(ctx); break;
        case 'calendar': body = calendarView(ctx); break;
        case 'gallery': body = galleryView(ctx); break;
        default: body = tableView(ctx);
      }
      if (!ctx.rows.length && view.type !== 'calendar' && view.type !== 'board') {
        host.appendChild(U.el('div.dbv-empty', [U.el('p', { text: st.q || nf ? W.t('No hay filas con estos filtros.') : W.t('Aún no hay nada aquí.') }), ctx.ro ? null : U.el('button.btn.sm.soft', { on: { click: function () { newRow(ctx, {}); } } }, [U.icon('plus', 'sm'), W.t('Añadir la primera')])]));
      } else host.appendChild(body);
    }
    function viewMenuSort(c, a) {
      var m = P().get(dbId), view = c.view;
      W.Menu.open(a, m.db.props.map(function (p) { return { value: p.id, label: p.name, icon: P().PROPS[p.type].icon, on: (view.sort[0] || {}).p === p.id }; }).concat([{ value: '__none', label: W.t('Sin orden (manual)'), gap: true }]), { title: W.t('Ordenar por') }).then(function (pid) {
        if (!pid) return;
        if (pid === '__none') { setView(c, function (vw) { vw.sort = []; }); return; }
        W.Menu.open(a, [{ value: '1', label: W.t('De menor a mayor (A→Z)') }, { value: '-1', label: W.t('De mayor a menor (Z→A)') }]).then(function (d) { if (d) setView(c, function (vw) { vw.sort = [{ p: pid, d: +d }]; }); });
      });
    }
    draw();
    return host;
  }

  /** Propiedades de una fila, arriba de su página */
  function rowProps(rowId, o) {
    o = o || {};
    var row = P().get(rowId); if (!row) return null;
    var db = P().get(row.parent); if (!db || !db.db) return null;
    var host = U.el('div.dbv-rowprops');
    var draw = function () {
      U.clear(host);
      var r = P().get(rowId); if (!r) return;
      db.db.props.filter(function (p) { return p.id !== 'title'; }).forEach(function (p) {
        var val = U.el('button.dbv-rp-v', { attrs: { type: 'button', disabled: o.readOnly } }, [cellContent(r, p)]);
        if (!(P().propValue(r, p) != null && P().propValue(r, p) !== '' && !(Array.isArray(P().propValue(r, p)) && !P().propValue(r, p).length)) && p.type !== 'check' && p.type !== 'created' && p.type !== 'updated') val.appendChild(U.el('span.dbv-rp-empty', { text: W.t('Vacío') }));
        val.addEventListener('click', function () { editValue(rowId, p, val, draw); });
        host.appendChild(U.el('div.dbv-rp', [U.el('span.dbv-rp-k', [U.icon(P().PROPS[p.type].icon, 'xs'), U.el('span', { text: p.name })]), val]));
      });
      if (!o.readOnly) host.appendChild(U.el('button.dbv-rp-add', { attrs: { type: 'button' }, on: { click: function (e) { addProp({ id: db.id, redraw: draw }, e.currentTarget); } } }, [U.icon('plus', 'xs'), W.t('Añadir propiedad')]));
    };
    var unsub = P().subscribe(function (r) { if (!host.isConnected) { unsub(); return; } if (r.props || r.schema || r.index) W.UI.afterPress(draw); });
    draw();
    return host;
  }

  W.DbView = { render: render, rowProps: rowProps, editValue: editValue, cellContent: cellContent, flush: function () { if (flushTitle) flushTitle(); } };
})(window.Whider);
