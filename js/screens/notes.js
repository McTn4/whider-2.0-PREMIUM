/**
 * WHIDER · Cuaderno (antes «Apuntes»): tu espacio de páginas, al estilo de Notion
 *
 *  - Páginas dentro de páginas, con icono, portada, favoritas, recientes y papelera.
 *  - Editor por bloques (W.Blocks) y bases de datos con varias vistas (W.DbView).
 *  - Plantillas: reunión, proyecto, diario, apuntes de clase, plan semanal, lista de lectura,
 *    hoja de ruta, wiki del equipo y clientes.
 *  - Páginas de equipo: se comparten con un espacio de trabajo y se editan entre todos.
 *  - «Enlazado desde», exportar a Markdown, imprimir o guardar en PDF, importar archivos .md.
 *  - Ordenador: árbol de páginas a la izquierda y la página a la derecha (se arrastran para
 *    ordenarlas). Móvil: portada con lo reciente y la página a pantalla completa, con una barra
 *    de herramientas sobre el teclado.
 *  - Sincronización a la vista: en cada página y en la portada se ve si todo está en la nube, si hay algo por subir o
 *    si ha fallado algo; al tocarlo, «Sincronizar ahora», «Volver a traer todo» y con qué cuenta y versión estás.
 *  - Ctrl Z / Ctrl Y deshacen y rehacen en la página abierta aunque el cursor no esté en el texto.
 */
