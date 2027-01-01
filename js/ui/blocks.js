/**
 * WHIDER · Editor por bloques del Cuaderno
 *
 * Cada párrafo, título, lista o casilla es un bloque. Como en los mejores editores:
 *  - «/» abre el menú de bloques (con búsqueda) y «@» menciona páginas, personas, fechas o tareas.
 *  - Atajos de Markdown al escribir: «# », «## », «- », «1. », «[] », «> », «" », «```», «---».
 *  - Intro parte el bloque, Retroceso al principio lo une con el anterior, Tab y Mayús+Tab sangran.
 *  - Barra de formato al seleccionar (negrita, cursiva, subrayado, tachado, código, resaltado y enlace).
 *  - Arrastrar bloques por su asa (ordenador) y menú de cada bloque (duplicar, convertir, mover, copiar, cortar…).
 *  - Seleccionar varios bloques, copiarlos, cortarlos y pegarlos (también desde y hacia otras apps) y buscar y
 *    reemplazar en la página (js/ui/blocks-clip.js).
 *  - Deshacer y rehacer (Ctrl Z, Ctrl Mayús Z o Ctrl Y) paso a paso, también en las tablas y con los cambios de
 *    estructura. Lo que llega de otro dispositivo no se deshace: deshacer solo deshace lo de aquí.
 *  - En el móvil, una barra sobre el teclado con lo más útil.
 * Se guarda solo (y se sincroniza) unos instantes después de dejar de escribir. Solo se guarda lo que ha cambiado en
 * este editor: lo que haya llegado de otro dispositivo mientras la página estaba abierta (o mientras estabas en otra
 * sección) no se pisa con la copia de aquí.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, P = function () { return W.Pages; };
  var DRAG = 'text/x-whider-block';
  var PH = { p: W.t('Escribe o pulsa «/» para elegir un bloque'), h1: W.t('Título 1'), h2: W.t('Título 2'), h3: W.t('Título 3'), ul: W.t('Lista'), ol: W.t('Lista'), todo: W.t('Tarea'), toggle: W.t('Desplegable'), quote: W.t('Cita'), callout: W.t('Escribe algo importante…'), code: W.t('Código') };
  // En el móvil se elige el bloque con el «+» de la barra del teclado (no hay tecla «/» a mano)
  var PH_TOUCH = W.t('Escribe o toca «+» para elegir un bloque');
  var LIST_TYPES = { ul: 1, ol: 1, todo: 1, toggle: 1 };
  var CONT_TYPES = { ul: 1, ol: 1, todo: 1 }; // Intro crea otro igual
  var MD = [
    { re: /^###\s$/, t: 'h3' }, { re: /^##\s$/, t: 'h2' }, { re: /^#\s$/, t: 'h1' },
    { re: /^[-*+]\s$/, t: 'ul' }, { re: /^1[.)]\s$/, t: 'ol' }, { re: /^\[\s?\]\s$/, t: 'todo' }, { re: /^\[x\]\s$/i, t: 'todo', c: true },
    { re: /^>\s$/, t: 'toggle' }, { re: /^["“]\s$/, t: 'quote' }, { re: /^!\s$/, t: 'callout' }
  ];

  // El cursor (js/ui/caret.js)
  var C = W.Caret;
  var atEnd = C.atEnd,
    atStart = C.atStart,
    caretOffset = C.caretOffset,
    caretRect = C.caretRect,
    collapsed = C.collapsed,
    html = C.html,
    isEmpty = C.isEmpty,
    lineH = C.lineH,
    onFirstLine = C.onFirstLine,
    onLastLine = C.onLastLine,
    sel = C.sel,
    setCaret = C.setCaret,
    splitAtCaret = C.splitAtCaret,
    textNodes = C.textNodes;

  /* ---------- Editor ---------- */
  /**
   * editor({ pageId, readOnly, onTitleFocus, onOpenPage }) → { el, focus(where), destroy(), reload() }
   */
  function editor(o) {
    var pageId = o.pageId, ro = !!o.readOnly;
    var root = U.el('div.bk-editor' + (ro ? '.ro' : ''), { attrs: { 'data-page': pageId } });
    var blocks = JSON.parse(JSON.stringify(P().content(pageId).blocks));
    // Bloques que ha visto este editor: al guardar solo se pueden borrar esos (lo que llegue de otro dispositivo
    // mientras está abierto y aún no se ha pintado no se pierde)
    var known = {};
    var know = function (list) { list.forEach(function (b) { known[b.id] = 1; }); };
    know(blocks);
    // Página vacía: un párrafo para empezar a escribir, que no se guarda mientras siga vacío (abrir una página vacía en
    // otro dispositivo y cerrarla no le añade nada)
    var starter = null;
    var pristine = function () { return !!starter && blocks.length === 1 && blocks[0] === starter && starter.t === 'p' && !(starter.i || 0) && !P().plain(starter.x || '').trim() && !P().content(pageId).blocks.length; };
    var els = {};
    var saveT = null, histT = null, history = [], future = [], lastSnap = '', lastSnapFocus = null, editFocus = null, structPending = false;
    // Lo último que este editor sabe que está guardado: la huella de cada bloque y el orden de los bloques
    var base = {}, baseOrder = '';
    var toolbar = null, dropLine = null, dragId = null, selBlock = null, lastFocus = null;
    var destroyed = false;

    // Bloques especiales (js/ui/blocks-kinds.js) y menús «/» y «@» (js/ui/blocks-menus.js)
    var ed = {
      o: o,
      ro: ro,
      pageId: pageId,
      root: root,
      blocks: function () { return blocks; },
      els: function () { return els; },
      destroyed: function () { return destroyed; },
      byId: byId,
      childrenOf: childrenOf,
      convert: convert,
      decorate: decorate,
      focusBlock: focusBlock,
      indexOf: indexOf,
      insertAt: insertAt,
      isText: isText,
      lastStep: lastStep,
      newBlock: newBlock,
      refreshBlock: refreshBlock,
      removeBlock: removeBlock,
      removeText: removeText,
      renderAll: function () { renderAll(); },
      renderBlock: renderBlock,
      save: save,
      structural: structural,
      textEl: textEl,
      visible: visible,
      undo: function () { return undo(); },
      redo: function () { return redo(); }
    };
    var K = W.BlockKinds(ed);
    var agendaBlock = K.agendaBlock, attachFiles = K.attachFiles, bookmarkBlock = K.bookmarkBlock, dbBlock = K.dbBlock, fileBlock = K.fileBlock;
    var fillToc = K.fillToc, fref = K.fref, imageBlock = K.imageBlock, openAttachment = K.openAttachment, pageLink = K.pageLink;
    var paintStatus = K.paintStatus, scope = K.scope, tableBlock = K.tableBlock, taskBlock = K.taskBlock;
    ed.pickImage = K.pickImage;
    ed.pickInto = K.pickInto;
    var M = W.BlockMenus(ed);
    var openSlash = M.openSlash, openMention = M.openMention, closeMenus = M.close;
    // Varios bloques: seleccionar, copiar, cortar y pegar; y buscar en la página (js/ui/blocks-clip.js)
    var CL = W.BlockClip(ed);

    /* -- Guardado -- */
    /** Huella de un bloque (sin la hora de edición) */
    function sig(b) { var c = P().cleanBlock(b); if (!c) return ''; delete c.at; return JSON.stringify(c); }
    function idsOf(list) { return list.map(function (x) { return x.id; }).join(' '); }
    function posIn(list, id) { for (var j = 0; j < list.length; j++) if (list[j].id === id) return j; return -1; }
    /** Lo que hay ahora en el editor es lo guardado (al abrir la página y al llegar cambios de fuera) */
    function rebase(list) { base = {}; list.forEach(function (x) { base[x.id] = sig(x); }); baseOrder = idsOf(list); }
    /** ¿Ha cambiado este bloque en este editor desde la última vez que se guardó o llegó de fuera? */
    function touched(b) { return base[b.id] !== sig(b); }
    /**
     * Guarda lo que ha cambiado aquí, y solo eso. De lo demás se queda lo que haya guardado: si mientras tanto llegó
     * algo de otro dispositivo, no se pisa con la copia (vieja) de este editor, y lo que allí se borró no vuelve.
     */
    function write() {
      var st = P().content(pageId), sm = {}, mine = {}, any = false;
      st.blocks.forEach(function (x) { sm[x.id] = x; });
      blocks.forEach(function (b) { if (touched(b)) { mine[b.id] = b; any = true; } });
      var sameOrder = idsOf(blocks) === baseOrder;
      if (!any && sameOrder) return;
      var out;
      if (sameOrder) {
        // El orden no ha cambiado aquí: manda el guardado (con lo que haya llegado de fuera)
        out = st.blocks.map(function (x) { return mine[x.id] || x; });
        // Lo cambiado aquí que ya no está (se borró en otro dispositivo mientras se escribía): se queda, en su sitio
        blocks.forEach(function (b, i) {
          if (!mine[b.id] || sm[b.id]) return;
          var at = 0;
          for (var k = i - 1; k >= 0; k--) { var j = posIn(out, blocks[k].id); if (j >= 0) { at = j + 1; break; } }
          out.splice(at, 0, b);
        });
      } else {
        // Ha cambiado la estructura aquí: este orden; de lo que no se ha tocado, lo guardado (y lo borrado fuera, fuera)
        out = blocks.filter(function (b) { return mine[b.id] || sm[b.id]; }).map(function (b) { return mine[b.id] || sm[b.id]; });
      }
      know(blocks);
      P().setBlocks(pageId, out, { silent: true, known: known });
      blocks.forEach(function (b) { if (mine[b.id]) base[b.id] = sig(b); });
      // Lo quitado aquí deja de estar guardado: si vuelve (al deshacer), se guarda de nuevo
      var shown = {};
      blocks.forEach(function (b) { shown[b.id] = 1; });
      Object.keys(base).forEach(function (id) { if (!shown[id]) delete base[id]; });
      baseOrder = idsOf(blocks);
    }
    function save(now) {
      clearTimeout(saveT); saveT = null;
      var run = function () { saveT = null; if (!destroyed && !ro && !pristine()) write(); if (o.onSaved) o.onSaved(); };
      if (now) run(); else saveT = setTimeout(run, 450);
      // Historial: un cambio de estructura es un paso en cuanto se hace; lo escrito, al dejar de escribir
      clearTimeout(histT); histT = null;
      if (structPending) { structPending = false; commit(true); } else histT = setTimeout(commit, 650);
    }

    /* -- Historial (deshacer y rehacer) -- */
    function snapshot() { return JSON.stringify(blocks.map(function (b) { var c = Object.assign({}, b); delete c.at; return c; })); }
    function focusInfo() {
      var a = document.activeElement, bel = a && a.closest ? a.closest('.bk') : null;
      if (!bel || !root.contains(bel)) return null;
      if (a.classList && a.classList.contains('bk-cell')) return { id: bel.getAttribute('data-id'), cell: [+a.getAttribute('data-r'), +a.getAttribute('data-c')], off: caretOffset(a) };
      var t = bel.querySelector('[contenteditable="true"]');
      return { id: bel.getAttribute('data-id'), off: t ? caretOffset(t) : 0 };
    }
    /**
     * Cierra el paso en curso (lo escrito desde el último paso, o un cambio de estructura). Al deshacerlo, el cursor
     * vuelve a donde se hizo: donde se escribía o, en un cambio de estructura, donde estaba antes de hacerlo.
     */
    function commit(struct) {
      clearTimeout(histT); histT = null;
      var s = snapshot();
      if (s === lastSnap) { editFocus = null; return; }
      history.push({ blocks: lastSnap, focus: struct === true ? lastSnapFocus : editFocus || lastSnapFocus });
      if (history.length > 150) history.shift();
      future = [];
      lastSnap = s; lastSnapFocus = focusInfo(); editFocus = null;
    }
    /** Antes de un cambio de estructura (partir, unir, mover, convertir, borrar…): lo escrito hasta ahora es otro paso */
    function structural() { commit(); lastSnapFocus = focusInfo() || lastSnapFocus; structPending = true; }
    function undo() {
      if (ro) return false;
      commit();
      if (!history.length) return false;
      var h = history.pop();
      future.push({ blocks: lastSnap, focus: focusInfo() || lastSnapFocus });
      restore(h);
      return true;
    }
    function redo() {
      if (ro) return false;
      commit();
      if (!future.length) return false;
      var f = future.pop();
      history.push({ blocks: lastSnap, focus: focusInfo() || lastSnapFocus });
      restore(f);
      return true;
    }
    function restore(h) {
      closeMenus(); hideToolbar();
      reconcile(JSON.parse(h.blocks));
      lastSnap = snapshot(); lastSnapFocus = h.focus;
      structPending = false;
      save(true);
      clearTimeout(histT); histT = null;
      if (h.focus) focusAt(h.focus);
    }
    /**
     * El «Deshacer» de un aviso: se pide justo después de guardar el cambio y deshace ese y ninguno más, aunque luego se
     * haya escrito otra cosa o la página ya no esté abierta (se ha salido de ella, o se ha vuelto a pintar).
     * still: sin mover el cursor (lo que se ha hecho no era escribir).
     */
    function lastStep(still) {
      var h = history[history.length - 1], after = lastSnap;
      return function () {
        if (!h) return;
        if (!destroyed) { commit(); if (!still && history[history.length - 1] === h) { undo(); return; } }
        revert(JSON.parse(h.blocks), JSON.parse(after));
      };
    }
    /** Vuelve atrás un paso ya hecho (los bloques de antes y de después), sin tocar lo que ha cambiado desde entonces */
    function revert(before, after) {
      if (destroyed && !P().get(pageId)) return; // la página se ha borrado
      var was = {}, left = {};
      before.forEach(function (b) { was[b.id] = b; });
      after.forEach(function (b) { left[b.id] = sig(b); });
      var list = (destroyed ? P().content(pageId).blocks : blocks).filter(function (b) {
        return was[b.id] || left[b.id] !== sig(b);
      }).map(function (b) { return was[b.id] && left[b.id] === sig(b) ? was[b.id] : b; });
      before.forEach(function (b, i) {
        if (left[b.id] || posIn(list, b.id) >= 0) return;
        var at = 0;
        for (var k = i - 1; k >= 0; k--) { var j = posIn(list, before[k].id); if (j >= 0) { at = j + 1; break; } }
        list.splice(at, 0, b);
      });
      // 'remote': si la página está abierta en otro editor, lo enseña
      if (destroyed) { P().setBlocks(pageId, list, { reason: 'remote' }); return; }
      structural(); reconcile(list); save(true);
    }
    /** Lo que ha cambiado fuera también cambia en el historial: así deshacer no deshace lo de otro dispositivo */
    function rebaseHistory(old, now) {
      if (!history.length && !future.length) return;
      var om = {}, nm = {}, changed = {}, removed = {}, added = [], n = 0;
      old.forEach(function (b) { om[b.id] = sig(b); });
      now.forEach(function (b, i) { nm[b.id] = 1; if (!(b.id in om)) added.push(i); else if (om[b.id] !== sig(b)) { changed[b.id] = b; n++; } });
      old.forEach(function (b) { if (!nm[b.id]) { removed[b.id] = 1; n++; } });
      if (!n && !added.length) return;
      var strip = function (b) { var c = JSON.parse(JSON.stringify(b)); delete c.at; return c; };
      var fix = function (h) {
        var list = JSON.parse(h.blocks).filter(function (b) { return !removed[b.id]; }).map(function (b) { return changed[b.id] ? strip(changed[b.id]) : b; });
        added.forEach(function (i) {
          var nb = now[i]; if (posIn(list, nb.id) >= 0) return;
          var at = 0;
          for (var k = i - 1; k >= 0; k--) { var j = posIn(list, now[k].id); if (j >= 0) { at = j + 1; break; } }
          list.splice(at, 0, strip(nb));
        });
        h.blocks = JSON.stringify(list);
      };
      history.forEach(fix); future.forEach(fix);
    }

    /* -- Utilidades del modelo -- */
    function indexOf(b) { return blocks.indexOf(b); }
    function byId(id) { for (var i = 0; i < blocks.length; i++) if (blocks[i].id === id) return blocks[i]; return null; }
    /** Hijos de un bloque: los siguientes con más sangría */
    function childrenOf(b) {
      var i = indexOf(b), out = [], ind = b.i || 0;
      for (var k = i + 1; k < blocks.length && (blocks[k].i || 0) > ind; k++) out.push(blocks[k]);
      return out;
    }
    function newBlock(t, x, extra) { return P().block(t || 'p', x || '', extra); }
    function textEl(b) { var e = els[b.id]; return e ? e.querySelector('[contenteditable="true"]') : null; }
    function isText(b) { return !!(P().BLOCKS[b.t] && P().BLOCKS[b.t].text); }
    function prevText(b) { for (var i = indexOf(b) - 1; i >= 0; i--) if (isText(blocks[i]) && visible(blocks[i])) return blocks[i]; return null; }
    function nextText(b) { for (var i = indexOf(b) + 1; i < blocks.length; i++) if (isText(blocks[i]) && visible(blocks[i])) return blocks[i]; return null; }
    function visible(b) { var e = els[b.id]; return !e || !e.classList.contains('bk-hidden'); }

    /* -- Pintado -- */
    function renderAll() {
      U.clear(root); els = {};
      blocks.forEach(function (b) { root.appendChild(renderBlock(b)); });
      if (!ro) root.appendChild(tail);
      decorate();
      if (CL) CL.paint();
    }
    /**
     * Pinta `next` cambiando solo lo necesario: los bloques que no cambian conservan su elemento (y el cursor, y lo que
     * el teclado del móvil estuviera componiendo); los que cambian se pintan de nuevo y los que sobran se quitan.
     */
    function reconcile(next) {
      var a = document.activeElement, fi = a && root.contains(a) ? focusInfo() : null;
      var old = {};
      blocks.forEach(function (b) { old[b.id] = b; });
      var list = next.map(function (nb) {
        var ob = old[nb.id];
        if (ob && els[nb.id] && sig(ob) === sig(nb)) { if (nb.at) ob.at = nb.at; return ob; }
        return nb;
      });
      var keep = {};
      list.forEach(function (b) { if (old[b.id] === b) keep[b.id] = 1; });
      Object.keys(els).forEach(function (id) { if (!keep[id]) { var e = els[id]; if (e && e.parentNode) e.parentNode.removeChild(e); delete els[id]; } });
      blocks = list;
      var ref = root.firstChild;
      list.forEach(function (b) {
        var e = els[b.id] || renderBlock(b);
        while (ref && ref !== tail && !ref._b) ref = ref.nextSibling;
        if (e === ref) ref = ref.nextSibling;
        else root.insertBefore(e, ref);
      });
      if (!ro && tail.parentNode !== root) root.appendChild(tail);
      if (selBlock && !els[selBlock.id]) selBlock = null;
      decorate();
      if (CL) CL.paint();
      if (fi && !root.contains(document.activeElement)) focusAt(fi);
    }
    /** Vuelve a poner el cursor donde estaba (en un bloque de texto o en una celda de una tabla) */
    function focusAt(f) {
      if (!f || !byId(f.id)) return;
      if (f.cell) {
        var e = els[f.id], c = e && e.querySelector('.bk-cell[data-r="' + f.cell[0] + '"][data-c="' + f.cell[1] + '"]');
        if (c) { c.focus(); setCaret(c, f.off); return; }
      }
      focusBlock(byId(f.id), f.off);
    }
    var tail = U.el('div.bk-tail', { attrs: { title: W.t('Añadir un bloque al final') }, on: { click: function () {
      var last = blocks[blocks.length - 1];
      if (last && isText(last) && isEmpty(textEl(last) || document.createElement('div')) && last.t === 'p') { focusBlock(last, 'end'); return; }
      structural();
      var nb = newBlock('p'); blocks.push(nb); root.insertBefore(renderBlock(nb), tail); decorate(); focusBlock(nb, 'start'); save();
    } } });

    function decorate() {
      var counters = [], hideUntil = null;
      blocks.forEach(function (b, i) {
        var e = els[b.id]; if (!e) return;
        var ind = b.i || 0;
        e.style.setProperty('--i', ind);
        // Ocultos dentro de un desplegable cerrado
        if (hideUntil != null && ind > hideUntil) e.classList.add('bk-hidden');
        else { e.classList.remove('bk-hidden'); hideUntil = null; }
        if (b.t === 'toggle' && !b.o && hideUntil == null) hideUntil = ind;
        // Numeración
        counters.length = ind + 1;
        if (b.t === 'ol') {
          var prev = blocks[i - 1], cont = prev && prev.t === 'ol' && (prev.i || 0) === ind;
          if (!cont) { for (var k = i - 1; k >= 0; k--) { var pk = blocks[k]; if ((pk.i || 0) < ind) break; if ((pk.i || 0) === ind) { cont = pk.t === 'ol'; break; } } }
          counters[ind] = cont && counters[ind] ? counters[ind] + 1 : 1;
          var nEl = e.querySelector('.bk-num'); if (nEl) nEl.textContent = (ind % 3 === 1 ? String.fromCharCode(96 + ((counters[ind] - 1) % 26) + 1) : ind % 3 === 2 ? roman(counters[ind]) : counters[ind]) + '.';
        } else counters[ind] = 0;
        if (b.t === 'toggle') {
          var kids = childrenOf(b).length;
          e.classList.toggle('has-kids', !!kids);
          var emptyHint = e.querySelector('.bk-toggle-empty'); if (emptyHint) emptyHint.hidden = !!kids || !b.o || ro;
        }
        var t = e.querySelector('[contenteditable]');
        if (t && t.classList.contains('bk-text')) t.classList.toggle('is-empty', isEmpty(t));
        if (b.t === 'toc') fillToc(e);
      });
    }
    function roman(n) { var r = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x']; return r[(n - 1) % 10]; }

    function editable(b, cls, ph) {
      // Donde se escribe, nunca se traduce: con la página traducida por el navegador, se guardaría la traducción encima de lo tuyo.
      // El corrector ortográfico se puede apagar (Ajustes → Cuaderno); en el código, nunca
      var spell = b.t !== 'code' && W.State.settings.notebook.spell !== false;
      var t = U.el('div.bk-text' + (cls ? '.' + cls : ''), { attrs: { contenteditable: ro ? 'false' : 'true', translate: ro ? null : 'no', 'data-ph': ph || (b.t === 'p' && W.Layout && !W.Layout.desktop ? PH_TOUCH : PH[b.t]) || '', spellcheck: spell ? 'true' : 'false', role: 'textbox', 'aria-multiline': 'true' } });
      if (b.t === 'code') t.textContent = P().plain(b.x || ''); else t.innerHTML = b.x || '';
      return t;
    }
    function renderBlock(b) {
      var e = U.el('div.bk.bk-' + b.t, { attrs: { 'data-id': b.id, 'data-t': b.t } });
      e._b = b; els[b.id] = e;
      var gutter = ro ? null : U.el('div.bk-gutter', [
        U.el('button.bk-plus', { attrs: { type: 'button', tabindex: '-1', 'aria-label': W.t('Añadir bloque debajo'), title: W.t('Añadir debajo (Alt clic: encima)') }, on: { click: function (ev) { ev.preventDefault(); addBelow(b, ev.altKey); } } }, [U.icon('plus')]),
        U.el('button.bk-handle', { attrs: { type: 'button', tabindex: '-1', draggable: 'true', 'aria-label': W.t('Mover o abrir el menú del bloque'), title: W.t('Arrastra para mover · clic para opciones') }, on: {
          click: function (ev) { ev.preventDefault(); if (ev.shiftKey || ev.ctrlKey || ev.metaKey) return; blockMenu(b, ev.currentTarget); },
          dragstart: function (ev) { dragId = b.id; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData(DRAG, b.id); try { ev.dataTransfer.setDragImage(e, 10, 10); } catch (x) { /* sin imagen */ } e.classList.add('dragging'); },
          dragend: function () { dragId = null; e.classList.remove('dragging'); hideDrop(); }
        } }, [U.icon('grip')])
      ]);
      var body = U.el('div.bk-body');
      switch (b.t) {
        case 'ul': body.appendChild(U.el('span.bk-mark.bk-bullet', { attrs: { 'aria-hidden': 'true' } })); body.appendChild(editable(b)); break;
        case 'ol': body.appendChild(U.el('span.bk-mark.bk-num', { attrs: { 'aria-hidden': 'true' }, text: '1.' })); body.appendChild(editable(b)); break;
        case 'todo':
          var chk = U.el('button.bk-check' + (b.c ? '.on' : ''), { attrs: { type: 'button', 'aria-label': b.c ? W.t('Desmarcar') : W.t('Marcar como hecho'), 'aria-pressed': b.c ? 'true' : 'false', disabled: ro } }, [U.svg('svg', { viewBox: '0 0 24 24' }, [U.svg('path', { d: 'm5 12.6 4.5 4.5L19 7.6' })])]);
          chk.addEventListener('click', function () { structural(); b.c = !b.c; chk.classList.toggle('on', b.c); e.classList.toggle('done', b.c); if (b.c) { W.Audio.success(); W.Audio.vibrate([8]); } save(); });
          e.classList.toggle('done', !!b.c);
          body.appendChild(chk); body.appendChild(editable(b)); break;
        case 'toggle':
          var arrow = U.el('button.bk-arrow' + (b.o ? '.open' : ''), { attrs: { type: 'button', 'aria-label': b.o ? W.t('Plegar') : W.t('Desplegar'), 'aria-expanded': b.o ? 'true' : 'false' } }, [U.icon('right')]);
          arrow.addEventListener('click', function () { b.o = !b.o; arrow.classList.toggle('open', b.o); arrow.setAttribute('aria-expanded', b.o ? 'true' : 'false'); decorate(); save(); });
          body.appendChild(arrow); body.appendChild(editable(b));
          e.appendChild(U.el('button.bk-toggle-empty', { attrs: { type: 'button' }, text: W.t('Desplegable vacío. Toca para escribir dentro.'), on: { click: function () { structural(); var nb = newBlock('p', '', { i: (b.i || 0) + 1 }); insertAt(indexOf(b) + 1, nb); focusBlock(nb, 'start'); save(); } } }));
          break;
        case 'callout':
          var ic = U.el('button.bk-callout-ic', { attrs: { type: 'button', 'aria-label': W.t('Cambiar el icono'), disabled: ro } }, [U.icon(b.ic || 'bolt')]);
          ic.addEventListener('click', function (ev) { iconMenu(ev.currentTarget, b.ic, function (v) { structural(); b.ic = v; U.clear(ic); ic.appendChild(U.icon(v)); save(); }); });
          body.appendChild(ic); body.appendChild(editable(b)); break;
        case 'code':
          var lang = U.el('button.bk-lang', { attrs: { type: 'button', disabled: ro }, text: b.l || W.t('Texto'), on: { click: function (ev) {
            var L = [W.t('Texto'), 'JavaScript', 'Python', 'HTML', 'CSS', 'JSON', 'SQL', 'Java', 'C', 'Bash'];
            W.Menu.open(ev.currentTarget, L.map(function (x) { return { value: x, label: x, on: (b.l || 'Texto') === x }; })).then(function (v) { if (!v) return; b.l = v === 'Texto' ? '' : v; lang.textContent = v; save(); });
          } } });
          var copy = U.el('button.bk-copy', { attrs: { type: 'button', 'aria-label': W.t('Copiar el código'), title: W.t('Copiar') }, on: { click: function () { W.UI.copyText(textEl(b).textContent, W.t('Copiado')); } } }, [U.icon('copy')]);
          body.appendChild(U.el('div.bk-code-bar', [lang, copy]));
          body.appendChild(editable(b, 'bk-codetext'));
          break;
        case 'hr': body.appendChild(U.el('div.bk-hr', { attrs: { tabindex: '0', role: 'separator' } })); break;
        case 'page': body.appendChild(pageLink(b)); break;
        case 'db': body.appendChild(dbBlock(b)); break;
        case 'task': body.appendChild(taskBlock(b)); break;
        case 'agenda': body.appendChild(agendaBlock(b)); break;
        case 'toc': body.appendChild(U.el('div.bk-toc')); break;
        case 'img': body.appendChild(imageBlock(b)); break;
        case 'file': body.appendChild(fileBlock(b)); break;
        case 'bookmark': body.appendChild(bookmarkBlock(b)); break;
        case 'table': body.appendChild(tableBlock(b)); break;
        default: body.appendChild(editable(b));
      }
      if (gutter) e.appendChild(gutter);
      e.insertBefore(body, e.querySelector('.bk-toggle-empty'));
      return e;
    }

    /* -- Bloques especiales -- */
    function refreshBlock(b) {
      var old = els[b.id]; if (!old) return;
      var fresh = renderBlock(b);
      old.parentNode.replaceChild(fresh, old);
      decorate();
    }

    /* -- Operaciones -- */
    function insertAt(i, b) {
      blocks.splice(i, 0, b);
      var el = renderBlock(b), next = blocks[i + 1];
      root.insertBefore(el, next && els[next.id] ? els[next.id] : tail.parentNode === root ? tail : null);
      decorate();
      return el;
    }
    function removeBlock(b) {
      var i = indexOf(b); if (i < 0) return;
      blocks.splice(i, 1);
      var e = els[b.id]; if (e && e.parentNode) e.parentNode.removeChild(e);
      delete els[b.id];
      decorate();
    }
    function focusBlock(b, where) {
      if (!b) return;
      var t = textEl(b);
      if (!t) { var e = els[b.id]; if (e) { var f = e.querySelector('input, [tabindex="0"], button'); if (f) f.focus(); } return; }
      t.focus({ preventScroll: false });
      setCaret(t, where === 'start' ? 0 : where === 'end' || where == null ? 'end' : where);
      ensureVisible(t);
    }
    function ensureVisible(t) {
      var r = t.getBoundingClientRect(), vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      if (r.bottom > vh - 70 || r.top < 70) t.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
    function addBelow(b, above) {
      structural();
      var nb = newBlock('p', '', { i: b.t === 'toggle' && b.o && !above ? (b.i || 0) + 1 : (b.i || 0) });
      var at = above ? indexOf(b) : indexOf(b) + 1 + (b.t === 'toggle' && b.o ? 0 : childrenOf(b).length);
      insertAt(at, nb); focusBlock(nb, 'start');
      setTimeout(function () { openSlash(nb, true); }, 30);
      save();
    }
    /**
     * «+» de la barra sobre el teclado (móvil): el menú de bloques sin escribir nada en el texto. En una línea vacía la
     * convierte en lo que elijas; en una con texto, añade el bloque debajo. Otra vez «+» con el menú abierto lo cierra.
     */
    function plusMenu(b) {
      var on = M.active();
      if (on && on.kind === 'slash') { closeMenus(); return; }
      if (ro) return;
      var t = textEl(b);
      if (t && isText(b) && b.t !== 'code' && isEmpty(t)) { if (document.activeElement !== t) focusBlock(b, 'start'); openSlash(b, true); return; }
      addBelow(b, false);
    }
    function convert(b, t, extra) {
      structural();
      var tEl = textEl(b), keep = tEl ? (b.t === 'code' ? P().escape(tEl.textContent) : html(tEl)) : (b.x || '');
      b.t = t;
      if (P().BLOCKS[t].text || t === 'page' || t === 'bookmark') b.x = t === 'code' ? keep.replace(/<br>/g, '\n') : keep;
      if (t === 'todo') b.c = !!(extra && extra.c);
      if (t === 'toggle') b.o = true;
      if (t === 'callout') b.ic = b.ic || 'bolt';
      if (t === 'table' && !b.rows) { b.rows = [['', '', ''], ['', '', ''], ['', '', '']]; b.head = true; }
      Object.assign(b, extra || {});
      var cleaned = P().cleanBlock(b); Object.keys(b).forEach(function (k) { if (!(k in cleaned)) delete b[k]; }); Object.assign(b, cleaned);
      refreshBlock(b);
      save();
    }
    function moveBlock(b, toIndex) {
      var group = [b].concat(childrenOf(b));
      var from = indexOf(b);
      blocks.splice(from, group.length);
      if (toIndex > from) toIndex -= group.length;
      toIndex = Math.max(0, Math.min(blocks.length, toIndex));
      Array.prototype.splice.apply(blocks, [toIndex, 0].concat(group));
      renderAll();
      save();
    }
    /** ¿El texto lleva algo que se perdería al quedarse solo con las letras? (enlaces y menciones) */
    function rich(b) { return /<a\b|class="mention"/.test(b.x || ''); }
    /** El bloque pasa a ser una subpágina con ese título. Lo que no cabe en un título (más de una línea, enlaces, un texto largo) va dentro */
    function toSubpage(b) {
      var text = P().plain(b.x).trim(), title = text.split('\n')[0], whole = title === text && text.length <= P().MAX.title && b.t !== 'code' && !rich(b);
      if (!whole && title.length > 80) title = title.slice(0, 80).replace(/\s+\S*$/, '') + '…';
      structural();
      var inside = Object.assign(JSON.parse(JSON.stringify(b)), { id: P().block('p').id });
      delete inside.i;
      var sp = P().create({ title: title, parent: pageId, blocks: whole ? [] : [inside] });
      b.t = 'page'; b.ref = sp.id; b.x = ''; refreshBlock(b); save(true);
    }
    function duplicate(b) {
      structural();
      var group = [b].concat(childrenOf(b)).map(function (x) { return Object.assign(JSON.parse(JSON.stringify(x)), { id: P().block('p').id }); });
      var at = indexOf(b) + 1 + childrenOf(b).length;
      Array.prototype.splice.apply(blocks, [at, 0].concat(group));
      renderAll(); focusBlock(group[0], 'end'); save();
    }
    function deleteBlock(b, opts) {
      structural();
      var prev = prevText(b), next = nextText(b);
      if (b.t === 'page' && b.ref) { var pm = P().get(b.ref); if (pm && pm.parent === pageId) W.Sheet.confirm({ title: W.t('¿Mover «{name}» a la papelera?', { name: P().title(pm) }), text: W.t('Es una subpágina de esta página.'), ok: W.t('Mover a la papelera'), danger: true }).then(function (ok) { if (ok) { P().remove(pm.id); } }); }
      removeBlock(b);
      if (!blocks.length) { var nb = newBlock('p'); insertAt(0, nb); focusBlock(nb, 'start'); }
      else focusBlock(prev || next, prev ? 'end' : 'start');
      save();
      // Desde el menú del bloque (o seleccionado y Supr): con «Deshacer» a mano, también en el móvil
      if (opts && opts.toast) W.Toast.show({ text: W.t('Bloque eliminado'), icon: 'trash', action: { label: W.t('Deshacer'), fn: lastStep() } });
    }
    function indent(b, dir) {
      var i = indexOf(b); if (i < 0) return;
      var ind = b.i || 0;
      if (dir > 0) {
        if (i === 0) return;
        var max = (blocks[i - 1].i || 0) + 1;
        if (ind >= max || ind >= 8) return;
      } else if (ind === 0) return;
      structural();
      var group = [b].concat(childrenOf(b));
      group.forEach(function (x) { x.i = Math.max(0, Math.min(8, (x.i || 0) + dir)); if (!x.i) delete x.i; });
      decorate(); save();
    }

    /* -- Teclado -- */
    function onKey(ev) {
      var t = ev.target;
      if (!t || !t.classList || !t.classList.contains('bk-text') || t.closest('.bk-db')) return;
      var bel = t.closest('.bk'); if (!bel) return;
      var b = bel._b, mod = ev.ctrlKey || ev.metaKey;
      if (ev.key === 'Enter' && !ev.fromInput) lastEnter = Date.now();
      if (M.key(ev)) return;
      if (CL.key(ev, b, t)) { hideToolbar(); return; }
      if (mod && !ev.altKey && (ev.key === 'z' || ev.key === 'Z')) { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
      if (mod && (ev.key === 'y' || ev.key === 'Y')) { ev.preventDefault(); redo(); return; }
      if (mod && !ev.shiftKey && (ev.key === 'b' || ev.key === 'B')) { ev.preventDefault(); fmt('bold'); return; }
      if (mod && !ev.shiftKey && (ev.key === 'i' || ev.key === 'I')) { ev.preventDefault(); fmt('italic'); return; }
      if (mod && !ev.shiftKey && (ev.key === 'u' || ev.key === 'U')) { ev.preventDefault(); fmt('underline'); return; }
      if (mod && ev.shiftKey && (ev.key === 'x' || ev.key === 'X' || ev.key === 's' || ev.key === 'S')) { ev.preventDefault(); fmt('strikeThrough'); return; }
      if (mod && (ev.key === 'e' || ev.key === 'E')) { ev.preventDefault(); wrapInline('code'); return; }
      if (mod && ev.shiftKey && (ev.key === 'h' || ev.key === 'H')) { ev.preventDefault(); wrapInline('mark'); return; }
      if (mod && (ev.key === 'k' || ev.key === 'K')) { ev.preventDefault(); link(); return; }
      if (mod && (ev.key === 'd' || ev.key === 'D')) { ev.preventDefault(); duplicate(b); return; }
      if (mod && ev.key === 'Enter') { ev.preventDefault(); if (b.t === 'todo') { var c = els[b.id].querySelector('.bk-check'); if (c) c.click(); } else if (b.t === 'toggle') { var a = els[b.id].querySelector('.bk-arrow'); if (a) a.click(); } return; }
      if (mod && ev.altKey && /^Digit[0-3]$/.test(ev.code)) { ev.preventDefault(); convert(b, ['p', 'h1', 'h2', 'h3'][+ev.code.slice(5)]); focusBlock(b, 'end'); return; }
      if (mod && ev.shiftKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
        ev.preventDefault();
        var i = indexOf(b), off = caretOffset(t);
        if (ev.key === 'ArrowUp' && i > 0) { var pi = i - 1; while (pi > 0 && (blocks[pi].i || 0) > (b.i || 0)) pi--; structural(); moveBlock(b, pi); }
        else if (ev.key === 'ArrowDown') { var end = i + 1 + childrenOf(b).length; if (end < blocks.length) { var nxt = blocks[end]; structural(); moveBlock(b, end + 1 + childrenOf(nxt).length); } }
        focusBlock(b, off); return;
      }
      if (ev.key === 'Tab') { ev.preventDefault(); if (b.t === 'code') { document.execCommand('insertText', false, '  '); return; } indent(b, ev.shiftKey ? -1 : 1); return; }
      if (ev.key === 'Enter') {
        ev.preventDefault();
        if (b.t === 'code') document.execCommand('insertText', false, '\n');
        else if (W.UI.shiftEnter(ev)) W.UI.lineBreak();
        else onEnter(b, t);
        return;
      }
      if (ev.key === 'Backspace' && atStart(t) && collapsed()) {
        ev.preventDefault();
        onBackspace(b, t);
        return;
      }
      if (ev.key === 'Delete' && atEnd(t) && collapsed()) {
        var nb = nextText(b);
        if (nb && indexOf(nb) === indexOf(b) + 1) { ev.preventDefault(); structural(); var nt = textEl(nb), off2 = (t.textContent || '').length; t.innerHTML = html(t) + (nb.t === 'code' ? P().escape(nt.textContent) : html(nt)); b.x = html(t); removeBlock(nb); setCaret(t, off2); save(); }
        return;
      }
      if (ev.key === 'ArrowUp' && !ev.shiftKey && onFirstLine(t)) { var p = prevText(b); if (p) { ev.preventDefault(); var x = caretRect(); focusBlock(p, 'end'); placeAtX(textEl(p), x ? x.left : null, true); } return; }
      if (ev.key === 'ArrowDown' && !ev.shiftKey && onLastLine(t)) { var n = nextText(b); if (n) { ev.preventDefault(); var x2 = caretRect(); focusBlock(n, 'start'); placeAtX(textEl(n), x2 ? x2.left : null, false); } return; }
      if (ev.key === 'ArrowLeft' && atStart(t)) { var p2 = prevText(b); if (p2) { ev.preventDefault(); focusBlock(p2, 'end'); } return; }
      if (ev.key === 'ArrowRight' && atEnd(t)) { var n2 = nextText(b); if (n2) { ev.preventDefault(); focusBlock(n2, 'start'); } return; }
      if (ev.key === 'Escape') { t.blur(); hideToolbar(); return; }
    }
    function placeAtX(el, x, last) {
      if (x == null || !el || !document.caretRangeFromPoint) return;
      var r = el.getBoundingClientRect(), y = last ? r.bottom - lineH(el) / 2 : r.top + lineH(el) / 2;
      var range = document.caretRangeFromPoint(Math.max(r.left + 1, Math.min(r.right - 1, x)), y);
      if (range && el.contains(range.startContainer)) { var s = sel(); s.removeAllRanges(); s.addRange(range); }
    }
    function onEnter(b, t) {
      structural();
      var ind = b.i || 0;
      // Enter en una lista vacía: se convierte en texto (o sale un nivel)
      if (LIST_TYPES[b.t] && isEmpty(t)) { if (ind > 0) { indent(b, -1); return; } convert(b, 'p'); focusBlock(b, 'start'); return; }
      if ((b.t === 'quote' || b.t === 'callout') && isEmpty(t)) { convert(b, 'p'); focusBlock(b, 'start'); return; }
      var rest = splitAtCaret(t);
      b.x = html(t);
      var type = CONT_TYPES[b.t] ? b.t : (b.t === 'toggle' ? 'p' : 'p');
      var childIndent = b.t === 'toggle' && b.o ? ind + 1 : ind;
      if (b.t === 'toggle' && !b.o) type = 'toggle';
      var nb = newBlock(type, rest, childIndent ? { i: childIndent } : null);
      var at = indexOf(b) + 1;
      if (b.t === 'toggle' && !b.o) at += childrenOf(b).length;
      // Al partir al principio de un título, el título baja con su texto
      if (/^h[123]$/.test(b.t) && !P().plain(b.x).trim() && rest) { nb.t = b.t; b.t = 'p'; refreshBlock(b); }
      insertAt(at, nb);
      t.classList.toggle('is-empty', isEmpty(t));
      focusBlock(nb, 'start');
      save();
    }
    function onBackspace(b, t) {
      structural();
      if (b.t !== 'p' && isText(b) && b.t !== 'code') { convert(b, 'p'); focusBlock(b, 'start'); return; }
      if ((b.i || 0) > 0) { indent(b, -1); focusBlock(b, 'start'); return; }
      var i = indexOf(b), prev = blocks[i - 1];
      if (!prev) return;
      if (!isText(prev) || !visible(prev)) {
        // El anterior no es texto: primero se selecciona; si este está vacío, se borra este
        if (isEmpty(t)) { removeBlock(b); var pe = els[prev.id]; if (pe) { pe.classList.add('bk-selected'); selBlock = prev; var f = pe.querySelector('[tabindex="0"], button, input'); if (f) f.focus(); } save(); return; }
        var pe2 = els[prev.id]; if (pe2) { pe2.classList.add('bk-selected'); selBlock = prev; setTimeout(function () { if (selBlock === prev) { pe2.classList.remove('bk-selected'); selBlock = null; } }, 2500); }
        return;
      }
      var pt = textEl(prev), off = (pt.textContent || '').length;
      var add = b.t === 'code' ? P().escape(t.textContent) : html(t);
      pt.innerHTML = (prev.t === 'code' ? P().escape(pt.textContent) : html(pt)) + add;
      prev.x = prev.t === 'code' ? pt.innerHTML : html(pt);
      // Los hijos del bloque que desaparece suben con él
      removeBlock(b);
      pt.focus(); setCaret(pt, off);
      decorate(); save();
    }

    /* -- Escritura -- */
    function onInput(ev) {
      var t = ev.target;
      if (!t || !t.classList || !t.classList.contains('bk-text')) return;
      var bel = t.closest('.bk'); if (!bel || t.closest('.bk-db')) return;
      var b = bel._b;
      if (b.t === 'code') b.x = P().escape(t.textContent);
      else if (b.t === 'img' || b.t === 'bookmark') b.x = html(t);
      else b.x = html(t);
      t.classList.toggle('is-empty', isEmpty(t));
      // Atajos de Markdown al principio del bloque
      if (b.t === 'p' || (b.t !== 'code' && ev.inputType === 'insertText' && ev.data === ' ')) {
        var txt = (t.textContent || '').replace(/\u00a0/g, ' ');
        var off = caretOffset(t);
        var head = txt.slice(0, off);
        if (b.t === 'p') {
          for (var i = 0; i < MD.length; i++) {
            if (MD[i].re.test(head)) {
              removeText(t, 0, head.length);
              b.x = html(t);
              convert(b, MD[i].t, MD[i].c ? { c: true } : null);
              focusBlock(b, 'start');
              return;
            }
          }
          if (/^```$/.test(head)) { removeText(t, 0, 3); b.x = html(t); convert(b, 'code'); focusBlock(b, 'start'); return; }
          if (/^-{3}$/.test(txt.trim()) && off === txt.length) { structural(); b.t = 'hr'; delete b.x; refreshBlock(b); var nb = newBlock('p'); insertAt(indexOf(b) + 1, nb); focusBlock(nb, 'start'); save(); return; }
        }
      }
      // «/» abre el menú de bloques y «@» el de menciones. Cuenta lo que queda junto al cursor y no solo la tecla: los
      // teclados del móvil a veces lo mandan dentro de una palabra que se está componiendo («insertCompositionText»)
      var typed = /^insert(Text|CompositionText|ReplacementText)$/.test(ev.inputType || '');
      var key = typed && ev.data ? ev.data.charAt(ev.data.length - 1) : '';
      if ((key === '/' || key === '@') && b.t !== 'code') {
        var o2 = caretOffset(t), txt2 = t.textContent || '', before = txt2.charAt(o2 - 2), open = M.active();
        if (txt2.charAt(o2 - 1) === key && (!before || /\s/.test(before)) && !(open && open.t === t && open.start === o2 - 1)) {
          if (key === '/') openSlash(b, false, o2 - 1); else openMention(b, o2 - 1);
        }
      }
      M.update();
      save();
    }
    function removeText(el, from, to) {
      var r = document.createRange(), nodes = textNodes(el), pos = 0, started = false;
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i], end = pos + n.length;
        if (!started && from <= end) { r.setStart(n, from - pos); started = true; }
        if (started && to <= end) { r.setEnd(n, to - pos); break; }
        pos = end;
      }
      if (started) { r.deleteContents(); }
    }
    function onPaste(ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('.bk-text') : null;
      // Con bloques seleccionados (sin cursor en ningún bloque): se pega debajo de ellos
      if (!t) { if (ev.target === root) CL.onPaste(ev, null, null); return; }
      if (t.closest('.bk-db')) return;
      var bel = t.closest('.bk'); if (!bel) return;
      var b = bel._b, cd = ev.clipboardData; if (!cd) return;
      var text = cd.getData('text/plain') || '';
      // Archivos pegados (una captura, una foto, un PDF copiado…). Si además hay texto y solo son
      // imágenes (al copiar celdas de una hoja de cálculo llega también su imagen), gana el texto.
      var pasted = cd.files ? Array.prototype.slice.call(cd.files) : [];
      if (pasted.length && !ro && W.Files && !(text.trim() && pasted.every(function (f) { return /^image\//.test(f.type); }))) {
        ev.preventDefault();
        attachFiles(pasted, b);
        return;
      }
      if (b.t === 'code' || t.classList.contains('bk-codetext')) { ev.preventDefault(); document.execCommand('insertText', false, text); return; }
      // Bloques copiados en WHIDER, una tabla de una hoja de cálculo, una web, Docs o Word con su forma; Ctrl Mayús V,
      // solo el texto
      if (CL.onPaste(ev, b, t)) return;
      var lines = text.replace(/\r/g, '').split('\n').filter(function (x) { return x.trim(); });
      if (lines.length > 1) {
        ev.preventDefault();
        var parsed = P().fromMarkdown(text);
        if (parsed.length) CL.insert(parsed, { b: b, t: t });
        return;
      }
      var htmlData = cd.getData('text/html');
      ev.preventDefault();
      if (htmlData) {
        var clean = P().sanitize(htmlData).replace(/(<br>)+/g, ' ');
        document.execCommand('insertHTML', false, clean);
      } else {
        // Un enlace pegado sobre texto seleccionado se convierte en enlace
        if (/^https?:\/\/\S+$/.test(text.trim()) && !collapsed()) { document.execCommand('createLink', false, text.trim()); }
        else document.execCommand('insertText', false, text);
      }
    }

    /* -- Formato -- */
    function fmt(cmd) { document.execCommand(cmd, false, null); syncFocused(); }
    function syncFocused() {
      var a = document.activeElement; if (!a || !a.classList || !a.classList.contains('bk-text')) return;
      var bel = a.closest('.bk'); if (!bel) return;
      bel._b.x = html(a); save();
    }
    function wrapInline(tag) {
      var s = sel(); if (!s.rangeCount) return;
      var r = s.getRangeAt(0);
      var node = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentNode;
      var existing = node.closest ? node.closest(tag) : null;
      if (existing) { var frag = document.createDocumentFragment(); while (existing.firstChild) frag.appendChild(existing.firstChild); existing.parentNode.replaceChild(frag, existing); syncFocused(); return; }
      if (r.collapsed) return;
      var text = r.toString();
      document.execCommand('insertHTML', false, '<' + tag + '>' + P().escape(text) + '</' + tag + '>');
      syncFocused();
    }
    function link() {
      var s = sel(); if (!s.rangeCount) return;
      var saved = s.getRangeAt(0).cloneRange();
      var a = document.activeElement;
      var cur = saved.commonAncestorContainer; cur = cur.nodeType === 1 ? cur : cur.parentNode;
      var existing = cur && cur.closest ? cur.closest('a') : null;
      W.Sheet.prompt({ title: existing ? W.t('Cambiar el enlace') : W.t('Añadir un enlace'), value: existing ? existing.getAttribute('href') : '', placeholder: 'https://…', maxLength: P().MAX.link, ok: W.t('Guardar') }).then(function (u) {
        if (a) a.focus();
        var s2 = sel(); s2.removeAllRanges(); s2.addRange(saved);
        if (!u) return;
        if (!/^(https?:|mailto:)/.test(u)) u = 'https://' + u;
        if (existing) existing.setAttribute('href', u);
        else if (saved.collapsed) document.execCommand('insertHTML', false, '<a href="' + P().escape(u) + '">' + P().escape(u) + '</a>');
        else document.execCommand('createLink', false, u);
        syncFocused();
      });
    }
    function showToolbar() {
      if (ro) return;
      var s = sel();
      if (!s || !s.rangeCount || s.isCollapsed) { hideToolbar(); return; }
      var r = s.getRangeAt(0), anc = r.commonAncestorContainer;
      var host = (anc.nodeType === 1 ? anc : anc.parentNode);
      var t = host && host.closest ? host.closest('.bk-text') : null;
      if (!t || !root.contains(t) || !t.offsetWidth || t.classList.contains('bk-codetext')) { hideToolbar(); return; }
      if (!toolbar) {
        var btn = function (icon, label, run) { return U.el('button.bt-btn', { attrs: { type: 'button', 'aria-label': label, title: label }, on: { mousedown: function (e) { e.preventDefault(); }, click: function (e) { e.preventDefault(); run(e); } } }, [U.icon(icon)]); };
        toolbar = U.el('div.bk-toolbar', { attrs: { role: 'toolbar', 'aria-label': W.t('Formato del texto') } }, [
          U.el('button.bt-turn', { attrs: { type: 'button', title: W.t('Convertir en') }, on: { mousedown: function (e) { e.preventDefault(); }, click: function (e) { var bel = t2().closest('.bk'); if (bel) turnMenu(bel._b, e.currentTarget); } } }, [U.el('span', { text: W.t('Convertir') }), U.icon('down', 'xs')]),
          U.el('span.bt-sep'),
          btn('bold', W.t('Negrita (Ctrl B)'), function () { fmt('bold'); }),
          btn('italic', W.t('Cursiva (Ctrl I)'), function () { fmt('italic'); }),
          btn('underline', W.t('Subrayado (Ctrl U)'), function () { fmt('underline'); }),
          btn('strike', W.t('Tachado (Ctrl Mayús X)'), function () { fmt('strikeThrough'); }),
          btn('code', W.t('Código (Ctrl E)'), function () { wrapInline('code'); }),
          btn('highlight', W.t('Resaltar (Ctrl Mayús H)'), function () { wrapInline('mark'); }),
          btn('link', W.t('Enlace (Ctrl K)'), function () { link(); }),
          U.el('span.bt-sep'),
          btn('tasks', W.t('Crear una tarea con este texto'), function () { var txt = sel().toString().trim(); if (txt) { W.Editor.open(null, { text: txt.slice(0, 200) }); } })
        ]);
        document.body.appendChild(toolbar);
      }
      toolbar._t = t;
      var rect = W.Layout.rect(r);
      toolbar.classList.add('show');
      var w = toolbar.offsetWidth, x = Math.max(8, Math.min(window.innerWidth - w - 8, rect.left + rect.width / 2 - w / 2));
      var y = rect.top - toolbar.offsetHeight - 10;
      if (y < W.Layout.safeArea(8).top) y = rect.bottom + 10;
      toolbar.style.left = x + 'px'; toolbar.style.top = y + 'px';
    }
    function t2() { return toolbar && toolbar._t ? toolbar._t : document.createElement('div'); }
    function hideToolbar() { if (toolbar) toolbar.classList.remove('show'); }

    /* -- Menús -- */
    function turnMenu(b, anchor) {
      var types = ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'todo', 'toggle', 'quote', 'callout', 'code'];
      W.Menu.open(anchor, types.map(function (k) { var d = P().BLOCKS[k]; return { value: k, label: d.label, icon: d.icon, on: b.t === k }; }), { title: W.t('Convertir en') }).then(function (v) { if (v && v !== b.t) { convert(b, v); focusBlock(b, 'end'); } });
    }
    function iconMenu(anchor, current, done) {
      W.Menu.open(anchor, ['bolt', 'info', 'alert', 'star', 'flag', 'target', 'heart', 'book', 'calendar', 'clock', 'pin', 'sparkle'].map(function (k) { return { value: k, label: { bolt: W.t('Rayo'), info: W.t('Información'), alert: W.t('Atención'), star: W.t('Estrella'), flag: W.t('Bandera'), target: W.t('Diana'), heart: W.t('Corazón'), book: W.t('Libro'), calendar: W.t('Calendario'), clock: W.t('Reloj'), pin: W.t('Chincheta'), sparkle: W.t('Brillo') }[k], icon: k, on: current === k }; }), { title: W.t('Icono') }).then(function (v) { if (v) done(v); });
    }
    function blockMenu(b, anchor) {
      // Por grupos: lo propio del bloque (un archivo: abrirlo o descargarlo), editar, mover, convertir y borrar
      var items = [];
      if (b.f) {
        items.push({ value: 'open', label: b.t === 'img' ? W.t('Ver en grande') : W.t('Abrir'), icon: b.t === 'img' ? 'expand' : 'external' });
        items.push({ value: 'dl', label: W.t('Descargar'), icon: 'download' });
        if (b.t === 'file') items.push({ value: 'rename', label: W.t('Cambiar el nombre'), icon: 'edit' });
      }
      if (b.t === 'img' && (b.src || b.f)) items.push({ value: 'size', label: W.t('Tamaño de la imagen'), icon: 'grid' });
      // Copiar, cortar, pegar y duplicar; convertir (solo el texto: en un archivo o una imagen se perdería el adjunto);
      // mover; crear algo con el texto; seleccionar varios y borrar. Los atajos, solo en el ordenador.
      var dk = W.Layout.desktop, kd = function (k) { return dk ? W.t(k) : null; };
      items.push({ value: 'copy', label: W.t('Copiar'), icon: 'copy', desc: kd('Ctrl C'), gap: items.length > 0 });
      items.push({ value: 'cut', label: W.t('Cortar'), icon: 'cut', desc: kd('Ctrl X') });
      items.push({ value: 'paste', label: W.t('Pegar debajo'), icon: 'paste', desc: kd('Ctrl V') });
      items.push({ value: 'dup', label: W.t('Duplicar'), icon: 'layers', desc: kd('Ctrl D') });
      if (isText(b)) items.push({ value: 'turn', label: W.t('Convertir en…'), icon: 'swap', gap: true });
      items.push({ value: 'up', label: W.t('Subir'), icon: 'up', desc: kd('Ctrl Mayús ↑'), gap: true });
      items.push({ value: 'down', label: W.t('Bajar'), icon: 'down', desc: kd('Ctrl Mayús ↓') });
      items.push({ value: 'in', label: W.t('Sangrar'), icon: 'right', desc: kd('Tab') });
      items.push({ value: 'out', label: W.t('Quitar sangría'), icon: 'left', desc: kd('Mayús Tab') });
      if (isText(b) && b.t !== 'code') items.push({ value: 'task', label: W.t('Crear tarea con este texto'), icon: 'tasks', gap: true });
      if (isText(b)) items.push({ value: 'subpage', label: W.t('Convertir en subpágina'), icon: 'page', gap: b.t === 'code' });
      items.push({ value: 'select', label: W.t('Seleccionar varios'), icon: 'checklist', desc: dk ? W.t('Esc, o Mayús clic en otro') : W.t('Luego toca los demás'), gap: true });
      items.push({ value: 'del', label: W.t('Eliminar'), icon: 'trash', destructive: true });
      W.Menu.open(anchor, items).then(function (v) {
        if (!v) return;
        var i = indexOf(b);
        if (v === 'turn') turnMenu(b, anchor);
        else if (v === 'dup') duplicate(b);
        else if (v === 'up' && i > 0) { var pi = i - 1; while (pi > 0 && (blocks[pi].i || 0) > (b.i || 0)) pi--; structural(); moveBlock(b, pi); }
        else if (v === 'down') { var end = i + 1 + childrenOf(b).length; if (end < blocks.length) { structural(); moveBlock(b, end + 1 + childrenOf(blocks[end]).length); } }
        else if (v === 'in') indent(b, 1);
        else if (v === 'out') indent(b, -1);
        else if (v === 'task') { var text = P().plain(b.x).trim(); if (text) { var pr = W.Parse.task(text, { lists: W.State.lists }); var task = W.State.addTask({ text: pr.text || text, date: pr.date !== undefined ? pr.date : U.today(), time: pr.time || null, listId: pr.listId || null, highlight: pr.highlight || 'none', warn: W.State.settings.defaultWarn }); structural();
          // Lo que no cabe en una tarea (enlaces, menciones, un texto muy largo) se queda en la página, con la tarea debajo
          if (rich(b) || (task.text !== (pr.text || text) && (task.notes || '').indexOf(pr.text || text) < 0)) insertAt(i + 1 + childrenOf(b).length, newBlock('task', '', { ref: task.id, i: b.i || 0 }));
          else { b.t = 'task'; b.ref = task.id; delete b.x; refreshBlock(b); }
          save(); W.Toast.show({ text: W.t('Tarea creada'), icon: 'check', type: 'success' }); } }
        else if (v === 'subpage') toSubpage(b);
        else if (v === 'open') openAttachment(b);
        else if (v === 'dl') W.Files.download(fref(b), scope());
        else if (v === 'rename') W.Sheet.prompt({ title: W.t('Nombre del archivo'), value: b.n || '', maxLength: 120, ok: W.t('Guardar') }).then(function (n) { n = String(n || '').trim(); if (!n || n === b.n) return; structural(); b.n = n; refreshBlock(b); save(); });
        else if (v === 'size') W.Menu.open(anchor, [25, 50, 75, 100].map(function (w) { return { value: w, label: w + ' %', on: (b.w || 100) === w }; })).then(function (w) { if (w) { b.w = w; refreshBlock(b); save(); } });
        else if (v === 'copy' || v === 'cut') CL.copyBlock(b, v === 'cut');
        else if (v === 'paste') CL.pasteBelow(b);
        else if (v === 'select') CL.select(b);
        else if (v === 'del') deleteBlock(b, { toast: true });
      });
    }

    /* -- Arrastrar bloques -- */
    function showDrop(target, after) {
      if (!dropLine) { dropLine = U.el('div.bk-drop'); }
      var r = target.getBoundingClientRect(), rr = root.getBoundingClientRect();
      dropLine.style.top = (after ? r.bottom : r.top) - rr.top - 1 + 'px';
      if (dropLine.parentNode !== root) root.appendChild(dropLine);
    }
    function hideDrop() { if (dropLine && dropLine.parentNode) dropLine.parentNode.removeChild(dropLine); }
    root.addEventListener('dragover', function (ev) {
      if (!dragId || !ev.dataTransfer || Array.prototype.indexOf.call(ev.dataTransfer.types, DRAG) < 0) return;
      var target = ev.target.closest && ev.target.closest('.bk');
      if (!target || target.getAttribute('data-id') === dragId) return;
      ev.preventDefault();
      var r = target.getBoundingClientRect(), after = ev.clientY > r.top + r.height / 2;
      target._dropAfter = after; root._dropTarget = target;
      showDrop(target, after);
    });
    root.addEventListener('drop', function (ev) {
      if (!dragId) return;
      ev.preventDefault();
      var target = root._dropTarget, b = byId(dragId);
      hideDrop();
      if (!target || !b) return;
      var tb = target._b;
      if (childrenOf(b).indexOf(tb) >= 0) return;
      structural();
      var to = indexOf(tb) + (target._dropAfter ? 1 + childrenOf(tb).length : 0);
      var delta = (tb.i || 0) - (b.i || 0);
      [b].concat(childrenOf(b)).forEach(function (x) { x.i = Math.max(0, (x.i || 0) + delta); if (!x.i) delete x.i; });
      moveBlock(b, to);
      dragId = null;
    });

    /* -- Soltar archivos desde el ordenador (o desde otra app) -- */
    function hasFiles(ev) { var ty = ev.dataTransfer && ev.dataTransfer.types; return !!ty && Array.prototype.indexOf.call(ty, 'Files') >= 0; }
    root.addEventListener('dragover', function (ev) {
      if (dragId || ro || !hasFiles(ev)) return;
      ev.preventDefault();
      try { ev.dataTransfer.dropEffect = 'copy'; } catch (x) { /* solo lectura */ }
      var target = ev.target.closest && ev.target.closest('.bk');
      if (target && root.contains(target)) {
        var r = target.getBoundingClientRect(), after = ev.clientY > r.top + r.height / 2;
        target._dropAfter = after; root._fileDrop = target;
        showDrop(target, after);
      } else { root._fileDrop = null; hideDrop(); }
      root.classList.add('file-over');
    });
    root.addEventListener('dragleave', function (ev) { if (!ev.relatedTarget || !root.contains(ev.relatedTarget)) { hideDrop(); root.classList.remove('file-over'); } });
    root.addEventListener('drop', function (ev) {
      if (dragId || ro || !hasFiles(ev)) return;
      ev.preventDefault();
      hideDrop(); root.classList.remove('file-over');
      var files = Array.prototype.slice.call(ev.dataTransfer.files || []);
      if (!files.length) return;
      var target = root._fileDrop, tb = target && target._b && indexOf(target._b) >= 0 ? target._b : null;
      root._fileDrop = null;
      attachFiles(files, tb, { before: !!(tb && !target._dropAfter) });
    });
    // El estado de los archivos (subiendo, en la nube…) se actualiza sin repintar la página
    var onFiles = function (e) {
      var id = e && e.detail ? e.detail.id : null;
      U.$$(id ? '[data-file="' + id + '"]' : '[data-file]', root).forEach(function (el) {
        var bel = el.closest('.bk'); if (!bel || !bel._b) return;
        if (el.classList.contains('bkf')) paintStatus(el, bel._b);
        else if (el.classList.contains('error') && el._reload && W.Files.has(bel._b.f)) W.UI.afterPress(el._reload);
      });
    };
    document.addEventListener('whider:files', onFiles);

    /* -- Eventos -- */
    root.addEventListener('keydown', onKey);
    // Deshacer desde el menú (Edición → Deshacer en la app de escritorio) o un gesto del sistema: el historial de aquí
    root.addEventListener('beforeinput', function (ev) {
      // Teclados del móvil que mandan Intro sin la tecla (solo el salto de párrafo): lo mismo que Intro, para que no
      // se quede un salto de línea dentro del bloque y la línea siguiente acabe pegada a esta
      if (ev.inputType === 'insertParagraph') {
        var tt = ev.target;
        if (ro || !tt || !tt.classList || !tt.classList.contains('bk-text') || tt.closest('.bk-db')) return;
        // Se cancela ya y se hace justo después, fuera del evento del navegador (crear o pegar bloques ahí dentro falla)
        ev.preventDefault();
        // Algunos teclados mandan la tecla Intro y además el salto: ese Intro ya se hizo
        if (Date.now() - lastEnter < 200) return;
        setTimeout(function () {
          if (destroyed || document.activeElement !== tt) return;
          onKey({ key: 'Enter', fromInput: true, target: tt, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, code: 'Enter', preventDefault: function () {}, stopPropagation: function () {} });
        }, 0);
        return;
      }
      if (ev.inputType !== 'historyUndo' && ev.inputType !== 'historyRedo') return;
      ev.preventDefault();
      if (ev.inputType === 'historyUndo') undo(); else redo();
    });
    root.addEventListener('input', onInput);
    // Dónde se está escribiendo (para que deshacer vuelva ahí; también en las celdas de las tablas)
    root.addEventListener('input', function () { if (!ro) editFocus = focusInfo(); });
    root.addEventListener('paste', onPaste);
    var lastField = null, lastEnter = 0;
    root.addEventListener('focusin', function (ev) {
      // Al pasar a otro bloque (u otra celda), lo escrito hasta ahora es un paso del historial
      if (ev.target !== lastField && histT) commit();
      // Un menú «/» o «@» que se abrió en otro bloque no sigue abierto aquí
      var mo = M.active(); if (mo && mo.t !== ev.target) closeMenus();
      lastField = ev.target;
      if (selBlock && els[selBlock.id] && !els[selBlock.id].contains(ev.target)) { els[selBlock.id].classList.remove('bk-selected'); selBlock = null; }
      var bel = ev.target.closest && ev.target.closest('.bk');
      U.$$('.bk.focus', root).forEach(function (x) { if (x !== bel) x.classList.remove('focus'); });
      if (bel) { bel.classList.add('focus'); lastFocus = bel._b; }
      if (o.onFocusBlock) o.onFocusBlock(bel ? bel._b : null);
    });
    root.addEventListener('focusout', function (ev) {
      var bel = ev.target.closest && ev.target.closest('.bk');
      if (bel) setTimeout(function () { if (!bel.contains(document.activeElement)) bel.classList.remove('focus'); }, 0);
      setTimeout(function () {
        if (destroyed || root.contains(document.activeElement)) return;
        closeMenus(); save(true);
        if (o.onBlur) o.onBlur();
      }, 150);
    });
    // Un enlace en el texto: con el ratón, un clic pone el cursor y Ctrl clic lo abre (se dice al pasar por encima). En una
    // pantalla táctil no hay Ctrl: se abre al tocarlo, sin que salga el teclado
    var finger = false, picking = false, tapped = null;
    var linkAt = function (ev) { return ev.target.closest ? ev.target.closest('a[href]') : null; };
    var inText = function (a) { return !ro && !!a.closest('[contenteditable="true"]'); };
    root.addEventListener('pointerdown', function (ev) { finger = ev.pointerType !== 'mouse'; });
    root.addEventListener('mousedown', function (ev) {
      // Ya ha servido para elegir un bloque, o una celda de una fórmula
      picking = ev.defaultPrevented;
      tapped = finger && !picking ? linkAt(ev) : null;
      if (tapped) ev.preventDefault();
    });
    root.addEventListener('mouseover', function (ev) {
      var a = finger ? null : linkAt(ev);
      if (a && inText(a)) root.title = W.t('Para abrirlo: {key}', { key: W.Layout.keys(W.t('clic')) }); else root.removeAttribute('title');
    });
    root.addEventListener('click', function (ev) {
      var m = ev.target.closest && ev.target.closest('.mention');
      if (m) {
        ev.preventDefault();
        var pid = m.getAttribute('data-page'), tid = m.getAttribute('data-task'), d = m.getAttribute('data-date');
        if (pid && P().get(pid) && o.onOpenPage) { save(true); o.onOpenPage(pid); }
        else if (tid && W.State.find(tid)) W.Editor.open(tid);
        else if (d) { W.State.ui.calSelected = d; W.Router.go('calendar'); }
        return;
      }
      var a = picking ? null : linkAt(ev);
      if (a && (ev.ctrlKey || ev.metaKey || a === tapped || !inText(a))) {
        ev.preventDefault();
        if (/^https?:/i.test(a.href)) U.openExternal(a.href); else window.open(a.href, '_blank', 'noopener');
      }
      if (selBlock && ev.target === root) { els[selBlock.id] && els[selBlock.id].classList.remove('bk-selected'); selBlock = null; }
    });
    // Borrar un bloque seleccionado (imagen, separador…) con Retroceso o Supr
    root.addEventListener('keydown', function (ev) {
      if (!selBlock || (ev.key !== 'Backspace' && ev.key !== 'Delete')) return;
      if (ev.target.closest && ev.target.closest('input, [contenteditable="true"]')) return;
      ev.preventDefault(); var b = selBlock; selBlock = null; deleteBlock(b, { toast: true });
    });
    var onSel = function () { if (!destroyed) requestAnimationFrame(showToolbar); };
    document.addEventListener('selectionchange', onSel);
    var onScroll = function (e) {
      var tg = e && e.target;
      if (tg && tg.nodeType === 1 && tg.closest('.bk-menu')) return;
      hideToolbar(); M.place();
    };
    window.addEventListener('scroll', onScroll, true);

    if (!blocks.length && !ro) { starter = newBlock('p'); blocks.push(starter); }
    renderAll();
    rebase(blocks);
    lastSnap = snapshot();

    return {
      el: root,
      blocks: function () { return blocks; },
      focus: function (where) { var b = where === 'start' ? blocks.filter(isText)[0] : blocks.filter(isText).slice(-1)[0]; if (b) focusBlock(b, where === 'start' ? 'start' : 'end'); else tail.click(); },
      /** Pone el cursor al principio del primer bloque (Intro desde el título) */
      focusFirst: function () {
        var b = blocks[0];
        if (!b || !isText(b) || !isEmpty(textEl(b))) { structural(); b = newBlock('p'); insertAt(0, b); save(); }
        focusBlock(b, 'start');
      },
      save: function () { save(true); },
      /**
       * Guarda ya lo que se estaba escribiendo, si queda algo por guardar (al salir de la app). Si no hay nada pendiente
       * no toca la página: así no se escribe encima de lo que haya cambiado en ella por otro camino.
       */
      flush: function () { if (saveT) save(true); },
      undo: undo, redo: redo,
      /** Pasos que se pueden deshacer y rehacer */
      steps: function () { commit(); return { undo: history.length, redo: future.length }; },
      /** Buscar (y reemplazar) en la página */
      find: function () { CL.find(); },
      /** El menú del bloque en el que se escribe (en el móvil, desde la barra sobre el teclado) */
      blockMenu: function (anchorEl) {
        var a = document.activeElement, bel = a && a.closest ? a.closest('.bk') : null;
        var b = (bel && root.contains(bel) ? bel._b : null) || (lastFocus && indexOf(lastFocus) >= 0 ? lastFocus : null);
        if (b && !ro) blockMenu(b, anchorEl);
      },
      insertBlock: function (t) { var a = document.activeElement, bel = a && a.closest ? a.closest('.bk') : null, b = bel ? bel._b : blocks[blocks.length - 1]; if (!b) return; if (t === '/') { plusMenu(b); return; } if (t === '@') { document.execCommand('insertText', false, '@'); openMention(b, caretOffset(textEl(b)) - 1); return; } if (t === 'in' || t === 'out') { indent(b, t === 'in' ? 1 : -1); return; } if (t === 'todo' && b.t === 'todo') { convert(b, 'p'); focusBlock(b, 'end'); return; } convert(b, t); focusBlock(b, 'end'); },
      /** Cambios que llegan de otro dispositivo o de un compañero */
      remote: function () {
        if (destroyed) return;
        // Primero, lo que se estaba escribiendo aquí (solo lo cambiado aquí: no pisa lo que ha llegado)
        if (saveT) save(true);
        commit();
        var fresh = JSON.parse(JSON.stringify(P().content(pageId).blocks));
        know(fresh);
        // Llega contenido a una página que aquí estaba vacía y sin tocar: se pinta tal cual, sin el párrafo de empezar
        if (fresh.length && starter && blocks.length === 1 && blocks[0] === starter && !P().plain(starter.x || '').trim()) {
          starter = null; blocks = fresh; renderAll(); rebase(blocks); lastSnap = snapshot(); history = []; future = []; return;
        }
        if (!fresh.length && !ro) {
          // Se ha vaciado en otro sitio: queda el párrafo para seguir escribiendo
          if (blocks.length === 1 && starter && blocks[0] === starter) return;
          starter = newBlock('p'); fresh = [starter];
        }
        var old = blocks;
        reconcile(fresh);
        rebase(fresh);
        rebaseHistory(old, blocks);
        lastSnap = snapshot();
      },
      /** Elige archivos o fotos del dispositivo y los pone donde está el cursor (o al final) */
      attach: function (o) {
        if (ro || !W.Files) return;
        var a = document.activeElement, bel = a && a.closest ? a.closest('.bk') : null;
        // Donde está el cursor; si no, donde estaba (el botón de la cabecera se lleva el foco); si no, al final
        var b = (bel && root.contains(bel) ? bel._b : null) || (lastFocus && indexOf(lastFocus) >= 0 ? lastFocus : null);
        var go = function (images) { W.Files.pick({ multiple: true, accept: images ? 'image/*' : null }).then(function (files) { if (files.length) attachFiles(files, b); }); };
        if (o && o.images != null) { go(!!o.images); return; }
        if (W.Layout.desktop) { go(false); return; }
        // Móvil: la galería de fotos del sistema o el explorador de archivos, como en cualquier app
        W.Sheet.choose({ title: W.t('Adjuntar a la página'), options: [
          { value: 'img', label: W.t('Fotos'), icon: 'image', desc: W.t('De la galería; se ven dentro de la página') },
          { value: 'file', label: W.t('Archivos'), icon: 'file', desc: W.t('PDF, documentos, hojas de cálculo… hasta {size}', { size: W.Files.fmtSize(W.Files.MAX) }) }
        ] }).then(function (v) { if (v) go(v === 'img'); });
      },
      /** Lo que depende del resto de la app (tareas, agenda, páginas), al día; el bloque en el que se está escribiendo, no */
      refreshLive: function () {
        var a = document.activeElement, writing = a && a.closest && a.matches('input, [contenteditable="true"]') ? a.closest('.bk') : null;
        blocks.forEach(function (b) { if ((b.t === 'task' || b.t === 'agenda' || b.t === 'page' || b.t === 'db') && els[b.id] !== writing) refreshBlock(b); });
      },
      /** Los enlaces a otras páginas que ya no son como se ven: otro nombre, otro icono o en la papelera */
      refreshLinks: function () {
        blocks.forEach(function (b) { var a = b.t === 'page' && els[b.id] ? els[b.id].querySelector('.bk-pagelink') : null; if (a && a._key !== K.linkKey(b)) refreshBlock(b); });
      },
      /** Fuera lo que flota sobre la página (menús, formato, selección, buscador): al ir a otra sección o con Atrás. Devuelve si había algo */
      leave: function () { var any = !!M.active(); closeMenus(); hideToolbar(); return CL.leave() || any; },
      destroy: function () {
        if (destroyed) return;
        save(true);
        destroyed = true;
        closeMenus(); hideToolbar(); CL.destroy();
        if (toolbar && toolbar.parentNode) toolbar.parentNode.removeChild(toolbar);
        document.removeEventListener('selectionchange', onSel);
        document.removeEventListener('whider:files', onFiles);
        window.removeEventListener('scroll', onScroll, true);
      }
    };
  }

  /** Reduce una imagen a un tamaño razonable para guardarla dentro de la página */
  function shrinkImage(file, max, q) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
          var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
          var ctx = c.getContext('2d'); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          var out = c.toDataURL('image/jpeg', q);
          if (out.length > 380000) out = c.toDataURL('image/jpeg', 0.6);
          resolve(out);
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('imagen')); };
      img.src = url;
    });
  }

  W.Blocks = { editor: editor, shrinkImage: shrinkImage, caretOffset: caretOffset, setCaret: setCaret };
})(window.Whider);
