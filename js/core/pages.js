/**
 * WHIDER · Cuaderno: páginas, bloques y bases de datos
 *
 * Cada página tiene su ficha (título, icono, portada, página madre, favorita, papelera…) en un
 * índice, y su contenido (bloques) aparte: así abrir el Cuaderno no carga el texto de todas
 * las páginas y en la nube cada página es su propio documento.
 *
 *  - Bloques: texto, títulos, listas, casillas, desplegables, citas, avisos, código, separador,
 *    tabla, imagen, enlace, subpágina, base de datos insertada, tarea de WHIDER y agenda de hoy.
 *  - Bases de datos: propiedades (texto, número, selección, estado, fecha, casilla, enlace,
 *    persona…) y vistas (tabla, tablero, lista, calendario y galería) con filtros y orden.
 *  - Enlaces entre páginas (menciones y subpáginas) con «Enlazado desde».
 *  - Plantillas, papelera, duplicar, exportar a Markdown y búsqueda en todo el texto.
 *  - Los apuntes de versiones anteriores se convierten en páginas (sin duplicados).
 *
 * Almacén local: índice en whider.pages.v1 y cada página en whider.page.<id>
 * (con el mismo espejo nativo de Android que el resto de datos).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U;
  var IDX_KEY = 'whider.pages.v1', PAGE_KEY = 'whider.page.';
  var ID_RE = /^[A-Za-z0-9_-]{3,60}$/;
  function st() { return W.State.storage; }

  /* ---------- Tipos de bloque ---------- */
  var BLOCKS = {
    p: { label: W.t('Texto'), icon: 'type', desc: W.t('Un párrafo normal'), text: true, keys: ['texto', 'parrafo', 'text'] },
    h1: { label: W.t('Título 1'), icon: 'h1', desc: W.t('Título grande de sección'), text: true, md: '#', keys: ['titulo', 'h1', 'encabezado'] },
    h2: { label: W.t('Título 2'), icon: 'h2', desc: W.t('Título mediano'), text: true, md: '##', keys: ['titulo2', 'h2', 'subtitulo'] },
    h3: { label: W.t('Título 3'), icon: 'h3', desc: W.t('Título pequeño'), text: true, md: '###', keys: ['titulo3', 'h3'] },
    ul: { label: W.t('Lista con viñetas'), icon: 'bullets', desc: W.t('Una lista sencilla'), text: true, md: '-', keys: ['lista', 'vinetas', 'bullet'] },
    ol: { label: W.t('Lista numerada'), icon: 'numbers', desc: W.t('Una lista con números'), text: true, md: '1.', keys: ['numerada', 'numeros', 'ol'] },
    todo: { label: W.t('Lista de tareas'), icon: 'checklist', desc: W.t('Casillas para marcar'), text: true, md: '[]', keys: ['tareas', 'casilla', 'todo', 'checklist'] },
    toggle: { label: W.t('Desplegable'), icon: 'toggle', desc: W.t('Oculta contenido dentro'), text: true, md: '>', keys: ['desplegable', 'toggle', 'acordeon'] },
    quote: { label: W.t('Cita'), icon: 'quote', desc: W.t('Para destacar una frase'), text: true, md: '"', keys: ['cita', 'quote'] },
    callout: { label: W.t('Aviso'), icon: 'callout', desc: W.t('Un recuadro para destacar'), text: true, keys: ['aviso', 'callout', 'nota', 'destacado'] },
    code: { label: W.t('Código'), icon: 'code', desc: W.t('Texto con formato de código'), text: true, md: '```', keys: ['codigo', 'code'] },
    hr: { label: W.t('Separador'), icon: 'divider', desc: W.t('Una línea para separar'), md: '---', keys: ['separador', 'linea', 'divider'] },
    table: { label: W.t('Tabla'), icon: 'table', desc: W.t('Una tabla sencilla'), keys: ['tabla', 'table'] },
    img: { label: W.t('Imagen'), icon: 'image', desc: W.t('Una foto de tu dispositivo o de un enlace'), keys: ['imagen', 'foto', 'image', 'galeria'] },
    file: { label: W.t('Archivo'), icon: 'paperclip', desc: W.t('PDF, documento, hoja de cálculo o cualquier archivo'), keys: ['archivo', 'adjunto', 'adjuntar', 'documento', 'pdf', 'subir', 'file'] },
    bookmark: { label: W.t('Enlace web'), icon: 'link', desc: W.t('Una tarjeta con un enlace'), keys: ['enlace', 'web', 'url', 'link'] },
    page: { label: W.t('Página'), icon: 'page', desc: W.t('Una subpágina dentro de esta'), keys: ['pagina', 'subpagina', 'page'] },
    db: { label: W.t('Base de datos'), icon: 'database', desc: W.t('Tabla, tablero, calendario…'), keys: ['base', 'datos', 'database', 'tablero'] },
    task: { label: W.t('Tarea de WHIDER'), icon: 'tasks', desc: W.t('Crea una tarea real con aviso'), keys: ['tarea', 'whider', 'aviso'] },
    agenda: { label: W.t('Agenda de hoy'), icon: 'sun', desc: W.t('Tus tareas de hoy, siempre al día'), keys: ['agenda', 'hoy'] },
    toc: { label: W.t('Índice'), icon: 'list', desc: W.t('Los títulos de esta página'), keys: ['indice', 'contenido', 'toc'] }
  };
  var TEXT_TYPES = {};
  Object.keys(BLOCKS).forEach(function (k) { if (BLOCKS[k].text) TEXT_TYPES[k] = true; });

  /* ---------- Propiedades y vistas de las bases de datos ---------- */
  var PROPS = {
    title: { label: W.t('Nombre'), icon: 'type' },
    text: { label: W.t('Texto'), icon: 'type' },
    number: { label: W.t('Número'), icon: 'hash' },
    select: { label: W.t('Selección'), icon: 'down' },
    multi: { label: W.t('Varias opciones'), icon: 'layers' },
    status: { label: W.t('Estado'), icon: 'target' },
    date: { label: W.t('Fecha'), icon: 'calendar' },
    check: { label: W.t('Casilla'), icon: 'check' },
    url: { label: W.t('Enlace'), icon: 'link' },
    person: { label: W.t('Persona'), icon: 'user' },
    created: { label: W.t('Creada'), icon: 'clock' },
    updated: { label: W.t('Editada'), icon: 'clock' }
  };
  var VIEWS = {
    table: { label: W.t('Tabla'), icon: 'table' },
    board: { label: W.t('Tablero'), icon: 'board' },
    list: { label: W.t('Lista'), icon: 'list' },
    calendar: { label: W.t('Calendario'), icon: 'calendar' },
    gallery: { label: W.t('Galería'), icon: 'grid' }
  };
  var COVERS = [
    { id: 'lines', name: W.t('Líneas') }, { id: 'dots', name: W.t('Puntos') }, { id: 'grid', name: W.t('Cuadrícula') },
    { id: 'waves', name: W.t('Ondas') }, { id: 'fade', name: W.t('Degradado') }, { id: 'night', name: W.t('Noche') },
    { id: 'paper', name: W.t('Papel') }, { id: 'rays', name: W.t('Rayos') }
  ];
  var ICONS = ['page', 'notebook', 'book', 'briefcase', 'target', 'star', 'bolt', 'flag', 'heart', 'leaf', 'sun', 'moon', 'code',
    'music', 'cart', 'wallet', 'dumbbell', 'gift', 'paw', 'users', 'chat', 'calendar', 'clock', 'pin', 'gem', 'trophy', 'crown',
    'sparkle', 'coffee', 'camera', 'mail', 'home', 'system', 'chart', 'database', 'board', 'list', 'smile', 'key', 'shield'];

  /* ---------- Limpieza de datos ---------- */
  /*
   * Topes. Aquí no se recorta ningún texto por largo ni ninguna página por tener muchos bloques: lo que cabe lo dicen la nube
   * (1 MB por página) y el sitio que queda en el dispositivo, y las dos cosas se avisan. Estos sí se comprueban al crear algo en la
   * pantalla, y se dice. Si cambian, ojo con las versiones anteriores: lo que no admiten lo recortan al guardar esa página.
   */
  var MAX = { title: 200, link: 4000, rows: 60, cols: 12, props: 40, opts: 200, views: 12 };
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function str(v, n) { return typeof v === 'string' ? v.slice(0, n) : ''; }
  function cleanOpts(o) {
    o = o && typeof o === 'object' ? o : {};
    return { full: !!o.full, font: o.font === 'serif' || o.font === 'mono' ? o.font : 'sans', small: !!o.small, lock: !!o.lock };
  }
  function cleanProp(p) {
    if (!p || !ID_RE.test(String(p.id || '')) && p.id !== 'title') return null;
    var type = PROPS[p.type] ? p.type : 'text';
    var out = { id: String(p.id), name: str(p.name, 40) || PROPS[type].label, type: type };
    if (type === 'select' || type === 'multi' || type === 'status') {
      out.opts = (Array.isArray(p.opts) ? p.opts : []).filter(function (o) { return o && ID_RE.test(String(o.id || '')); }).slice(0, MAX.opts)
        .map(function (o) { return { id: String(o.id), name: str(o.name, 40) || W.t('Opción'), tone: Math.max(0, Math.min(4, num(o.tone, 0))), group: o.group === 'doing' || o.group === 'done' ? o.group : 'todo' }; });
    }
    if (type === 'number') out.fmt = p.fmt === 'euro' || p.fmt === 'percent' ? p.fmt : 'plain';
    return out;
  }
  // Cuentas de las filas de totales (tablas y bases de datos)
  var TABLE_FNS = { sum: 1, avg: 1, min: 1, max: 1, count: 1, none: 1 };
  function cleanCalc(c) {
    var out = {};
    if (c && typeof c === 'object' && !Array.isArray(c)) Object.keys(c).slice(0, 40).forEach(function (k) { if (ID_RE.test(k) && TABLE_FNS[c[k]] && c[k] !== 'sum') out[k] = c[k]; });
    return out;
  }
  function cleanView(v) {
    if (!v || !ID_RE.test(String(v.id || ''))) return null;
    return {
      id: String(v.id), name: str(v.name, 40) || W.t('Vista'), type: VIEWS[v.type] ? v.type : 'table',
      sort: (Array.isArray(v.sort) ? v.sort : []).slice(0, 4).filter(function (x) { return x && x.p; }).map(function (x) { return { p: String(x.p), d: x.d < 0 ? -1 : 1 }; }),
      filter: (Array.isArray(v.filter) ? v.filter : []).slice(0, 8).filter(function (x) { return x && x.p && x.op; }).map(function (x) { return { p: String(x.p), op: String(x.op).slice(0, 12), v: x.v == null ? null : (Array.isArray(x.v) ? x.v.slice(0, 10) : x.v) }; }),
      group: typeof v.group === 'string' ? v.group : null,
      date: typeof v.date === 'string' ? v.date : null,
      hide: Array.isArray(v.hide) ? v.hide.filter(function (x) { return typeof x === 'string'; }).slice(0, 40) : [],
      wide: v.wide && typeof v.wide === 'object' ? v.wide : {},
      // Cuenta de la fila de totales de cada columna de números (sin nada, la suma)
      calc: cleanCalc(v.calc)
    };
  }
  function cleanDb(d) {
    if (!d || typeof d !== 'object') return null;
    var props = (Array.isArray(d.props) ? d.props : []).map(cleanProp).filter(Boolean);
    if (!props.some(function (p) { return p.id === 'title'; })) props.unshift({ id: 'title', name: W.t('Nombre'), type: 'title' });
    var views = (Array.isArray(d.views) ? d.views : []).map(cleanView).filter(Boolean);
    // (Limpia, como las demás: si le faltara un campo, el dispositivo que la crea y los que la reciben la verían distinta)
    if (!views.length) views = [cleanView({ id: 'v_table', name: W.t('Tabla'), type: 'table' })];
    return { props: props.slice(0, MAX.props), views: views.slice(0, MAX.views) };
  }
  function cleanMeta(m) {
    if (!m || !ID_RE.test(String(m.id || ''))) return null;
    var out = {
      id: String(m.id), title: str(m.title, MAX.title), icon: typeof m.icon === 'string' && /^[a-z0-9-]{2,20}$/.test(m.icon) ? m.icon : null,
      cover: typeof m.cover === 'string' && /^[a-z]{2,12}$/.test(m.cover) ? m.cover : null,
      parent: typeof m.parent === 'string' && ID_RE.test(m.parent) ? m.parent : null,
      kind: m.kind === 'db' ? 'db' : 'page', order: num(m.order, 0), fav: !!m.fav,
      at: num(m.at, Date.now()), cat: num(m.cat, num(m.at, Date.now())), cv: num(m.cv, 0), trash: num(m.trash, 0),
      props: m.props && typeof m.props === 'object' && !Array.isArray(m.props) ? m.props : {},
      src: typeof m.src === 'string' ? m.src.slice(0, 80) : null,
      opts: cleanOpts(m.opts), links: Array.isArray(m.links) ? m.links.filter(function (x) { return typeof x === 'string'; }).slice(0, 200) : [],
      snip: str(m.snip, 160), by: typeof m.by === 'string' ? m.by.slice(0, 64) : null, byName: str(m.byName, 40),
      team: typeof m.team === 'string' && /^[A-Za-z0-9_-]{4,40}$/.test(m.team) ? m.team : null
    };
    if (out.kind === 'db') out.db = cleanDb(m.db) || cleanDb({});
    return out;
  }
  function cleanBlock(b) {
    if (!b || !ID_RE.test(String(b.id || ''))) return null;
    var t = BLOCKS[b.t] ? b.t : 'p';
    var out = { id: String(b.id), t: t, at: num(b.at, 0) };
    if (TEXT_TYPES[t] || t === 'page' || t === 'bookmark' || t === 'img') out.x = safeHtml(b.x);
    if (b.i) out.i = Math.max(0, Math.min(8, num(b.i, 0)));
    if (t === 'todo') out.c = !!b.c;
    if (t === 'toggle') out.o = b.o !== false;
    if (t === 'code') out.l = str(b.l, 20);
    if (t === 'callout') out.ic = typeof b.ic === 'string' && /^[a-z0-9-]{2,20}$/.test(b.ic) ? b.ic : 'bolt';
    if (t === 'page' || t === 'db' || t === 'task') out.ref = typeof b.ref === 'string' ? b.ref.slice(0, 80) : null;
    if (t === 'db') out.view = typeof b.view === 'string' ? b.view.slice(0, 60) : null;
    if (t === 'img') { out.src = typeof b.src === 'string' && (/^data:image\/(png|jpe?g|webp|gif);base64,/.test(b.src) || /^https:\/\//.test(b.src)) ? b.src.slice(0, 400000) : ''; out.w = Math.max(20, Math.min(100, num(b.w, 100))); }
    // Adjuntos (W.Files): solo la referencia; el archivo se guarda aparte
    if ((t === 'img' || t === 'file') && typeof b.f === 'string' && /^[A-Za-z0-9_-]{6,60}$/.test(b.f)) {
      out.f = b.f; out.n = str(b.n, 120); out.m = typeof b.m === 'string' && /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(b.m) ? b.m.slice(0, 100) : 'application/octet-stream';
      out.s = Math.max(0, num(b.s, 0));
      var ar = num(b.ar, 0);
      if (t === 'img' && ar > 0) out.ar = Math.round(Math.max(0.05, Math.min(20, ar)) * 1000) / 1000;
    }
    if (t === 'bookmark') out.url = typeof b.url === 'string' && /^https?:\/\//.test(b.url) ? b.url.slice(0, MAX.link) : '';
    if (t === 'table') {
      var rows = Array.isArray(b.rows) ? b.rows.slice(0, MAX.rows) : [['', ''], ['', '']];
      // Cada fila, una lista de celdas (en la nube va como { c: [celdas] }: también se acepta así)
      out.rows = rows.map(function (r) { return (Array.isArray(r) ? r : r && Array.isArray(r.c) ? r.c : []).slice(0, MAX.cols).map(safeHtml); });
      out.head = b.head !== false;
      // Fila de totales y lo que se calcula en cada columna ('' = suma si la columna tiene números)
      if (b.tot) out.tot = true;
      if (Array.isArray(b.fn) && b.fn.some(function (f) { return TABLE_FNS[f]; })) out.fn = b.fn.slice(0, MAX.cols).map(function (f) { return TABLE_FNS[f] ? f : ''; });
    }
    return out;
  }
  function cleanContent(c) {
    c = c && typeof c === 'object' ? c : {};
    var seen = {}, blocks = (Array.isArray(c.blocks) ? c.blocks : []).map(cleanBlock).filter(function (b) { if (!b || seen[b.id]) return false; seen[b.id] = 1; return true; });
    var del = {};
    if (c.del && typeof c.del === 'object') Object.keys(c.del).forEach(function (k) { if (typeof c.del[k] === 'number') del[k] = c.del[k]; });
    return { blocks: blocks, del: del };
  }
  function cleanIndex(raw) {
    var out = { v: 1, items: {}, del: {}, dirty: {}, migrated: {} };
    if (!raw || typeof raw !== 'object') return out;
    if (raw.items && typeof raw.items === 'object') Object.keys(raw.items).forEach(function (k) { var m = cleanMeta(raw.items[k]); if (m) out.items[m.id] = m; });
    ['del', 'dirty', 'migrated'].forEach(function (f) {
      if (raw[f] && typeof raw[f] === 'object') Object.keys(raw[f]).forEach(function (k) { if (typeof raw[f][k] === 'number') out[f][k] = raw[f][k]; });
    });
    return out;
  }

  /* ---------- Texto con formato (HTML reducido y seguro) ---------- */
  var ALLOWED = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', CODE: 'code', A: 'a', MARK: 'mark', BR: 'br', SPAN: 'span' };
  var tpl = document.createElement('template');
  function sanitizeNode(node, out) {
    Array.prototype.forEach.call(node.childNodes, function (n) {
      if (n.nodeType === 3) { out.appendChild(document.createTextNode(n.nodeValue)); return; }
      if (n.nodeType !== 1) return;
      var tag = ALLOWED[n.tagName];
      if (n.tagName === 'DIV' || n.tagName === 'P') { if (out.lastChild && out.lastChild.nodeName !== 'BR') out.appendChild(document.createElement('br')); sanitizeNode(n, out); return; }
      if (!tag) { sanitizeNode(n, out); return; }
      if (tag === 'b' && n.style && /^(normal|lighter|[1-5]00)$/.test(n.style.fontWeight || '')) { sanitizeNode(n, styled(n, out)); return; }
      if (tag === 'i' && n.style && n.style.fontStyle === 'normal') { sanitizeNode(n, styled(n, out)); return; }
      if (tag === 'span') {
        var cls = n.getAttribute('class') || '';
        if (!/\bmention\b/.test(cls)) { sanitizeNode(n, styled(n, out)); return; }
        var m = document.createElement('span');
        m.className = 'mention';
        ['data-page', 'data-task', 'data-user', 'data-date'].forEach(function (a) { var v = n.getAttribute(a); if (v && /^[A-Za-z0-9_:-]{1,80}$/.test(v)) m.setAttribute(a, v); });
        m.setAttribute('contenteditable', 'false');
        m.textContent = (n.textContent || '').slice(0, 120);
        out.appendChild(m);
        return;
      }
      var e = document.createElement(tag);
      if (tag === 'a') {
        var href = n.getAttribute('href') || '';
        if (!/^(https?:|mailto:)/i.test(href)) { sanitizeNode(n, out); return; }
        e.setAttribute('href', href.slice(0, MAX.link)); e.setAttribute('target', '_blank'); e.setAttribute('rel', 'noopener noreferrer');
      }
      if (tag !== 'br') sanitizeNode(n, e);
      out.appendChild(e);
    });
  }
  /**
   * El estilo de un elemento pegado (lo que llega de Google Docs, Word o una web): su negrita, cursiva, subrayado o
   * tachado pasan a <b>, <i>, <u> o <s>. Devuelve dónde seguir copiando lo de dentro.
   */
  function styled(n, out) {
    var st = n.style || {}, w = String(st.fontWeight || ''), deco = String(st.textDecorationLine || st.textDecoration || '');
    var wrap = [];
    if (n.tagName !== 'B' && (w === 'bold' || w === 'bolder' || +w >= 600)) wrap.push('b');
    if (n.tagName !== 'I' && st.fontStyle === 'italic') wrap.push('i');
    if (/underline/.test(deco)) wrap.push('u');
    if (/line-through/.test(deco)) wrap.push('s');
    var at = out;
    wrap.forEach(function (tg) { var e = document.createElement(tg); at.appendChild(e); at = e; });
    return at;
  }
  /** Deja solo negrita, cursiva, subrayado, tachado, código, resaltado, enlaces y menciones */
  function sanitize(html) {
    if (!html) return '';
    tpl.innerHTML = String(html);
    var out = document.createElement('div');
    sanitizeNode(tpl.content, out);
    var s = out.innerHTML.replace(/(<br>)+$/, '');
    return s;
  }
  // Lo que escribe la app en un texto con formato: estas etiquetas y, en ellas, solo estos atributos
  var SAFE_TAGS = { B: 1, I: 1, U: 1, S: 1, CODE: 1, A: 1, MARK: 1, BR: 1, SPAN: 1 };
  function safeAttr(tag, name, v) {
    if (tag === 'A') return name === 'href' ? /^(https?:|mailto:)/i.test(v) : name === 'target' || name === 'rel';
    if (tag !== 'SPAN') return false;
    if (name === 'class') return v === 'mention';
    if (name === 'contenteditable') return v === 'false';
    return /^data-(page|task|user|date)$/.test(name) && /^[A-Za-z0-9_:-]{1,80}$/.test(v);
  }
  function isSafe(root) {
    var all = root.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var n = all[i];
      if (!SAFE_TAGS[n.tagName]) return false;
      for (var j = 0; j < n.attributes.length; j++) if (!safeAttr(n.tagName, n.attributes[j].name, n.attributes[j].value)) return false;
    }
    return true;
  }
  /**
   * El texto con formato de un bloque, venga de donde venga (la nube, una página de equipo, una copia, algo pegado): el
   * editor lo pinta como HTML, así que aquí solo pasa lo que escribe la propia app. Lo que ya está bien se deja tal
   * cual (si se reescribiera, parecería un cambio y se subiría otra vez) y se recuerda, porque se pregunta a menudo.
   */
  var safeSeen = new Map();
  function safeHtml(v) {
    var s = typeof v === 'string' ? v : '';
    if (s.indexOf('<') < 0) return s;
    var hit = safeSeen.get(s);
    if (hit !== undefined) return hit;
    tpl.innerHTML = s;
    var out = isSafe(tpl.content) ? s : sanitize(s);
    if (safeSeen.size > 3000) safeSeen.clear();
    safeSeen.set(s, out);
    return out;
  }
  function escapeHtml(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  /** Texto plano de un fragmento con formato */
  function plain(html) {
    if (!html) return '';
    tpl.innerHTML = String(html).replace(/<br\s*\/?>/gi, '\n');
    return (tpl.content.textContent || '').replace(/\u00a0/g, ' ');
  }
  /** Markdown en línea sencillo → HTML seguro (**negrita**, *cursiva*, ~~tachado~~, `código`, [texto](url)) */
  function inlineMd(text) {
    var s = escapeHtml(text);
    s = s.replace(/(`+)([^`]+)\1/g, '<code>$2</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
      .replace(/~~([^~]+)~~/g, '<s>$1</s>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s;
  }
  /** HTML con formato → markdown en línea */
  function toInlineMd(html) {
    if (!html) return '';
    tpl.innerHTML = String(html);
    var walk = function (node) {
      var o = '';
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) { o += n.nodeValue; return; }
        if (n.nodeType !== 1) return;
        var inner = walk(n), t = n.tagName;
        if (t === 'B' || t === 'STRONG') o += '**' + inner + '**';
        else if (t === 'I' || t === 'EM') o += '*' + inner + '*';
        else if (t === 'S') o += '~~' + inner + '~~';
        else if (t === 'CODE') o += '`' + inner + '`';
        else if (t === 'A') o += '[' + inner + '](' + (n.getAttribute('href') || '') + ')';
        else if (t === 'BR') o += '\n';
        else if (n.classList && n.classList.contains('mention')) o += '@' + inner;
        else o += inner;
      });
      return o;
    };
    return walk(tpl.content);
  }

  /* ---------- Estado ---------- */
  var idx = cleanIndex(st().read(IDX_KEY));
  var cache = {};
  var subs = [], saveTimer = null, notifyTimer = null, pendingReasons = {};
  // El índice tal y como se leyó o se guardó aquí por última vez, y las páginas que tenía
  var idxRaw = JSON.stringify(idx), savedIds = Object.assign({}, idx.items);

  function saveIndex() {
    // Otra pestaña lo ha cambiado: primero se junta, para no pisar las páginas que acaba de crear allí
    if (st().foreign(IDX_KEY)) joinIndex(cleanIndex(st().read(IDX_KEY)));
    idxRaw = st().write(IDX_KEY, idx);
    savedIds = Object.assign({}, idx.items);
  }
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(function () { saveTimer = null; saveIndex(); }, 120); }
  /** Guarda ya lo pendiente del índice: títulos, fichas y qué falta por subir a la nube */
  function flushIndex() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; saveIndex(); } }
  // Al salir de la app o pasarla a segundo plano no se espera: si no, lo cambiado justo antes (un título, o la marca de
  // que hay algo por subir) se perdía y ese cambio no llegaba nunca a los demás dispositivos
  document.addEventListener('visibilitychange', function () { if (document.hidden) flushIndex(); });
  window.addEventListener('pagehide', flushIndex);
  var uploadAfter = false;
  /** Avisa a las pantallas de lo que ha cambiado */
  function tell(reason, id) {
    // Si en el mismo instante cambian varias páginas por el mismo motivo, el aviso dice «varias» (true): con solo la
    // última, la página abierta podía quedarse sin refrescar al traer de la nube el contenido de varias a la vez
    var v = id || true, prev = pendingReasons[reason];
    pendingReasons[reason] = prev && prev !== v ? true : v;
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(function () {
      var r = pendingReasons, up = uploadAfter; pendingReasons = {}; uploadAfter = false;
      subs.slice().forEach(function (fn) { try { fn(r); } catch (e) { console.error(e); } });
      if (up && W.PageSync) W.PageSync.schedule();
    }, 30);
  }
  /** Avisa y pide subir los cambios a la nube */
  function emit(reason, id) { uploadAfter = true; tell(reason, id); }

  /* ---------- Varias pestañas a la vez ---------- */
  /*
   * Cada pestaña tiene en memoria el índice y las páginas que ha abierto, y todas guardan en el mismo sitio. Lo que
   * guarda otra se trae aquí; y si aquí hay algo a medio guardar, se juntan: de cada página, la ficha más reciente.
   */
  function takeMeta(id, m) {
    var cur = idx.items[id];
    if (cur) Object.keys(m).forEach(function (k) { cur[k] = m[k]; }); else idx.items[id] = m;
  }
  function drop(id) { delete idx.items[id]; delete idx.dirty[id]; delete cache[id]; }
  /**
   * ¿Se ha quitado en la otra pestaña una página que aquí está y allí no? Lo borrado deja su marca, y las páginas de un
   * equipo del que se sale se olvidan sin ella. Si no es eso, las dos guardaron a la vez y lo de aquí no llegó a verse.
   */
  function goneThere(o, k) { var m = idx.items[k]; return o.del[k] >= m.at || !!(m.team && savedIds[k] && !idx.dirty[k]); }
  /** Junta el índice de aquí con el que ha guardado otra pestaña */
  function joinIndex(o) {
    Object.keys(o.del).forEach(function (k) { idx.del[k] = Math.max(idx.del[k] || 0, o.del[k]); });
    Object.keys(idx.items).forEach(function (k) { if (!o.items[k] && goneThere(o, k)) drop(k); });
    Object.keys(o.items).forEach(function (k) {
      var r = o.items[k], m = idx.items[k];
      if (!m && (idx.del[k] >= r.at || (r.team && savedIds[k]))) return;   // se acaba de quitar aquí
      var cv = Math.max(r.cv || 0, m ? m.cv || 0 : 0);
      if (!m || r.at > m.at) takeMeta(k, r);
      idx.items[k].cv = cv;
      if (o.dirty[k]) idx.dirty[k] = (idx.dirty[k] || 0) | o.dirty[k];
    });
    Object.assign(idx.migrated, o.migrated);
    tell('remote');
  }
  /** Lo que ha guardado otra pestaña → aquí. ids: páginas cuyo contenido ha cambiado */
  function fromTab(ids) {
    if (st().foreign(IDX_KEY)) {
      if (saveTimer || JSON.stringify(idx) !== idxRaw) flushIndexNow();
      else {
        var o = cleanIndex(st().read(IDX_KEY));
        // ¿Falta allí algo de lo que esta ya había guardado, o sigue algo que aquí se borró? (las dos guardaron a la vez)
        var lost = Object.keys(idx.items).some(function (k) { var m = idx.items[k], r = o.items[k]; return r ? r.at < m.at || (r.cv || 0) < (m.cv || 0) : !goneThere(o, k); }) ||
          Object.keys(idx.del).some(function (k) { return idx.del[k] > (o.del[k] || 0) && !(o.items[k] && o.items[k].at > idx.del[k]); });
        if (lost) { joinIndex(o); idxRaw = st().write(IDX_KEY, idx); savedIds = Object.assign({}, idx.items); }
        else {
          // Aquí no hay nada a medias: vale lo guardado, tal cual (sin volver a escribirlo)
          Object.keys(idx.items).forEach(function (k) { if (!o.items[k]) drop(k); });
          Object.keys(o.items).forEach(function (k) { takeMeta(k, o.items[k]); });
          idx.del = o.del; idx.dirty = o.dirty; idx.migrated = o.migrated;
          idxRaw = JSON.stringify(idx); savedIds = Object.assign({}, idx.items);
          tell('remote');
        }
      }
    }
    ids.forEach(function (id) {
      if (!cache[id] || !st().foreign(PAGE_KEY + id)) return;
      var c = cleanContent(st().read(PAGE_KEY + id)), mine = cache[id];
      var mc = W.PageSync ? W.PageSync.mergeContent({ blocks: mine.blocks, del: mine.del, cv: 0 }, { blocks: c.blocks, del: c.del, cv: 1 }) : c;
      cache[id] = { blocks: mc.blocks, del: mc.del };
      // Igual que con el índice: si allí faltaba algo de aquí, se guarda lo de las dos
      if (JSON.stringify(mc.blocks) !== JSON.stringify(c.blocks)) st().write(PAGE_KEY + id, cache[id]);
      tell('remote', id);
    });
    // De subirlo se encarga la otra pestaña; si se cerró antes de hacerlo, esta (cuando ya habría dado tiempo)
    clearTimeout(tabUp);
    tabUp = setTimeout(function () { if (Object.keys(idx.dirty).length && W.PageSync) W.PageSync.schedule(); }, 6000);
  }
  /** Lo que ha guardado otra pestaña, ahora mismo (para las pruebas) */
  function checkTabs() { fromTab(Object.keys(cache)); }
  function flushIndexNow() { clearTimeout(saveTimer); saveTimer = null; saveIndex(); }
  var tabT = null, tabUp = null, tabIds = {};
  window.addEventListener('storage', function (e) {
    var page = e.key && e.key.indexOf(PAGE_KEY) === 0 && e.newValue != null;
    if (!page && e.key !== IDX_KEY) return;
    if (page) tabIds[e.key.slice(PAGE_KEY.length)] = 1;
    clearTimeout(tabT);
    tabT = setTimeout(function () { var ids = Object.keys(tabIds); tabIds = {}; fromTab(ids); }, 60);
  });
  // Al volver a una pestaña que el navegador tenía dormida, el aviso puede no haber llegado
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkTabs(); });
  function markDirty(id, what) { idx.dirty[id] = (idx.dirty[id] || 0) | (what === 'content' ? 2 : 1); }
  function content(id) {
    if (cache[id]) return cache[id];
    var c = cleanContent(st().read(PAGE_KEY + id));
    cache[id] = c;
    return c;
  }
  function writeContent(id) {
    if (!cache[id]) return;
    // Otra pestaña ha guardado esta página después de leerla aquí: se juntan bloque a bloque, como dos dispositivos
    if (st().foreign(PAGE_KEY + id) && W.PageSync) {
      var o = cleanContent(st().read(PAGE_KEY + id)), m = meta(id);
      var mc = W.PageSync.mergeContent({ blocks: cache[id].blocks, del: cache[id].del, cv: (m && m.cv) || 1 }, { blocks: o.blocks, del: o.del, cv: 0 });
      if (mc.blocks.length !== cache[id].blocks.length || JSON.stringify(mc.blocks) !== JSON.stringify(cache[id].blocks)) tell('remote', id);
      cache[id] = { blocks: mc.blocks, del: mc.del };
    }
    st().write(PAGE_KEY + id, cache[id]);
  }
  function meta(id) { return idx.items[id] || null; }
  function newId(p) { return U.uid(p || 'pg').replace(/[^A-Za-z0-9_-]/g, ''); }

  /** Siguiente número de orden entre hermanos */
  function lastOrder(parent, team) {
    var max = 0;
    Object.keys(idx.items).forEach(function (k) { var m = idx.items[k]; if (m.parent === parent && (m.team || null) === (team || null) && m.order > max) max = m.order; });
    return max + 1;
  }
  function me() { return W.Auth && W.Auth.user ? W.Auth.user.uid : null; }
  function myName() { return (W.State.displayName && W.State.displayName()) || ''; }

  /* ---------- Enlaces y resumen de cada página ---------- */
  function analyze(id) {
    var c = content(id), m = meta(id), links = {}, snip = '';
    c.blocks.forEach(function (b) {
      if ((b.t === 'page' || b.t === 'db') && b.ref) links[b.ref] = 1;
      if (b.x && b.x.indexOf('data-page') >= 0) b.x.replace(/data-page="([A-Za-z0-9_-]+)"/g, function (all, pid) { links[pid] = 1; return all; });
      if (!snip && TEXT_TYPES[b.t] && b.t !== 'code') { var p = plain(b.x).trim(); if (p) snip = p.slice(0, 160); }
    });
    if (m) { m.links = Object.keys(links).filter(function (k) { return k !== id; }); m.snip = snip; }
  }

  /** Cómo empiezan las páginas nuevas (Ajustes → Cuaderno); luego cada una lo cambia en su menú «⋯» */
  function newPageOpts() {
    var n = (W.State && W.State.settings && W.State.settings.notebook) || {};
    return { full: !!n.full, font: n.font, small: !!n.small };
  }

  /* ---------- Bloques ---------- */
  function block(t, x, extra) {
    var b = Object.assign({ id: newId('b'), t: t || 'p', x: x || '', at: Date.now() }, extra || {});
    return cleanBlock(b);
  }
  /** Filas de celdas (la primera, la cabecera) → bloques de tabla: si no caben en una, siguen en otra debajo con la misma cabecera */
  function tables(rows) {
    var n = Math.max.apply(null, rows.map(function (r) { return r.length; })), top = rows[0], rest = rows.slice(1), out = [];
    rows.forEach(function (r) { while (r.length < n) r.push(''); });
    do { out.push(block('table', '', { rows: [top].concat(rest.splice(0, MAX.rows - 1)), head: true })); } while (rest.length);
    if (n > MAX.cols) out.cut = true;
    return out;
  }
  /** ¿Abre esta línea un bloque de código (o cierra el que abrió `open`)? Se cierra con tantas comillas como lo abrieron, o más */
  function fence(line, open) {
    var m = line.trim().match(/^(`{3,})([^`]*)$/);
    return m && (!open || (!m[2] && m[1].length >= open.length)) ? m : null;
  }
  /**
   * Markdown (o texto) → bloques. Sirve para los apuntes antiguos, para pegar texto y para importar un archivo. `up`: los títulos
   * suben un nivel (el primero, «#», es el de la página). Si una tabla no cabe a lo ancho, la lista sale con `cut`.
   */
  function fromMarkdown(md, up) {
    var lines = String(md || '').replace(/\r/g, '').split('\n'), out = [], code = null, table = null;
    var cells = function (line) {
      return line.trim().replace(/^\|/, '').replace(/\|$/, '').replace(/\\\|/g, '\uE000').split('|').map(function (c) { return inlineMd(c.trim().replace(/\uE000/g, '|')).replace(/&lt;br\s*\/?&gt;/gi, '<br>'); });
    };
    var endTable = function () {
      if (!table) return;
      var got = tables(table);
      if (got.cut) out.cut = true;
      out.push.apply(out, got);
      table = null;
    };
    lines.forEach(function (raw) {
      // Una tabla: filas «| a | b |» seguidas (la de guiones, «|---|---|», separa la cabecera)
      if (!code && /^\s*\|.*\|\s*$/.test(raw)) {
        if (/^\s*\|[\s:|-]*-[\s:|-]*\|\s*$/.test(raw)) return;
        (table = table || []).push(cells(raw));
        return;
      }
      endTable();
      if (code) {
        if (fence(raw, code.fence)) { out.push(block('code', escapeHtml(code.lines.join('\n')), { l: code.lang })); code = null; }
        else code.lines.push(raw);
        return;
      }
      var m = raw.match(/^(\s*)(.*)$/), ind = Math.min(6, Math.floor((m[1].replace(/\t/g, '  ').length) / 2)), line = m[2];
      var ex = ind ? { i: ind } : {};
      var mm;
      if ((mm = fence(line))) { code = { fence: mm[1], lang: mm[2].trim().slice(0, 20), lines: [] }; return; }
      if (!line.trim()) return;
      if ((mm = line.match(/^(#{1,6})\s+(.*)$/))) { out.push(block('h' + Math.max(1, Math.min(3, mm[1].length - (up ? 1 : 0))), inlineMd(mm[2]), ex)); return; }
      if ((mm = line.match(/^!\[([^\]]*)\]\((https:\/\/[^)\s]+)[^)]*\)\s*$/))) { out.push(block('img', escapeHtml(mm[1]), { src: mm[2] })); return; }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) { out.push(block('hr')); return; }
      if ((mm = line.match(/^[-*+]\s+\[([ xX>])\]\s*(.*)$/))) { out.push(block('todo', inlineMd(mm[2]), Object.assign({ c: mm[1] !== ' ' }, ex))); return; }
      if ((mm = line.match(/^\[([ xX])\]\s+(.*)$/))) { out.push(block('todo', inlineMd(mm[2]), Object.assign({ c: mm[1] !== ' ' }, ex))); return; }
      if ((mm = line.match(/^[-*+•]\s+(.*)$/))) { out.push(block('ul', inlineMd(mm[1]), ex)); return; }
      if ((mm = line.match(/^\d+[.)]\s+(.*)$/))) { out.push(block('ol', inlineMd(mm[1]), ex)); return; }
      if ((mm = line.match(/^>\s?(.*)$/))) { out.push(block('quote', inlineMd(mm[1]), ex)); return; }
      out.push(block('p', inlineMd(line), ex));
    });
    endTable();
    if (code) out.push(block('code', escapeHtml(code.lines.join('\n')), { l: code.lang }));
    return out;
  }
  /**
   * Un archivo de Markdown o de texto → { title, blocks }. El título es su primer «# » (dentro de un bloque de código no cuenta) o,
   * si no hay, el nombre del archivo. Si es el único «# », los demás títulos suben un nivel: así salen los de «Exportar a Markdown»
   */
  function fromFile(text, name) {
    var lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n'), code = '', at = -1, n = 0, title = '';
    lines.forEach(function (l, i) {
      var f = fence(l, code);
      if (f) code = code ? '' : f[1];
      else if (!code && /^#\s+\S/.test(l)) { n++; if (at < 0) at = i; }
    });
    if (at >= 0) title = plain(inlineMd(lines[at].replace(/^#\s+/, '').trim()));
    // Un título que no cabe entero se queda también en la página
    if (title && title.length <= MAX.title) lines.splice(at, 1);
    return { title: (title || String(name || '').replace(/\.(md|markdown|txt)$/i, '')).slice(0, MAX.title), blocks: fromMarkdown(lines.join('\n'), n === 1) };
  }
  /**
   * Texto copiado de una hoja de cálculo (columnas separadas por tabuladores) → bloque de tabla; null si no lo es.
   * Hacen falta dos columnas o más.
   */
  function tableFromText(text) {
    var lines = String(text || '').replace(/\r/g, '').replace(/\n+$/, '').split('\n');
    if (!lines.some(function (l) { return l.indexOf('\t') >= 0; })) return null;
    var rows = lines.slice(0, MAX.rows).map(function (l) { return l.split('\t').slice(0, MAX.cols).map(function (v) { return escapeHtml(v.trim()); }); });
    var n = Math.max.apply(null, rows.map(function (r) { return r.length; }));
    if (n < 2) return null;
    rows.forEach(function (r) { while (r.length < n) r.push(''); });
    var t = block('table', '', { rows: rows, head: rows.length > 1 });
    if (lines.length > MAX.rows || lines.some(function (l) { return l.split('\t').length > MAX.cols; })) t.cut = true;
    return t;
  }

  /*
   * HTML (de una web, Google Docs, Word, el correo o de otra página de WHIDER) → bloques: títulos, párrafos, listas
   * (con sus niveles), casillas, citas, código, tablas, separadores e imágenes con dirección https.
   */
  var INLINE_TAGS = { A: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, STRIKE: 1, DEL: 1, INS: 1, CODE: 1, MARK: 1, SPAN: 1, BR: 1, SUB: 1, SUP: 1, SMALL: 1, BIG: 1, FONT: 1, LABEL: 1, ABBR: 1, TIME: 1, KBD: 1, Q: 1, CITE: 1, VAR: 1, SAMP: 1 };
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, META: 1, LINK: 1, TITLE: 1, HEAD: 1, NOSCRIPT: 1, TEMPLATE: 1, SVG: 1, BUTTON: 1, SELECT: 1, TEXTAREA: 1, IFRAME: 1, OBJECT: 1, VIDEO: 1, AUDIO: 1, CANVAS: 1, INPUT: 1 };
  var BLOCK_SEL = 'p,div,h1,h2,h3,h4,h5,h6,ul,ol,li,table,blockquote,pre,hr,section,article,img';
  /** Bloques de WHIDER que vienen dentro del HTML copiado (data-whider-blocks), o null */
  function embedded(doc) {
    var mk = doc.querySelector('[data-whider-blocks]');
    if (!mk) return null;
    try {
      var list = JSON.parse(decodeURIComponent(escape(atob(mk.getAttribute('data-whider-blocks') || ''))));
      return Array.isArray(list) ? list : null;
    } catch (e) { return null; }
  }
  function fromHtml(src) {
    var doc = new DOMParser().parseFromString(String(src || ''), 'text/html'), out = [], buf = null;
    var mine = embedded(doc);
    if (mine) return mine.map(function (b) { return cleanBlock(Object.assign({}, b, { id: newId('b'), at: Date.now() })); }).filter(Boolean);
    // El espacio del HTML no cuenta (como al verlo en el navegador)
    var push = function (t, inner, extra) {
      var x = sanitize(String(inner).replace(/[ \t\n\r\f]+/g, ' ')).replace(/^(\s|<br>)+|(\s|<br>)+$/g, '');
      if (plain(x).trim() || x.indexOf('mention') >= 0) out.push(block(t, x, extra));
    };
    var flush = function () { if (buf) { push('p', buf.innerHTML); buf = null; } };
    var tableRows = function (tb) {
      var trs = Array.prototype.slice.call(tb.rows || []);
      if (trs.length > MAX.rows || trs.some(function (tr) { return tr.cells.length > MAX.cols; })) out.cut = true;
      var rows = trs.slice(0, MAX.rows).map(function (tr) {
        return Array.prototype.slice.call(tr.cells).slice(0, MAX.cols).map(function (td) { return sanitize(td.innerHTML.replace(/[ \t\n\r\f]+/g, ' ')).replace(/(<br>)+/g, ' ').trim(); });
      }).filter(function (r) { return r.length; });
      var n = rows.length ? Math.max.apply(null, rows.map(function (r) { return r.length; })) : 0;
      rows.forEach(function (r) { while (r.length < n) r.push(''); });
      return rows;
    };
    function list(el, depth, kind) {
      Array.prototype.forEach.call(el.children, function (li) {
        if (li.tagName !== 'LI') { walk(li, depth); return; }
        var own = li.cloneNode(true);
        Array.prototype.forEach.call(own.querySelectorAll('ul,ol'), function (x) { x.parentNode.removeChild(x); });
        var box = own.querySelector('input[type="checkbox"]'), txt = (own.textContent || '').replace(/^\s+/, '');
        var role = li.getAttribute('role') === 'checkbox' || li.hasAttribute('aria-checked');
        var ex = depth ? { i: Math.min(8, depth) } : {};
        var mk = /^(\[[ xX]\]|[☐☑✓✔])\s*/.exec(txt);
        if (box || role || mk) {
          if (box) box.parentNode.removeChild(box);
          var inner = own.innerHTML;
          if (mk) inner = inner.replace(/^(\s|<[^>]+>)*?(\[[ xX]\]|[☐☑✓✔])\s*/, function (all) { return all.replace(/(\[[ xX]\]|[☐☑✓✔])\s*$/, ''); });
          var on = box ? (box.checked || box.hasAttribute('checked')) : role ? li.getAttribute('aria-checked') === 'true' : /[xX☑✓✔]/.test(mk[1]);
          push('todo', inner, Object.assign({ c: !!on }, ex));
        } else push(kind, own.innerHTML, ex);
        Array.prototype.forEach.call(li.children, function (c) { if (c.tagName === 'UL' || c.tagName === 'OL') list(c, depth + 1, c.tagName === 'OL' ? 'ol' : 'ul'); });
      });
    }
    function walk(node, depth) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) { if (n.nodeValue.trim() || buf) { buf = buf || document.createElement('div'); buf.appendChild(document.createTextNode(n.nodeValue)); } return; }
        if (n.nodeType !== 1) return;
        var tag = n.tagName.toUpperCase();
        if (SKIP_TAGS[tag]) return;
        // Lo que va en línea (negrita, enlaces…) se junta en un párrafo; si dentro hay bloques (Google Docs lo envuelve
        // todo en un <b>), se entra
        if (INLINE_TAGS[tag] && !n.querySelector(BLOCK_SEL)) { buf = buf || document.createElement('div'); buf.appendChild(n.cloneNode(true)); return; }
        if (INLINE_TAGS[tag]) { walk(n, depth); return; }
        flush();
        if (/^H[1-6]$/.test(tag)) push(tag === 'H1' ? 'h1' : tag === 'H2' ? 'h2' : 'h3', n.innerHTML);
        else if (tag === 'UL' || tag === 'OL') list(n, depth, tag === 'OL' ? 'ol' : 'ul');
        else if (tag === 'BLOCKQUOTE') { if (n.querySelector('p,div,ul,ol,h1,h2,h3')) { var before = out.length; walk(n, depth); flush(); for (var q = before; q < out.length; q++) if (out[q].t === 'p') out[q].t = 'quote'; } else push('quote', n.innerHTML); }
        else if (tag === 'PRE') out.push(block('code', escapeHtml((n.textContent || '').replace(/\n$/, ''))));
        else if (tag === 'HR') out.push(block('hr'));
        else if (tag === 'TABLE') { var rows = tableRows(n); if (rows.length) out.push(block('table', '', { rows: rows, head: !!n.querySelector('th') || rows.length > 1 })); }
        else if (tag === 'IMG') { var u = n.getAttribute('src') || ''; if (/^https:\/\//.test(u)) out.push(block('img', escapeHtml(n.getAttribute('alt') || ''), { src: u })); }
        else if (tag === 'P' || tag === 'LI' || tag === 'DT' || tag === 'DD' || tag === 'FIGCAPTION') { if (n.querySelector(BLOCK_SEL)) walk(n, depth); else push('p', n.innerHTML); }
        else walk(n, depth);
      });
    }
    walk(doc.body, 0);
    flush();
    return out;
  }

  /* ---------- Copiar bloques: Markdown (texto) y HTML (para Docs, Word o el correo) ---------- */
  /** Una celda, en una sola línea (sin eso, la tabla se rompe) */
  function mdCell(text) { return text.replace(/\|/g, '\\|').replace(/\n/g, '<br>'); }
  /** Unas líneas de Markdown en un texto, sin dos en blanco seguidas (un bloque de código va en una sola, tal y como está) */
  function mdText(lines) { return lines.filter(function (l, i) { return l || lines[i - 1]; }).join('\n').trim(); }
  /** Unos bloques → líneas de Markdown */
  function blocksMarkdown(list) {
    var lines = [], n = 0;
    (list || []).forEach(function (b, i) {
      var pad = new Array((b.i || 0) + 1).join('  '), x = toInlineMd(b.x || '');
      n = b.t === 'ol' ? (i > 0 && list[i - 1].t === 'ol' && (list[i - 1].i || 0) === (b.i || 0) ? n + 1 : 1) : 0;
      switch (b.t) {
        case 'h1': lines.push('', '## ' + x); break;
        case 'h2': lines.push('', '### ' + x); break;
        case 'h3': lines.push('', '#### ' + x); break;
        case 'ul': lines.push(pad + '- ' + x); break;
        case 'ol': lines.push(pad + n + '. ' + x); break;
        case 'todo': lines.push(pad + '- [' + (b.c ? 'x' : ' ') + '] ' + x); break;
        case 'toggle': lines.push(pad + '- ' + x); break;
        case 'quote': lines.push(pad + '> ' + x); break;
        case 'callout': lines.push('> **' + x + '**'); break;
        case 'code': var src = plain(b.x), f = '```'; while (src.indexOf(f) >= 0) f += '`'; lines.push(f + (b.l || '') + '\n' + src + '\n' + f); break;
        case 'hr': lines.push('---'); break;
        case 'table': (b.rows || []).forEach(function (r, ri) { lines.push('| ' + r.map(function (cell) { return mdCell(toInlineMd(cell)); }).join(' | ') + ' |'); if (ri === 0) lines.push('|' + r.map(function () { return ' --- '; }).join('|') + '|'); }); break;
        case 'img': lines.push('![' + (plain(b.x) || b.n || '') + '](' + (/^https/.test(b.src || '') ? b.src : W.t('Imagen').toLowerCase()) + ')'); break;
        case 'file': if (b.n) lines.push(pad + '[' + W.t('Archivo: {name}', { name: b.n }) + ']'); break;
        case 'bookmark': lines.push('[' + (plain(b.x) || b.url) + '](' + b.url + ')'); break;
        case 'page': var sm = meta(b.ref); lines.push(pad + '- ' + (sm ? (sm.title || W.t('Sin título')) : W.t('Página'))); break;
        case 'db': var dm = meta(b.ref); if (dm) lines.push('', '**' + (dm.title || W.t('Base de datos')) + '**', dbMarkdown(dm.id)); break;
        case 'task': var t = W.State.find(b.ref); lines.push(pad + '- [' + (t && t.done ? 'x' : ' ') + '] ' + (t ? t.text : W.t('Tarea'))); break;
        default: if (x) lines.push(pad + x);
      }
    });
    return lines;
  }
  /**
   * Unos bloques → HTML sencillo. Dentro van los bloques tal cual (o `embed`, si se da), para pegarlos en otra página
   * sin perder nada.
   */
  function blocksHtml(list, embed) {
    var out = [], open = null;
    var close = function () { if (open) { out.push('</' + open + '>'); open = null; } };
    var li = function (tag, inner) { if (open !== tag) { close(); out.push('<' + tag + '>'); open = tag; } out.push('<li>' + inner + '</li>'); };
    (list || []).forEach(function (b) {
      var x = b.x || '';
      if (b.t === 'ul' || b.t === 'toggle') return li('ul', x);
      if (b.t === 'page') { var pm = meta(b.ref); return li('ul', escapeHtml(pm ? pm.title || W.t('Sin título') : W.t('Página'))); }
      if (b.t === 'ol') return li('ol', x);
      if (b.t === 'todo') return li('ul', (b.c ? '☑ ' : '☐ ') + x);
      if (b.t === 'task') { var t = W.State.find(b.ref); return li('ul', (t && t.done ? '☑ ' : '☐ ') + escapeHtml(t ? t.text : W.t('Tarea'))); }
      close();
      switch (b.t) {
        case 'h1': case 'h2': case 'h3': out.push('<' + b.t + '>' + x + '</' + b.t + '>'); break;
        case 'quote': case 'callout': out.push('<blockquote>' + x + '</blockquote>'); break;
        case 'code': out.push('<pre><code>' + x + '</code></pre>'); break;
        case 'hr': out.push('<hr>'); break;
        case 'table': out.push('<table>' + (b.rows || []).map(function (r, ri) { var c = ri === 0 && b.head !== false ? 'th' : 'td'; return '<tr>' + r.map(function (v) { return '<' + c + '>' + v + '</' + c + '>'; }).join('') + '</tr>'; }).join('') + '</table>'); break;
        case 'img': if (/^https:\/\//.test(b.src || '')) out.push('<p><img src="' + escapeHtml(b.src) + '" alt="' + escapeHtml(plain(x)) + '"></p>'); break;
        case 'bookmark': if (b.url) out.push('<p><a href="' + escapeHtml(b.url) + '">' + (x || escapeHtml(b.url)) + '</a></p>'); break;
        case 'file': if (b.n) out.push('<p>' + escapeHtml(W.t('Archivo: {name}', { name: b.n })) + '</p>'); break;
        case 'db': var dm = meta(b.ref); if (dm) out.push('<p><b>' + escapeHtml(dm.title || W.t('Base de datos')) + '</b></p>'); break;
        default: if (x) out.push('<p>' + x + '</p>');
      }
    });
    close();
    var json = JSON.stringify(embed || list || []), data = '';
    if (json.length < 1500000) { try { data = btoa(unescape(encodeURIComponent(json))); } catch (e) { data = ''; } }
    return '<div' + (data ? ' data-whider-blocks="' + data + '"' : '') + '>' + out.join('') + '</div>';
  }
  /** Página → Markdown */
  function toMarkdown(id, depth) {
    var m = meta(id); if (!m) return '';
    var c = content(id), lines = ['# ' + (m.title || W.t('Sin título')), ''].concat(m.kind === 'db' ? [dbMarkdown(id), ''] : [], blocksMarkdown(c.blocks));
    // (De una base de datos, solo las filas con algo escrito dentro: lo demás ya está en la tabla)
    if ((depth || 0) < 1) children(id).forEach(function (ch) { if (ch.kind === 'page' && !c.blocks.some(function (b) { return b.ref === ch.id; }) && (m.kind !== 'db' || content(ch.id).blocks.length)) lines.push('', toMarkdown(ch.id, (depth || 0) + 1).trim()); });
    return mdText(lines) + '\n';
  }
  function dbMarkdown(dbId) {
    var list = dbCells(dbId).map(function (r) { return '| ' + r.map(mdCell).join(' | ') + ' |'; });
    if (list.length) list.splice(1, 0, '|' + meta(dbId).db.props.map(function () { return ' --- '; }).join('|') + '|');
    return list.join('\n');
  }
  /** Una base de datos como filas de texto: la primera, los nombres de las propiedades */
  function dbCells(dbId) {
    var m = meta(dbId); if (!m || !m.db) return [];
    var props = m.db.props;
    return [props.map(function (p) { return p.name; })].concat(rows(dbId).map(function (r) { return props.map(function (p) { return String(propText(r, p)); }); }));
  }

  /* ---------- Una página para otra persona (compartirla en un chat) ---------- */
  /**
   * Lo que se envía de una página: sus bloques como están, menos lo que solo existe en la cuenta de quien la comparte. Una mención queda
   * en texto; una tarea, en una casilla; una base de datos, en una tabla; y de una foto, un archivo o una subpágina va el nombre →
   * { b: los bloques (JSON), md: lo mismo en Markdown para las versiones anteriores, left: cuántas de esas cosas se quedan }
   */
  function forShare(id) {
    var m = meta(id), left = 0, list = [], here = {};
    var add = function (t, x, b, extra) { list.push(block(t, x, Object.assign(b && b.i ? { i: b.i } : {}, extra))); };
    var cells = function (dbId) {
      var got = tables(dbCells(dbId).map(function (r) { return r.map(escapeHtml); }));
      if (got.cut) left++;
      list.push.apply(list, got);
      left += rows(dbId).filter(function (r) { return content(r.id).blocks.length; }).length;
    };
    if (m.kind === 'db') cells(id);
    content(id).blocks.forEach(function (b) {
      var o = b.ref ? (b.t === 'task' ? W.State.find(b.ref) : meta(b.ref)) : null;
      if (o) here[b.ref] = 1;
      if (b.t === 'task') add('todo', escapeHtml(o ? o.text : W.t('Tarea')), b, { c: !!(o && o.done) });
      else if (b.t === 'page') { if (o) { left++; add('p', escapeHtml(o.title || W.t('Sin título')), b); } }
      else if (b.t === 'db') { if (o) { add('p', '<b>' + escapeHtml(o.title || W.t('Base de datos')) + '</b>', b); cells(o.id); } }
      else if (b.t === 'file' || (b.t === 'img' && !/^https:/.test(b.src || ''))) {
        if (!b.f && !b.src) return;
        left++;
        var name = b.t === 'img' && plain(b.x) || b.n;
        add('p', escapeHtml(b.t === 'file' ? '[' + W.t('Archivo: {name}', { name: name || '' }) + ']' : name ? '[' + W.t('Foto: {name}', { name: name }) + ']' : '[' + W.t('Foto') + ']'), b);
      } else {
        var c = Object.assign({}, b, b.x ? { x: noMentions(b.x) } : {}, b.rows ? { rows: b.rows.map(function (r) { return r.map(noMentions); }) } : {});
        list.push(c);
      }
    });
    // Las subpáginas que cuelgan de ella sin estar puestas en el texto (las filas de una base de datos ya se han contado)
    if (m.kind !== 'db') left += children(id).filter(function (c) { return !here[c.id]; }).length;
    var md = mdText(blocksMarkdown(list).map(function (l) { return l.replace(/^#(#{1,3} )/, '$1'); }));
    return {
      b: JSON.stringify(list.map(function (b) { b = Object.assign({}, b); delete b.id; delete b.at; return b; })),
      md: md.length > 20000 ? md.slice(0, 19990) + '\n\n[…]' : md,
      left: left
    };
  }
  /** Un texto con formato, con sus menciones en texto normal (llevan a páginas, tareas o personas de quien lo escribió) */
  function noMentions(html) {
    if (!html || html.indexOf('mention') < 0) return html;
    tpl.innerHTML = html;
    Array.prototype.forEach.call(tpl.content.querySelectorAll('.mention'), function (e) { e.parentNode.replaceChild(document.createTextNode(e.textContent), e); });
    return tpl.innerHTML;
  }
  /** Una página que llega en un mensaje (forShare) → bloques nuevos. Si viene de una versión anterior, solo trae su Markdown */
  function fromShare(r) {
    var list = null;
    try { list = JSON.parse(r.b); } catch (e) { /* de una versión anterior */ }
    if (!Array.isArray(list)) return fromFile(r.md).blocks;
    return list.map(function (b) {
      if (!b || !BLOCKS[b.t] || /^(page|db|task|file)$/.test(b.t) || (b.t === 'img' && !/^https:/.test(b.src))) return null;
      b = Object.assign({}, b, { id: newId('b'), at: Date.now() });
      delete b.f;
      return cleanBlock(b);
    }).filter(Boolean);
  }

  /* ---------- Consultas ---------- */
  function alive(m) { return m && !m.trash; }
  function all(opts) {
    opts = opts || {};
    return Object.keys(idx.items).map(function (k) { return idx.items[k]; }).filter(function (m) {
      if (opts.trash) return !!m.trash;
      if (!alive(m)) return false;
      if (opts.team !== undefined && (m.team || null) !== opts.team) return false;
      return true;
    });
  }
  function isRow(m) { var p = m && m.parent ? meta(m.parent) : null; return !!(p && p.kind === 'db'); }
  /**
   * La página madre, o null si no tiene o ya no existe. Si dos dispositivos mueven a la vez una página dentro de la otra,
   * se contienen en círculo: la de id menor (la misma en todos) pasa al nivel de arriba y se siguen viendo las dos.
   */
  function up(m) {
    var p = m.parent ? meta(m.parent) : null, first = m.id, seen = {};
    for (var x = p; x && !seen[x.id]; x = x.parent ? meta(x.parent) : null) {
      if (x === m) return first === m.id ? null : p;
      seen[x.id] = 1;
      if (x.id < first) first = x.id;
    }
    return p;
  }
  /** Las páginas de dentro; sin `parent`, las del nivel de arriba, con las que se quedaron sin madre (otro dispositivo la borró) */
  function children(parent, team) {
    return all().filter(function (m) {
      if (team !== undefined && (m.team || null) !== (team || null)) return false;
      if (parent) return m.parent === parent && !!up(m);
      var p = up(m);
      return !p || !!p.trash;
    }).sort(function (a, b) { return a.order - b.order || a.cat - b.cat; });
  }
  function path(id) {
    var out = [], m = meta(id);
    while (m && out.length < 20) { out.unshift(m); m = up(m); }
    return out;
  }
  function title(m) { m = typeof m === 'string' ? meta(m) : m; return m ? (m.title || (m.kind === 'db' ? W.t('Base de datos sin título') : W.t('Sin título'))) : W.t('Página'); }
  function descendants(id) {
    var out = [], walk = function (pid) { all({}).concat(all({ trash: true })).forEach(function (m) { if (m.parent === pid && up(m) && out.indexOf(m) < 0) { out.push(m); walk(m.id); } }); };
    walk(id);
    return out;
  }

  /* ---------- Bases de datos ---------- */
  function rows(dbId) { return children(dbId); }
  function getProp(dbId, propId) { var m = meta(dbId); if (!m || !m.db) return null; for (var i = 0; i < m.db.props.length; i++) if (m.db.props[i].id === propId) return m.db.props[i]; return null; }
  function optName(p, id) { var o = (p.opts || []).filter(function (x) { return x.id === id; })[0]; return o ? o.name : ''; }
  function propValue(row, p) {
    if (p.type === 'title') return row.title || '';
    if (p.type === 'created') return row.cat;
    if (p.type === 'updated') return Math.max(row.at, row.cv || 0);
    var v = row.props[p.id], known = function (id) { return (p.opts || []).some(function (o) { return o.id === id; }); };
    // Una opción que ya no existe (se ha quitado de la lista) no se ve en ningún sitio: tampoco cuenta como un valor
    if (p.type === 'select' || p.type === 'status') return known(v) ? v : null;
    if (p.type === 'multi') return (Array.isArray(v) ? v : []).filter(known);
    // En una página de equipo, «me» (así se guardaba hasta la 2.3.5) sería cada uno para sí mismo: se lee como quien creó la fila
    if (p.type === 'person' && v === 'me' && row.team) return row.by || v;
    return v;
  }
  function propText(row, p) {
    var v = propValue(row, p);
    if (v == null || v === '') return '';
    switch (p.type) {
      case 'select': case 'status': return optName(p, v);
      case 'multi': return (Array.isArray(v) ? v : []).map(function (x) { return optName(p, x); }).filter(Boolean).join(', ');
      case 'date': return typeof v === 'string' ? U.fmtShort(v) : '';
      case 'check': return v ? W.t('Sí') : W.t('No');
      case 'number': return fmtNumber(v, p.fmt);
      case 'created': case 'updated': return U.fmtShort(U.ymd(new Date(v)));
      case 'person': return personName(v, row.team);
      default: return String(v);
    }
  }
  function fmtNumber(v, fmt) {
    if (typeof v !== 'number') return '';
    var s = v.toLocaleString(W.I18n.locale, { maximumFractionDigits: 2 });
    return fmt === 'euro' ? s + ' €' : fmt === 'percent' ? s + ' %' : s;
  }
  function isMe(v) { return v === 'me' || (!!v && v === me()); }
  /** El nombre de alguien: tú, un contacto o, en las páginas de un equipo, quien esté en él */
  function personName(v, team) {
    if (!v) return '';
    if (isMe(v)) return myName() || W.t('Yo');
    var f = W.State.social && W.State.social.friends[v], t = team && W.People ? W.People.team(team) : null;
    return (f && f.name) || (t && t.members && t.members[v]) || (f ? W.t('Contacto') : W.t('Persona'));
  }
  /** Para buscar sin fijarse en mayúsculas ni tildes: «reunion» encuentra «Reunión» */
  function fold(s) { return W.Parse && W.Parse.fold ? W.Parse.fold(String(s == null ? '' : s)) : String(s == null ? '' : s).toLowerCase(); }
  var collator = null;
  /** Cuál va antes: los textos, como en las tablas (sin fijarse en tildes ni mayúsculas, y «10» después de «9») */
  function cmp(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return a < b ? -1 : a > b ? 1 : 0;
    if (!collator) collator = new Intl.Collator(W.I18n.lang, { numeric: true, sensitivity: 'base' });
    return collator.compare(a, b);
  }
  function sortKey(row, p) {
    var v = propValue(row, p);
    if (p.type === 'select' || p.type === 'status') { var i = (p.opts || []).map(function (o) { return o.id; }).indexOf(v); return i < 0 ? null : i; }
    if (p.type === 'multi') return v.length ? optName(p, v[0]) : null;
    if (p.type === 'check') return v ? 0 : 1;
    if (p.type === 'person') return personName(v, row.team) || null;
    return v === '' ? null : v;
  }
  function matches(row, f, db) {
    var p = null; for (var i = 0; i < db.props.length; i++) if (db.props[i].id === f.p) p = db.props[i];
    if (!p) return true;
    var v = propValue(row, p), empty = v == null || v === '' || (Array.isArray(v) && !v.length);
    // «Creada» y «Editada» son un instante; los filtros hablan de días
    if (p.type === 'created' || p.type === 'updated') v = U.ymd(new Date(v));
    switch (f.op) {
      case 'empty': return empty;
      case 'notempty': return !empty;
      case 'checked': return !!v;
      case 'unchecked': return !v;
      case 'is': return p.type === 'multi' ? v.indexOf(f.v) >= 0 : v === f.v || (p.type === 'person' && isMe(v) && isMe(f.v));
      case 'not': return p.type === 'multi' ? v.indexOf(f.v) < 0 : v !== f.v;
      case 'contains': return fold(propText(row, p)).indexOf(fold(f.v)) >= 0;
      case 'before': return typeof v === 'string' && f.v && v < f.v;
      case 'after': return typeof v === 'string' && f.v && v > f.v;
      case 'today': return v === U.today();
      case 'week': return typeof v === 'string' && v >= U.today() && v <= U.addDays(U.today(), 7);
      case 'overdue': return typeof v === 'string' && v < U.today();
      case 'gt': return typeof v === 'number' && v > Number(f.v);
      case 'lt': return typeof v === 'number' && v < Number(f.v);
      default: return true;
    }
  }
  /** Filas de una vista: filtradas, ordenadas y (si toca) agrupadas */
  function viewRows(dbId, view, q) {
    var m = meta(dbId); if (!m || !m.db) return [];
    var db = m.db, list = rows(dbId);
    (view && view.filter || []).forEach(function (f) { list = list.filter(function (r) { return matches(r, f, db); }); });
    if (q) { q = fold(q); list = list.filter(function (r) { return db.props.some(function (p) { return fold(propText(r, p)).indexOf(q) >= 0; }); }); }
    var sorts = view && view.sort && view.sort.length ? view.sort : [];
    if (sorts.length) list.sort(function (a, b) {
      for (var i = 0; i < sorts.length; i++) {
        var p = getProp(dbId, sorts[i].p); if (!p) continue;
        var x = sortKey(a, p), y = sortKey(b, p), c = x == null || y == null ? 0 : cmp(x, y);
        if ((x == null) !== (y == null)) return x == null ? 1 : -1; // las vacías, al final, como en las tablas
        if (c) return c * sorts[i].d;
      }
      return a.order - b.order;
    });
    return list;
  }
  function groups(dbId, view, list) {
    var p = view && view.group ? getProp(dbId, view.group) : null;
    if (!p) return [{ id: null, name: '', rows: list }];
    var out = [];
    if (p.type === 'check') {
      out = [{ id: true, name: W.t('Hecho'), rows: [] }, { id: false, name: W.t('Sin hacer'), rows: [] }];
      list.forEach(function (r) { (r.props[p.id] ? out[0] : out[1]).rows.push(r); });
      return out;
    }
    out = (p.opts || []).map(function (o) { return { id: o.id, name: o.name, tone: o.tone, rows: [] }; });
    var none = { id: null, name: W.t('Sin {name}', { name: W.I18n.lang === 'en' ? p.name : p.name.toLowerCase() }), rows: [] };
    list.forEach(function (r) {
      var v = propValue(r, p), key = p.type === 'multi' ? v[0] : v;
      var g = out.filter(function (x) { return x.id === key; })[0];
      (g || none).rows.push(r);
    });
    out.push(none);
    return out;
  }
  function newDb(title, parent, opts) {
    opts = opts || {};
    var stId = 'p_estado';
    var db = {
      props: [
        { id: 'title', name: W.t('Nombre'), type: 'title' },
        { id: stId, name: W.t('Estado'), type: 'status', opts: [{ id: 'o_todo', name: W.t('Sin empezar'), tone: 0, group: 'todo' }, { id: 'o_doing', name: W.t('En curso'), tone: 2, group: 'doing' }, { id: 'o_done', name: W.t('Hecho'), tone: 4, group: 'done' }] },
        { id: 'p_fecha', name: W.t('Fecha'), type: 'date' },
        { id: 'p_tags', name: W.t('Etiquetas'), type: 'multi', opts: [] }
      ],
      views: [
        { id: 'v_table', name: W.t('Tabla'), type: 'table' },
        { id: 'v_board', name: W.t('Tablero'), type: 'board', group: stId },
        { id: 'v_cal', name: W.t('Calendario'), type: 'calendar', date: 'p_fecha' }
      ]
    };
    if (opts.db) db = opts.db;
    return Pages.create({ title: title || '', parent: parent || null, kind: 'db', db: db, icon: opts.icon || 'database', team: opts.team || null });
  }

  /* ---------- Plantillas ---------- */
  function mention(type, id, label) { return '<span class="mention" data-' + type + '="' + id + '" contenteditable="false">' + escapeHtml(label) + '</span>'; }
  var TEMPLATES = [
    { id: 'blank', name: W.t('Página en blanco'), icon: 'page', desc: W.t('Empieza desde cero'), build: function () { return { blocks: [] }; } },
    { id: 'meeting', name: W.t('Reunión'), icon: 'users', desc: W.t('Asistentes, temas, acuerdos y próximos pasos'), build: function () {
      var td = U.today();
      return { title: W.t('Reunión · {date}', { date: U.fmtShort(td) }), icon: 'users', blocks: [
        block('callout', '<b>' + W.t('Fecha:') + '</b> ' + mention('date', td, U.fmtDay(td)) + ' · <b>' + W.t('Lugar:') + '</b> ', { ic: 'calendar' }),
        block('h2', W.t('Asistentes')), block('ul', ''),
        block('h2', W.t('Temas')), block('ol', ''), block('ol', ''),
        block('h2', W.t('Notas')), block('p', ''),
        block('h2', W.t('Acuerdos')), block('todo', ''),
        block('h2', W.t('Próximos pasos')), block('todo', '')
      ] };
    } },
    { id: 'project', name: W.t('Proyecto'), icon: 'briefcase', desc: W.t('Objetivo, hitos y tablero de tareas'), build: function (page) {
      var db = newDb(W.t('Tareas del proyecto'), page.id, { team: page.team });
      return { title: W.t('Nuevo proyecto'), icon: 'briefcase', cover: 'rays', blocks: [
        block('callout', '<b>' + W.t('Objetivo:') + '</b> ' + W.t('describe en una frase qué quieres conseguir.'), { ic: 'target' }),
        block('h2', W.t('Hitos')), block('todo', W.t('Primer hito')), block('todo', W.t('Entrega final')),
        block('h2', W.t('Tareas')), block('db', '', { ref: db.id, view: 'v_board' }),
        block('h2', W.t('Recursos')), block('ul', '')
      ] };
    } },
    { id: 'journal', name: W.t('Diario'), icon: 'moon', desc: W.t('Cómo ha ido el día y qué has aprendido'), build: function () {
      var td = U.today();
      return { title: U.cap(U.fmtLong(td)), icon: 'moon', blocks: [
        block('h3', W.t('¿Cómo me siento?')), block('p', ''),
        block('h3', W.t('Tres cosas buenas de hoy')), block('ol', ''), block('ol', ''), block('ol', ''),
        block('h3', W.t('Qué he aprendido')), block('p', ''),
        block('h3', W.t('Mañana quiero…')), block('todo', '')
      ] };
    } },
    { id: 'class', name: W.t('Apuntes de clase'), icon: 'book', desc: W.t('Conceptos clave, resumen y dudas'), build: function () {
      return { title: W.t('Tema 1'), icon: 'book', blocks: [
        block('callout', '<b>' + W.t('Asignatura:') + '</b>  · <b>' + W.t('Fecha:') + '</b> ' + mention('date', U.today(), U.fmtDay(U.today())), { ic: 'book' }),
        block('h2', W.t('Conceptos clave')), block('toggle', W.t('Concepto 1')), block('p', '', { i: 1 }), block('toggle', W.t('Concepto 2')), block('p', '', { i: 1 }),
        block('h2', W.t('Resumen')), block('p', ''),
        block('h2', W.t('Dudas para preguntar')), block('todo', '')
      ] };
    } },
    { id: 'weekly', name: W.t('Plan semanal'), icon: 'calendar', desc: W.t('Un desplegable por día con sus tareas'), build: function () {
      var ws = W.State.settings.weekStart === 0 ? 0 : 1, td = U.today(), start = U.addDays(td, -((U.weekday(td) - ws + 7) % 7)), out = [block('callout', W.t('Prioridad de la semana:') + ' ', { ic: 'flag' })];
      for (var i = 0; i < 7; i++) { var d = U.addDays(start, i); out.push(block('toggle', '<b>' + U.cap(U.fmtDay(d)) + '</b>')); out.push(block('todo', '', { i: 1 })); }
      return { title: W.t('Semana del {date}', { date: U.fmtShort(start) }), icon: 'calendar', blocks: out };
    } },
    { id: 'reading', name: W.t('Lista de lectura'), icon: 'book', desc: W.t('Base de datos de libros con estado y nota'), build: function (page) {
      return { kind: 'db', title: W.t('Lista de lectura'), icon: 'book', db: {
        props: [{ id: 'title', name: W.t('Título'), type: 'title' }, { id: 'p_autor', name: W.t('Autor'), type: 'text' },
          { id: 'p_estado', name: W.t('Estado'), type: 'status', opts: [{ id: 'o_q', name: W.t('Pendiente'), tone: 0, group: 'todo' }, { id: 'o_r', name: W.t('Leyendo'), tone: 2, group: 'doing' }, { id: 'o_d', name: W.t('Leído'), tone: 4, group: 'done' }] },
          { id: 'p_nota', name: W.t('Nota'), type: 'select', opts: [{ id: 'o_1', name: '★', tone: 1 }, { id: 'o_2', name: '★★', tone: 2 }, { id: 'o_3', name: '★★★', tone: 3 }, { id: 'o_4', name: '★★★★', tone: 4 }] },
          { id: 'p_fin', name: W.t('Terminado'), type: 'date' }],
        views: [{ id: 'v_board', name: W.t('Por estado'), type: 'board', group: 'p_estado' }, { id: 'v_table', name: W.t('Todos'), type: 'table' }, { id: 'v_gal', name: W.t('Galería'), type: 'gallery' }]
      } };
    } },
    { id: 'roadmap', name: W.t('Hoja de ruta'), icon: 'flag', desc: W.t('Iniciativas por trimestre en un tablero'), build: function () {
      return { kind: 'db', title: W.t('Hoja de ruta'), icon: 'flag', db: {
        props: [{ id: 'title', name: W.t('Iniciativa'), type: 'title' },
          { id: 'p_q', name: W.t('Trimestre'), type: 'select', opts: [{ id: 'o_t1', name: 'T1', tone: 1 }, { id: 'o_t2', name: 'T2', tone: 2 }, { id: 'o_t3', name: 'T3', tone: 3 }, { id: 'o_t4', name: 'T4', tone: 4 }] },
          { id: 'p_estado', name: W.t('Estado'), type: 'status', opts: [{ id: 'o_idea', name: W.t('Idea'), tone: 0, group: 'todo' }, { id: 'o_plan', name: W.t('Planificada'), tone: 1, group: 'todo' }, { id: 'o_doing', name: W.t('En marcha'), tone: 2, group: 'doing' }, { id: 'o_done', name: W.t('Lanzada'), tone: 4, group: 'done' }] },
          { id: 'p_owner', name: W.t('Responsable'), type: 'person' }, { id: 'p_fecha', name: W.t('Fecha'), type: 'date' }],
        views: [{ id: 'v_board', name: W.t('Por trimestre'), type: 'board', group: 'p_q' }, { id: 'v_state', name: W.t('Por estado'), type: 'board', group: 'p_estado' }, { id: 'v_cal', name: W.t('Calendario'), type: 'calendar', date: 'p_fecha' }, { id: 'v_table', name: W.t('Tabla'), type: 'table' }]
      } };
    } },
    { id: 'wiki', name: W.t('Wiki del equipo'), icon: 'system', desc: W.t('Índice, normas y enlaces importantes'), build: function () {
      return { title: W.t('Wiki del equipo'), icon: 'system', cover: 'grid', blocks: [
        block('callout', W.t('Todo lo que el equipo necesita saber, en un solo sitio.'), { ic: 'info' }), block('toc'),
        block('h1', W.t('Cómo trabajamos')), block('ul', W.t('Horario y reuniones')), block('ul', W.t('Herramientas')),
        block('h1', W.t('Normas')), block('ol', ''),
        block('h1', W.t('Enlaces importantes')), block('bookmark', '', { url: '' })
      ] };
    } },
    { id: 'contacts', name: W.t('Contactos y clientes'), icon: 'users', desc: W.t('Una base de datos para seguir a cada cliente'), build: function () {
      return { kind: 'db', title: W.t('Clientes'), icon: 'users', db: {
        props: [{ id: 'title', name: W.t('Nombre'), type: 'title' }, { id: 'p_empresa', name: W.t('Empresa'), type: 'text' }, { id: 'p_mail', name: W.t('Correo'), type: 'url' },
          { id: 'p_fase', name: W.t('Fase'), type: 'status', opts: [{ id: 'o_lead', name: W.t('Contacto'), tone: 0, group: 'todo' }, { id: 'o_prop', name: W.t('Propuesta'), tone: 2, group: 'doing' }, { id: 'o_won', name: W.t('Cliente'), tone: 4, group: 'done' }] },
          { id: 'p_valor', name: W.t('Valor'), type: 'number', fmt: 'euro' }, { id: 'p_next', name: W.t('Próximo contacto'), type: 'date' }],
        views: [{ id: 'v_board', name: W.t('Embudo'), type: 'board', group: 'p_fase' }, { id: 'v_table', name: W.t('Todos'), type: 'table' }]
      } };
    } }
  ];

  /* ---------- Apuntes de versiones anteriores → páginas ---------- */
  function importNotes(again) {
    var notes = W.State.notes || [], n = 0;
    notes.forEach(function (note) {
      var id = ('pg_n' + String(note.id)).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 58);
      // Un apunte que vuelve de una copia de seguridad: también su página, aunque se hubiera borrado
      if (again && again[note.id] && !idx.items[id]) { delete idx.migrated[note.id]; delete idx.del[id]; if (W.PageSync) W.PageSync.revived(id); }
      if (idx.migrated[note.id] || idx.items[id] || idx.del[id]) { idx.migrated[note.id] = idx.migrated[note.id] || Date.now(); return; }
      var blocks = fromMarkdown(note.body);
      var list = note.listId ? W.State.getList(note.listId) : null;
      idx.items[id] = cleanMeta({ id: id, title: note.title || (blocks[0] ? plain(blocks[0].x).slice(0, 60) : W.t('Apunte')), icon: list && list.icon ? list.icon : 'page', parent: null, kind: 'page', order: lastOrder(null, null), fav: !!note.pinned, at: note.updatedAt || Date.now(), cat: note.createdAt || Date.now(), cv: note.updatedAt || Date.now(), src: 'note:' + note.id });
      cache[id] = { blocks: blocks, del: {} };
      writeContent(id); analyze(id);
      markDirty(id, 'meta'); markDirty(id, 'content');
      idx.migrated[note.id] = Date.now();
      n++;
    });
    if (n) { saveIndex(); emit('import'); }
    return n;
  }

  /* ---------- Búsqueda ---------- */
  /** Lo que se lee en un bloque: su texto, el nombre del archivo, la dirección del enlace y las celdas (las fórmulas, no) */
  function readable(b) {
    var cells = (b.rows || []).map(function (r) { return r.filter(function (c) { return !/^\s*=/.test(c); }).join(' '); }).join(' ');
    return [plain(b.x), b.n, b.url, plain(cells)].filter(Boolean).join(' ').trim();
  }
  /** ¿Se lee eso en alguna columna de esta fila? Por el nombre de la opción, no por su código; números y fechas, también como se guardan */
  function inColumns(row, q) {
    var db = row.parent && meta(row.parent);
    return !!(db && db.db) && db.db.props.some(function (p) {
      if (/^(title|check|created|updated)$/.test(p.type)) return false;
      return fold(propText(row, p) + (/^(number|date)$/.test(p.type) && row.props[p.id] != null ? ' ' + row.props[p.id] : '')).indexOf(q) >= 0;
    });
  }

  /* ---------- API ---------- */
  var Pages = {
    BLOCKS: BLOCKS, PROPS: PROPS, VIEWS: VIEWS, COVERS: COVERS, ICONS: ICONS, TEMPLATES: TEMPLATES, MAX: MAX,
    sanitize: sanitize, plain: plain, escape: escapeHtml, inlineMd: inlineMd, toInlineMd: toInlineMd, mention: mention,
    cleanBlock: cleanBlock, cleanMeta: cleanMeta, cleanContent: cleanContent, cleanDb: cleanDb,
    block: block, fromFile: fromFile, forShare: forShare, fromShare: fromShare, fromMarkdown: fromMarkdown, toMarkdown: toMarkdown, fromHtml: fromHtml, tableFromText: tableFromText,
    /** Unos bloques como Markdown (texto) y como HTML (para pegarlos en otras apps o en otra página) */
    blocksMarkdown: function (list) { return mdText(blocksMarkdown(list)); },
    blocksHtml: blocksHtml,
    subscribe: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (x) { return x !== fn; }); }; },
    index: function () { return idx; },
    checkTabs: checkTabs,

    /** La página madre, si se puede abrir (existe y no está en la papelera) → su id o null */
    above: function (m) { var p = m ? up(m) : null; return p && !p.trash ? p.id : null; },
    get: meta, content: content, title: title, all: all, children: children, path: path, isRow: isRow, descendants: descendants,
    count: function () { return all().filter(function (m) { return !isRow(m); }).length; },
    favorites: function () { return all().filter(function (m) { return m.fav; }).sort(function (a, b) { return a.order - b.order; }); },
    recent: function (n) { return all().filter(function (m) { return !isRow(m); }).sort(function (a, b) { return Math.max(b.at, b.cv) - Math.max(a.at, a.cv); }).slice(0, n || 8); },
    trash: function () { return all({ trash: true }).filter(function (m) { var p = up(m); return !p || !p.trash; }).sort(function (a, b) { return b.trash - a.trash; }); },
    backlinks: function (id) { return all().filter(function (m) { return m.id !== id && m.links.indexOf(id) >= 0 && m.parent !== id; }); },

    /** Búsqueda en títulos, en todo el texto de las páginas (también en las tablas) y en las columnas de las bases de datos */
    search: function (q, max) {
      q = fold(q).trim();
      if (!q) return [];
      var out = [];
      all().forEach(function (m) {
        var t = fold(m.title), score = t === q ? 100 : t.indexOf(q) === 0 ? 80 : t.indexOf(q) >= 0 ? 60 : 0, hit = '';
        if (!score) {
          var c = content(m.id);
          for (var i = 0; i < c.blocks.length; i++) {
            var p = readable(c.blocks[i]), k = fold(p).indexOf(q);
            if (k >= 0) { score = 30; hit = (k > 30 ? '…' : '') + p.slice(Math.max(0, k - 30), k + 70); break; }
          }
          if (!score && inColumns(m, q)) score = 20;
        }
        if (score) out.push({ page: m, score: score + (m.fav ? 5 : 0), hit: hit });
      });
      return out.sort(function (a, b) { return b.score - a.score || Math.max(b.page.at, b.page.cv) - Math.max(a.page.at, a.page.cv); }).slice(0, max || 30);
    },

    /** Crea una página: { title, parent, kind, icon, cover, blocks, props, db, team, template } */
    create: function (o) {
      o = o || {};
      var id = o.id && ID_RE.test(o.id) ? o.id : newId('pg');
      var parent = o.parent && meta(o.parent) ? o.parent : null;
      var team = o.team || (parent ? meta(parent).team : null) || null;
      var m = cleanMeta({ id: id, title: o.title || '', icon: o.icon || null, cover: o.cover || null, parent: parent, kind: o.kind || 'page', db: o.db, opts: o.opts || newPageOpts(),
        order: o.order != null ? o.order : lastOrder(parent, team), fav: !!o.fav, at: Date.now(), cat: Date.now(), cv: Date.now(), props: o.props || {}, team: team, by: me(), byName: myName() });
      idx.items[id] = m;
      cache[id] = { blocks: (o.blocks || []).map(cleanBlock).filter(Boolean), del: {} };
      if (o.template) {
        var tp = TEMPLATES.filter(function (x) { return x.id === o.template; })[0];
        if (tp) {
          var res = tp.build(m) || {};
          if (res.kind === 'db') { m.kind = 'db'; m.db = cleanDb(res.db); }
          if (res.title && !o.title) m.title = res.title;
          if (res.icon && !o.icon) m.icon = res.icon;
          if (res.cover && !o.cover) m.cover = res.cover;
          if (res.blocks) cache[id].blocks = res.blocks.map(cleanBlock).filter(Boolean);
        }
      }
      writeContent(id); analyze(id);
      markDirty(id, 'meta'); markDirty(id, 'content');
      delete idx.del[id];
      saveIndex();
      emit('create', id);
      return m;
    },
    /** Cambia la ficha de una página (título, icono, portada, favorita, opciones, propiedades…) */
    update: function (id, patch, opts) {
      var m = meta(id); if (!m) return null;
      var next = cleanMeta(Object.assign({}, m, patch, { id: id, at: Date.now() }));
      if (!next) return m;
      if (patch && patch.props) next.props = Object.assign({}, m.props, patch.props);
      var moved = (next.team || null) !== (m.team || null);
      Object.keys(next).forEach(function (k) { m[k] = next[k]; });
      markDirty(id, 'meta');
      // Al pasar a un equipo (o volver a tus páginas) el contenido se guarda también en su nuevo sitio:
      // si no, los demás recibían la página vacía (en la nube solo estaba en el sitio de antes)
      if (moved) markDirty(id, 'content');
      if (!opts || opts.save !== false) scheduleSave();
      emit((opts && opts.reason) || 'meta', id);
      return m;
    },
    setProp: function (rowId, propId, value) {
      var m = meta(rowId); if (!m) return;
      if (propId === 'title') { Pages.update(rowId, { title: String(value || '') }); return; }
      var props = Object.assign({}, m.props);
      if (value == null || value === '' || (Array.isArray(value) && !value.length)) delete props[propId]; else props[propId] = value;
      m.props = props; m.at = Date.now(); markDirty(rowId, 'meta'); scheduleSave(); emit('props', rowId);
    },
    /**
     * Guarda los bloques de una página (marca la hora de los que cambian). Si no cambia nada, no se toca nada (ni la
     * versión ni lo pendiente de subir). Con `opts.known` (los bloques que ha visto el editor), lo que el editor no
     * llegó a ver, porque llegó de otro dispositivo mientras estaba abierto, no se borra: se queda donde estaba.
     */
    setBlocks: function (id, blocks, opts) {
      var m = meta(id); if (!m) return;
      var c = content(id), before = {}, now = Date.now(), known = opts && opts.known;
      c.blocks.forEach(function (b) { before[b.id] = JSON.stringify(b); });
      var seen = {};
      var next = blocks.map(function (b) {
        var cb = cleanBlock(Object.assign({}, b));
        if (!cb) return null;
        var prev = before[cb.id];
        if (prev) { var pb = JSON.parse(prev); var at = pb.at; pb.at = 0; cb.at = 0; cb.at = JSON.stringify(pb) === JSON.stringify(cb) ? at : now; }
        else cb.at = now;
        seen[cb.id] = 1;
        return cb;
      }).filter(Boolean);
      if (known) {
        var pos = function (bid) { for (var j = 0; j < next.length; j++) if (next[j].id === bid) return j; return -1; };
        c.blocks.forEach(function (b, i) {
          if (seen[b.id] || known[b.id]) return;
          var at = 0;
          for (var k = i - 1; k >= 0; k--) { var j = pos(c.blocks[k].id); if (j >= 0) { at = j + 1; break; } }
          next.splice(at, 0, b); seen[b.id] = 1;
        });
      }
      var gone = Object.keys(before).filter(function (bid) { return !seen[bid]; });
      var changed = gone.length > 0 || next.length !== c.blocks.length || next.some(function (b, i) { return b.at === now || c.blocks[i].id !== b.id; });
      if (!changed) return;
      gone.forEach(function (bid) { c.del[bid] = now; });
      c.blocks = next;
      m.cv = now;
      writeContent(id); analyze(id);
      markDirty(id, 'content');
      scheduleSave();
      if (!opts || !opts.silent) emit((opts && opts.reason) || 'content', id);
      else if (W.PageSync) W.PageSync.schedule();
    },
    /** Aplica bloques ya fusionados (sincronización) sin marcar cambios */
    applyContent: function (id, c, cv) {
      var next = cleanContent(c), prev = cache[id] || content(id);
      var m = meta(id); if (m && cv) m.cv = Math.max(m.cv || 0, cv);
      if (JSON.stringify(next) === JSON.stringify(prev)) { scheduleSave(); return; }
      cache[id] = next;
      writeContent(id); analyze(id);
      scheduleSave();
      emit('remote', id);
    },
    /** Una ficha que llega de la nube (nombre, icono, sitio, papelera…): se queda la más reciente y las pantallas se enteran */
    applyMeta: function (m) {
      var c = cleanMeta(m); if (!c) return;
      if (idx.del[c.id] && idx.del[c.id] >= c.at) return;
      var cur = idx.items[c.id];
      if (cur) Object.keys(c).forEach(function (k) { cur[k] = c[k]; }); else idx.items[c.id] = c;
      scheduleSave();
      tell('index', c.id);
    },
    forget: function (id, ts) {
      delete idx.items[id]; delete cache[id]; delete idx.dirty[id];
      st().remove(PAGE_KEY + id);
      if (ts) idx.del[id] = ts;
      scheduleSave();
      tell('index', id);
    },
    move: function (id, parent, beforeId) {
      var m = meta(id); if (!m) return;
      if (parent && (parent === id || path(parent).some(function (p) { return p.id === id; }))) return;
      // Si se contenían en círculo, la que se veía arriba se queda arriba (si no, pasaría a estar dentro de esta)
      var top = path(id)[0];
      if (top !== m && meta(top.parent) && !up(top)) Pages.update(top.id, { parent: null }, { reason: 'move' });
      var team = parent ? meta(parent).team : m.team;
      var sib = children(parent, team).filter(function (x) { return x.id !== id; });
      var order;
      if (beforeId) {
        var i = sib.map(function (x) { return x.id; }).indexOf(beforeId);
        order = i < 0 ? lastOrder(parent, team) : (i === 0 ? sib[0].order - 1 : (sib[i - 1].order + sib[i].order) / 2);
      } else order = sib.length ? sib[sib.length - 1].order + 1 : 1;
      Pages.update(id, { parent: parent || null, order: order, team: team || null }, { reason: 'move' });
      if ((team || null) !== (m.team || null)) descendants(id).forEach(function (d) { Pages.update(d.id, { team: team || null }, { reason: 'move' }); });
    },
    /** A la papelera (con todo lo que tiene dentro) */
    remove: function (id) {
      var m = meta(id); if (!m) return;
      var ts = Date.now();
      [m].concat(descendants(id)).forEach(function (x) { if (!x.trash) { x.trash = ts; x.at = ts; markDirty(x.id, 'meta'); } });
      saveIndex(); emit('trash', id);
    },
    restore: function (id) {
      var m = meta(id); if (!m) return;
      var ts = m.trash;
      if (m.parent && meta(m.parent) && meta(m.parent).trash) m.parent = null;
      [m].concat(descendants(id)).forEach(function (x) { if (x.trash === ts || x === m) { x.trash = 0; x.at = Date.now(); markDirty(x.id, 'meta'); } });
      saveIndex(); emit('restore', id);
    },
    /**
     * Una página de una copia de seguridad. Si aquí ya no está (o está en la papelera), vuelve; si está, se juntan bloque
     * a bloque y se queda lo más reciente. Devuelve { back: ha vuelto, more: traía algo que aquí faltaba, lost: bloques
     * con contenido de la copia que aquí se borraron después } o null (no vale, o ahora es de un equipo).
     */
    revive: function (m, c) {
      m = cleanMeta(Object.assign({}, m, { team: null }));
      var now = Date.now(), cur = m && idx.items[m.id];
      if (!m || (cur && cur.team)) return null;
      var old = cleanContent(c), id = m.id;
      var filled = function (b) { return !!(b.f || b.src || b.url || b.ref || plain(b.x || '').trim() || (b.rows || []).some(function (r) { return r.some(function (v) { return plain(v).trim(); }); })); };
      if (!cur) {
        delete idx.del[id];
        m.at = now; m.cv = now;
        idx.items[id] = m;
        cache[id] = { blocks: old.blocks, del: {} };
        if (W.PageSync) W.PageSync.revived(id);
        writeContent(id); analyze(id);
        markDirty(id, 'meta'); markDirty(id, 'content');
        return { back: !m.trash, more: false, lost: [] };
      }
      var back = !!cur.trash && !m.trash, mine = content(id);
      // Una página que se quedó vacía después de la copia recupera lo que tenía
      var empty = !mine.blocks.some(filled) && old.blocks.some(filled);
      var mc = empty ? { blocks: old.blocks.map(function (b) { return Object.assign({}, b, { at: now }); }), del: {} }
        : W.PageSync.mergeContent({ blocks: mine.blocks, del: mine.del, cv: cur.cv || 1 }, { blocks: old.blocks, del: {}, cv: 0 });
      var more = JSON.stringify(mc.blocks) !== JSON.stringify(mine.blocks), have = {};
      mc.blocks.forEach(function (b) { have[b.id] = 1; });
      if ((m.at || 0) > cur.at) { var cv = cur.cv; takeMeta(id, m); cur.cv = cv; markDirty(id, 'meta'); }
      if (back) { cur.trash = 0; cur.at = now; markDirty(id, 'meta'); }
      if (more) {
        cache[id] = { blocks: mc.blocks, del: mc.del };
        cur.cv = now;
        writeContent(id); analyze(id);
        markDirty(id, 'content');
      }
      return { back: back, more: more, lost: old.blocks.filter(function (b) { return !have[b.id] && filled(b); }) };
    },
    /** Después de recuperar una copia: las páginas cuya página madre ya no está (o está en la papelera) pasan al nivel de arriba */
    afterRevive: function (ids) {
      ids.forEach(function (id) {
        var m = meta(id), p = m && m.parent ? meta(m.parent) : null;
        if (!m || m.trash || !m.parent || (p && !p.trash)) return;
        m.parent = null; m.at = Date.now(); markDirty(id, 'meta');
      });
      saveIndex(); emit('restore');
    },
    /** Borrado definitivo (desde la papelera). Lo que otro dispositivo le añadió dentro y no está en la papelera, se queda */
    destroy: function (id) {
      var page = meta(id), ids = [id], ts = Date.now();
      var walk = function (pid) {
        all({ trash: true }).concat(page && page.trash ? [] : all()).forEach(function (x) { if (x.parent === pid && up(x) && ids.indexOf(x.id) < 0) { ids.push(x.id); walk(x.id); } });
      };
      walk(id);
      ids.forEach(function (x) { var m = meta(x); if (W.PageSync && m) W.PageSync.removed(m); Pages.forget(x, ts); });
      saveIndex(); emit('destroy', id);
    },
    emptyTrash: function () { Pages.trash().forEach(function (m) { Pages.destroy(m.id); }); },
    duplicate: function (id, parent) {
      var m = meta(id); if (!m) return null;
      // Primero, los nombres nuevos de todo lo que tiene dentro: lo que enlazaba a una subpágina o a una base de datos suya, enlaza a su copia
      var tree = [m], ids = {};
      for (var i = 0; i < tree.length; i++) { ids[tree[i].id] = newId('pg'); tree = tree.concat(children(tree[i].id).filter(function (x) { return !ids[x.id]; })); }
      var link = function (html) { return html.replace(/(data-page=")([A-Za-z0-9_-]+)/g, function (all, pre, pid) { return pre + (ids[pid] || pid); }); };
      return tree.map(function (x, n) {
        return Pages.create({ id: ids[x.id], title: n ? x.title : W.t('{name} (copia)', { name: m.title || W.t('Sin título') }), parent: n ? ids[x.parent] : parent !== undefined ? parent : m.parent,
          kind: x.kind, icon: x.icon, cover: x.cover, db: x.db, props: x.props, team: x.team, opts: x.opts, order: n ? x.order : m.order + 0.01,
          blocks: content(x.id).blocks.map(function (b) {
            var c = Object.assign({}, b, { id: newId('b') });
            if (c.ref) c.ref = ids[c.ref] || c.ref;
            if (c.x) c.x = link(c.x);
            if (c.rows) c.rows = c.rows.map(function (r) { return r.map(link); });
            return c;
          }) });
      })[0];
    },
    newDb: newDb,

    /* Bases de datos */
    rows: rows, getProp: getProp, propValue: propValue, propText: propText, optName: optName, viewRows: viewRows, groups: groups, fmtNumber: fmtNumber, personName: personName, isMe: isMe,
    addRow: function (dbId, props, title) {
      var m = meta(dbId); if (!m) return null;
      return Pages.create({ parent: dbId, title: title || '', props: props || {}, team: m.team });
    },
    setDb: function (dbId, fn) {
      var m = meta(dbId); if (!m || !m.db) return;
      var db = JSON.parse(JSON.stringify(m.db));
      fn(db);
      Pages.update(dbId, { db: cleanDb(db) }, { reason: 'schema' });
    },
    /** Una propiedad más → su id, o null si ya tiene las que admite (MAX.props) */
    addProp: function (dbId, type, name) {
      var id = newId('p'), m = meta(dbId);
      if (m && m.db && m.db.props.length >= MAX.props) return null;
      Pages.setDb(dbId, function (db) { db.props.push({ id: id, name: name || PROPS[type].label, type: type, opts: [] }); });
      return id;
    },
    /** Una opción más en una propiedad → su id, o null si ya tiene las que admite (MAX.opts) */
    addOption: function (dbId, propId, name) {
      var oid = newId('o'), had = getProp(dbId, propId);
      if (had && (had.opts || []).length >= MAX.opts) return null;
      Pages.setDb(dbId, function (db) { db.props.forEach(function (p) { if (p.id === propId) { p.opts = p.opts || []; p.opts.push({ id: oid, name: String(name || W.t('Opción')).slice(0, 40), tone: p.opts.length % 5 }); } }); });
      return oid;
    },

    /* Plantillas y apuntes antiguos */
    importNotes: importNotes,
    fromTemplate: function (tplId, o) { return Pages.create(Object.assign({}, o || {}, { template: tplId })); },

    /* Sincronización */
    dirty: function () { return idx.dirty; },
    clean: function (id, flags) { if (!idx.dirty[id]) return; idx.dirty[id] &= ~flags; if (!idx.dirty[id]) delete idx.dirty[id]; scheduleSave(); },
    saveNow: saveIndex,
    /** Guarda ya lo que esté pendiente de guardar (al salir de la app) */
    flush: flushIndex,
    clearLocal: function () {
      Object.keys(idx.items).forEach(function (id) { st().remove(PAGE_KEY + id); });
      idx = cleanIndex(null); cache = {}; savedIds = {}; idxRaw = JSON.stringify(idx);
      clearTimeout(saveTimer); saveTimer = null;
      st().remove(IDX_KEY);
      if (W.PageSync && W.PageSync.reset) W.PageSync.reset();
      emit('reset');
    },
    resetAll: function () {
      var ts = Date.now();
      Object.keys(idx.items).forEach(function (id) { if (!idx.items[id].team) { if (W.PageSync) W.PageSync.removed(idx.items[id]); Pages.forget(id, ts); } });
      saveIndex(); emit('reset');
    },
    /** Sale de un equipo: se olvidan sus páginas en este dispositivo */
    dropTeam: function (sid) {
      Object.keys(idx.items).forEach(function (id) { if (idx.items[id].team === sid) Pages.forget(id); });
      saveIndex(); emit('team');
    }
  };

  W.Pages = Pages;
  // Apuntes de versiones anteriores: se convierten al arrancar y cuando lleguen de la nube
  importNotes();
  if (W.State && W.State.subscribe) W.State.subscribe(function (r) { if (r === 'sync' || r === 'notes' || r === 'purge') importNotes(); });
})(window.Whider);
