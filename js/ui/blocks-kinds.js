/**
 * WHIDER · Cuaderno: bloques especiales del editor
 * Páginas y bases de datos enlazadas, tareas y la agenda de hoy, el índice, imágenes y archivos adjuntos
 * (con su estado de subida y «Deshacer» al quitarlos), enlaces y tablas. Cada editor crea los suyos.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, P = function () { return W.Pages; }, C = W.Caret;

  /** Lo escrito a medias en un bloque de tarea o de enlace (aún sin Intro) sigue ahí al repintar o al volver a la página */
  function keepDraft(input, id) {
    input.value = W.State.ui.drafts[id] || '';
    input.addEventListener('input', function () { W.State.ui.drafts[id] = input.value; });
  }

  /** ed: el editor que lo usa (js/ui/blocks.js). Lo que el editor reasigna llega como función: ed.blocks() */
  W.BlockKinds = function (ed) {
    var o = ed.o, pageId = ed.pageId, ro = ed.ro;
    var focusBlock = ed.focusBlock, indexOf = ed.indexOf, insertAt = ed.insertAt;
    var newBlock = ed.newBlock, refreshBlock = ed.refreshBlock, removeBlock = ed.removeBlock, save = ed.save;
    var structural = ed.structural, textEl = ed.textEl;
    var isEmpty = C.isEmpty, setCaret = C.setCaret;

    /** Lo que enseña el enlace a otra página: si es otro, hay que pintarlo de nuevo */
    function linkKey(b) { var m = b.ref ? P().get(b.ref) : null; return m ? [P().title(m), m.icon, m.kind, !!m.trash].join('|') : ''; }
    function pageLink(b) {
      var m = b.ref ? P().get(b.ref) : null;
      var a = U.el('button.bk-pagelink' + (m && m.trash ? '.gone' : ''), { attrs: { type: 'button' } }, [
        U.el('span.bk-pl-ic', [U.icon(m ? (m.icon || (m.kind === 'db' ? 'database' : 'page')) : 'page')]),
        U.el('span.bk-pl-t', { text: m ? P().title(m) : W.t('Página no encontrada') }),
        m && m.trash ? U.el('small', { text: W.t('En la papelera') }) : U.icon('right', 'bk-pl-go')
      ]);
      a._key = linkKey(b);
      a.addEventListener('click', function () { if (m && !m.trash && o.onOpenPage) { save(true); o.onOpenPage(m.id); } });
      return a;
    }
    function dbBlock(b) {
      var host = U.el('div.bk-db', { attrs: { contenteditable: 'false' } });
      if (!b.ref || !P().get(b.ref) || P().get(b.ref).trash) { host.appendChild(U.el('div.bk-missing', { text: W.t('Esta base de datos ya no existe.') })); return host; }
      if (W.DbView) host.appendChild(W.DbView.render(b.ref, { inline: true, view: b.view, readOnly: ro, onOpenPage: o.onOpenPage, onView: function (v) { b.view = v; save(); } }));
      return host;
    }
    function taskBlock(b) {
      var t = b.ref ? W.State.find(b.ref) : null;
      if (!t) {
        if (ro) return U.el('div.bk-missing', { text: W.t('Tarea') });
        var input = U.el('input.bk-task-input', { attrs: { type: 'text', maxlength: 200, placeholder: W.t('Escribe la tarea: «Llamar a Ana mañana a las 10 #trabajo»'), 'aria-label': W.t('Nueva tarea') } });
        keepDraft(input, b.id);
        var create = function () {
          var v = input.value.trim(); if (!v) return;
          W.State.ui.drafts[b.id] = '';
          var pr = W.Parse.task(v, { lists: W.State.lists });
          var task = W.State.addTask({ text: pr.text || v, date: pr.date !== undefined ? pr.date : U.today(), time: pr.time || null, listId: pr.listId || null, highlight: pr.highlight || 'none', repeat: pr.repeat || 'none', days: pr.days, warn: W.State.settings.defaultWarn, notes: W.t('Desde el Cuaderno: {name}', { name: P().title(pageId) }) });
          structural(); b.ref = task.id; save(true); refreshBlock(b);
          W.Toast.show({ text: task.date ? W.t('Tarea creada para {day}', { day: U.inline(U.fmtDay(task.date)) }) : W.t('Tarea creada'), icon: 'check', type: 'success' });
          var nb = newBlock('p'); insertAt(indexOf(b) + 1, nb); focusBlock(nb, 'start');
        };
        input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); create(); } else if (ev.key === 'Escape') input.blur(); });
        setTimeout(function () { if (document.activeElement === document.body) input.focus(); }, 0);
        return U.el('div.bk-taskrow.new', [U.icon('tasks'), input, U.el('button.btn.xs.primary', { text: W.t('Crear'), on: { click: create } })]);
      }
      var chk = U.el('button.check.sm' + (t.done ? '.on' : ''), { attrs: { 'aria-label': t.done ? W.t('Desmarcar') : W.t('Completar') } });
      chk.appendChild(U.svg('svg', { viewBox: '0 0 24 24' }, [U.svg('path', { d: 'm5 12.6 4.5 4.5L19 7.6' })]));
      chk.addEventListener('click', function () { W.State.setDone(t.id, !t.done); if (!t.done) W.Audio.success(); refreshBlock(b); });
      var when = t.date ? U.fmtDay(t.date) + (t.time ? ' · ' + U.fmtTime(t.time) : '') : W.t('Sin fecha');
      return U.el('div.bk-taskrow' + (t.done ? '.done' : ''), [chk, U.el('button.bk-task-t', { attrs: { type: 'button' }, text: t.text, on: { click: function () { W.Editor.open(t.id); } } }),
        U.el('span.bk-task-when' + (W.State.isOverdue(t) ? '.late' : ''), [U.icon('calendar', 'xs'), when]), W.UI.prio(t.highlight)]);
    }
    function agendaBlock(b) {
      var td = U.today(), st = W.State;
      var list = st.tasks.filter(function (t) { return t.date === td || (!t.done && st.isOverdue(t)); }).sort(function (a, c) { return (a.done - c.done) || ((st.PRIORITIES[a.highlight] || {}).rank - (st.PRIORITIES[c.highlight] || {}).rank) || U.cmp(String(a.time || '99'), String(c.time || '99')); });
      var rows = list.slice(0, 12).map(function (t) {
        var chk = U.el('button.check.sm' + (t.done ? '.on' : ''), { attrs: { 'aria-label': t.done ? W.t('Desmarcar') : W.t('Completar') } });
        chk.appendChild(U.svg('svg', { viewBox: '0 0 24 24' }, [U.svg('path', { d: 'm5 12.6 4.5 4.5L19 7.6' })]));
        chk.addEventListener('click', function () { st.setDone(t.id, !t.done); if (!t.done) W.Audio.success(); refreshBlock(b); });
        return U.el('div.bk-ag-row' + (t.done ? '.done' : ''), [chk, U.el('button.bk-task-t', { attrs: { type: 'button' }, text: t.text, on: { click: function () { W.Editor.open(t.id); } } }), t.time ? U.el('small', { text: U.fmtTime(t.time) }) : null, W.UI.prio(t.highlight)]);
      });
      return U.el('div.bk-agenda', { attrs: { contenteditable: 'false' } }, [
        U.el('div.bk-ag-head', [U.icon('sun'), U.el('strong', { text: W.t('Hoy') + ' · ' + U.cap(U.fmtDay(td)) }), U.el('span', { text: list.filter(function (t) { return t.done; }).length + '/' + list.length })]),
        rows.length ? U.el('div.bk-ag-list', rows) : U.el('p.bk-ag-none', { text: W.t('No tienes nada para hoy.') }),
        ro ? null : U.el('button.btn.xs.soft', { on: { click: function () { W.QuickAdd.open({ date: td }); } } }, [U.icon('plus', 'sm'), W.t('Añadir para hoy')])
      ]);
    }
    function fillToc(e) {
      var host = e.querySelector('.bk-toc'); if (!host) return;
      U.clear(host);
      var hs = ed.blocks().filter(function (x) { return x.t === 'h1' || x.t === 'h2' || x.t === 'h3'; });
      if (!hs.length) { host.appendChild(U.el('span.bk-toc-none', { text: W.t('Añade títulos y aparecerán aquí.') })); return; }
      hs.forEach(function (h) {
        host.appendChild(U.el('button.bk-toc-i.l' + h.t.slice(1), { attrs: { type: 'button' }, text: P().plain(h.x) || W.t('Sin título'), on: { click: function () { var t = ed.els()[h.id]; if (t) { t.scrollIntoView({ behavior: U.reducedMotion() ? 'auto' : 'smooth', block: 'center' }); t.classList.add('flash'); setTimeout(function () { t.classList.remove('flash'); }, 1200); } } } }));
      });
    }
    /* -- Adjuntos: imágenes y archivos (W.Files los guarda aparte; el bloque lleva la referencia) -- */
    function scope() { return W.Files ? W.Files.scopeOf(pageId) : 'me'; }
    function fref(b) { return { f: b.f, n: b.n, m: b.m, s: b.s }; }
    function openAttachment(b) { if (W.Files && b.f) W.Files.open(fref(b), scope(), { onDelete: ro ? null : function () { removeAttachment(b); } }); }
    function imageBlock(b) {
      if (!b.src && !b.f) {
        if (ro) return U.el('div.bk-missing', { text: W.t('Imagen') });
        return U.el('div.bk-att-empty', [U.el('span.bk-att-empty-ic', [U.icon('image')]), U.el('span.bk-att-empty-t', [U.el('b', { text: W.t('Añade una imagen') }), U.el('small', { text: W.t('Desde tu dispositivo, arrastrándola aquí o con un enlace') })]),
          U.el('span.bk-att-empty-acts', [
            U.el('button.btn.xs.soft', { on: { click: function () { pickImage(b); } } }, [U.icon('upload', 'sm'), W.t('Elegir')]),
            U.el('button.btn.xs.ghost', { text: W.t('Pegar enlace'), on: { click: function () {
              W.Sheet.prompt({ title: W.t('Enlace de la imagen'), placeholder: 'https://…', maxLength: P().MAX.link, ok: W.t('Añadir') }).then(function (u) { if (!u) return; if (!/^https:\/\//.test(u)) { W.Toast.show({ text: W.t('El enlace debe empezar por https://'), type: 'danger' }); return; } structural(); b.src = u; refreshBlock(b); save(); });
            } } })
          ])]);
      }
      var cap = U.el('figcaption.bk-text', { attrs: { contenteditable: ro ? 'false' : 'true', translate: ro ? null : 'no', 'data-ph': W.t('Añade un pie de foto') } });
      cap.innerHTML = b.x || '';
      var alt = P().plain(b.x || '') || b.n || W.t('Imagen');
      if (!b.f) return U.el('figure.bk-img', { style: { width: (b.w || 100) + '%' } }, [U.el('img', { attrs: { src: b.src, alt: alt, loading: 'lazy', draggable: 'false' } }), cap]);
      // Imagen guardada como adjunto: hueco con su proporción mientras se carga (sin saltos)
      var box = U.el('div.bk-img-box', { attrs: { 'data-file': b.f } });
      if (b.ar) box.style.aspectRatio = String(b.ar);
      var tools = U.el('span.bk-img-tools', [
        U.el('button.bk-img-tool', { attrs: { type: 'button', 'aria-label': W.t('Ver en grande'), title: W.t('Ver en grande') }, on: { click: function (e) { e.stopPropagation(); openAttachment(b); } } }, [U.icon('expand')]),
        U.el('button.bk-img-tool', { attrs: { type: 'button', 'aria-label': W.t('Descargar'), title: W.t('Descargar') }, on: { click: function (e) { e.stopPropagation(); W.Files.download(fref(b), scope()); } } }, [U.icon('download')]),
        ro ? null : U.el('button.bk-img-tool', { attrs: { type: 'button', 'aria-label': W.t('Quitar la imagen'), title: W.t('Quitar de la página') }, on: { click: function (e) { e.stopPropagation(); removeAttachment(b); } } }, [U.icon('trash')])
      ]);
      var show = function (u) {
        U.clear(box); box.classList.remove('error', 'wait'); box.classList.add('ready');
        var img = U.el('img', { attrs: { src: u, alt: alt, draggable: 'false' } });
        img.addEventListener('click', function () { openAttachment(b); });
        box.appendChild(img); box.appendChild(tools);
      };
      var load = function () {
        var ready = W.Files.peekUrl(b.f);
        if (ready) { show(ready); return; }
        U.clear(box); box.classList.add('wait'); box.classList.remove('error');
        box.appendChild(U.el('span.bk-img-wait', { text: W.t('Cargando la imagen…') }));
        // Llega sola, cuando sea: nunca a mitad de un toque
        W.Files.url(b.f, scope()).then(function (u) { W.UI.afterPress(function () { show(u); }); }, function (e) { W.UI.afterPress(function () {
          U.clear(box); box.classList.remove('wait'); box.classList.add('error');
          box.appendChild(U.el('div.bk-img-err', [U.icon('image'), U.el('span', { text: W.Files.explain(e, b.n) }), U.el('button.btn.xs.ghost', { text: W.t('Reintentar'), on: { click: function (ev) { ev.stopPropagation(); load(); } } })]));
          if (!ro) box.appendChild(tools);
        }); });
      };
      box._reload = load;
      load();
      return U.el('figure.bk-img.att', { style: { width: (b.w || 100) + '%' } }, [box, cap]);
    }
    function fileBlock(b) {
      if (!b.f) {
        if (ro) return U.el('div.bk-missing', { text: W.t('Archivo') });
        return U.el('div.bk-att-empty', [U.el('span.bk-att-empty-ic', [U.icon('paperclip')]), U.el('span.bk-att-empty-t', [U.el('b', { text: W.t('Adjunta un archivo') }), U.el('small', { text: W.t('PDF, documentos, hojas de cálculo… hasta {size}', { size: W.Files.fmtSize(W.Files.MAX) }) })]),
          U.el('span.bk-att-empty-acts', [U.el('button.btn.xs.soft', { on: { click: function () { pickInto(b); } } }, [U.icon('upload', 'sm'), W.t('Elegir archivo')])])]);
      }
      var k = W.Files.kind(b.m, b.n);
      var meta = U.el('small.bkf-meta');
      var card = U.el('div.bkf.k-' + k.k, { attrs: { 'data-file': b.f } }, [
        U.el('button.bkf-main', { attrs: { type: 'button', title: W.t('Abrir'), 'aria-label': W.t('Abrir {name}', { name: b.n || W.t('el archivo') }) }, on: { click: function () { openAttachment(b); } } }, [
          U.el('span.bkf-ic', { attrs: { 'aria-hidden': 'true' } }, [U.icon('file'), U.el('b', { text: k.short })]),
          U.el('span.bkf-t', [U.el('strong', { text: b.n || W.t('Archivo') }), meta])
        ]),
        U.el('span.bkf-acts', [
          U.el('button.bkf-btn', { attrs: { type: 'button', 'aria-label': W.t('Descargar {name}', { name: b.n || W.t('el archivo') }), title: W.t('Descargar') }, on: { click: function () { W.Files.download(fref(b), scope()); } } }, [U.icon('download')]),
          ro ? null : U.el('button.bkf-btn', { attrs: { type: 'button', 'aria-label': W.t('Quitar {name} de la página', { name: b.n || W.t('el archivo') }), title: W.t('Quitar de la página') }, on: { click: function () { removeAttachment(b); } } }, [U.icon('trash')])
        ])
      ]);
      paintStatus(card, b);
      return card;
    }
    /**
     * Línea de estado de un archivo. El tipo ya lo dice la etiqueta del icono: aquí, el tipo en
     * palabras solo si no hay nada más que contar; si no, el tamaño y si se sube, se baja o está aquí.
     */
    function paintStatus(card, b) {
      var meta = card.querySelector('.bkf-meta'); if (!meta) return;
      var st = W.Files.status(b.f, scope()), size = b.s ? W.Files.fmtSize(b.s) : '', note = '';
      card.classList.remove('busy', 'warn');
      if (st.s === 'up') { note = W.t('Subiendo {pct} %', { pct: Math.round((st.p || 0) * 100) }); card.classList.add('busy'); }
      else if (st.s === 'down') { note = W.t('Descargando {pct} %', { pct: Math.round((st.p || 0) * 100) }); card.classList.add('busy'); }
      else if (st.s === 'local') note = W.Files.canSync() ? W.t('Pendiente de subir') : W.t('En este dispositivo');
      else if (st.s === 'none') { note = W.Files.short(st.code); card.classList.add('warn'); }
      meta.textContent = (note ? [size, note] : [W.Files.kind(b.m, b.n).label, size]).filter(Boolean).join(' · ');
    }
    /** Quitar un adjunto: sin preguntar y con «Deshacer» (el archivo se borra días después si nadie lo usa) */
    function removeAttachment(b) {
      if (ro || indexOf(b) < 0) return;
      var name = b.n || (b.t === 'img' ? W.t('La imagen') : W.t('El archivo'));
      structural();
      removeBlock(b);
      if (!ed.blocks().length) insertAt(0, newBlock('p'));
      // Acciones sueltas: se guardan al momento (no hay más escritura que esperar)
      save(true);
      W.Toast.show({ text: b.n ? W.t('«{name}» se ha quitado de la página', { name: name }) : W.t('{name} se ha quitado de la página', { name: name }), icon: 'trash', action: { label: W.t('Deshacer'), fn: ed.lastStep(true) } });
    }
    function pickImage(b) {
      if (!W.Files) return;
      W.Files.pick({ accept: 'image/*' }).then(function (files) { if (files.length) attachFiles(files.slice(0, 1), b, { image: true }); });
    }
    function pickInto(b) {
      if (!W.Files) return;
      W.Files.pick({ multiple: true }).then(function (files) { if (files.length) attachFiles(files, b); });
    }
    function emptyText(b) { var t = ed.destroyed() ? null : textEl(b); return b.t === 'p' && (t ? isEmpty(t) : !P().plain(b.x || '').trim()); }
    /**
     * Añade archivos a la página, en orden: las fotos como imagen (con vista previa) y lo demás como
     * archivo (con nombre y tipo). target: un bloque de imagen o archivo vacío que se rellena, o el
     * bloque junto al que van (detrás; delante si opts.before o si es una línea vacía).
     *
     * Preparar varias fotos lleva unos segundos, y mientras tanto este editor puede cerrarse (se sale de la página, o se
     * vuelve a pintar porque en otro dispositivo le cambian el icono): lo que falta va al contenido guardado de la página.
     */
    function attachFiles(list, target, opts) {
      opts = opts || {};
      if (ro || !W.Files || !list || !list.length) return Promise.resolve();
      var isHole = function (b) { return (b.t === 'img' || b.t === 'file') && !b.f && !b.src; };
      // Por su id: los bloques del editor cambian de objeto cuando llega algo de otro dispositivo
      var near = target ? target.id : null, fill = target && isHole(target) ? target.id : null, last = null;
      var at = function (all, id) { for (var i = 0; id && i < all.length; i++) if (all[i].id === id) return i; return -1; };
      var position = function (all) {
        var i = at(all, last);
        if (i >= 0) return i + 1;
        i = at(all, near);
        if (i >= 0) {
          if (opts.before || emptyText(all[i])) return i;
          var ind = all[i].i || 0;
          do i++; while (i < all.length && (all[i].i || 0) > ind);
          return i;
        }
        var end = all[all.length - 1];
        return end && emptyText(end) ? all.length - 1 : all.length;
      };
      var big = list.length > 1 || U.fileSize(list[0]) > 1500000;
      if (big) W.Toast.show({ text: list.length > 1 ? W.t('Añadiendo {n} archivos…', { n: list.length }) : W.t('Añadiendo «{name}»…', { name: list[0].name }), icon: 'paperclip', duration: 2200 });
      return list.reduce(function (pr, file) {
        return pr.then(function () {
          return W.Files.add(file, { scope: scope(), image: opts.image !== false }).then(function (r) {
            var open = !ed.destroyed();
            if (!open && !P().get(pageId)) return; // la página se ha borrado
            if (opts.image && !r.image) W.Toast.show({ text: W.t('«{name}» no se puede mostrar como imagen: se añade como archivo.', { name: r.n }), icon: 'paperclip' });
            var data = { f: r.f, n: r.n, m: r.m, s: r.s };
            if (r.image && r.ar) data.ar = r.ar;
            var type = r.image ? 'img' : 'file';
            var all = open ? ed.blocks() : P().content(pageId).blocks.slice(), i = at(all, fill), b = i >= 0 ? all[i] : null;
            if (open) structural();
            if (b && isHole(b)) {
              var full = Object.assign({ t: type, x: type === 'img' ? b.x || '' : '' }, data);
              if (type === 'img' && b.w) full.w = b.w;
              if (open) {
                Object.keys(b).forEach(function (k) { if (k !== 'id' && k !== 'i') delete b[k]; });
                refreshBlock(Object.assign(b, full));
              } else all[i] = Object.assign({ id: b.id, i: b.i }, full);
            } else {
              i = at(all, near);
              var ind = i >= 0 ? all[i].i || 0 : 0;
              b = newBlock(type, '', Object.assign(ind ? { i: ind } : {}, data));
              if (open) insertAt(position(all), b); else all.splice(position(all), 0, b);
            }
            last = b.id; fill = null;
            // 'remote': si la página está abierta en otro editor, lo enseña
            if (open) save(); else P().setBlocks(pageId, all, { reason: 'remote' });
          }, function (e) {
            W.Toast.show({ text: W.Files.explain(e, file.name), type: 'danger', icon: 'alert', duration: 5000 });
          });
        });
      }, Promise.resolve()).then(function () {
        if (last && ed.els()[last] && !W.Layout.desktop) ed.els()[last].scrollIntoView({ block: 'nearest', behavior: U.reducedMotion() ? 'auto' : 'smooth' });
      });
    }
    function bookmarkBlock(b) {
      if (!b.url) {
        if (ro) return U.el('div.bk-missing', { text: W.t('Enlace') });
        var input = U.el('input.bk-task-input', { attrs: { type: 'url', maxlength: P().MAX.link, placeholder: W.t('Pega un enlace (https://…) y pulsa Intro'), 'aria-label': W.t('Enlace') } });
        keepDraft(input, b.id);
        input.addEventListener('keydown', function (ev) {
          if (ev.key !== 'Enter') return; ev.preventDefault();
          var v = input.value.trim(); if (!v) return;
          if (!/^https?:\/\//.test(v)) v = 'https://' + v;
          W.State.ui.drafts[b.id] = '';
          structural(); b.url = v; b.x = ''; refreshBlock(b); save();
        });
        return U.el('div.bk-taskrow.new', [U.icon('link'), input]);
      }
      var host; try { host = new URL(b.url).hostname.replace(/^www\./, ''); } catch (x) { host = b.url; }
      var titleEl = U.el('span.bk-bm-t.bk-text', { attrs: { contenteditable: ro ? 'false' : 'true', translate: ro ? null : 'no', 'data-ph': host } });
      titleEl.innerHTML = b.x || '';
      return U.el('div.bk-bookmark', [U.el('span.bk-bm-ic', [U.icon('link')]), U.el('span.bk-bm-main', [titleEl, U.el('a.bk-bm-url', { attrs: { href: b.url, target: '_blank', rel: 'noopener noreferrer' }, text: b.url })])]);
    }
    /*
     * Tablas: celdas editables, filas y columnas (insertar, mover, ordenar, vaciar y borrar), fila de totales y
     * fórmulas con «=» (js/ui/tablecalc.js). Ctrl Z deshace también aquí. Celdas copiadas de una hoja de cálculo se
     * reparten al pegarlas.
     */
    var MAXR = P().MAX.rows, MAXC = P().MAX.cols;
    function tableBlock(b) {
      var T = W.TableCalc, lang = W.I18n ? W.I18n.lang : 'es';
      if (!Array.isArray(b.rows) || !b.rows.length) b.rows = [['', '', ''], ['', '', ''], ['', '', '']];
      var wrap = U.el('div.bk-table-wrap', { attrs: { contenteditable: 'false' } });
      var scroller = U.el('div.bk-tscroll');
      var bar = null, grid = [], last = null, editStart = null;
      var cols = function () { return Math.max(1, b.rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0)); };
      var square = function () { var n = cols(); b.rows.forEach(function (r) { while (r.length < n) r.push(''); }); };
      var blankRow = function () { var n = cols(), r = []; for (var i = 0; i < n; i++) r.push(''); return r; };
      var cellOf = function (el) { var c = el && el.closest ? el.closest('.bk-cell') : null; return c && wrap.contains(c) ? c : null; };
      var pos = function (c) { return { r: +c.getAttribute('data-r'), c: +c.getAttribute('data-c') }; };
      var cellAt = function (r, c) { return scroller.querySelector('.bk-cell[data-r="' + r + '"][data-c="' + c + '"]'); };
      var ERR = {
        ref: ['#REF!', W.t('La fórmula usa una celda que no existe')],
        div0: ['#DIV/0!', W.t('División entre cero')],
        value: [W.t('#VALOR!'), W.t('La fórmula usa una celda con texto')],
        cycle: [W.t('#CICLO!'), W.t('La fórmula se usa a sí misma')],
        name: [W.t('#¿NOMBRE?'), W.t('Función desconocida. Puedes usar SUMA, PROMEDIO, MIN, MAX, CONTAR, REDONDEAR y ABS')],
        syntax: [W.t('#ERROR!'), W.t('La fórmula no se entiende')]
      };
      var errText = function (code) { return (ERR[code] || ERR.syntax)[0]; };
      var shown = function (v) { return v.e ? errText(v.e) : T.formatNumber(v.n, v.f, lang); };
      var FN = { sum: W.t('Suma'), avg: W.t('Promedio'), min: W.t('Mínimo'), max: W.t('Máximo'), count: W.t('Cuántas'), none: W.t('Nada') };

      /* -- Pintado -- */
      function paint(cell, soft) {
        var p = pos(cell), raw = (b.rows[p.r] || [])[p.c] || '', v = (grid[p.r] || [])[p.c] || {};
        var editing = document.activeElement === cell, head = p.r === 0 && b.head;
        cell.classList.toggle('calc', !!v.formula);
        cell.classList.toggle('num', !head && (typeof v.n === 'number' || !!v.e));
        cell.classList.toggle('err', !!v.e);
        if (v.formula) {
          cell.title = T.text(raw) + (v.e ? ' · ' + (ERR[v.e] || ERR.syntax)[1] : '');
          if (!editing) cell.textContent = shown(v);
        } else {
          if (cell.title) cell.removeAttribute('title');
          if (!soft && !editing) cell.innerHTML = raw;
        }
      }
      /** Vuelve a calcular (al escribir en una celda): las fórmulas y los totales, sin tocar lo demás */
      function recalc() {
        grid = T.compute(b.rows, lang);
        U.$$('.bk-cell', scroller).forEach(function (cell) { paint(cell, true); });
        var f = scroller.querySelector('tfoot');
        if (f) f.parentNode.replaceChild(foot(), f);
      }
      function draw(focus) {
        square();
        grid = T.compute(b.rows, lang);
        U.clear(scroller);
        var table = U.el('table.bk-table' + (b.head ? '.head' : '') + (b.tot ? '.tot' : ''));
        var body = U.el('tbody');
        b.rows.forEach(function (row, ri) {
          var tr = U.el('tr');
          row.forEach(function (raw, ci) {
            var ref = T.refName(ri, ci);
            var cell = U.el('div.bk-cell', { attrs: { contenteditable: ro ? 'false' : 'true', translate: ro ? null : 'no', 'data-r': ri, 'data-c': ci, 'data-ref': ref, role: 'textbox', 'aria-label': W.t('Celda {ref}', { ref: ref }) } });
            tr.appendChild(U.el(ri === 0 && b.head ? 'th' : 'td', [cell]));
            paint(cell, false);
          });
          body.appendChild(tr);
        });
        table.appendChild(body);
        if (b.tot) table.appendChild(foot());
        scroller.appendChild(table);
        drawBar();
        if (focus) go(focus.r, focus.c, focus.at);
      }
      /** Fila de totales: lo que se calcula en cada columna (se elige tocándolo) */
      function foot() {
        var res = T.totals(b.rows, { head: b.head, fns: b.fn || [], lang: lang }), tr = U.el('tr.bk-tot');
        for (var c = 0; c < cols(); c++) {
          (function (c) {
            var t = res[c] || { kind: 'empty', fn: '' };
            var inner = t.kind === 'label' ? [U.el('strong', { text: W.t('Total') })]
              : t.kind === 'value' ? [U.el('small', { text: FN[t.fn] || '' }), U.el('strong', { text: t.e ? errText(t.e) : t.n == null ? '—' : T.formatNumber(t.n, t.f, lang) })]
              : [U.el('small.bk-tot-add', { text: ro ? '' : W.t('Calcular') })];
            var btn = ro ? U.el('span.bk-totc', inner) : U.el('button.bk-totc' + (t.kind === 'value' ? '.on' : ''), { attrs: { type: 'button', title: W.t('Qué se calcula en la columna {col}', { col: T.LETTERS.charAt(c) }) }, on: { click: function (e) { totalMenu(c, e.currentTarget); } } }, inner);
            tr.appendChild(U.el('td', [btn]));
          })(c);
        }
        return U.el('tfoot', [tr]);
      }
      function totalMenu(c, anchor) {
        var cur = (b.fn || [])[c] || '';
        var items = T.TOTALS.map(function (k) { return { value: k, label: FN[k], on: cur === k }; });
        items.unshift({ value: 'auto', label: W.t('Automático (suma si hay números)'), on: !cur });
        W.Menu.open(anchor, items, { title: W.t('Columna {col}', { col: T.LETTERS.charAt(c) }) }).then(function (v) {
          if (!v) return;
          structural();
          var fn = (b.fn || []).slice(0, cols());
          while (fn.length < cols()) fn.push('');
          fn[c] = v === 'auto' ? '' : v;
          b.fn = fn.some(Boolean) ? fn : [];
          recalc(); save();
        });
      }
      /** Barra de la tabla: añadir, la fila y la columna de la celda en la que estás y las opciones de la tabla */
      function drawBar() {
        if (ro) return;
        var at = last && last.r < b.rows.length && last.c < cols() ? last : null;
        var btn = function (cls, label, icon, fn, title) {
          return U.el('button.btn.xs.ghost' + (cls ? '.' + cls : ''), { attrs: { type: 'button', title: title || label }, on: { mousedown: function (e) { e.preventDefault(); }, click: function (e) { e.preventDefault(); fn(e.currentTarget); } } }, [icon ? U.icon(icon, 'sm') : null, label]);
        };
        var next = U.el('div.bk-table-acts', [
          btn('', W.t('Fila'), 'plus', function () { op('row-below', b.rows.length - 1, at ? at.c : 0); }, W.t('Añadir una fila al final')),
          btn('', W.t('Columna'), 'plus', function () { op('col-right', at ? at.r : 0, cols() - 1); }, W.t('Añadir una columna al final')),
          at ? btn('bk-tb-pick', W.t('Fila {n}', { n: at.r + 1 }), 'down', function (a) { rowMenu(at.r, a); }, W.t('Insertar, mover o borrar esta fila')) : null,
          at ? btn('bk-tb-pick', W.t('Columna {col}', { col: T.LETTERS.charAt(at.c) }), 'down', function (a) { colMenu(at.c, a); }, W.t('Insertar, mover, ordenar o borrar esta columna')) : null,
          btn(b.tot ? 'on' : '', W.t('Totales'), 'hash', function () { structural(); b.tot = !b.tot; draw(at); save(); }, b.tot ? W.t('Quitar la fila de totales') : W.t('Sumar cada columna al final de la tabla')),
          btn('', '', 'dots', function (a) { tableMenu(a); }, W.t('Opciones de la tabla'))
        ]);
        if (bar && bar.parentNode) bar.parentNode.replaceChild(next, bar); else wrap.appendChild(next);
        bar = next;
      }

      /* -- Filas y columnas -- */
      function rowMenu(r, anchor) {
        var R = b.rows.length;
        W.Menu.open(anchor, [
          { value: 'row-above', label: W.t('Insertar fila encima'), icon: 'up' },
          { value: 'row-below', label: W.t('Insertar fila debajo'), icon: 'down' },
          { value: 'row-dup', label: W.t('Duplicar fila'), icon: 'copy' },
          { value: 'row-up', label: W.t('Subir fila'), icon: 'up', gap: true, disabled: r === 0 },
          { value: 'row-down', label: W.t('Bajar fila'), icon: 'down', disabled: r >= R - 1 },
          { value: 'row-clear', label: W.t('Vaciar fila'), icon: 'reset', gap: true },
          { value: 'row-del', label: W.t('Eliminar fila'), icon: 'trash', destructive: true, disabled: R < 2 }
        ].filter(function (x) { return !x.disabled; }), { title: W.t('Fila {n}', { n: r + 1 }) }).then(function (v) { if (v) op(v, r, last ? last.c : 0); });
      }
      function colMenu(c, anchor) {
        var Cn = cols();
        W.Menu.open(anchor, [
          { value: 'col-left', label: W.t('Insertar columna a la izquierda'), icon: 'left' },
          { value: 'col-right', label: W.t('Insertar columna a la derecha'), icon: 'right' },
          { value: 'col-mleft', label: W.t('Mover a la izquierda'), icon: 'left', gap: true, disabled: c === 0 },
          { value: 'col-mright', label: W.t('Mover a la derecha'), icon: 'right', disabled: c >= Cn - 1 },
          { value: 'sort-asc', label: W.t('Ordenar de menor a mayor'), icon: 'sort', gap: true },
          { value: 'sort-desc', label: W.t('Ordenar de mayor a menor'), icon: 'sort' },
          { value: 'col-clear', label: W.t('Vaciar columna'), icon: 'reset', gap: true },
          { value: 'col-del', label: W.t('Eliminar columna'), icon: 'trash', destructive: true, disabled: Cn < 2 }
        ].filter(function (x) { return !x.disabled; }), { title: W.t('Columna {col}', { col: T.LETTERS.charAt(c) }) }).then(function (v) { if (v) op(v, last ? last.r : 0, c); });
      }
      function tableMenu(anchor) {
        W.Menu.open(anchor, [
          { value: 'head', label: b.head ? W.t('Quitar el encabezado') : W.t('Primera fila como encabezado'), icon: 'type' },
          { value: 'tot', label: b.tot ? W.t('Quitar la fila de totales') : W.t('Fila de totales'), icon: 'hash' },
          { value: 'copy', label: W.t('Copiar la tabla'), icon: 'copy', desc: W.t('Para pegarla en una hoja de cálculo'), gap: true },
          { value: 'help', label: W.t('Cómo hacer cuentas'), icon: 'info' }
        ], { title: W.t('Tabla') }).then(function (v) {
          if (v === 'head' || v === 'tot') { structural(); b[v] = !b[v]; draw(last); save(); }
          else if (v === 'copy') copyTable();
          else if (v === 'help') help();
        });
      }
      function help() {
        W.Sheet.open({ title: W.t('Cuentas en las tablas'), body: [U.el('div.bk-calc-help', [
          U.el('p', { text: W.t('Escribe números como quieras: 1.250,50 €, -30 o 15 %. Con «Totales», cada columna con números se suma sola al final; toca el total para elegir otra cuenta (promedio, mínimo, máximo…).') }),
          U.el('p', { text: W.t('Para calcular en una celda, empieza por «=». Las columnas son letras y las filas, números: B2 es la segunda fila de la columna B.') }),
          U.el('ul', [
            U.el('li', [U.el('code', { text: '=B2-C2' }), ' ', W.t('resta (ingresos menos gastos)')]),
            U.el('li', [U.el('code', { text: '=B2*C2' }), ' ', W.t('multiplica (precio por unidades)')]),
            U.el('li', [U.el('code', { text: W.t('=SUMA(B2:B9)') }), ' ', W.t('suma de la B2 a la B9')]),
            U.el('li', [U.el('code', { text: '=B2*21%' }), ' ', W.t('el 21 % de B2')]),
            U.el('li', [U.el('code', { text: W.t('=PROMEDIO(B2:B9)') }), ' ', W.t('también MIN, MAX, CONTAR, REDONDEAR y ABS')])
          ]),
          U.el('p', { text: W.t('Mientras escribes una fórmula, toca otra celda para añadirla. Al mover, insertar u ordenar filas y columnas, las fórmulas siguen apuntando a las mismas celdas.') })
        ])] });
      }
      function copyTable() {
        var txt = b.rows.map(function (row, r) { return row.map(function (raw, c) { var v = (grid[r] || [])[c] || {}; return v.formula ? shown(v) : T.text(raw); }).join('\t'); }).join('\n');
        W.UI.copyText(txt, W.t('Tabla copiada'));
      }
      var full = function (what) { W.Toast.show({ text: what === 'r' ? W.t('Una tabla tiene como mucho {n} filas', { n: MAXR }) : W.t('Una tabla tiene como mucho {n} columnas', { n: MAXC }), icon: 'alert' }); };
      /**
       * Una fila nueva hereda las fórmulas de la de al lado (como al arrastrar una fórmula hacia abajo en una hoja de
       * cálculo): en una tabla de cuentas, el saldo de la fila nueva ya se calcula solo
       */
      function inherit(at) {
        var from = b.head ? 1 : 0, nb = at - 1 >= from ? at - 1 : at + 1 < b.rows.length ? at + 1 : -1;
        if (nb < from || !b.rows[nb] || !b.rows[at]) return;
        b.rows[nb].forEach(function (cell, ci) {
          if (!T.isFormula(cell) || T.text(b.rows[at][ci])) return;
          b.rows[at][ci] = T.escape('=' + T.rewrite(T.text(cell).slice(1), function (x) { return x + (at - nb); }));
        });
      }
      /** Cambia filas o columnas; las fórmulas siguen apuntando a las mismas celdas */
      function op(kind, r, c) {
        if (ro) return;
        square();
        var R = b.rows.length, Cn = cols(), mr = null, mc = null, keep = false, focus = { r: r, c: c };
        var fns = (b.fn || []).slice(0, Cn);
        while (fns.length < Cn) fns.push('');
        if ((kind === 'row-above' || kind === 'row-below' || kind === 'row-dup') && R >= MAXR) { full('r'); return; }
        if ((kind === 'col-left' || kind === 'col-right') && Cn >= MAXC) { full('c'); return; }
        structural();
        var swap = function (i, j) { return function (x) { return x === i ? j : x === j ? i : x; }; };
        if (kind === 'row-above' || kind === 'row-below') {
          var at = kind === 'row-above' ? r : r + 1;
          b.rows.splice(at, 0, blankRow());
          mr = function (x) { return x >= at ? x + 1 : x; }; focus = { r: at, c: c };
        } else if (kind === 'row-dup') {
          b.rows.splice(r + 1, 0, b.rows[r].slice());
          mr = function (x) { return x > r ? x + 1 : x; }; focus = { r: r + 1, c: c };
        } else if (kind === 'row-up' || kind === 'row-down') {
          var to = kind === 'row-up' ? r - 1 : r + 1;
          var tmp = b.rows[r]; b.rows[r] = b.rows[to]; b.rows[to] = tmp;
          mr = swap(r, to); keep = true; focus = { r: to, c: c };
        } else if (kind === 'row-clear') {
          b.rows[r] = blankRow();
        } else if (kind === 'row-del') {
          b.rows.splice(r, 1);
          mr = function (x) { return x === r ? -1 : x > r ? x - 1 : x; }; focus = { r: Math.min(r, b.rows.length - 1), c: c };
        } else if (kind === 'col-left' || kind === 'col-right') {
          var ca = kind === 'col-left' ? c : c + 1;
          b.rows.forEach(function (row) { row.splice(ca, 0, ''); });
          fns.splice(ca, 0, '');
          mc = function (x) { return x >= ca ? x + 1 : x; }; focus = { r: r, c: ca };
        } else if (kind === 'col-mleft' || kind === 'col-mright') {
          var cb = kind === 'col-mleft' ? c - 1 : c + 1;
          b.rows.forEach(function (row) { var t2 = row[c]; row[c] = row[cb]; row[cb] = t2; });
          var tf = fns[c]; fns[c] = fns[cb]; fns[cb] = tf;
          mc = swap(c, cb); keep = true; focus = { r: r, c: cb };
        } else if (kind === 'col-clear') {
          b.rows.forEach(function (row, i) { if (!(i === 0 && b.head)) row[c] = ''; });
        } else if (kind === 'col-del') {
          b.rows.forEach(function (row) { row.splice(c, 1); });
          fns.splice(c, 1);
          mc = function (x) { return x === c ? -1 : x > c ? x - 1 : x; }; focus = { r: r, c: Math.min(c, cols() - 1) };
        } else if (kind === 'sort-asc' || kind === 'sort-desc') {
          var from = b.head ? 1 : 0, dir = kind === 'sort-asc' ? 1 : -1;
          var idx = [];
          for (var i = from; i < R; i++) idx.push(i);
          var val = function (i) { return (grid[i] || [])[c] || {}; };
          idx.sort(function (x, y) {
            var a = val(x), z = val(y), an = typeof a.n === 'number', zn = typeof z.n === 'number';
            var ae = !an && !T.text(a.s || ''), ze = !zn && !T.text(z.s || '');
            if (ae !== ze) return ae ? 1 : -1; // las vacías, al final
            if (an && zn) return (a.n - z.n) * dir || x - y;
            if (an !== zn) return (an ? -1 : 1) * dir;
            return String(a.s || '').localeCompare(String(z.s || ''), lang, { numeric: true, sensitivity: 'base' }) * dir || x - y;
          });
          var where = {};
          idx.forEach(function (old, k) { where[old] = from + k; });
          var sorted = b.rows.slice(0, from).concat(idx.map(function (old) { return b.rows[old]; }));
          b.rows = sorted;
          mr = function (x) { return where[x] != null ? where[x] : x; }; keep = true;
        }
        if (mr || mc) b.rows = T.rewriteAll(b.rows, mr, mc, keep);
        if (kind === 'row-above' || kind === 'row-below') inherit(focus.r);
        if (kind === 'row-dup') b.rows[r + 1] = b.rows[r].map(function (cell) { return T.isFormula(cell) ? T.escape('=' + T.rewrite(T.text(cell).slice(1), function (x) { return x + 1; })) : cell; });
        b.fn = fns.slice(0, cols()).some(Boolean) ? fns.slice(0, cols()) : [];
        last = focus;
        draw(focus);
        save();
      }

      /* -- Moverse entre celdas -- */
      function go(r, c, where) {
        var cell = cellAt(r, c);
        if (!cell) return;
        cell.focus();
        setCaret(cell, where === 'start' ? 0 : where == null ? 'end' : where);
      }
      function addRowAndGo(c) {
        if (b.rows.length >= MAXR) { full('r'); return; }
        structural();
        b.rows.push(blankRow());
        inherit(b.rows.length - 1);
        draw({ r: b.rows.length - 1, c: c, at: 'start' });
        save();
      }
      /** Salir de la tabla por abajo: al texto de debajo (o a uno nuevo) */
      function leave() {
        var list = ed.blocks(), i = indexOf(b), nx = list[i + 1];
        if (nx && textEl(nx)) { focusBlock(nx, 'start'); return; }
        structural();
        var nb = newBlock('p', '', b.i ? { i: b.i } : null);
        insertAt(i + 1, nb); focusBlock(nb, 'start'); save();
      }

      if (!ro) {
        wrap.addEventListener('focusin', function (ev) {
          var cell = cellOf(ev.target); if (!cell) return;
          var p = pos(cell), raw = (b.rows[p.r] || [])[p.c] || '';
          var moved = !last || last.r !== p.r || last.c !== p.c;
          last = p; editStart = raw;
          wrap.classList.add('editing');
          // En una fórmula se ve (y se escribe) la fórmula; fuera de la celda, su resultado
          if (T.isFormula(raw) && cell.textContent !== T.text(raw)) { cell.textContent = T.text(raw); setCaret(cell, 'end'); }
          wrap.classList.toggle('formula', /^\s*=/.test(cell.textContent || ''));
          if (moved) drawBar();
        });
        wrap.addEventListener('focusout', function (ev) {
          if (!cellOf(ev.target)) return;
          setTimeout(function () { W.UI.afterPress(function () {
            if (!wrap.isConnected) return;
            // Al salir de la celda, todo con lo que se ha escrito (también una fórmula a medias: su error se ve ahora). Si se
            // sale pulsando un total, después del clic: los totales se vuelven a crear
            recalc();
            if (!wrap.contains(document.activeElement)) wrap.classList.remove('editing', 'formula');
          }); }, 0);
        });
        wrap.addEventListener('input', function (ev) {
          var cell = cellOf(ev.target); if (!cell) return;
          var p = pos(cell), txt = (cell.textContent || '').replace(/\u00a0/g, ' ');
          if (!b.rows[p.r]) return;
          var now = /^\s*=/.test(txt) ? T.escape(txt.trim()) : P().sanitize(cell.innerHTML);
          b.rows[p.r][p.c] = now;
          wrap.classList.toggle('formula', /^\s*=/.test(txt));
          // Una fórmula a medias («=B4-») no se da por error mientras se escribe: lo demás sigue con lo de antes
          var half = T.isFormula(now) && (T.compute(b.rows, lang)[p.r][p.c] || {}).e === 'syntax';
          if (half && editStart != null) { b.rows[p.r][p.c] = editStart; recalc(); b.rows[p.r][p.c] = now; } else recalc();
          save();
        });
        // Escribiendo una fórmula, tocar otra celda la añade (si toca: después de «=», de un signo o de «(»)
        wrap.addEventListener('mousedown', function (ev) {
          var a = document.activeElement, target = cellOf(ev.target);
          if (!target || !a || a === target || !cellOf(a) || !wrap.classList.contains('formula')) return;
          var before = (a.textContent || '').slice(0, C.caretOffset(a)).replace(/\s+$/, '');
          if (!/[=+\-−*×/÷^(;:,]$/.test(before)) return;
          ev.preventDefault();
          document.execCommand('insertText', false, target.getAttribute('data-ref'));
        });
        wrap.addEventListener('contextmenu', function (ev) {
          var cell = cellOf(ev.target); if (!cell || !W.Layout.desktop) return;
          ev.preventDefault();
          var p = pos(cell); last = p; drawBar();
          var items = [
            { value: 'row-above', label: W.t('Insertar fila encima'), icon: 'up' },
            { value: 'row-below', label: W.t('Insertar fila debajo'), icon: 'down' },
            { value: 'col-left', label: W.t('Insertar columna a la izquierda'), icon: 'left', gap: true },
            { value: 'col-right', label: W.t('Insertar columna a la derecha'), icon: 'right' },
            { value: 'sort-asc', label: W.t('Ordenar de menor a mayor'), icon: 'sort', gap: true },
            { value: 'sort-desc', label: W.t('Ordenar de mayor a menor'), icon: 'sort' },
            b.rows.length > 1 ? { value: 'row-del', label: W.t('Eliminar fila'), icon: 'trash', destructive: true, gap: true } : null,
            cols() > 1 ? { value: 'col-del', label: W.t('Eliminar columna'), icon: 'trash', destructive: true } : null
          ].filter(Boolean);
          W.Menu.open(cell, items, { title: W.t('Celda {ref}', { ref: T.refName(p.r, p.c) }) }).then(function (v) { if (v) op(v, p.r, p.c); });
        });
        wrap.addEventListener('keydown', function (ev) {
          var cell = cellOf(ev.target); if (!cell) return;
          var p = pos(cell), R = b.rows.length, Cn = cols(), mod = ev.ctrlKey || ev.metaKey;
          ev.stopPropagation();
          if (mod && !ev.altKey && (ev.key === 'z' || ev.key === 'Z')) { ev.preventDefault(); if (ev.shiftKey) ed.redo(); else ed.undo(); return; }
          if (mod && !ev.altKey && (ev.key === 'y' || ev.key === 'Y')) { ev.preventDefault(); ed.redo(); return; }
          if (ev.key === 'Tab') {
            ev.preventDefault();
            var k = p.r * Cn + p.c + (ev.shiftKey ? -1 : 1);
            if (k < 0) return;
            if (k >= R * Cn) { addRowAndGo(0); return; }
            go(Math.floor(k / Cn), k % Cn);
          } else if (ev.key === 'Enter' && !mod) {
            ev.preventDefault();
            if (W.UI.shiftEnter(ev)) { W.UI.lineBreak(); return; }
            if (p.r < R - 1) { go(p.r + 1, p.c); return; }
            // En la última fila: si tiene algo, otra fila; si está vacía, se sale de la tabla
            if (b.rows[p.r].some(function (x) { return T.text(x); })) addRowAndGo(p.c); else leave();
          } else if (ev.key === 'ArrowUp' && !ev.shiftKey && C.onFirstLine(cell) && p.r > 0) { ev.preventDefault(); go(p.r - 1, p.c); }
          else if (ev.key === 'ArrowDown' && !ev.shiftKey && C.onLastLine(cell) && p.r < R - 1) { ev.preventDefault(); go(p.r + 1, p.c); }
          else if (ev.key === 'ArrowLeft' && !ev.shiftKey && C.atStart(cell) && p.r * Cn + p.c > 0) { ev.preventDefault(); var kl = p.r * Cn + p.c - 1; go(Math.floor(kl / Cn), kl % Cn); }
          else if (ev.key === 'ArrowRight' && !ev.shiftKey && C.atEnd(cell) && p.r * Cn + p.c < R * Cn - 1) { ev.preventDefault(); var kr = p.r * Cn + p.c + 1; go(Math.floor(kr / Cn), kr % Cn, 'start'); }
          else if (ev.key === 'Escape') { ev.preventDefault(); cell.blur(); }
        });
        // Varias celdas copiadas (de esta tabla o de una hoja de cálculo): se reparten desde esta celda
        wrap.addEventListener('paste', function (ev) {
          var cell = cellOf(ev.target), cd = ev.clipboardData; if (!cell || !cd) return;
          var txt = (cd.getData('text/plain') || '').replace(/\r/g, '');
          ev.preventDefault();
          var lines = txt.replace(/\n+$/, '').split('\n');
          if (lines.length < 2 && txt.indexOf('\t') < 0) { document.execCommand('insertText', false, txt.replace(/\n/g, ' ')); return; }
          var p = pos(cell), cut = false, had = b.rows.length;
          structural();
          lines.forEach(function (line, i) {
            var rr = p.r + i;
            if (rr >= MAXR) { cut = true; return; }
            while (b.rows.length <= rr) b.rows.push(blankRow());
            line.split('\t').forEach(function (v, j) {
              var cc = p.c + j;
              if (cc >= MAXC) { cut = true; return; }
              if (cc >= cols()) b.rows.forEach(function (row) { while (row.length <= cc) row.push(''); });
              v = v.trim();
              b.rows[rr][cc] = /^=/.test(v) ? T.escape(v) : P().escape(v);
            });
          });
          // Las filas nuevas, con las fórmulas de la de arriba (el saldo de cada una, por ejemplo)
          for (var nr = had; nr < b.rows.length; nr++) inherit(nr);
          draw(p); save();
          if (cut) W.Toast.show({ text: W.t('Lo que no cabía en la tabla se ha quedado fuera ({r} filas y {c} columnas como mucho)', { r: MAXR, c: MAXC }), icon: 'alert', duration: 6000 });
        });
      }
      wrap.appendChild(scroller);
      draw(null);
      return wrap;
    }

    return { pageLink: pageLink, linkKey: linkKey, dbBlock: dbBlock, taskBlock: taskBlock, agendaBlock: agendaBlock, fillToc: fillToc, scope: scope, fref: fref, openAttachment: openAttachment, imageBlock: imageBlock, fileBlock: fileBlock, paintStatus: paintStatus, removeAttachment: removeAttachment, pickImage: pickImage, pickInto: pickInto, emptyText: emptyText, attachFiles: attachFiles, bookmarkBlock: bookmarkBlock, tableBlock: tableBlock };
  };
})(window.Whider);
