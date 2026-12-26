/**
 * WHIDER · Cuaderno: seleccionar varios bloques, copiar, cortar y pegar, y buscar y reemplazar en la página
 *
 *  - Varios bloques a la vez: arrastrando de un bloque a otro (o desde el margen), Mayús + clic, Ctrl A dos veces, Esc
 *    (el bloque en el que se escribe), Mayús + ↑/↓ desde el borde de un bloque o «Seleccionar» en el menú del bloque
 *    (en el móvil, después se tocan los demás).
 *  - Con bloques seleccionados: Ctrl C, Ctrl X y Ctrl V, Ctrl D duplica, Supr los borra, Tab sangra, las flechas mueven
 *    la selección (con Mayús la amplían) e Intro vuelve a escribir.
 *  - Lo copiado lleva tres formas: texto (Markdown) para cualquier app, HTML para Docs, Word o el correo, y los bloques
 *    tal cual para pegarlos en otra página sin perder nada (casillas, tablas, imágenes, enlaces a páginas…).
 *  - Al pegar desde fuera llegan con su forma las tablas de una hoja de cálculo y las listas, títulos, casillas, citas,
 *    código y tablas de una web, Docs, Word o el correo. Ctrl Mayús V pega solo el texto.
 *  - Ctrl F busca en la página (con reemplazar).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, P = function () { return W.Pages; };
  var MIME = 'application/x-whider-blocks';
  var C = W.Caret;
  // Lo último que se ha copiado en el Cuaderno (en cualquier página): para «Pegar debajo» aunque el sistema no deje
  // leer el portapapeles, y para reconocerlo al pegarlo aunque el navegador no conserve los bloques
  var last = null;
  var CODE_LANG = { javascript: 'JavaScript', typescript: 'JavaScript', javascriptreact: 'JavaScript', typescriptreact: 'JavaScript', python: 'Python', html: 'HTML', css: 'CSS', scss: 'CSS', json: 'JSON', jsonc: 'JSON', sql: 'SQL', java: 'Java', c: 'C', cpp: 'C', shellscript: 'Bash', bash: 'Bash' };

  function norm(s) { return String(s || '').replace(/\r/g, '').replace(/\s+$/g, ''); }
  function clone(list) { return JSON.parse(JSON.stringify(list)); }
  /** Bloques con identificadores nuevos y la sangría desde cero (lo de dentro conserva su nivel) */
  function fresh(list) {
    var min = list.length ? Math.min.apply(null, list.map(function (b) { return b.i || 0; })) : 0;
    return list.map(function (b) {
      var c = P().cleanBlock(Object.assign(clone(b), { id: P().block('p').id, at: Date.now() }));
      if (!c) return null;
      var i = (c.i || 0) - min; if (i > 0) c.i = i; else delete c.i;
      return c;
    }).filter(Boolean);
  }
  /** Una tabla con el resultado de sus fórmulas (para pegarla en una hoja de cálculo o en un documento) */
  function computedRows(b) {
    var T = W.TableCalc, lang = W.I18n ? W.I18n.lang : 'es', rows = b.rows || [];
    var g = T ? T.compute(rows, lang) : [];
    return rows.map(function (r, ri) {
      return r.map(function (x, ci) { var v = (g[ri] || [])[ci] || {}; return v.formula && T ? P().escape(v.e ? '#' + v.e : T.formatNumber(v.n, v.f, lang)) : x; });
    });
  }
  /** Lo que se copia: texto, HTML y los bloques */
  function payload(list) {
    var shown = list.map(function (b) { return b.t === 'table' ? Object.assign({}, b, { rows: computedRows(b) }) : b; });
    var one = list.length === 1 ? list[0] : null, text;
    // Un bloque de texto solo: su texto sin marcas; una tabla: columnas con tabuladores (como en una hoja de cálculo)
    if (one && /^(p|h1|h2|h3|quote|callout|code)$/.test(one.t)) text = P().plain(one.x || '');
    else if (one && one.t === 'table') text = shown[0].rows.map(function (r) { return r.map(function (x) { return P().plain(x).replace(/[\t\n]+/g, ' '); }).join('\t'); }).join('\n');
    else if (one && one.t === 'file') text = one.n || '';
    else text = P().blocksMarkdown(shown);
    // Dentro del HTML van los bloques de verdad (las tablas con sus fórmulas), no los que se muestran
    return { text: text, html: P().blocksHtml(shown, list), json: JSON.stringify(list), blocks: list };
  }
  /** Escribe en el portapapeles las tres formas (texto, HTML y los bloques) → Promise: ¿se ha podido? */
  function write(data) {
    last = { text: data.text, blocks: clone(data.blocks), at: Date.now() };
    var more = { 'text/html': data.html };
    more[MIME] = data.json;
    return U.copy(data.text, more);
  }
  /** Lee el portapapeles (para «Pegar debajo»): { text, html } o null si el sistema no deja */
  function read() {
    var cb = navigator.clipboard, A = /** @type {any} */ (window).WhiderAndroid;
    // En la app de Android lo lee la app: la vista web no deja
    if (A && A.clipboard) { try { return Promise.resolve(Object.assign({ text: '', html: '' }, JSON.parse(A.clipboard()))); } catch (e) { /* como en un navegador */ } }
    if (cb && cb.read) {
      return cb.read().then(function (items) {
        var out = { text: '', html: '' }, jobs = [];
        items.forEach(function (it) {
          if (it.types.indexOf('text/html') >= 0) jobs.push(it.getType('text/html').then(function (b) { return b.text(); }).then(function (t) { out.html = t; }));
          if (it.types.indexOf('text/plain') >= 0) jobs.push(it.getType('text/plain').then(function (b) { return b.text(); }).then(function (t) { out.text = t; }));
        });
        return Promise.all(jobs).then(function () { return out; });
      }).catch(function () { return cb.readText ? cb.readText().then(function (t) { return { text: t, html: '' }; }, function () { return null; }) : null; });
    }
    if (cb && cb.readText) return cb.readText().then(function (t) { return { text: t, html: '' }; }, function () { return null; });
    return Promise.resolve(null);
  }
  /** ¿Texto de una hoja de cálculo? Todas las filas con las mismas columnas (el código sangrado con tabuladores no) */
  function looksTsv(text) {
    var lines = norm(text).split('\n');
    var counts = lines.map(function (l) { return (l.match(/\t/g) || []).length; });
    return counts[0] >= 1 && counts.every(function (c) { return c === counts[0]; });
  }
  /**
   * Lo pegado → bloques, si tiene forma de bloques: los de WHIDER, una tabla, o una web / Docs / Word con listas,
   * títulos… Devuelve null si es texto corriente (lo pega el editor como siempre).
   */
  function parse(d) {
    var text = d.text || '', html = d.html || '', list = null;
    if (d.json) { try { list = JSON.parse(d.json); } catch (e) { list = null; } }
    if (!list && html.indexOf('data-whider-blocks') >= 0) list = P().fromHtml(html);
    if (!list && last && text && norm(text) === norm(last.text) && Date.now() - last.at < 36e5) list = clone(last.blocks);
    if (list && list.length) return fresh(list);
    if (d.plain) return null;
    if (d.vscode && text.indexOf('\n') >= 0) return [P().block('code', P().escape(text.replace(/\r/g, '').replace(/\n+$/, '')), { l: CODE_LANG[d.vscode] || '' })];
    if (/<table[\s>]/i.test(html)) {
      var tl = P().fromHtml(html);
      if (tl.length) return tl;
    }
    if (looksTsv(text)) {
      var tb = P().tableFromText(text);
      if (tb) { var one = [tb]; if (tb.cut) { one.cut = true; delete tb.cut; } return one; }
    }
    if (html) {
      var hl = P().fromHtml(html);
      if (hl.length >= 2 || (hl.length === 1 && /^(table|code|img|hr)$/.test(hl[0].t))) return hl;
    }
    return null;
  }
  /** Los datos de un evento de pegar */
  function fromEvent(cd, plain) {
    var types = Array.prototype.slice.call(cd.types || []), vs = '';
    if (types.indexOf('vscode-editor-data') >= 0) { try { vs = (JSON.parse(cd.getData('vscode-editor-data')) || {}).mode || 'text'; } catch (e) { vs = 'text'; } }
    return { text: cd.getData('text/plain') || '', html: plain ? '' : cd.getData('text/html') || '', json: plain || types.indexOf(MIME) < 0 ? '' : cd.getData(MIME), vscode: vs, plain: !!plain };
  }

  function BlockClip(ed) {
    var root = ed.root;
    var picked = [];          // ids de los bloques seleccionados
    var anchor = null;        // desde dónde se amplía con Mayús
    var bar = null, finder = null;
    var touch = false;        // en el móvil: tocar un bloque lo añade o lo quita
    var drag = null, plainUntil = 0;

    var blocks = function () { return ed.blocks(); };
    var els = function () { return ed.els(); };

    /* ---------- Selección de varios bloques ---------- */
    function list() {
      var bl = blocks(), set = {};
      picked.forEach(function (id) { set[id] = 1; });
      return bl.filter(function (b) { return set[b.id]; });
    }
    /** Lo seleccionado con lo que va dentro (lo de un desplegable cerrado, los subniveles) */
    function withKids() {
      var out = [], seen = {};
      list().forEach(function (b) { [b].concat(ed.childrenOf(b)).forEach(function (x) { if (!seen[x.id]) { seen[x.id] = 1; out.push(x); } }); });
      return blocks().filter(function (b) { return seen[b.id]; });
    }
    function paint() {
      var e = els();
      picked = picked.filter(function (id) { return !!e[id]; });
      U.$$('.bk.bk-picked', root).forEach(function (x) { if (picked.indexOf(x.getAttribute('data-id')) < 0) x.classList.remove('bk-picked'); });
      picked.forEach(function (id) { e[id].classList.add('bk-picked'); });
      root.classList.toggle('bk-has-picked', picked.length > 0);
      root.classList.toggle('bk-picking', touch && picked.length > 0);
      showBar();
    }
    function sink() {
      // El teclado sigue en el editor (para Ctrl C, Supr, las flechas…) sin cursor dentro de ningún bloque
      var s = C.sel(); if (s) s.removeAllRanges();
      root.setAttribute('tabindex', '-1');
      if (document.activeElement !== root) root.focus({ preventScroll: true });
    }
    function pick(ids, opts) {
      if (ed.ro) return;
      picked = ids.slice();
      if (opts && opts.anchor !== undefined) anchor = opts.anchor;
      if (opts && opts.touch !== undefined) touch = opts.touch;
      if (!picked.length) { clear(); return; }
      paint();
      if (!opts || opts.focus !== false) sink();
    }
    function clear(keep) {
      if (!picked.length && !touch) return;
      picked = []; anchor = null; touch = false;
      paint();
      if (!keep && document.activeElement === root) root.blur();
    }
    /** Del bloque a al b (en el orden de la página, solo los visibles) */
    function range(a, b) {
      var bl = blocks(), i = bl.indexOf(a), j = bl.indexOf(b);
      if (i < 0 || j < 0) return [];
      if (i > j) { var k = i; i = j; j = k; }
      return bl.slice(i, j + 1).filter(ed.visible).map(function (x) { return x.id; });
    }
    function toggle(b) {
      var k = picked.indexOf(b.id);
      if (k >= 0) picked.splice(k, 1); else picked.push(b.id);
      anchor = b.id;
      var order = blocks().map(function (x) { return x.id; });
      picked.sort(function (x, y) { return order.indexOf(x) - order.indexOf(y); });
      if (!picked.length) { clear(); return; }
      paint(); if (!touch) sink();
    }
    function visibleList() { return blocks().filter(ed.visible); }
    function step(dir, extend) {
      var vis = visibleList(), cur = picked.length ? ed.byId(dir < 0 ? picked[0] : picked[picked.length - 1]) : null;
      if (extend && anchor) {
        // Con Mayús, el extremo que no es el ancla avanza
        var a = ed.byId(anchor) || cur, ids = picked, edge = ids[0] === anchor ? ed.byId(ids[ids.length - 1]) : ed.byId(ids[0]);
        var k = vis.indexOf(edge) + dir;
        if (k < 0 || k >= vis.length) return;
        pick(range(a, vis[k]), { anchor: anchor });
        scrollTo(vis[k]);
        return;
      }
      var i = vis.indexOf(cur) + dir;
      if (i < 0 || i >= vis.length) return;
      pick([vis[i].id], { anchor: vis[i].id });
      scrollTo(vis[i]);
    }
    function scrollTo(b) { var e = els()[b.id]; if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest' }); }
    function all() { pick(visibleList().map(function (b) { return b.id; }), { anchor: null }); }

    /* ---------- Copiar, cortar, pegar ---------- */
    function copy(cut, from) {
      var src = from || withKids();
      if (!src.length) return Promise.resolve(false);
      // Lo que se está escribiendo ya está en los bloques (cada letra los actualiza)
      var data = payload(fresh(src));
      return write(data).then(function (ok) {
        if (!ok) { W.Toast.show({ text: W.t('No se ha podido copiar'), icon: 'alert' }); return false; }
        if (cut) remove(src, { cut: true });
        else W.Toast.show({ text: src.length === 1 ? W.t('Bloque copiado') : W.t('{n} bloques copiados', { n: src.length }), icon: 'copy', duration: 1600 });
        return true;
      });
    }
    /** Quita bloques (con su contenido). Al cortar, los enlaces a subpáginas no mueven nada a la papelera. */
    function remove(src, opts) {
      if (!src.length) return;
      ed.structural();
      var gone = {}, bl = blocks();
      src.forEach(function (b) { gone[b.id] = 1; ed.childrenOf(b).forEach(function (x) { gone[x.id] = 1; }); });
      var first = bl.findIndex(function (b) { return gone[b.id]; });
      var subs = opts && opts.cut ? [] : bl.filter(function (b) { if (!gone[b.id] || b.t !== 'page' || !b.ref) return false; var pm = P().get(b.ref); return pm && pm.parent === ed.pageId; });
      for (var i = bl.length - 1; i >= 0; i--) if (gone[bl[i].id]) bl.splice(i, 1);
      if (!bl.length) bl.push(ed.newBlock('p'));
      clear(true);
      ed.renderAll();
      var near = bl[Math.min(first, bl.length - 1)];
      if (near) { if (ed.isText(near)) ed.focusBlock(near, 'start'); else pick([near.id]); }
      ed.save();
      var n = Object.keys(gone).length;
      W.Toast.show({
        text: opts && opts.cut ? (n === 1 ? W.t('Bloque cortado') : W.t('{n} bloques cortados', { n: n })) : (n === 1 ? W.t('Bloque eliminado') : W.t('{n} bloques eliminados', { n: n })),
        icon: opts && opts.cut ? 'cut' : 'trash',
        action: { label: W.t('Deshacer'), fn: ed.lastStep() }
      });
      if (subs.length) {
        W.Sheet.confirm({ title: subs.length === 1 ? W.t('¿Mover también la subpágina a la papelera?') : W.t('¿Mover también las {n} subpáginas a la papelera?', { n: subs.length }), text: W.t('Estaban enlazadas en los bloques que has borrado.'), ok: W.t('Mover a la papelera'), cancel: W.t('Dejarlas'), danger: true })
          .then(function (ok) { if (ok) subs.forEach(function (b) { P().remove(b.ref); }); });
      }
    }
    /**
     * Pone bloques en la página. Con el cursor en un bloque: donde está el cursor (si está en medio del texto, lo
     * parte); con bloques seleccionados: debajo de ellos.
     */
    function insert(list, at) {
      if (!list.length || ed.ro) return;
      if (list.cut) W.Toast.show({ text: W.t('La tabla era más grande: se han pegado las primeras {r} filas y {c} columnas', { r: P().MAX.rows, c: P().MAX.cols }), icon: 'table' });
      ed.structural();
      var bl = blocks(), b = at && at.b, t = at && at.t, pos, ind = 0, rest = null;
      if (b && t) {
        ind = b.i || 0;
        var s = C.sel(); if (s && s.rangeCount && !s.isCollapsed && t.contains(s.anchorNode)) s.getRangeAt(0).deleteContents();
        if (C.isEmpty(t)) { pos = ed.indexOf(b); if (b.t === 'p') bl.splice(pos, 1); else pos++; }
        else if (C.atEnd(t)) pos = ed.indexOf(b) + 1 + (b.t === 'toggle' && !b.o ? ed.childrenOf(b).length : 0);
        else if (C.atStart(t)) pos = ed.indexOf(b);
        else {
          var tail = C.splitAtCaret(t);
          b.x = b.t === 'code' ? P().escape(t.textContent) : C.html(t);
          rest = ed.newBlock(b.t === 'todo' ? 'todo' : /^(ul|ol|quote|callout|h1|h2|h3)$/.test(b.t) ? b.t : 'p', tail, ind ? { i: ind } : null);
          pos = ed.indexOf(b) + 1;
        }
      } else {
        var after = at && at.after ? at.after : null;
        if (after) { ind = after.i || 0; pos = ed.indexOf(after) + 1 + ed.childrenOf(after).length; }
        else pos = bl.length;
      }
      list.forEach(function (x) { var i = Math.min(8, (x.i || 0) + ind); if (i) x.i = i; else delete x.i; });
      Array.prototype.splice.apply(bl, [pos, 0].concat(list, rest ? [rest] : []));
      clear(true);
      ed.renderAll();
      var lastB = list[list.length - 1];
      if (rest) ed.focusBlock(rest, 'start');
      else if (ed.isText(lastB)) ed.focusBlock(lastB, 'end');
      else pick(list.map(function (x) { return x.id; }), { anchor: list[0].id });
      ed.save();
    }
    /** Pegar (Ctrl V o el menú del sistema). Devuelve true si lo ha pegado aquí. */
    function onPaste(ev, b, t) {
      var cd = ev.clipboardData; if (!cd || ed.ro || ev.defaultPrevented) return false;
      var plain = Date.now() < plainUntil; plainUntil = 0;
      var d = fromEvent(cd, plain);
      var inText = !!(b && t);
      if (!inText && !picked.length) return false;
      var got = parse(d);
      if (!got && plain && inText) {
        ev.preventDefault();
        var lines = norm(d.text).split('\n');
        if (lines.length < 2 || b.t === 'code') { document.execCommand('insertText', false, d.text); return true; }
        insert(lines.map(function (l) { return ed.newBlock('p', P().escape(l)); }), { b: b, t: t });
        return true;
      }
      if (!got && !inText) {
        // Con bloques seleccionados, el texto corriente también se pega como bloques (debajo)
        var txt = norm(d.text);
        if (!txt) return false;
        got = plain ? txt.split('\n').map(function (l) { return ed.newBlock('p', P().escape(l)); }) : P().fromMarkdown(txt);
      }
      if (!got || !got.length) return false;
      ev.preventDefault();
      var sel = withKids();
      insert(got, inText ? { b: b, t: t } : { after: sel[sel.length - 1] });
      return true;
    }
    /** «Pegar debajo» desde un menú: lo del portapapeles (si el sistema deja leerlo) o lo último copiado aquí */
    function pasteBelow(b) {
      var put = function (got) { if (got && got.length) insert(got, { after: b }); else W.Toast.show({ text: W.t('No hay nada copiado'), icon: 'paste' }); };
      read().then(function (d) {
        if (d && (d.text || d.html)) {
          var got = parse(d);
          if (!got) { var txt = norm(d.text); got = txt ? P().fromMarkdown(txt) : null; }
          put(got);
        } else put(last && Date.now() - last.at < 36e5 ? fresh(last.blocks) : null);
      });
    }

    /* ---------- Duplicar, sangrar, convertir y mover lo seleccionado ---------- */
    function duplicateSel() {
      var src = withKids(); if (!src.length) return;
      ed.structural();
      var bl = blocks(), copies = src.map(function (b) { return Object.assign(clone(b), { id: P().block('p').id }); });
      var pos = ed.indexOf(src[src.length - 1]) + 1;
      Array.prototype.splice.apply(bl, [pos, 0].concat(copies));
      ed.renderAll();
      var top = copies.filter(function (c, k) { return picked.indexOf(src[k].id) >= 0; });
      pick(top.map(function (c) { return c.id; }), { anchor: top[0].id });
      ed.save();
    }
    function indentSel(dir) {
      var src = withKids(); if (!src.length) return;
      var bl = blocks(), first = bl.indexOf(src[0]);
      if (dir > 0 && (first === 0 || (src[0].i || 0) >= (bl[first - 1].i || 0) + 1)) return;
      if (dir < 0 && src.every(function (b) { return !(b.i || 0); })) return;
      ed.structural();
      src.forEach(function (b) { var i = Math.max(0, Math.min(8, (b.i || 0) + dir)); if (i) b.i = i; else delete b.i; });
      ed.decorate(); ed.save(); paint();
    }
    function moveSel(dir) {
      var src = withKids(); if (!src.length) return;
      var bl = blocks(), from = bl.indexOf(src[0]), to = bl.indexOf(src[src.length - 1]);
      // Solo un tramo seguido
      if (to - from + 1 !== src.length) return;
      if (dir < 0) {
        if (from === 0) return;
        var pi = from - 1; while (pi > 0 && (bl[pi].i || 0) > (src[0].i || 0)) pi--;
        ed.structural();
        bl.splice(from, src.length);
        Array.prototype.splice.apply(bl, [pi, 0].concat(src));
      } else {
        if (to + 1 >= bl.length) return;
        var nxt = bl[to + 1], end = to + 2 + ed.childrenOf(nxt).length;
        ed.structural();
        bl.splice(from, src.length);
        Array.prototype.splice.apply(bl, [end - src.length, 0].concat(src));
      }
      ed.renderAll(); paint(); scrollTo(src[0]); ed.save();
    }
    function convertSel(t) {
      var src = list().filter(ed.isText); if (!src.length) return;
      ed.structural();
      src.forEach(function (b) {
        var tEl = ed.textEl(b), keep = tEl ? (b.t === 'code' ? P().escape(tEl.textContent) : C.html(tEl)) : (b.x || '');
        b.t = t;
        b.x = t === 'code' ? keep.replace(/<br>/g, '\n') : keep;
        if (t === 'todo') b.c = !!b.c;
        if (t === 'toggle') b.o = true;
        if (t === 'callout') b.ic = b.ic || 'bolt';
        var cleaned = P().cleanBlock(b); Object.keys(b).forEach(function (k) { if (!(k in cleaned)) delete b[k]; }); Object.assign(b, cleaned);
      });
      ed.renderAll(); paint(); ed.save();
    }
    function turnMenu(anchorEl) {
      var types = ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'todo', 'toggle', 'quote', 'callout', 'code'];
      W.Menu.open(anchorEl, types.map(function (k) { var d = P().BLOCKS[k]; return { value: k, label: d.label, icon: d.icon }; }), { title: W.t('Convertir en') }).then(function (v) { if (v) convertSel(v); });
    }

    /* ---------- Barra de la selección ---------- */
    function showBar() {
      if (!picked.length || ed.destroyed()) { if (bar) bar.classList.remove('show'); return; }
      if (!bar) {
        var btn = function (icon, label, fn, cls) {
          return U.el('button.bk-sb-btn' + (cls ? '.' + cls : ''), { attrs: { type: 'button', title: label, 'aria-label': label }, on: { mousedown: function (e) { e.preventDefault(); }, click: function (e) { e.preventDefault(); fn(e); } } }, [U.icon(icon), U.el('span', { text: label })]);
        };
        bar = U.el('div.bk-selbar', { attrs: { role: 'toolbar', 'aria-label': W.t('Bloques seleccionados') } }, [
          U.el('span.bk-sb-n', { attrs: { 'aria-live': 'polite' } }),
          btn('copy', W.t('Copiar'), function () { copy(false); }),
          btn('cut', W.t('Cortar'), function () { copy(true); }),
          btn('layers', W.t('Duplicar'), function () { duplicateSel(); }),
          btn('swap', W.t('Convertir'), function (e) { turnMenu(e.currentTarget); }, 'bk-sb-turn'),
          btn('trash', W.t('Eliminar'), function () { remove(withKids()); }, 'danger'),
          U.el('button.bk-sb-x', { attrs: { type: 'button', title: W.t('Cancelar (Esc)'), 'aria-label': W.t('Cancelar la selección') }, on: { mousedown: function (e) { e.preventDefault(); }, click: function () { clear(); } } }, [U.icon('close')])
        ]);
        document.body.appendChild(bar);
      }
      var n = picked.length;
      bar.querySelector('.bk-sb-n').textContent = touch && n === 1 ? W.t('Toca más bloques') : U.plural(n, 'bloque', 'bloques');
      bar.querySelector('.bk-sb-turn').hidden = !list().some(ed.isText);
      bar.classList.add('show');
    }

    /* ---------- Ratón: arrastrar de un bloque a otro, Mayús + clic, Ctrl + clic ---------- */
    function blockAt(x, y) {
      var el = document.elementFromPoint(x, y), bel = el && el.closest ? el.closest('.bk') : null;
      if (bel && bel.parentNode === root) return bel;
      // Fuera de los bloques (en el margen): el que está a esa altura, o el más cercano
      var best = null, dist = Infinity;
      visibleList().forEach(function (b) {
        var e = els()[b.id]; if (!e) return;
        var r = e.getBoundingClientRect(), d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
        if (d < dist) { dist = d; best = e; }
      });
      return best;
    }
    function onDown(ev) {
      if (ev.button !== 0 || ed.ro) return;
      var t = ev.target, bel = t.closest ? t.closest('.bk') : null;
      if (bel && bel.parentNode !== root) bel = null;
      if (touch && picked.length) {
        // Móvil (o «Seleccionar» del menú): tocar un bloque lo añade o lo quita
        if (bel) { ev.preventDefault(); toggle(bel._b); }
        return;
      }
      var focusB = document.activeElement && document.activeElement.closest && document.activeElement.closest('.bk');
      if (bel && (ev.shiftKey || ((ev.ctrlKey || ev.metaKey) && picked.length))) {
        // Mayús + clic: del bloque seleccionado (o en el que se escribía) a este. Ctrl + clic: añade o quita uno.
        var from = picked.length ? ed.byId(anchor || picked[0]) : focusB && focusB.parentNode === root ? focusB._b : null;
        if (ev.shiftKey && from && from !== bel._b) { ev.preventDefault(); pick(range(from, bel._b), { anchor: from.id }); return; }
        if (!ev.shiftKey) { ev.preventDefault(); toggle(bel._b); return; }
      }
      // El asa de un bloque seleccionado no quita la selección (su menú es de ese bloque)
      if (t.closest && t.closest('.bk-gutter')) { if (picked.length && bel && picked.indexOf(bel._b.id) < 0) clear(true); return; }
      if (picked.length) clear(true);
      if (t.closest && t.closest('button, input, select, textarea, .bk-db, .bk-table-wrap')) return;
      drag = { from: bel ? bel._b.id : null, y: ev.clientY, on: false };
      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('mouseup', onUp, true);
    }
    function onMove(ev) {
      if (!drag) return;
      if (!(ev.buttons & 1)) { onUp(); return; }
      var bel = blockAt(ev.clientX, ev.clientY);
      if (!bel) return;
      var from = drag.from ? ed.byId(drag.from) : null;
      if (!drag.on) {
        // Empieza al llegar a otro bloque (o, desde el margen, al moverse un poco)
        if (from && bel._b === from) return;
        if (!from && Math.abs(ev.clientY - drag.y) < 6) return;
        drag.on = true;
        if (!from) { from = bel._b; drag.from = from.id; }
        root.classList.add('bk-dragsel');
      }
      ev.preventDefault();
      pick(range(from, bel._b), { anchor: from.id });
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup', onUp, true);
      if (drag && drag.on) { root.classList.remove('bk-dragsel'); sink(); }
      drag = null;
    }
    root.addEventListener('mousedown', onDown);
    // Tocar fuera del editor (el título, la barra lateral…) quita la selección; los menús y la barra, no
    var onDocDown = function (ev) {
      if (!picked.length) return;
      var t = ev.target;
      if (root.contains(t) || (bar && bar.contains(t)) || (t.closest && t.closest('.menu-layer, .alert-layer, .sheet, .toast, .bk-find'))) return;
      clear(true);
    };
    document.addEventListener('mousedown', onDocDown, true);
    document.addEventListener('touchstart', onDocDown, { capture: true, passive: true });

    /* ---------- Teclado con bloques seleccionados ---------- */
    root.addEventListener('keydown', function (ev) {
      if (!picked.length || ev.target !== root) return;
      var m = ev.ctrlKey || ev.metaKey, k = ev.key;
      var stop = function () { ev.preventDefault(); ev.stopPropagation(); };
      if (k === 'Escape') { stop(); clear(); return; }
      if (k === 'Backspace' || k === 'Delete') { stop(); remove(withKids()); return; }
      if (m && (k === 'c' || k === 'C' || k === 'x' || k === 'X') && !ev.shiftKey && !ev.altKey) { stop(); copy(k === 'x' || k === 'X'); return; }
      if (m && (k === 'a' || k === 'A')) { stop(); all(); return; }
      if (m && (k === 'd' || k === 'D')) { stop(); duplicateSel(); return; }
      if (m && (k === 'z' || k === 'Z')) { stop(); clear(true); if (ev.shiftKey) ed.redo(); else ed.undo(); return; }
      if (m && (k === 'y' || k === 'Y')) { stop(); clear(true); ed.redo(); return; }
      if (m && ev.shiftKey && (k === 'ArrowUp' || k === 'ArrowDown')) { stop(); moveSel(k === 'ArrowUp' ? -1 : 1); return; }
      if (k === 'ArrowUp' || k === 'ArrowDown') { stop(); step(k === 'ArrowUp' ? -1 : 1, ev.shiftKey); return; }
      if (k === 'Tab') { stop(); indentSel(ev.shiftKey ? -1 : 1); return; }
      if (k === 'Enter') {
        stop();
        var first = list().filter(ed.isText)[0] || list()[0];
        clear(true);
        if (first) ed.focusBlock(first, 'end');
      }
    });

    /* ---------- Teclado dentro de un bloque de texto (lo llama el editor) ---------- */
    function key(ev, b, t) {
      var m = ev.ctrlKey || ev.metaKey, k = ev.key;
      // Ctrl Mayús V (Cmd Opción Mayús V en el Mac): pegar solo el texto
      if (m && ev.shiftKey && (k === 'v' || k === 'V')) { plainUntil = Date.now() + 1500; return false; }
      if (m && !ev.shiftKey && (k === 'f' || k === 'F')) { ev.preventDefault(); find(); return true; }
      // Ctrl A: primero el texto del bloque; si ya está todo (o está vacío), todos los bloques
      if (m && !ev.shiftKey && (k === 'a' || k === 'A')) {
        var s = C.sel(), len = (t.textContent || '').length;
        if (!len || (s && !s.isCollapsed && s.toString().length >= len)) { ev.preventDefault(); all(); return true; }
        return false;
      }
      if (k === 'Escape' && !ev.shiftKey && !m && W.Layout.desktop) { ev.preventDefault(); pick([b.id], { anchor: b.id }); return true; }
      // Mayús + ↑/↓ desde el borde del bloque: se seleccionan los bloques
      if (ev.shiftKey && !m && !ev.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) {
        var s2 = C.sel(); if (!s2 || !s2.rangeCount) return false;
        var r = s2.getRangeAt(0), len2 = (t.textContent || '').length;
        var atTop = C.caretOffset(t) === 0 && (s2.isCollapsed || r.startOffset === 0) && C.onFirstLine(t);
        var full = !s2.isCollapsed && s2.toString().length >= len2;
        if (k === 'ArrowUp' && (atTop || full || !len2)) { var vis = visibleList(), i = vis.indexOf(b); ev.preventDefault(); pick(range(vis[Math.max(0, i - 1)], b), { anchor: b.id }); return true; }
        var atBottom = C.atEnd(t) && C.onLastLine(t);
        if (k === 'ArrowDown' && (atBottom || full || !len2)) { var vis2 = visibleList(), j = vis2.indexOf(b); ev.preventDefault(); pick(range(b, vis2[Math.min(vis2.length - 1, j + 1)]), { anchor: b.id }); return true; }
      }
      return false;
    }
    // Si se escribe con la búsqueda abierta, se vuelve a buscar
    var findT = null;
    root.addEventListener('input', function () { if (finder) { clearTimeout(findT); findT = setTimeout(function () { if (finder) finder._run(hitAt); }, 250); } });
    // Copiar o cortar con el menú del sistema (o el de Edición de la app de escritorio) con bloques seleccionados
    root.addEventListener('copy', function (ev) { if (picked.length && ev.target === root && !ev.defaultPrevented) { ev.preventDefault(); copy(false); } });
    root.addEventListener('cut', function (ev) { if (picked.length && ev.target === root && !ev.defaultPrevented) { ev.preventDefault(); copy(true); } });

    /* ---------- Buscar y reemplazar ---------- */
    var hits = [], hitAt = -1, HL = !!(window.CSS && CSS.highlights && window.Highlight);
    function searchable() { return U.$$('.bk-text, .bk-cell', root).filter(function (e) { var bel = e.closest('.bk'); return bel && bel.parentNode === root && !bel.classList.contains('bk-hidden') && !e.closest('.bk-db'); }); }
    /** Los textos de un bloque, sin las menciones (no se buscan ni se reemplazan) */
    function nodesOf(el) { return C.textNodes(el).filter(function (n) { return !C.inMention(n); }); }
    function findAll(q, caseOn) {
      var out = [];
      if (!q) return out;
      var needle = caseOn ? q : q.toLowerCase();
      searchable().forEach(function (el) {
        var nodes = nodesOf(el), txt = '', map = [];
        nodes.forEach(function (n) { map.push({ n: n, from: txt.length }); txt += n.nodeValue; });
        var hay = caseOn ? txt : txt.toLowerCase(), i = hay.indexOf(needle);
        while (i >= 0) {
          var r = document.createRange(), a = i, z = i + needle.length, ok = 0;
          for (var k = 0; k < map.length; k++) {
            var from = map[k].from, to = from + map[k].n.nodeValue.length;
            if (!(ok & 1) && a >= from && a <= to) { r.setStart(map[k].n, a - from); ok |= 1; }
            if ((ok & 1) && z >= from && z <= to) { r.setEnd(map[k].n, z - from); ok |= 2; break; }
          }
          if (ok === 3) out.push({ el: el, range: r });
          i = hay.indexOf(needle, i + Math.max(1, needle.length));
        }
      });
      return out;
    }
    function paintHits() {
      if (!HL) return;
      CSS.highlights.delete('whider-find'); CSS.highlights.delete('whider-find-on');
      if (!hits.length) return;
      var all = new window.Highlight();
      hits.forEach(function (h) { all.add(h.range); });
      CSS.highlights.set('whider-find', all);
      if (hits[hitAt]) CSS.highlights.set('whider-find-on', new window.Highlight(hits[hitAt].range));
    }
    function find() {
      if (finder) { var inp = finder.querySelector('input'); inp.focus(); inp.select(); return; }
      var q = U.el('input.bk-find-q', { attrs: { type: 'search', placeholder: W.t('Buscar en la página'), 'aria-label': W.t('Buscar en la página'), enterkeyhint: 'search' } });
      var r = U.el('input.bk-find-r', { attrs: { type: 'text', placeholder: W.t('Reemplazar por…'), 'aria-label': W.t('Reemplazar por') } });
      var count = U.el('span.bk-find-n', { attrs: { 'aria-live': 'polite' } });
      var caseBtn = U.el('button.bk-find-case', { attrs: { type: 'button', 'aria-pressed': 'false', title: W.t('Distinguir mayúsculas'), 'aria-label': W.t('Distinguir mayúsculas') }, text: 'Aa' });
      var ib = function (icon, label, fn) { return U.el('button.bk-find-btn', { attrs: { type: 'button', title: label, 'aria-label': label }, on: { click: fn } }, [U.icon(icon)]); };
      var row2 = U.el('div.bk-find-row.bk-find-rep', { attrs: { hidden: true } }, [
        r,
        U.el('button.btn.sm.soft', { attrs: { type: 'button' }, text: W.t('Reemplazar'), on: { click: function () { replace(false); } } }),
        U.el('button.btn.sm.soft', { attrs: { type: 'button' }, text: W.t('Todos'), on: { click: function () { replace(true); } } })
      ]);
      var toggleRep = ib('swap', W.t('Reemplazar'), function () { row2.hidden = !row2.hidden; toggleRep.classList.toggle('on', !row2.hidden); if (!row2.hidden) r.focus(); });
      finder = U.el('div.bk-find', { attrs: { role: 'search' } }, [
        U.el('div.bk-find-row', [U.icon('search', 'sm'), q, count, caseBtn, ib('up', W.t('Anterior (Mayús Intro)'), function () { go(-1); }), ib('down', W.t('Siguiente (Intro)'), function () { go(1); }), ed.ro ? null : toggleRep, ib('close', W.t('Cerrar (Esc)'), closeFind)]),
        ed.ro ? null : row2
      ]);
      var run = function (keepAt) {
        hits = findAll(q.value, caseBtn.getAttribute('aria-pressed') === 'true');
        hitAt = hits.length ? Math.min(Math.max(0, keepAt == null ? 0 : keepAt), hits.length - 1) : -1;
        count.textContent = !q.value ? '' : hits.length ? W.t('{i} de {n}', { i: hitAt + 1, n: hits.length }) : W.t('Sin resultados');
        finder.classList.toggle('none', !!q.value && !hits.length);
        paintHits(); reveal();
      };
      finder._run = run;
      q.addEventListener('input', function () { run(0); });
      caseBtn.addEventListener('click', function () { caseBtn.setAttribute('aria-pressed', caseBtn.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); run(hitAt); });
      var keys = function (e) {
        if (e.key === 'Escape') { e.preventDefault(); closeFind(true); }
        else if (e.key === 'Enter' && e.target === q) { e.preventDefault(); go(W.UI.shiftEnter(e) ? -1 : 1); }
        else if (e.key === 'Enter' && e.target === r) { e.preventDefault(); replace(e.ctrlKey || e.metaKey); }
        else if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) { e.preventDefault(); q.focus(); q.select(); }
      };
      finder.addEventListener('keydown', keys);
      document.body.appendChild(finder);
      // Con texto seleccionado, se busca eso
      var s = C.sel(), pre = s && !s.isCollapsed ? s.toString().trim() : '';
      if (pre && pre.length < 80 && pre.indexOf('\n') < 0) q.value = pre;
      q.focus(); q.select();
      if (q.value) run(0);
    }
    /** Lleva a lo encontrado, entre la barra y el teclado: al texto, no a su bloque (un párrafo largo o una tabla no caben enteros) */
    function reveal() {
      var h = hits[hitAt]; if (!h || !finder) return;
      paintHits();
      finder.querySelector('.bk-find-n').textContent = W.t('{i} de {n}', { i: hitAt + 1, n: hits.length });
      // Una tabla ancha se desplaza de lado por dentro
      var side = h.el.closest('.bk-tscroll');
      if (side) {
        var c = h.el.getBoundingClientRect(), s = side.getBoundingClientRect();
        side.scrollLeft += c.left < s.left ? c.left - s.left : Math.max(0, c.right - s.right);
      }
      var r = W.Layout.rect(h.range), v = W.Layout.viewport(), top = W.Layout.rect(finder).bottom + 8, sc = U.scroller(root);
      if (sc && (r.top < top || r.bottom > v.bottom - 80)) { room(v.keyboard ? v.below + 80 + 'px' : ''); sc.scrollTop += (r.top + r.bottom - top - v.bottom) / 2; }
    }
    function go(dir) { if (!hits.length) return; hitAt = (hitAt + dir + hits.length) % hits.length; reveal(); }
    function replace(every) {
      if (!finder || ed.ro) return;
      // Con lo que hay ahora en la página (puede haber cambiado desde que se buscó)
      finder._run(hitAt);
      if (!hits.length) return;
      var by = finder.querySelector('.bk-find-r').value;
      // El resultado de una fórmula no se reemplaza: lo que se cambia es la fórmula
      var todo = (every ? hits.slice() : [hits[hitAt]]).filter(function (h) { return !h.el.classList.contains('calc'); });
      if (!todo.length) { go(1); return; }
      ed.structural();
      // De atrás adelante, para que los rangos que quedan sigan valiendo
      todo.reverse().forEach(function (h) { h.range.deleteContents(); h.range.insertNode(document.createTextNode(by)); });
      var touched = [], tables = [];
      todo.forEach(function (h) { if (touched.indexOf(h.el) < 0) touched.push(h.el); });
      touched.forEach(function (el) {
        el.normalize();
        var bel = el.closest('.bk'), b = bel && bel._b; if (!b) return;
        if (el.classList.contains('bk-cell')) { b.rows[el.getAttribute('data-r')][el.getAttribute('data-c')] = C.html(el); if (tables.indexOf(b) < 0) tables.push(b); return; }
        b.x = b.t === 'code' ? P().escape(el.textContent) : C.html(el);
        el.classList.toggle('is-empty', C.isEmpty(el));
      });
      // Las cuentas de la tabla, con lo nuevo
      tables.forEach(ed.refreshBlock);
      ed.save();
      var back = ed.lastStep();
      W.Toast.show({ text: todo.length === 1 ? W.t('1 cambio') : W.t('{n} cambios', { n: todo.length }), icon: 'check', duration: 1500, action: { label: W.t('Deshacer'), fn: function () { back(); if (finder) finder._run(hitAt); } } });
      finder._run(every ? 0 : hitAt);
    }
    /** El teclado del iPhone tapa media página sin encogerla: se cuenta con él al centrar, y para que lo último también suba */
    function room(px) { var sc = U.scroller(root); if (sc) sc.style.paddingBottom = sc.style.scrollPaddingBottom = px; }
    function closeFind(refocus) {
      if (!finder) return;
      var h = hits[hitAt];
      room('');
      if (finder.parentNode) finder.parentNode.removeChild(finder);
      finder = null; hits = []; hitAt = -1;
      if (HL) { CSS.highlights.delete('whider-find'); CSS.highlights.delete('whider-find-on'); }
      if (refocus && h && document.contains(h.el)) {
        // Vuelve al texto, con lo encontrado seleccionado
        h.el.focus({ preventScroll: true });
        try { var s = C.sel(); s.removeAllRanges(); s.addRange(h.range); } catch (e) { /* el texto ha cambiado */ }
      }
    }

    return {
      key: key,
      onPaste: onPaste,
      /** Pone bloques donde está el cursor (o debajo de lo seleccionado) */
      insert: insert,
      /** Copiar o cortar un bloque desde su menú */
      copyBlock: function (b, cut) { return copy(cut, [b].concat(ed.childrenOf(b))); },
      pasteBelow: pasteBelow,
      /** Empieza a seleccionar con este bloque (desde su menú) */
      select: function (b) { pick([b.id], { anchor: b.id, touch: !W.Layout.desktop || !!(window.matchMedia && matchMedia('(hover: none)').matches) }); },
      picked: function () { return picked.length; },
      paint: paint,
      clear: clear,
      find: find,
      /** Hay algo copiado en el Cuaderno (para mostrar «Pegar debajo») */
      hasCopy: function () { return !!last && Date.now() - last.at < 36e5; },
      /** Fuera la selección y el buscador (al ir a otra sección o con Atrás). Devuelve si había algo */
      leave: function () { var any = picked.length > 0 || !!finder; clear(true); closeFind(false); return any; },
      destroy: function () {
        clear(true); closeFind(false);
        if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
        bar = null;
        document.removeEventListener('mousedown', onDocDown, true);
        document.removeEventListener('touchstart', onDocDown, true);
        onUp();
      }
    };
  }

  W.BlockClip = BlockClip;
  /** Copia el contenido de una página (desde su menú): se pega en otra página tal cual y en otra app como texto */
  BlockClip.copyPage = function (id) {
    var list = P().content(id).blocks.filter(function (b) { return b.t !== 'p' || P().plain(b.x || '').trim(); });
    if (!list.length) { W.Toast.show({ text: W.t('La página está vacía'), icon: 'page' }); return; }
    write(payload(fresh(list))).then(function (ok) {
      W.Toast.show(ok ? { text: W.t('Contenido copiado'), icon: 'copy', duration: 1600 } : { text: W.t('No se ha podido copiar'), icon: 'alert' });
    });
  };
  /** Para las pruebas */
  BlockClip._parse = parse;
  BlockClip._payload = payload;
  BlockClip._looksTsv = looksTsv;
})(window.Whider);