window.Whider = window.Whider || {};
window.Whider.Screens = window.Whider.Screens || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; }, P = function () { return W.Pages; };
  var TREE_DRAG = 'text/x-whider-page';
  var cur = null;          // { id, editor, pane }
  var wantFocus = false, editorLoading = null;
  /*
   * El editor y las bases de datos se cargan la primera vez que se abre el Cuaderno (arranque más rápido).
   * En la web publicada van juntos en un solo archivo (WHIDER_CHUNKS, lo pone tools/web-build.js).
   */
  var EDITOR = ['js/ui/caret.js', 'js/ui/tablecalc.js', 'js/ui/blocks-kinds.js', 'js/ui/blocks-menus.js', 'js/ui/blocks-clip.js', 'js/ui/blocks.js', 'js/ui/dbview.js'];
  function ensureEditor() {
    if (W.Blocks && W.DbView) return Promise.resolve();
    if (editorLoading) return editorLoading;
    var files = (window.WHIDER_CHUNKS && window.WHIDER_CHUNKS.cuaderno) || EDITOR;
    // Se descargan a la vez y se ejecutan en orden (async = false)
    var load = function (src) { return new Promise(function (resolve, reject) { var s = document.createElement('script'); s.src = src; s.async = false; s.onload = resolve; s.onerror = function () { editorLoading = null; reject(new Error(src)); }; document.head.appendChild(s); }); };
    var css = new Promise(function (resolve) {
      if (document.querySelector('link[href="css/cuaderno.css"]')) { resolve(); return; }
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/cuaderno.css';
      l.onload = resolve; l.onerror = resolve; document.head.appendChild(l);
    });
    editorLoading = Promise.all([css].concat(files.map(load)));
    return editorLoading;
  }
  var screenRoot = null, treeEl = null, paneEl = null, unsub = null, titleTimer = null, kbBar = null;
  // Guarda ya el título que se está escribiendo (si lo hay pendiente)
  var flushTitle = null;

  function ui() {
    var u = S().ui;
    if (!u.treeOpen) { u.treeOpen = {}; try { var last = localStorage.getItem('whider.lastPage'); if (last && u.page === undefined && W.Layout.desktop) u.page = last; } catch (e) { /* sin almacenamiento */ } }
    return u;
  }
  function openId() { var id = ui().page; return id && P().get(id) && !P().get(id).trash ? id : null; }
  function desk() { return W.Layout.desktop; }
  function teams() {
    var sp = S().social.spaces || {};
    return Object.keys(sp).filter(function (k) { return !sp[k].left; }).map(function (k) { return { id: k, name: sp[k].name, icon: sp[k].icon || 'users' }; });
  }

  /* ---------- Abrir y crear ---------- */
  function open(id, opts) {
    opts = opts || {};
    if (id && !P().get(id)) return;
    if (cur && cur.editor) cur.editor.save();
    ui().page = id || null;
    try { if (id) localStorage.setItem('whider.lastPage', id); else localStorage.removeItem('whider.lastPage'); } catch (e) { /* sin almacenamiento */ }
    if (id) { var m = P().get(id); if (m) P().path(id).slice(0, -1).forEach(function (p) { ui().treeOpen[p.id] = true; }); }
    if (S().activeScreen !== 'notes') { W.Router.go('notes'); }
    else if (desk()) { drawPane(opts); drawTree(); }
    // Móvil: de la portada a la página (o al revés) se vuelve a montar la pantalla
    else if (screenRoot) { W.Screens.notes.render(screenRoot, true); W.Router.animate(id ? 'push' : 'pop'); }
    if (opts.focusTitle) { wantFocus = true; U.focusLater(function () { if (wantFocus && document.querySelector('#screen-notes .pg-title')) { wantFocus = false; focusTitle(); } }, desk() ? 40 : 380); }
  }
  function focusTitle() { var t = document.querySelector('#screen-notes .pg-title'); if (t && W.Blocks) { t.focus(); W.Blocks.setCaret(t, 'end'); } }
  function create(o) {
    o = o || {};
    var m = o.template ? P().fromTemplate(o.template, o) : o.kind === 'db' ? P().newDb(o.title || '', o.parent || null, { team: o.team }) : P().create(o);
    if (o.parent) {
      // La subpágina aparece también como bloque dentro de su página madre
      var parent = P().get(o.parent);
      if (parent && parent.kind === 'page') {
        var blocks = P().content(o.parent).blocks.slice();
        blocks.push(P().block(m.kind === 'db' ? 'page' : 'page', '', { ref: m.id }));
        P().setBlocks(o.parent, blocks);
      }
      ui().treeOpen[o.parent] = true;
    }
    open(m.id, { focusTitle: true });
    return m;
  }
  function newMenu(anchor, o) {
    o = o || {};
    var items = [{ value: 'blank', label: W.t('Página en blanco'), icon: 'page' }, { value: 'db', label: W.t('Base de datos'), icon: 'database', desc: W.t('Tabla, tablero, calendario…') }]
      .concat(P().TEMPLATES.filter(function (t) { return t.id !== 'blank'; }).map(function (t, i) { return { value: 'tpl:' + t.id, label: t.name, icon: t.icon, desc: t.desc, gap: i === 0 }; }))
      .concat([{ value: 'import', label: W.t('Importar un archivo .md o .txt'), icon: 'upload', gap: true }]);
    var pick = function (v) {
      if (!v) return;
      if (v === 'blank') create({ parent: o.parent, team: o.team });
      else if (v === 'db') create({ kind: 'db', parent: o.parent, team: o.team });
      else if (v === 'import') importFile(o);
      else create({ template: v.slice(4), parent: o.parent, team: o.team });
    };
    if (anchor && desk()) W.Menu.open(anchor, items, { title: W.t('Nueva página') }).then(pick);
    else W.Sheet.choose({ title: W.t('Nueva página'), options: items.map(function (x) { return { value: x.value, label: x.label, icon: x.icon, desc: x.desc }; }) }).then(pick);
  }
  function importFile(o) {
    var input = U.el('input', { attrs: { type: 'file', accept: '.md,.markdown,.txt,text/markdown,text/plain' }, style: { position: 'fixed', left: '-9999px' } });
    input.addEventListener('change', function () {
      var f = input.files && input.files[0]; if (!f) return;
      // Una página es un documento de la nube, de 1 MB como mucho: si no cabe, no se importa a medias
      var big = function () { W.Toast.show({ text: W.t('«{name}» no cabe en una página (1 MB como mucho). Divídelo en varios archivos.', { name: f.name }), type: 'danger', icon: 'alert', duration: 7000 }); };
      if (f.size > W.Sync.SIZE_MAX) { big(); return; }
      U.readText(f).then(function (text) {
        var doc = P().fromFile(text, f.name);
        if (W.Sync.bytes(doc.blocks) > W.Sync.SIZE_MAX) { big(); return; }
        var pg = P().create({ title: doc.title, parent: o.parent || null, team: o.team || null, blocks: doc.blocks });
        W.Toast.show(doc.blocks.cut ? { text: W.t('«{title}» importada, pero una tabla tenía más de {n} columnas y solo están las primeras', { title: doc.title, n: P().MAX.cols }), icon: 'alert', duration: 7000 } :
          { text: W.t('«{title}» importada', { title: doc.title }), icon: 'check', type: 'success' });
        open(pg.id);
      }, function () { W.Toast.show({ text: W.Files.explain({ code: 'read' }, f.name), type: 'danger', icon: 'alert' }); });
      setTimeout(function () { if (input.parentNode) input.parentNode.removeChild(input); }, 1000);
    });
    document.body.appendChild(input); input.click();
  }

  /* ---------- Menús de cada página ---------- */
  function pageMenu(id, anchor) {
    var m = P().get(id); if (!m) return;
    var o = m.opts || {};
    var items = [
      { value: 'fav', label: m.fav ? W.t('Quitar de favoritas') : W.t('Añadir a favoritas'), icon: 'star' },
      { value: 'sub', label: W.t('Nueva subpágina'), icon: 'plus' },
      { value: 'dup', label: W.t('Duplicar'), icon: 'copy' },
      { value: 'move', label: W.t('Mover a…'), icon: 'right' },
      teams().length ? { value: 'team', label: m.team ? W.t('Pasar a mis páginas') : W.t('Compartir con un equipo…'), icon: 'users' } : null,
      // En el móvil la página ya ocupa todo el ancho: la opción solo cambia algo en pantallas anchas
      W.Layout.desktop ? { value: 'full', label: o.full ? W.t('Ancho normal') : W.t('Ancho completo'), icon: 'expand', gap: true } : null,
      { value: 'font', label: W.t('Letra: {font}', { font: ({ sans: W.t('normal'), serif: W.t('con serifa'), mono: W.t('monoespaciada') }[o.font || 'sans']) }), icon: 'type', gap: !W.Layout.desktop },
      { value: 'small', label: o.small ? W.t('Texto normal') : W.t('Texto pequeño'), icon: 'type' },
      { value: 'lock', label: o.lock ? W.t('Desbloquear la página') : W.t('Bloquear (solo lectura)'), icon: 'lock' },
      cur && cur.id === id && cur.editor ? { value: 'find', label: W.t('Buscar en la página'), icon: 'search', desc: W.Layout.desktop ? W.Layout.keys('F') : null, gap: true } : null,
      m.kind === 'db' ? null : { value: 'copy', label: W.t('Copiar el contenido'), icon: 'copy', desc: W.t('Para pegarlo en otra página o en otra app'), gap: !(cur && cur.id === id && cur.editor) },
      { value: 'md', label: W.t('Exportar a Markdown'), icon: 'download', gap: true },
      // En la app de Android no se puede imprimir desde la vista web
      W.Layout.desktop && !window.WhiderAndroid ? { value: 'print', label: W.t('Imprimir o guardar en PDF'), icon: 'print' } : null,
      { value: 'trash', label: W.t('Mover a la papelera'), icon: 'trash', destructive: true, gap: true }
    ].filter(Boolean);
    W.Menu.open(anchor, items, { title: P().title(m) }).then(function (v) {
      if (!v) return;
      if (v === 'fav') { P().update(id, { fav: !m.fav }); W.Toast.show({ text: m.fav ? W.t('En favoritas') : W.t('Quitada de favoritas'), icon: 'star' }); }
      else if (v === 'sub') create({ parent: id });
      else if (v === 'dup') { var c = P().duplicate(id); W.Toast.show({ text: W.t('Página duplicada'), icon: 'copy' }); open(c.id); }
      else if (v === 'move') moveSheet(id);
      else if (v === 'team') teamSheet(id);
      else if (v === 'full') { P().update(id, { opts: Object.assign({}, o, { full: !o.full }) }); drawPane(); }
      else if (v === 'font') W.Menu.open(anchor, [['sans', W.t('Normal')], ['serif', W.t('Con serifa')], ['mono', W.t('Monoespaciada')]].map(function (x) { return { value: x[0], label: x[1], on: (o.font || 'sans') === x[0] }; })).then(function (f) { if (f) { P().update(id, { opts: Object.assign({}, o, { font: f }) }); drawPane(); } });
      else if (v === 'small') { P().update(id, { opts: Object.assign({}, o, { small: !o.small }) }); drawPane(); }
      else if (v === 'lock') { P().update(id, { opts: Object.assign({}, o, { lock: !o.lock }) }); drawPane(); W.Toast.show({ text: o.lock ? W.t('Página desbloqueada') : W.t('Página bloqueada: nadie la cambia sin querer'), icon: 'lock' }); }
      else if (v === 'find') { if (cur && cur.editor) cur.editor.find(); }
      else if (v === 'copy') { if (cur && cur.id === id && cur.editor) cur.editor.save(); W.BlockClip.copyPage(id); }
      else if (v === 'md') { U.saveFile(slug(P().title(m)), P().toMarkdown(id), 'md'); }
      else if (v === 'print') printPage(id);
      else if (v === 'trash') trash(id);
    });
  }
  function slug(t) { return (W.Parse.fold(t || 'pagina').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pagina').slice(0, 60); }
  function trash(id) {
    var m = P().get(id); if (!m) return;
    var parent = P().above(m);
    P().remove(id);
    W.Toast.show({ text: W.t('«{name}» está en la papelera', { name: P().title(m) }), icon: 'trash', action: { label: W.t('Deshacer'), fn: function () { P().restore(id); open(id); } } });
    if (ui().page === id || P().path(ui().page || '').some(function (x) { return x.id === id; })) open(parent);
  }
  function printPage(id) {
    document.body.classList.add('printing-page');
    var done = function () { document.body.classList.remove('printing-page'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function () { window.print(); setTimeout(done, 1500); }, 60);
    void id;
  }
  function moveSheet(id) {
    var m = P().get(id); if (!m) return;
    var blocked = {}; blocked[id] = 1; P().descendants(id).forEach(function (d) { blocked[d.id] = 1; });
    var opts = [{ value: '__root', label: m.team ? W.t('Raíz del equipo') : W.t('Mis páginas (sin página madre)'), icon: 'home' }];
    var walk = function (parent, depth, team) {
      P().children(parent, team).forEach(function (c) {
        if (blocked[c.id] || c.kind === 'db') return;
        opts.push({ value: c.id, label: new Array(depth + 1).join('   ') + P().title(c), icon: c.icon || 'page' });
        walk(c.id, depth + 1, team);
      });
    };
    walk(null, 0, m.team || null);
    W.Sheet.choose({ title: W.t('Mover «{name}» a', { name: P().title(m) }), options: opts, value: P().above(m) || '__root' }).then(function (v) {
      if (!v) return;
      P().move(id, v === '__root' ? null : v);
      if (v !== '__root') ui().treeOpen[v] = true;
      W.Toast.show({ text: W.t('Página movida'), icon: 'check' });
      drawTree(); drawPane();
    });
  }
  function teamSheet(id) {
    var m = P().get(id); if (!m) return;
    if (m.team) {
      W.Sheet.confirm({ title: W.t('¿Pasar a tus páginas?'), text: W.t('Dejará de estar en el equipo para los demás.'), ok: W.t('Pasar a mis páginas') }).then(function (ok) {
        if (!ok) return;
        if (W.PageSync) W.PageSync.leaveTeam(id);
        P().move(id, null);
        [P().get(id)].concat(P().descendants(id)).forEach(function (x) { P().update(x.id, { team: null }); });
        drawTree(); drawPane();
      });
      return;
    }
    W.Sheet.choose({ title: W.t('Compartir «{name}» con', { name: P().title(m) }), options: teams().map(function (t) { return { value: t.id, label: t.name, icon: t.icon }; }) }).then(function (sid) {
      if (!sid) return;
      [P().get(id)].concat(P().descendants(id)).forEach(function (x) { P().update(x.id, { team: sid }); });
      P().update(id, { parent: null });
      W.Toast.show({ text: W.t('Compartida con el equipo. Podéis editarla a la vez.'), icon: 'users', type: 'success' });
      drawTree(); drawPane();
    });
  }
  function iconSheet(id) {
    var m = P().get(id);
    var grid = U.el('div.pg-icons', P().ICONS.map(function (ic) {
      return U.el('button.pg-icon-opt' + (m.icon === ic ? '.on' : ''), { attrs: { type: 'button', 'aria-label': ic }, on: { click: function () { P().update(id, { icon: ic }); s.close(); drawPane(); drawTree(); } } }, [U.icon(ic)]);
    }));
    var s = W.Sheet.open({ title: W.t('Icono'), body: [grid], foot: [U.el('button.btn.ghost', { text: W.t('Quitar el icono'), on: { click: function () { P().update(id, { icon: null }); s.close(); drawPane(); drawTree(); } } })] });
  }
  function coverSheet(id) {
    var m = P().get(id);
    var grid = U.el('div.pg-covers', P().COVERS.map(function (c) {
      return U.el('button.pg-cover-opt.cv-' + c.id + (m.cover === c.id ? '.on' : ''), { attrs: { type: 'button' }, on: { click: function () { P().update(id, { cover: c.id }); s.close(); drawPane(); } } }, [U.el('span', { text: c.name })]);
    }));
    var s = W.Sheet.open({ title: W.t('Portada'), body: [grid], foot: [U.el('button.btn.ghost', { text: W.t('Quitar la portada'), on: { click: function () { P().update(id, { cover: null }); s.close(); drawPane(); } } })] });
  }

  /* ---------- Árbol de páginas ---------- */
  function treeItem(m, depth) {
    var u = ui(), kids = m.kind === 'db' ? [] : P().children(m.id).filter(function (c) { return !P().isRow(c); });
    var opened = !!u.treeOpen[m.id], active = ui().page === m.id;
    var item = U.el('div.pt-item' + (active ? '.active' : ''), { attrs: { 'data-id': m.id, draggable: desk() ? 'true' : 'false', role: 'treeitem', 'aria-expanded': kids.length ? String(opened) : null }, style: { '--d': depth } });
    var tw = U.el('button.pt-tw' + (kids.length ? '' : '.leaf') + (opened ? '.open' : ''), { attrs: { type: 'button', tabindex: '-1', 'aria-label': opened ? W.t('Plegar') : W.t('Desplegar') }, on: { click: function (e) { e.stopPropagation(); u.treeOpen[m.id] = !opened; drawTree(); } } }, [U.icon('right')]);
    var main = U.el('button.pt-main', { attrs: { type: 'button' }, on: { click: function () { open(m.id); } } }, [U.el('span.pt-ic', [U.icon(m.icon || (m.kind === 'db' ? 'database' : 'page'))]), U.el('span.pt-t', { text: P().title(m) })]);
    var acts = U.el('span.pt-acts', [
      U.el('button.pt-act', { attrs: { type: 'button', 'aria-label': W.t('Más opciones'), title: W.t('Más opciones') }, on: { click: function (e) { e.stopPropagation(); pageMenu(m.id, e.currentTarget); } } }, [U.icon('dots')]),
      m.kind === 'db' ? null : U.el('button.pt-act', { attrs: { type: 'button', 'aria-label': W.t('Nueva subpágina'), title: W.t('Nueva subpágina') }, on: { click: function (e) { e.stopPropagation(); newMenu(e.currentTarget, { parent: m.id, team: m.team }); } } }, [U.icon('plus')])
    ]);
    item.appendChild(tw); item.appendChild(main); item.appendChild(acts);
    item.addEventListener('contextmenu', function (e) { e.preventDefault(); pageMenu(m.id, e.target); });
    if (desk()) {
      item.addEventListener('dragstart', function (e) { e.dataTransfer.setData(TREE_DRAG, m.id); e.dataTransfer.effectAllowed = 'move'; item.classList.add('dragging'); });
      item.addEventListener('dragend', function () { item.classList.remove('dragging'); });
      item.addEventListener('dragover', function (e) {
        if (Array.prototype.indexOf.call(e.dataTransfer.types, TREE_DRAG) < 0) return;
        e.preventDefault();
        var r = item.getBoundingClientRect(), y = e.clientY - r.top;
        item.classList.toggle('drop-before', y < r.height * 0.28);
        item.classList.toggle('drop-in', y >= r.height * 0.28 && m.kind !== 'db');
      });
      item.addEventListener('dragleave', function () { item.classList.remove('drop-before', 'drop-in'); });
      item.addEventListener('drop', function (e) {
        var id = e.dataTransfer.getData(TREE_DRAG), before = item.classList.contains('drop-before');
        item.classList.remove('drop-before', 'drop-in');
        if (!id || id === m.id) return;
        e.preventDefault();
        if (before) P().move(id, P().above(m), m.id);
        else if (m.kind !== 'db') { P().move(id, m.id); ui().treeOpen[m.id] = true; }
        drawTree();
      });
    }
    var out = [item];
    if (opened) kids.forEach(function (k) { out = out.concat(treeItem(k, depth + 1)); });
    if (opened && !kids.length && m.kind !== 'db') out.push(U.el('div.pt-none', { style: { '--d': depth + 1 }, text: W.t('Sin páginas dentro') }));
    return out;
  }
  function section(title, items, action) {
    // Árbol solo si hay páginas (un árbol sin elementos no es válido para los lectores de pantalla)
    var tree = items.some(function (n) { return n && n.getAttribute && n.getAttribute('role') === 'treeitem'; });
    return U.el('div.pt-sec', [U.el('div.pt-h', [U.el('span', { text: title }), action || null]), U.el('div.pt-list', { attrs: { role: tree ? 'tree' : null, 'aria-label': tree ? title : null } }, items)]);
  }
  /** El buscador y «Nueva página»: se crean una vez. Si se crearan al repintar, se cortaría lo que se está escribiendo */
  function treeTop() {
    var search = U.el('input.input.pt-search', { attrs: { type: 'search', placeholder: W.t('Buscar en el Cuaderno'), 'aria-label': W.t('Buscar en el Cuaderno') } });
    search.value = S().ui.drafts.pages || '';
    var find = U.debounce(drawTree, 160);
    search.addEventListener('input', function () { S().ui.drafts.pages = search.value; find(); });
    return U.el('div.pt-top', [search, U.el('button.btn.sm.primary.pt-new', { attrs: { title: W.t('Nueva página (Alt N)'), 'aria-label': W.t('Nueva página') }, on: { click: function (e) { newMenu(e.currentTarget, {}); } } }, [U.icon('plus', 'sm')])]);
  }
  /** Se repinta al salir del título (se sale al pulsar en otro sitio): nunca a medio clic, o la página pulsada no se abriría */
  function drawTree() { W.UI.afterPress(paintTree); }
  function paintTree() {
    if (!treeEl) return;
    var st = S(), top = treeEl.querySelector('.pt-top');
    if (!top) treeEl.appendChild(top = treeTop());
    while (treeEl.lastChild !== top) treeEl.removeChild(treeEl.lastChild);
    var q = (st.ui.drafts.pages || '').trim();
    if (q) {
      var res = P().search(q, 40);
      treeEl.appendChild(section(W.t('Resultados ({n})', { n: res.length }), res.length ? res.map(function (r) {
        return U.el('button.pt-res', { attrs: { type: 'button' }, on: { click: function () { open(r.page.id); } } }, [U.el('span.pt-ic', [U.icon(r.page.icon || (r.page.kind === 'db' ? 'database' : 'page'))]),
          U.el('span.pt-res-main', [U.el('b', { text: P().title(r.page) }), r.hit ? U.el('small', { text: r.hit }) : P().above(r.page) ? U.el('small', { text: W.t('En {name}', { name: P().title(P().above(r.page)) }) }) : null])]);
      }) : [U.el('div.pt-none', { text: W.t('No hay nada con «{q}»', { q: q }) })]));
      return;
    }
    var favs = P().favorites().filter(function (m) { return !P().isRow(m) || true; });
    if (favs.length) treeEl.appendChild(section(W.t('Favoritas'), favs.map(function (m) {
      return U.el('button.pt-res.fav' + (ui().page === m.id ? '.active' : ''), { attrs: { type: 'button' }, on: { click: function () { open(m.id); } } }, [U.el('span.pt-ic', [U.icon(m.icon || 'page')]), U.el('span.pt-t', { text: P().title(m) })]);
    })));
    var roots = P().children(null, null).filter(function (m) { return !m.team; });
    var mine = [];
    roots.forEach(function (m) { mine = mine.concat(treeItem(m, 0)); });
    treeEl.appendChild(section(W.t('Mis páginas'), mine.length ? mine : [U.el('div.pt-none', { text: W.t('Crea tu primera página') })],
      U.el('button.pt-h-add', { attrs: { type: 'button', 'aria-label': W.t('Nueva página'), title: W.t('Nueva página') }, on: { click: function (e) { newMenu(e.currentTarget, {}); } } }, [U.icon('plus')])));
    teams().forEach(function (t) {
      var items = [];
      P().children(null, t.id).forEach(function (m) { items = items.concat(treeItem(m, 0)); });
      treeEl.appendChild(section(t.name, items.length ? items : [U.el('div.pt-none', { text: W.t('Aún no hay páginas del equipo') })],
        U.el('button.pt-h-add', { attrs: { type: 'button', 'aria-label': W.t('Nueva página del equipo'), title: W.t('Nueva página del equipo') }, on: { click: function (e) { newMenu(e.currentTarget, { team: t.id }); } } }, [U.icon('plus')])));
    });
    var trashN = P().trash().length;
    treeEl.appendChild(U.el('div.pt-foot', [
      syncChip(true),
      U.el('button.pt-res', { attrs: { type: 'button' }, on: { click: function (e) { templatesSheet(e.currentTarget); } } }, [U.el('span.pt-ic', [U.icon('layers')]), U.el('span.pt-t', { text: W.t('Plantillas') })]),
      U.el('button.pt-res', { attrs: { type: 'button' }, on: { click: function () { trashSheet(); } } }, [U.el('span.pt-ic', [U.icon('trash')]), U.el('span.pt-t', { text: W.t('Papelera') }), trashN ? U.el('small.pt-count', { text: String(trashN) }) : null])
    ]));
    void st;
  }
  function templatesSheet() {
    var cards = P().TEMPLATES.map(function (t) {
      return U.el('button.pg-tpl', { attrs: { type: 'button' }, on: { click: function () { s.close(); create({ template: t.id }); } } }, [U.el('span.pg-tpl-ic', [U.icon(t.icon)]), U.el('strong', { text: t.name }), U.el('small', { text: t.desc })]);
    });
    var s = W.Sheet.open({ title: W.t('Plantillas'), className: 'pg-tpl-sheet', body: [U.el('div.pg-tpls', cards)] });
  }
  function trashSheet() {
    var host = U.el('div');
    var draw = function () {
      U.clear(host);
      var list = P().trash();
      if (!list.length) { host.appendChild(W.UI.empty('trash', W.t('La papelera está vacía'), W.t('Lo que borres del Cuaderno se queda aquí hasta que lo vacíes.'), null, true)); return; }
      host.appendChild(W.UI.section({ header: U.plural(list.length, 'página', 'páginas'), items: list.map(function (m) {
        return U.el('div.cell.pg-trashed', [W.UI.cellIcon(m.icon || 'page'), U.el('span.cell-main', [U.el('span.cell-title', { text: P().title(m) }), U.el('span.cell-sub', { text: W.t('Borrada {when}', { when: U.fmtRel(m.trash - Date.now()) }) })]),
          U.el('span.cell-row', [U.el('button.btn.xs.soft', { text: W.t('Recuperar'), on: { click: function () { P().restore(m.id); draw(); drawTree(); } } }),
            U.el('button.btn.xs.ghost', { text: W.t('Borrar'), on: { click: function () { W.Sheet.confirm({ title: W.t('¿Borrar «{name}» para siempre?', { name: P().title(m) }), ok: W.t('Borrar'), danger: true }).then(function (ok) { if (ok) { P().destroy(m.id); draw(); drawTree(); } }); } } })])]);
      }) }));
    };
    draw();
    W.Sheet.open({ title: W.t('Papelera'), body: [host], foot: [U.el('button.btn.ghost', { text: W.t('Vaciar la papelera'), on: { click: function () {
      W.Sheet.confirm({ title: W.t('¿Vaciar la papelera?'), text: W.t('Se borra todo para siempre.'), ok: W.t('Vaciar'), danger: true }).then(function (ok) { if (ok) { P().emptyTrash(); draw(); drawTree(); } });
    } } })] });
  }

  /* ---------- Página ---------- */
  function wordCount(id) {
    var n = 0;
    P().content(id).blocks.forEach(function (b) { var t = P().plain(b.x || '').trim(); if (t) n += t.split(/\s+/).length; });
    return n;
  }
  function closeEditor() { if (flushTitle) flushTitle(); flushTitle = null; if (cur && cur.editor) { cur.editor.destroy(); } cur = null; hideKb(); }
  /**
   * Al salir de la app, pasarla a segundo plano o cerrarla: lo que se está escribiendo (título y texto) se guarda ya,
   * sin esperar al medio segundo de siempre, y se copia al almacén del teléfono. Si no, al cerrar la app justo
   * después de escribir se perdía lo último.
   */
  function flushAll() {
    if (flushTitle) flushTitle();
    // Solo lo pendiente de guardar (lo escrito en el último medio segundo): si no, no se toca la página
    if (cur && cur.editor) cur.editor.flush();
    if (W.DbView) W.DbView.flush();
    // El índice (el título y la marca de que hay algo por subir) también, ya: si no, el cambio se quedaba solo aquí
    if (P().flush) P().flush();
    if (W.State && W.State.storage && W.State.storage.flush) W.State.storage.flush();
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) flushAll(); });
  window.addEventListener('pagehide', flushAll);
  window.addEventListener('beforeunload', flushAll);
  function drawPane(opts) {
    if (!paneEl) return;
    opts = opts || {};
    var id = openId();
    closeEditor();
    U.clear(paneEl);
    paneEl.className = 'pg-pane';
    if (!id) { paneEl.appendChild(desk() ? homeDesk() : U.el('div')); return; }
    var m = P().get(id), o = m.opts || {}, ro = !!o.lock;
    paneEl.classList.toggle('full', !!o.full);
    paneEl.setAttribute('data-font', o.font || 'sans');
    paneEl.classList.toggle('small', !!o.small);
    // Migas de pan y acciones
    var crumbs = U.el('nav.pg-crumbs', { attrs: { 'aria-label': W.t('Ruta de la página') } });
    var path = P().path(id);
    if (m.team) { var tm = teams().filter(function (t) { return t.id === m.team; })[0]; crumbs.appendChild(U.el('span.pg-crumb.team', [U.icon('users', 'xs'), U.el('span', { text: tm ? tm.name : W.t('Equipo') })])); }
    path.forEach(function (p, i) {
      if (i) crumbs.appendChild(U.el('span.pg-sep', { text: '/' }));
      crumbs.appendChild(U.el('button.pg-crumb' + (p.id === id ? '.on' : ''), { attrs: { type: 'button', 'data-of': p.id }, on: { click: function () { open(p.id); } } }, [U.icon(p.icon || (p.kind === 'db' ? 'database' : 'page'), 'xs'), U.el('span', { text: P().title(p) })]));
    });
    var edited = Math.max(m.at, m.cv);
    var actions = U.el('div.pg-acts', [
      U.el('span.pg-edited', { text: (m.byName && m.team ? m.byName + ' · ' : '') + W.t('Editada {when}', { when: U.fmtRel(edited - Date.now()) }) }),
      m.team ? U.el('span.pg-live', { attrs: { title: W.t('Página de equipo: se actualiza sola') } }, [U.el('i'), W.t('En equipo')]) : null,
      syncChip(false),
      U.el('button.nav-icon' + (m.fav ? '.on' : ''), { attrs: { 'aria-label': m.fav ? W.t('Quitar de favoritas') : W.t('Añadir a favoritas'), title: W.t('Favorita') }, on: { click: function () { P().update(id, { fav: !m.fav }); drawPane(); drawTree(); } } }, [U.icon(m.fav ? 'star-fill' : 'star')]),
      U.el('button.nav-icon', { attrs: { 'aria-label': W.t('Más opciones'), title: W.t('Más opciones') }, on: { click: function (e) { pageMenu(id, e.currentTarget); } } }, [U.icon('dots')])
    ]);
    var top = U.el('div.pg-top', [desk() ? crumbs : U.el('button.nav-btn.back', { on: { click: function () { closePage(); } } }, [U.icon('back'), U.el('span', { text: P().above(m) ? P().title(P().above(m)) : W.t('Cuaderno') })]), actions]);
    paneEl.appendChild(top);
    var sheet = U.el('article.pg-sheet');
    if (m.cover) sheet.appendChild(U.el('div.pg-cover.cv-' + m.cover, [ro ? null : U.el('button.btn.xs.soft.pg-cover-btn', { text: W.t('Cambiar portada'), on: { click: function () { coverSheet(id); } } })]));
    var head = U.el('header.pg-head' + (m.cover ? '.has-cover' : ''));
    var tool = function (icon, label, fn, hint) { return U.el('button.pg-tool', { attrs: { type: 'button', title: hint || label }, on: { click: fn } }, [U.icon(icon, 'sm'), U.el('span', { text: label })]); };
    var title = U.el('h1.pg-title', { attrs: { contenteditable: ro ? 'false' : 'true', translate: ro ? null : 'no', 'data-ph': m.kind === 'db' ? W.t('Base de datos sin título') : W.t('Sin título'), spellcheck: S().settings.notebook.spell !== false ? 'true' : 'false', role: 'textbox', 'aria-label': W.t('Título de la página') } });
    title.textContent = m.title || '';
    // Solo se guarda si se ha escrito aquí: si no, entrar y salir del título desharía el que le ha puesto otro dispositivo
    var typed = false;
    var syncTitle = function () {
      clearTimeout(titleTimer); titleTimer = null;
      if (!P().get(id)) return;
      var t = typed ? W.UI.titleText(title, P().MAX.title) : '';
      if (typed && t !== P().get(id).title) P().update(id, { title: t }, { reason: 'title' });
      typed = false;
      drawTree();
      freshTitle(id);
    };
    flushTitle = function () { if (titleTimer) syncTitle(); };
    title.addEventListener('input', function () {
      typed = true;
      clearTimeout(titleTimer);
      title.classList.toggle('is-empty', !title.textContent.trim());
      titleTimer = setTimeout(syncTitle, 300);
    });
    title.addEventListener('blur', syncTitle);
    title.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); syncTitle(); if (cur && cur.editor) cur.editor.focusFirst(); }
      else if (e.key === 'ArrowDown' && cur && cur.editor) { e.preventDefault(); cur.editor.focus('start'); }
    });
    title.addEventListener('paste', function (e) { e.preventDefault(); var t = (e.clipboardData && e.clipboardData.getData('text/plain') || '').replace(/\s+/g, ' '); document.execCommand('insertText', false, t); });
    title.classList.toggle('is-empty', !m.title);
    // El icono va junto al título (no encima de la portada) y debajo, cerrada por una regla, una línea
    // con los datos de la página y sus herramientas: icono, portada y adjuntar
    head.appendChild(U.el('div.pg-titlerow', [
      m.icon ? U.el('button.pg-bigicon', { attrs: { type: 'button', 'aria-label': W.t('Cambiar el icono'), title: W.t('Cambiar el icono'), disabled: ro }, on: { click: function () { iconSheet(id); } } }, [U.icon(m.icon)]) : null,
      title
    ]));
    var words = wordCount(id), nFiles = m.kind === 'db' ? 0 : P().content(id).blocks.filter(function (b) { return b.f; }).length;
    var info = [desk() ? W.t('Creada {when}', { when: U.fmtShort(U.ymd(new Date(m.cat))) }) : W.t('Editada {when}', { when: U.fmtRel(edited - Date.now()) })];
    if (words) info.push(U.plural(words, 'palabra', 'palabras'));
    if (nFiles) info.push(U.plural(nFiles, 'adjunto', 'adjuntos'));
    head.appendChild(U.el('div.pg-meta', [
      U.el('span.pg-meta-t', { text: info.join(' · ') }),
      ro ? U.el('span.pg-meta-lock', [U.icon('lock', 'xs'), W.t('Solo lectura')]) : U.el('div.pg-addons', [
        m.icon ? null : tool('smile', W.t('Icono'), function () { iconSheet(id); }, W.t('Añadir un icono')),
        m.cover ? null : tool('image', W.t('Portada'), function () { coverSheet(id); }, W.t('Añadir una portada')),
        m.kind === 'db' ? null : tool('paperclip', W.t('Adjuntar'), function () { if (cur && cur.editor) cur.editor.attach(); }, W.t('Adjuntar fotos o archivos a esta página'))
      ])
    ]));
    sheet.appendChild(head);
    // Propiedades si es una fila de una base de datos
    if (P().isRow(m) && W.DbView) {
      var rp = W.DbView.rowProps(id, { readOnly: ro });
      if (rp) sheet.appendChild(rp);
    }
    if (m.kind === 'db') {
      sheet.appendChild(W.DbView.render(id, { inline: false, readOnly: ro, onOpenPage: function (pid, op) { open(pid, op); } }));
    } else {
      var ed = W.Blocks.editor({ pageId: id, readOnly: ro, onOpenPage: function (pid, op) { open(pid, op); }, onFocusBlock: function (b) { if (!desk()) showKb(b); }, onBlur: hideKb });
      cur = { id: id, editor: ed };
      // Al abrirla, lo último de la nube (si llega algo, el editor se refresca solo)
      if (W.PageSync && W.PageSync.refresh) W.PageSync.refresh(id);
      sheet.appendChild(ed.el);
      // Página vacía: plantillas a mano. En cuanto se empieza a escribir (título o texto), desaparecen: así no se pulsa
      // una plantilla con lo propio ya escrito
      var empty = !m.title && P().content(id).blocks.every(function (b) { return !P().plain(b.x || '').trim() && (b.t === 'p'); });
      if (empty && !ro) {
        var start = U.el('div.pg-start', [U.el('small', { text: W.t('Empieza con una plantilla') }), U.el('div.chips', P().TEMPLATES.filter(function (t) { return t.id !== 'blank'; }).slice(0, 6).map(function (t) {
          return U.el('button.chip', { on: { click: function () { applyTemplate(id, t.id); } } }, [U.icon(t.icon, 'xs'), t.name]);
        }))]);
        sheet.appendChild(start);
        sheet.addEventListener('input', function () { if (start.parentNode) start.parentNode.removeChild(start); });
      }
    }
    if (!cur) cur = { id: id, editor: null };
    cur.head = headKey(id);
    // Enlazado desde
    var back = P().backlinks(id);
    if (back.length) sheet.appendChild(U.el('div.pg-backlinks', [U.el('div.sec-h', { text: W.t('Enlazado desde') }), U.el('div.pg-bl-list', back.map(function (b) {
      return U.el('button.pg-bl', { attrs: { type: 'button', 'data-of': b.id }, on: { click: function () { open(b.id); } } }, [U.icon(b.icon || 'page', 'sm'), U.el('span', { text: P().title(b) })]);
    }))]));
    paneEl.appendChild(sheet);
    if (opts.focusTitle || wantFocus) { wantFocus = false; setTimeout(focusTitle, 30); }
  }
  /**
   * Aplica una plantilla a una página. Nunca se pierde lo que ya tiene: en una página vacía, la plantilla ocupa su
   * lugar; si ya tiene algo (título, texto o subpáginas), la plantilla se añade debajo y, si es una base de datos, se
   * crea dentro de la página como subpágina.
   */
  function applyTemplate(id, tplId) {
    var tp = P().TEMPLATES.filter(function (t) { return t.id === tplId; })[0], m = P().get(id); if (!tp || !m) return;
    // Lo que se acaba de escribir, guardado antes de mirar si la página está vacía
    if (flushTitle) flushTitle();
    if (cur && cur.id === id && cur.editor) cur.editor.flush();
    m = P().get(id);
    var res = tp.build(m) || {};
    var blocks = P().content(id).blocks;
    var has = !!m.title || blocks.some(function (b) { return b.t !== 'p' || !!P().plain(b.x || '').trim(); }) || P().children(id).length > 0;
    if (res.kind === 'db') {
      if (!has) {
        var dbm = P().fromTemplate(tplId, { parent: m.parent, team: m.team });
        // La página vacía deja su sitio a la base de datos (también en la nube, para que no vuelva)
        if (W.PageSync) W.PageSync.removed(m);
        P().forget(id, Date.now());
        open(dbm.id);
      } else create({ template: tplId, parent: id, team: m.team });
      return;
    }
    P().update(id, { title: m.title || res.title || '', icon: m.icon || res.icon || null, cover: m.cover || res.cover || null });
    P().setBlocks(id, has ? blocks.concat(res.blocks || []) : res.blocks || []);
    drawPane(); drawTree();
  }
  /** De la ficha, lo que se ve alrededor del texto, y dónde está la página */
  function headKey(id) { var m = P().get(id); return JSON.stringify([m.icon, m.cover, m.fav, m.opts, P().path(id).map(function (p) { return p.id; })]); }
  /** Los nombres de otras páginas que se ven en la abierta (su ruta, sus subpáginas y las que la enlazan), al día */
  function freshNames() {
    if (!cur || !paneEl) return;
    paneEl.querySelectorAll('[data-of] > span').forEach(function (s) { var m = P().get(s.parentNode.getAttribute('data-of')); if (m) s.textContent = P().title(m); });
    if (cur.editor) cur.editor.refreshLinks();
  }
  /** El título de la página abierta, al día (mientras se está en él, no) */
  function freshTitle(id) {
    if (!cur || cur.id !== id || !paneEl) return;
    var el = paneEl.querySelector('.pg-title'), t = P().get(id).title || '';
    if (!el || el === document.activeElement || el.textContent.trim() === t) return;
    el.textContent = t;
    el.classList.toggle('is-empty', !t);
  }
  /** Otro dispositivo ha cambiado fichas: la página abierta, al día. Si se está escribiendo en ella, solo el título */
  function freshPane() {
    var id = openId();
    if (!id || !cur || cur.id !== id || !paneEl) return;
    // Si se está escribiendo en ella, o con un menú o una ventana suyos abiertos, no se vuelve a pintar: se perdería
    if (cur.head === headKey(id) || paneEl.contains(document.activeElement) || W.Sheet.isOpen()) { freshTitle(id); return; }
    var y = paneEl.scrollTop;
    drawPane();
    paneEl.scrollTop = y;
  }
  /** Lo que llega de otro dispositivo: el título y la cabecera de la página abierta o, si no hay ninguna, la portada */
  function arrived() {
    if (S().activeScreen !== 'notes') return;
    var id = openId();
    if (cur && cur.id === ui().page && !id) {
      // Allí se ha mandado a la papelera (o se ha borrado) la página que aquí está abierta
      var gone = P().get(cur.id);
      open(null);
      if (gone) W.Toast.show({ text: W.t('«{name}» está en la papelera', { name: P().title(gone) }), icon: 'trash' });
    } else if (id) freshPane();
    else W.Router.refresh();
  }
  function closePage() {
    open(P().above(P().get(openId())));
  }

  /* ---------- Portada (sin página abierta) ---------- */
  function card(m) {
    var c = U.el('button.pg-card', { attrs: { type: 'button' }, on: { click: function () { open(m.id); } } }, [
      U.el('span.pg-card-cover.cv-' + (m.cover || 'paper'), [U.icon(m.icon || (m.kind === 'db' ? 'database' : 'page'))]),
      U.el('strong', { text: P().title(m) }),
      U.el('small', { text: m.snip || (m.kind === 'db' ? U.plural(P().rows(m.id).length, 'fila', 'filas') : W.t('Editada {when}', { when: U.fmtRel(Math.max(m.at, m.cv) - Date.now()) })) })
    ]);
    c.addEventListener('contextmenu', function (e) { e.preventDefault(); pageMenu(m.id, c); });
    return c;
  }
  function homeDesk() {
    var recent = P().recent(8), favs = P().favorites();
    var host = U.el('div.pg-home');
    // Cabecera como la del resto de pantallas: título, resumen y la acción principal
    host.appendChild(U.el('div.lt.pg-home-lt', [
      U.el('div.lt-text', [U.el('h1', { text: W.t('Cuaderno') }), U.el('span.lt-sub', { text: W.t('{n} · Escribe «/» en una página para insertar bloques, archivos o bases de datos', { n: U.plural(P().count(), 'página', 'páginas') }) })]),
      U.el('button.btn.sm.primary', { on: { click: function (e) { newMenu(e.currentTarget, {}); } } }, [U.icon('plus', 'sm'), W.t('Nueva página')])
    ]));
    var note = W.UI.arriving();
    if (note) host.appendChild(note);
    if (favs.length) host.appendChild(U.el('div.pg-home-sec', [U.el('div.sec-t', [U.el('span', { text: W.t('Favoritas') })]), U.el('div.pg-cards', favs.slice(0, 8).map(card))]));
    if (recent.length || !note) host.appendChild(U.el('div.pg-home-sec', [U.el('div.sec-t', [U.el('span', { text: W.t('Recientes') })]), recent.length ? U.el('div.pg-cards', recent.map(card)) : U.el('p.hint', { text: W.t('Aún no hay páginas. Crea la primera o empieza con una plantilla.') })]));
    host.appendChild(U.el('div.pg-home-sec', [U.el('div.sec-t', [U.el('span', { text: W.t('Plantillas') })]), U.el('div.pg-tpls', P().TEMPLATES.map(function (t) {
      return U.el('button.pg-tpl', { attrs: { type: 'button' }, on: { click: function () { create({ template: t.id }); } } }, [U.el('span.pg-tpl-ic', [U.icon(t.icon)]), U.el('strong', { text: t.name }), U.el('small', { text: t.desc })]);
    }))]));
    return host;
  }
  function homeMobile(root) {
    var wait = !P().count() && W.Sync.missing('pages');
    var head = W.UI.header({ title: W.t('Cuaderno'), sub: wait ? '' : U.plural(P().count(), 'página', 'páginas'), actions: [{ icon: 'search', label: W.t('Buscar en el Cuaderno'), onTap: function () { searchSheet(); } }, { icon: 'plus', label: W.t('Nueva página'), onTap: function () { newMenu(null, {}); } }] });
    var content = [];
    var recent = P().recent(10), favs = P().favorites();
    if (!P().count() && !wait) content.push(U.el('div.group', [W.UI.empty('page', W.t('Tu cuaderno está vacío'), W.t('Crea páginas, listas, bases de datos y mucho más. Escribe «/» para insertar bloques.'), U.el('button.btn.sm.primary', { on: { click: function () { newMenu(null, {}); } } }, [U.icon('plus', 'sm'), W.t('Nueva página')]))]));
    if (favs.length) content.push(W.UI.section({ title: W.t('Favoritas'), items: U.el('div.pg-strip', favs.map(card)) }));
    if (recent.length) content.push(W.UI.section({ title: W.t('Recientes'), items: U.el('div.pg-strip', recent.map(card)) }));
    var mine = []; P().children(null, null).filter(function (m) { return !m.team; }).forEach(function (m) { mine = mine.concat(treeItem(m, 0)); });
    if (mine.length) content.push(W.UI.section({ title: W.t('Mis páginas'), items: U.el('div.group.pt-list.mobile', mine) }));
    teams().forEach(function (t) {
      var items = []; P().children(null, t.id).forEach(function (m) { items = items.concat(treeItem(m, 0)); });
      content.push(W.UI.section({ title: t.name, side: U.el('button.btn.xs.soft', { on: { click: function () { newMenu(null, { team: t.id }); } } }, [U.icon('plus', 'sm'), W.t('Nueva')]), items: items.length ? U.el('div.group.pt-list.mobile', items) : [W.UI.cell({ title: W.t('Aún no hay páginas del equipo'), sub: W.t('Crea una y editadla entre todos') })] }));
    });
    content.push(W.UI.section({ title: W.t('Plantillas'), items: U.el('div.pg-strip', P().TEMPLATES.map(function (t) {
      return U.el('button.pg-tpl', { attrs: { type: 'button' }, on: { click: function () { create({ template: t.id }); } } }, [U.el('span.pg-tpl-ic', [U.icon(t.icon)]), U.el('strong', { text: t.name }), U.el('small', { text: t.desc })]);
    })) }));
    var tn = P().trash().length;
    content.push(U.el('div.group', [W.UI.cell({ icon: 'trash', title: W.t('Papelera'), value: tn ? String(tn) : '', onTap: trashSheet })]));
    content.unshift(U.el('div.pg-sync-row', [syncChip(true)]));
    W.UI.mount(root, head, content);
  }
  function searchSheet() {
    var input = U.el('input.input', { attrs: { type: 'search', placeholder: W.t('Busca en títulos y en el texto'), 'aria-label': W.t('Buscar en el Cuaderno') } });
    var list = U.el('div');
    var draw = function () {
      U.clear(list);
      var q = input.value.trim(); if (!q) return;
      var res = P().search(q, 30);
      list.appendChild(res.length ? W.UI.group(res.map(function (r) { return W.UI.cell({ icon: r.page.icon || 'page', title: P().title(r.page), sub: r.hit || (P().above(r.page) ? W.t('En {name}', { name: P().title(P().above(r.page)) }) : ''), onTap: function () { s.close(); open(r.page.id); } }); })) : U.el('p.hint', { text: W.t('Nada con «{q}»', { q: q }) }));
    };
    input.addEventListener('input', U.debounce(draw, 150));
    var s = W.Sheet.open({ title: W.t('Buscar'), full: true, body: [U.el('div.group', [U.el('label.cell', [input])]), list] });
    U.focusLater(input, 400);
  }

  /* ---------- Sincronización con tus otros dispositivos ---------- */
  function syncExplain(code) {
    if (code === 'permission-denied') return W.t('La nube no deja guardar con esta sesión. Cierra la sesión y vuelve a entrar.');
    if (code === 'unauthenticated') return W.t('La sesión ha caducado. Vuelve a entrar en tu cuenta.');
    if (code === 'resource-exhausted') return W.t('La nube está muy ocupada. Se volverá a intentar enseguida.');
    if (code === 'unavailable' || code === 'deadline-exceeded') return W.t('No se llega a la nube. Se volverá a intentar enseguida.');
    if (code === 'size') return W.t('Hay demasiadas páginas para la copia de la nube (cada fila de una base de datos cuenta como una). Siguen a salvo en este dispositivo: elimina las que no necesites.');
    return W.t('Se volverá a intentar enseguida (código: {code}).', { code: code });
  }
  /** Cómo va la sincronización del Cuaderno, en pocas palabras: { k, icon, text, sub } */
  function syncState() {
    var A = W.Auth, PS = W.PageSync;
    if (!A || !A.user || !PS) return { k: 'local', icon: 'phone', text: W.t('Solo en este dispositivo'), sub: W.t('Entra con tu cuenta para tenerlo en todos tus dispositivos.') };
    var s = PS.status();
    if (!s.on) return { k: 'wait', icon: 'cloud', text: W.t('Conectando…'), sub: A.isVerified && !A.isVerified() ? W.t('Verifica tu correo para sincronizar el Cuaderno.') : W.t('En un momento empieza a sincronizarse.') };
    if (s.offline) return { k: 'off', icon: 'cloud', text: W.t('Sin conexión'), sub: s.pending ? W.t('{n} por subir. Se subirá en cuanto vuelva la conexión.', { n: U.plural(s.pending, 'página', 'páginas') }) : W.t('Lo que escribas se subirá en cuanto vuelva la conexión.') };
    // Un corte de red no es un error de verdad: se vuelve a intentar solo
    if (s.err && /unavailable|deadline-exceeded|aborted|cancelled/.test(s.err)) return { k: 'off', icon: 'cloud', text: W.t('Reintentando…'), sub: syncExplain(s.err) };
    if (s.err) return { k: 'err', icon: 'alert', text: W.t('No se pudo sincronizar'), sub: syncExplain(s.err) };
    if (s.bad.length) return { k: 'err', icon: 'alert', text: W.t('Una página no se guarda en la nube'), sub: s.bad.map(function (id) { return P().title(id); }).join(', ') };
    // Las comprobaciones de fondo (sin nada por subir) no cambian el estado: así no parpadea cada minuto
    if (s.pending) return { k: 'busy', icon: 'cloud', text: W.t('Subiendo…'), sub: W.t('{n} con cambios por subir.', { n: U.plural(s.pending, 'página', 'páginas') }) };
    if (!s.ok) return { k: 'wait', icon: 'cloud', text: s.busy ? W.t('Sincronizando…') : W.t('Conectando…'), sub: '' };
    return { k: 'ok', icon: 'cloud', text: W.t('En la nube'), sub: W.t('Sincronizado {when}. Lo que cambies en tus otros dispositivos llega solo.', { when: U.fmtRel(Math.min(0, s.ok - Date.now())) }) };
  }
  /** Botón con el estado (en la página, en el árbol y en la portada del móvil); al tocarlo, los detalles */
  function syncChip(wide) {
    var st = syncState();
    return U.el('button.pg-sync.s-' + st.k + (wide ? '.wide' : ''), { attrs: { type: 'button', title: st.text + (st.sub ? ' · ' + st.sub : ''), 'aria-label': W.t('Sincronización: {state}', { state: st.text }) }, on: { click: syncSheet } }, [
      U.el('span.pg-sync-ic', [U.icon(st.icon, 'sm')]),
      wide || desk() ? U.el('span.pg-sync-t', { text: st.text }) : null
    ]);
  }
  var syncPaint = false;
  function repaintSync() {
    if (syncPaint) return;
    syncPaint = true;
    requestAnimationFrame(function () { W.UI.afterPress(swapSync); });
  }
  function swapSync() {
    syncPaint = false;
    var host = document.getElementById('screen-notes');
    if (!host) return;
    U.$$('.pg-sync', host).forEach(function (el) { if (el.parentNode) el.parentNode.replaceChild(syncChip(el.classList.contains('wide')), el); });
  }
  document.addEventListener('whider:pagesync', function () {
    repaintSync();
    // Ya ha llegado el Cuaderno a este dispositivo (aunque esté vacío): fuera el aviso de que faltaba
    var host = document.getElementById('screen-notes');
    if (S().activeScreen === 'notes' && host && host.querySelector('.arriving') && !W.Sync.missing('pages')) W.Router.refresh();
  });
  window.addEventListener('online', repaintSync);
  window.addEventListener('offline', repaintSync);
  if (W.Auth && W.Auth.onChange) W.Auth.onChange(function () { repaintSync(); });
  function syncSheet() {
    var PS = W.PageSync, host = U.el('div.pg-sync-sheet');
    var draw = function () {
      U.clear(host);
      var st = syncState(), s = PS && W.Auth && W.Auth.user ? PS.status() : null, u = W.Auth && W.Auth.user;
      var rows = [W.UI.cell({ icon: st.icon, title: st.text, sub: st.sub, cls: 'pg-sync-now s-' + st.k })];
      if (s && s.on) {
        rows.push(W.UI.cell({ icon: 'refresh', title: W.t('Cambios de tus otros dispositivos'), sub: s.live ? W.t('Llegan al momento') : W.t('Se comprueban cada pocos segundos') }));
        if (s.pending) rows.push(W.UI.cell({ icon: 'upload', title: W.t('Por subir'), value: U.plural(s.pending, 'página', 'páginas') }));
      }
      if (u) rows.push(W.UI.cell({ icon: 'user', title: W.t('Cuenta'), sub: u.email || u.displayName || '' }));
      rows.push(W.UI.cell({ icon: 'info', title: W.t('Versión de la app'), value: 'WHIDER ' + (W.PUBLIC_VERSION || W.VERSION || '') }));
      host.appendChild(W.UI.group(rows));
      host.appendChild(U.el('p.hint', { text: u ? W.t('Para ver y editar las mismas páginas en el móvil y en el ordenador, entra con la misma cuenta en los dos y ten la app al día en todos (Ajustes → Ayuda).') : W.t('Sin cuenta, el Cuaderno se guarda solo en este dispositivo.') }));
    };
    draw();
    var on = function () { draw(); };
    document.addEventListener('whider:pagesync', on);
    var tick = setInterval(draw, 15000);
    var busy = false;
    var act = function (fn, done) {
      return function () {
        if (busy) return;
        busy = true;
        // Lo que se está escribiendo, guardado antes
        flushAll();
        fn().then(function () { busy = false; draw(); var s = PS.status(); W.Toast.show(s.err ? { text: W.t('No se pudo sincronizar'), icon: 'alert', type: 'danger' } : { text: done, icon: 'check', type: 'success' }); }, function () { busy = false; draw(); });
      };
    };
    var on2 = !!(PS && W.Auth && W.Auth.user && PS.status().on);
    W.Sheet.open({
      title: W.t('Sincronización del Cuaderno'),
      body: [host],
      foot: on2 ? [
        U.el('button.btn.ghost', { text: W.t('Volver a traer todo'), attrs: { title: W.t('Vuelve a traer todas las páginas de la nube y las junta con las de aquí. No se borra nada.') }, on: { click: act(function () { return PS.repair(); }, W.t('Todo el Cuaderno, al día con la nube')) } }),
        U.el('button.btn.primary', { text: W.t('Sincronizar ahora'), on: { click: act(function () { return PS.now(); }, W.t('Cuaderno sincronizado')) } })
      ] : [],
      onClose: function () { document.removeEventListener('whider:pagesync', on); clearInterval(tick); }
    });
  }

  /*
   * Ctrl Z / Ctrl Y (y Ctrl Mayús Z) con una página abierta, aunque el cursor no esté en el texto: después de borrar un
   * bloque desde su menú, por ejemplo. En un campo que no es de la página (el título, un buscador…), lo de siempre.
   */
  document.addEventListener('keydown', function (ev) {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.defaultPrevented) return;
    // Ctrl F: buscar en la página abierta
    if ((ev.key === 'f' || ev.key === 'F') && !ev.shiftKey && S().activeScreen === 'notes' && cur && cur.editor && !(W.Sheet && W.Sheet.isOpen())) {
      var tf = ev.target;
      if (!(tf && tf.closest && tf.closest('input, textarea, select'))) { ev.preventDefault(); cur.editor.find(); return; }
    }
    var z = ev.key === 'z' || ev.key === 'Z', y = ev.key === 'y' || ev.key === 'Y';
    if ((!z && !y) || S().activeScreen !== 'notes' || !cur || !cur.editor || (W.Sheet && W.Sheet.isOpen())) return;
    var t = ev.target;
    if (t && t.closest && (t.closest('input, textarea, select') || (t.isContentEditable && !t.closest('.bk-editor')))) return;
    ev.preventDefault();
    if (y || ev.shiftKey) cur.editor.redo(); else cur.editor.undo();
  });

  /* ---------- Barra sobre el teclado (móvil) ---------- */
  function showKb(b) {
    if (!b || !cur || !cur.editor) { hideKb(); return; }
    if (!kbBar) {
      // Cada botón actúa con un toque completo (click), no al apoyar el dedo: así la fila se puede deslizar para ver el
      // resto sin pulsar nada por el camino. Pulsar no quita el foco del texto (mousedown cancelado): el teclado sigue.
      var btn = function (icon, label, fn, cls) { return U.el('button.kb-btn' + (cls || ''), { attrs: { type: 'button', 'aria-label': label, title: label }, on: { mousedown: function (e) { e.preventDefault(); }, click: function (e) { e.preventDefault(); fn(); } } }, [U.icon(icon)]); };
      var ed = function () { return cur && cur.editor; };
      var plus = btn('plus', W.t('Insertar bloque'), function () { if (ed()) ed().insertBlock('/'); }, '.kb-plus');
      plus.setAttribute('aria-haspopup', 'listbox'); plus.setAttribute('aria-expanded', 'false');
      var optsBtn = btn('grip', W.t('Opciones del bloque: copiar, cortar, pegar, mover…'), function () { if (ed()) ed().blockMenu(optsBtn); });
      var tools = U.el('div.kb-tools', [
        plus,
        optsBtn,
        btn('undo', W.t('Deshacer'), function () { if (ed() && !ed().undo()) W.Toast.show({ text: W.t('No hay nada que deshacer'), icon: 'undo', duration: 1600 }); }),
        btn('redo', W.t('Rehacer'), function () { if (ed() && !ed().redo()) W.Toast.show({ text: W.t('No hay nada que rehacer'), icon: 'redo', duration: 1600 }); }),
        btn('paperclip', W.t('Adjuntar una foto o un archivo'), function () { if (ed()) ed().attach(); }),
        btn('checklist', W.t('Casilla'), function () { if (ed()) ed().insertBlock('todo'); }),
        btn('h1', W.t('Título'), function () { if (ed()) ed().insertBlock('h2'); }),
        btn('bullets', W.t('Lista'), function () { if (ed()) ed().insertBlock('ul'); }),
        btn('right', W.t('Sangrar'), function () { if (ed()) ed().insertBlock('in'); }),
        btn('left', W.t('Quitar sangría'), function () { if (ed()) ed().insertBlock('out'); }),
        btn('at', W.t('Mencionar'), function () { if (ed()) ed().insertBlock('@'); })
      ]);
      // «Ocultar el teclado», siempre a mano a la derecha; las herramientas se deslizan a su izquierda
      kbBar = U.el('div.kb-bar', { attrs: { role: 'toolbar', 'aria-label': W.t('Herramientas del editor') } }, [
        tools,
        btn('down', W.t('Ocultar el teclado'), function () { if (document.activeElement) document.activeElement.blur(); hideKb(); }, '.kb-done')
      ]);
      // Un degradado en el borde por el que quedan más herramientas
      var edges = function () {
        var max = tools.scrollWidth - tools.clientWidth;
        tools.classList.toggle('more-l', tools.scrollLeft > 2);
        tools.classList.toggle('more-r', tools.scrollLeft < max - 2);
      };
      tools.addEventListener('scroll', edges, { passive: true });
      kbBar._edges = edges;
      document.body.appendChild(kbBar);
      var place = function () { kbBar.style.bottom = W.Layout.viewport().below + 'px'; };
      if (window.visualViewport) { window.visualViewport.addEventListener('resize', place); window.visualViewport.addEventListener('scroll', place); }
      // Al girar el móvil cambia el ancho: lo que cabe (y los degradados de los bordes) también
      window.addEventListener('resize', edges);
      kbBar._place = place;
    }
    kbBar.classList.add('show');
    document.body.classList.add('kb-editing');
    kbBar._place();
    kbBar._edges();
  }
  function hideKb() { if (kbBar) kbBar.classList.remove('show'); document.body.classList.remove('kb-editing'); }

  function leave() { return !!(cur && cur.editor && cur.editor.leave()); }

  /* ---------- Pantalla ---------- */
  W.Screens.notes = {
    title: W.t('Cuaderno'),
    /** Atrás: primero, lo que flote sobre la página (con Esc, se encarga ella); en el móvil, a su página madre o a la portada del Cuaderno */
    back: function (opts) { if (!(opts && opts.keyboard) && leave()) return true; if (!desk() && openId()) { closePage(); return true; } return false; },
    leave: leave,
    reset: function () { if (!desk() && openId()) { open(null); return true; } return false; },
    render: function (root, full) {
      screenRoot = root;
      if (!W.Blocks || !W.DbView) {
        if (!root.querySelector('.pg-loading')) { U.clear(root); root.appendChild(U.el('div.pg-loading', [U.el('span.es-art', [U.icon('notebook')]), U.el('p', { text: W.t('Abriendo tu Cuaderno…') })])); }
        ensureEditor().then(function () { W.UI.afterPress(function () { if (S().activeScreen === 'notes') W.Screens.notes.render(root, true); }); }).catch(function () {
          U.clear(root); root.appendChild(W.UI.empty('alert', W.t('No se pudo abrir el Cuaderno'), W.t('Comprueba tu conexión y vuelve a intentarlo.'),
            U.el('button.btn.soft', { text: W.t('Volver a intentarlo'), attrs: { type: 'button' }, on: { click: function () { location.reload(); } } })));
        });
        return;
      }
      if (!unsub) unsub = P().subscribe(function (r) {
        if (S().activeScreen !== 'notes') return;
        var id = openId();
        if (r.remote && id && (r.remote === id || r.remote === true) && cur && cur.editor) W.UI.afterPress(cur.editor.remote);
        if (r.create || r.meta || r.title || r.trash || r.restore || r.destroy || r.move || r.import || r.remote || r.index || r.team || r.reset || r.schema) drawTree();
        if ((r.trash || r.destroy || r.reset || r.team) && ui().page && !openId()) drawPane();
        if (id && (r.title || r.meta || r.trash || r.restore || r.destroy || r.index)) freshNames();
        // Las filas de una base de datos las pone al día ella sola (js/ui/dbview.js)
        if (r.index || r.remote) W.UI.afterPress(arrived);
      });
      var id = openId();
      if (desk()) {
        var shell = root.querySelector('.pg-shell');
        if (!shell || full) {
          closeEditor();
          U.clear(root);
          treeEl = U.el('aside.pg-tree', { attrs: { 'aria-label': W.t('Páginas del Cuaderno') } });
          paneEl = U.el('section.pg-pane');
          shell = U.el('div.pg-shell', [treeEl, paneEl]);
          root.appendChild(shell);
          drawTree(); drawPane();
        } else {
          drawTree();
          if (!cur || cur.id !== id) drawPane();
          else if (cur && cur.editor) cur.editor.refreshLive();
        }
        return;
      }
      // Móvil: portada o página a pantalla completa
      if (!id) {
        closeEditor(); treeEl = null; paneEl = null;
        homeMobile(root);
        return;
      }
      // `.pg-mobile`: al estrechar la ventana, la página abierta seguía al lado del árbol, casi sin sitio
      if (full || !root.querySelector('.pg-mobile') || !cur || cur.id !== id) {
        closeEditor();
        U.clear(root);
        treeEl = null;
        paneEl = U.el('section.pg-pane');
        root.appendChild(U.el('div.pg-mobile', [paneEl]));
        drawPane();
      } else if (cur && cur.editor) cur.editor.refreshLive();
    }
  };

  // Compatibilidad con la 6.0 (atajos, menú de la app y búsqueda): W.Notes.open(id|null)
  W.Notes = {
    open: function (id) {
      if (!id) { if (W.Router && S().activeScreen !== 'notes') W.Router.go('notes'); setTimeout(function () { create({}); }, S().activeScreen === 'notes' ? 0 : 120); return; }
      var pid = P().get(id) ? id : ('pg_n' + String(id)).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 58);
      open(P().get(pid) ? pid : null);
    },
    title: function (n) { return n && n.title ? n.title : W.t('Sin título'); },
    newPage: function (o) { if (S().activeScreen !== 'notes') W.Router.go('notes'); return create(o || {}); },
    openPage: open,
    menu: newMenu,
    /** Guarda ya lo que se está escribiendo (título y bloques) */
    save: flushAll
  };
})(window.Whider);
