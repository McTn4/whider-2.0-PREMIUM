// @ts-check
/**
 * WHIDER · Lo que se guarda aparte: eventos, dibujos, avisos de cada tarea, categorías de las páginas, el Espacio…
 *
 * Una app instalada en otro dispositivo puede ser más antigua, y al guardar quita de los documentos de siempre (tareas, índice
 * del Cuaderno) lo que no conoce. Por eso lo nuevo va en documentos suyos, que las versiones de antes ni miran ni tocan:
 *
 *   users/{uid}/aparte/{doc}     { n, pack, at }   los elementos de un documento, en un texto JSON (un solo dato de índice)
 *   users/{uid}/aparte/indice    { pack, at }      el número (n) de cada documento. Solo se escucha este: dice cuáles han
 *                                                  cambiado y únicamente se descargan esos. En negativo, documento borrado
 *
 * Un documento es un conjunto de elementos con `id` y `at` (cuándo se cambió). Dos dispositivos se juntan elemento a elemento:
 * gana el cambio más reciente, también si es un borrado. Cada colección decide en qué documento va lo suyo (`part`): los
 * eventos, uno por año; los dibujos, uno por dibujo. Los pesados (`heavy`) se guardan aquí en IndexedDB y no en localStorage.
 *
 * Lo que un elemento lleve y esta versión no conozca se conserva: `clean` solo decide qué se usa, no qué se guarda. Por eso tiene
 * que devolver siempre todos sus campos (null si están vacíos): uno que no devuelva se quedaría como estaba.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var IDX = 'whider.aparte.v1', PRE = 'whider.aparte.', INDEX = 'indice', LIVE = 'aparte';
  var NAME = /^[a-z]{2,16}(-[A-Za-z0-9_]{1,60})?$/, ITEM = /^[A-Za-z0-9_|:.-]{1,120}$/;
  var PUSH_DELAY = 1500, KEEP_DEL = 180 * 86400000, TOO_BIG = 1000000;

  /**
   * @typedef {{ id: string, at: number, [k: string]: any }} Item
   * @typedef {{ n: number, items: Record<string, Item>, del: Record<string, number>, dirty: Record<string, number> }} Doc
   * @typedef {{ clean?: (raw: any) => any, part?: (item: any) => string, heavy?: boolean }} Spec
   */

  function F() { return W.Auth.sdk(); }
  function DB() { return W.Auth.db(); }
  function st() { return W.State.storage; }

  /* ---------- Documentos: leer, juntar y preparar ---------- */
  /** @returns {Doc} */
  function empty() { return { n: 0, items: {}, del: {}, dirty: {} }; }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  /** Un documento guardado (aquí o en la nube) tal cual, sin lo que no sea un elemento. @returns {Doc} */
  function parse(raw) {
    var d = empty(), o = raw;
    if (o && typeof o.pack === 'string') { try { o = Object.assign({ n: o.n }, JSON.parse(o.pack)); } catch (e) { o = null; } }
    if (!isObj(o)) return d;
    d.n = typeof o.n === 'number' && o.n > 0 ? Math.floor(o.n) : 0;
    (Array.isArray(o.items) ? o.items : []).forEach(function (x) { if (isObj(x) && ITEM.test(String(x.id || '')) && typeof x.at === 'number') d.items[x.id] = x; });
    ['del', 'dirty'].forEach(function (f) { if (isObj(o[f])) Object.keys(o[f]).forEach(function (k) { if (typeof o[f][k] === 'number') d[f][k] = o[f][k]; }); });
    return d;
  }
  function list(map) { return Object.keys(map).sort().map(function (k) { return map[k]; }); }
  function same(a, b) { return a === b || JSON.stringify(a) === JSON.stringify(b); }

  /**
   * Junta lo de aquí con lo de otro sitio (la nube u otra pestaña). Lo que aquí ya se había subido y allí ya no está es que se
   * quitó: no vuelve, aunque no quede su marca de borrado. → el documento junto, si cambia algo aquí (`here`) y si le falta algo
   * al otro lado (`there`).
   * @param {Doc} mine @param {Doc} other
   * @returns {{ doc: Doc, here: boolean, there: boolean }}
   */
  function merge(mine, other) {
    var out = empty(), here = false, there = false, ids = {}, old = Date.now() - KEEP_DEL;
    [mine.items, other.items, mine.del, other.del].forEach(function (m) { Object.keys(m).forEach(function (k) { ids[k] = 1; }); });
    Object.keys(ids).forEach(function (id) {
      var a = mine.items[id], b = other.items[id], da = mine.del[id] || 0, db = other.del[id] || 0, gone = Math.max(da, db), win;
      if (a && !b && !db && !mine.dirty[id] && mine.n > 0 && other.n >= mine.n) { here = true; return; }
      if (a && b) win = a.at > b.at ? a : b.at > a.at ? b : same(a, b) ? a : JSON.stringify(a) > JSON.stringify(b) ? a : b;
      else win = a || b;
      if (!win || gone >= win.at) {
        if (a) here = true;
        if (b) there = true;
        if (gone > old) { out.del[id] = gone; if (db !== gone) there = true; }
        return;
      }
      out.items[id] = win;
      if (!a || !same(a, win)) here = true;
      if (!b || !same(b, win)) { there = true; out.dirty[id] = mine.dirty[id] || win.at; }
    });
    Object.keys(mine.dirty).forEach(function (id) { if (out.del[id] && !(other.del[id] >= out.del[id])) out.dirty[id] = mine.dirty[id]; });
    out.n = Math.max(mine.n, other.n);
    return { doc: out, here: here, there: there };
  }
  function pack(d) { return JSON.stringify({ items: list(d.items), del: d.del }); }
  function packIndex(v) { return JSON.stringify(v); }
  function parseIndex(raw) {
    var out = {};
    if (!raw || typeof raw.pack !== 'string') return out;
    try { var o = JSON.parse(raw.pack); Object.keys(o).forEach(function (k) { if (NAME.test(k) && typeof o[k] === 'number') out[k] = o[k]; }); } catch (e) { /* ilegible: se rehace */ }
    return out;
  }

  /* ---------- En este dispositivo ---------- */
  /** @type {Record<string, Spec>} */
  var specs = {};
  /** @type {Record<string, Doc>} */
  var docs = {};
  /** `names`: los documentos que hay aquí · `heavy`: cuándo se guardó cada pesado (avisa a las otras pestañas) · `drop`: los que hay que borrar de la nube */
  var local = { names: {}, heavy: {}, drop: {}, synced: '' };
  var subs = [], holding = 0, told = null, cache = {};

  function specOf(name) { return specs[name.split('-')[0]] || null; }
  function heavy(name) { var s = specOf(name); return !!(s && s.heavy); }
  function tell(reason, name) {
    delete cache[name];
    if (holding) { (told = told || {})[name] = reason; return; }
    subs.forEach(function (fn) { try { fn(reason, name); } catch (e) { console.error(e); } });
  }
  function batch(fn) {
    holding++;
    try { return fn(); } finally {
      holding--;
      if (!holding && told) { var t = told; told = null; Object.keys(t).forEach(function (k) { tell(t[k], k); }); }
    }
  }
  function loadLocal() {
    var o = st().read(IDX);
    local = { names: {}, heavy: {}, drop: {}, synced: '' };
    if (!isObj(o)) return;
    ['names', 'heavy', 'drop'].forEach(function (f) { if (isObj(o[f])) Object.keys(o[f]).forEach(function (k) { if (NAME.test(k) && typeof o[f][k] === 'number') local[f][k] = o[f][k]; }); });
    local.synced = typeof o.synced === 'string' ? o.synced : '';
  }
  function saveLocal() {
    // Otra pestaña ha añadido o quitado documentos: se juntan
    if (st().foreign(IDX)) {
      var mine = local;
      loadLocal();
      ['names', 'heavy', 'drop'].forEach(function (f) { Object.keys(mine[f]).forEach(function (k) { if (!(local[f][k] >= mine[f][k]) && !(f === 'names' && local.drop[k])) local[f][k] = mine[f][k]; }); });
      local.synced = mine.synced || local.synced;
    }
    st().write(IDX, local);
  }
  /** El documento en memoria. Los ligeros se leen al pedirlos; los pesados tienen que estar abiertos (open). @returns {Doc} */
  function doc(name) {
    if (docs[name]) return docs[name];
    docs[name] = !heavy(name) && local.names[name] ? parse(st().read(PRE + name)) : empty();
    return docs[name];
  }
  /** Guarda un documento aquí. Si otra pestaña lo había cambiado, antes se junta con lo suyo */
  function save(name) {
    var d = docs[name];
    if (!d) return;
    if (!local.names[name]) { local.names[name] = Date.now(); saveLocal(); }
    if (heavy(name)) { saveHeavy(name); return; }
    if (st().foreign(PRE + name)) join(name, parse(st().read(PRE + name)));
    d = docs[name];
    st().write(PRE + name, { n: d.n, items: list(d.items), del: d.del, dirty: d.dirty });
  }
  /** Lo que ha guardado otra pestaña en este documento, junto con lo de aquí. → ¿le falta a ella algo de lo de aquí? */
  function join(name, other) {
    var mine = docs[name], m = merge(mine, other), dirty = Object.assign({}, mine.dirty, other.dirty);
    // Lo que la otra ya subió deja de estar pendiente
    if (other.n > mine.n) Object.keys(mine.dirty).forEach(function (id) { var a = mine.items[id], b = other.items[id]; if (!other.dirty[id] && (a ? b && b.at >= a.at : other.del[id])) delete dirty[id]; });
    m.doc.dirty = {};
    Object.keys(dirty).forEach(function (id) { if (m.doc.items[id] || m.doc.del[id]) m.doc.dirty[id] = dirty[id]; });
    docs[name] = m.doc;
    if (m.here) tell('tab', name); else delete cache[name];
    return m.there;
  }

  /* ---------- Los pesados, en IndexedDB ---------- */
  var idbp = null, writes = Promise.resolve(), memory = {};
  function idb() {
    if (idbp) return idbp;
    idbp = new Promise(function (resolve) {
      var q = null;
      try { q = window.indexedDB ? window.indexedDB.open('whider-aparte', 1) : null; } catch (e) { q = null; }
      if (!q) { resolve(null); return; }
      q.onupgradeneeded = function () { if (!q.result.objectStoreNames.contains('docs')) q.result.createObjectStore('docs'); };
      q.onsuccess = function () { var db = q.result; db.onversionchange = function () { db.close(); idbp = null; }; resolve(db); };
      q.onerror = function () { resolve(null); };
    });
    return idbp;
  }
  /** Una operación en el almacén → lo leído (o nada). Sin IndexedDB (ventanas privadas de algún navegador), en memoria */
  function inStore(mode, fn, plain) {
    return idb().then(function (db) {
      if (!db) return plain();
      return new Promise(function (resolve, reject) {
        var t = db.transaction('docs', mode), r = fn(t.objectStore('docs'));
        t.oncomplete = function () { resolve(r && r.result); };
        t.onerror = t.onabort = function () { reject(t.error || new Error('idb')); };
      });
    });
  }
  var writing = {};
  /** Guarda un pesado. Si aún se está guardando la vez anterior, al acabar se guarda otra vez con lo último */
  function saveHeavy(name) {
    if (writing[name]) { writing[name] = 2; return; }
    var d = docs[name];
    if (!d) return;
    writing[name] = 1;
    var raw = { n: d.n, items: list(d.items), del: d.del, dirty: d.dirty };
    writes = writes.then(function () {
      return inStore('readwrite', function (s) { return s.put(raw, name); }, function () { memory[name] = raw; });
    }).then(function () { if (local.names[name]) { local.heavy[name] = Date.now() + Math.random(); saveLocal(); } }, function (e) {
      if (W.Errors) W.Errors.record('Almacenamiento: no se pudo guardar un dibujo (' + ((e && e.name) || 'error') + ')', name.slice(0, 60), 'store');
    }).then(function () {
      var more = writing[name] === 2;
      delete writing[name];
      if (more && docs[name] && local.names[name]) saveHeavy(name); else unload(name);
    });
  }
  /** Los pesados que tiene abiertos alguna pantalla: los demás no se quedan en memoria */
  var kept = {};
  function unload(name) {
    var d = docs[name];
    if (!d || kept[name] || !heavy(name) || writing[name] || isDirty(name)) return;
    seenHeavy[name] = d.n;
    delete docs[name]; delete cache[name];
  }
  /** Abre un documento pesado (o lo vuelve a leer, si lo cambió otra pestaña) → Promise<Doc> */
  function open(name, again) {
    if (docs[name] && !again) return Promise.resolve(docs[name]);
    return inStore('readonly', function (s) { return s.get(name); }, function () { return memory[name]; }).catch(function () { return null; }).then(function (raw) {
      // (Si las dos han guardado a la vez, queda lo de la última: la que tiene algo que falta lo vuelve a guardar, ya junto)
      if (docs[name]) { if (again && raw && join(name, parse(raw))) saveHeavy(name); } else docs[name] = parse(raw);
      return docs[name];
    });
  }
  /** Quita un documento de este dispositivo */
  function forget(name) {
    delete docs[name]; delete cache[name]; delete local.names[name]; delete local.heavy[name]; delete memory[name];
    saveLocal();
    if (heavy(name)) writes = writes.then(function () { return inStore('readwrite', function (s) { return s.delete(name); }, function () { /* ya no está */ }); }).catch(function () { /* se intentará al limpiar */ });
    else st().remove(PRE + name);
    tell('gone', name);
  }

  /* ---------- Colecciones ---------- */
  function nameOf(col, item) { var s = specs[col]; return s.part ? col + '-' + s.part(item) : col; }
  function namesOf(col) { return Object.keys(local.names).filter(function (k) { return k.split('-')[0] === col; }).sort(); }
  /** Dónde está guardado ahora un elemento (puede no ser su sitio: un evento que se pasó a otro año) */
  function where(col, id) { return namesOf(col).filter(function (k) { return !!doc(k).items[id]; })[0] || null; }
  function put(name, item, when) {
    // Al volver algo borrado, su hora va después de la del borrado
    var d = doc(name), at = Math.max(when, (d.del[item.id] || 0) + 1);
    d.items[item.id] = Object.assign({}, d.items[item.id], item, { at: at });
    delete d.del[item.id];
    d.dirty[item.id] = at;
  }
  function take(name, id, at) {
    var d = doc(name);
    delete d.items[id];
    d.del[id] = at; d.dirty[id] = at;
  }
  /** La hora de un cambio: siempre después de lo que ya había, aunque el reloj vaya por detrás */
  function stamp(was) { return Math.max(Date.now(), ((was && was.at) || 0) + 1); }

  /**
   * Una colección de elementos sueltos.
   * @param {string} col @param {Spec} spec
   */
  function define(col, spec) {
    specs[col] = spec;
    // Lo que se carga con la app ya en marcha (el editor de dibujos): sus documentos aún no se habían mirado
    if (active) { heard = false; schedule(); }
    var clean = spec.clean || function (x) { return x; };
    /** Los de un documento, ya limpios. Se guardan hechos hasta que el documento cambia @returns {any[]} */
    function cleaned(name) {
      if (!cache[name]) cache[name] = list(doc(name).items).map(clean).filter(Boolean);
      return cache[name];
    }
    var Col = {
      name: col,
      /** Todos (o solo los de esas partes) */
      all: function (parts) {
        var names = parts ? parts.map(function (p) { return col + '-' + p; }).filter(function (k) { return local.names[k]; }) : namesOf(col);
        return names.length === 1 ? cleaned(names[0]).slice() : names.reduce(function (out, k) { return out.concat(cleaned(k)); }, /** @type {any[]} */ ([]));
      },
      get: function (id) { var k = where(col, id), raw = k && doc(k).items[id]; return raw ? clean(raw) : null; },
      /** Guarda un elemento (nuevo o entero). Devuelve cómo ha quedado, o null si no vale */
      put: function (item) {
        var c = clean(item);
        if (!c) return null;
        var was = where(col, c.id), name = nameOf(col, c), old = was ? doc(was).items[c.id] : null, at = stamp(old);
        if (was && was !== name) { take(was, c.id, at - 1); save(was); tell('change', was); }
        put(name, Object.assign({}, was !== name ? old : null, c), at);
        save(name); tell('change', name); schedule();
        return Col.get(c.id);
      },
      /** Cambia solo esos campos */
      patch: function (id, fields) { var x = Col.get(id); return x ? Col.put(Object.assign({}, x, fields, { id: id })) : null; },
      remove: function (id) {
        var k = where(col, id);
        if (!k) return false;
        take(k, id, stamp(doc(k).items[id]));
        save(k); tell('change', k); schedule();
        return true;
      },
      count: function () { return Col.all().length; }
    };
    return Col;
  }

  /**
   * Un documento pesado de una colección (un dibujo): se abre, se cambia y se borra entero.
   * @param {string} col @param {string} part
   */
  function sheet(col, part) {
    var name = col + '-' + part, clean = specs[col].clean || function (x) { return x; };
    return {
      name: name,
      open: function () { kept[name] = 1; return open(name).then(function () { return undefined; }); },
      close: function () { delete kept[name]; unload(name); },
      all: function () { return docs[name] ? list(docs[name].items).map(clean).filter(Boolean) : []; },
      /** ¿Está aquí entero? (en un dispositivo recién estrenado puede estar todavía bajando) */
      here: function () { return !!local.names[name]; },
      /** Añade o cambia unos y quita otros, de una vez */
      change: function (items, gone) {
        var d = doc(name);
        (items || []).forEach(function (x) { var c = clean(x); if (c) put(name, c, stamp(d.items[c.id])); });
        (gone || []).forEach(function (id) { if (d.items[id]) take(name, id, stamp(d.items[id])); });
        save(name); tell('change', name); schedule();
      },
      /** Lo que ocupa, en bytes (por lo alto) */
      size: function () { return docs[name] ? pack(docs[name]).length : 0; },
      drop: function () { dropDoc(name); }
    };
  }
  /** Borra un documento entero, aquí y en la nube */
  function dropDoc(name) {
    local.drop[name] = Date.now();
    forget(name);
    schedule();
  }

  /* ---------- La nube ---------- */
  var active = false, uid = null, cloud = {}, heard = false, running = null, again = false, timer = null, retryT = null, poll = null, tries = 0, lastRun = 0;
  var stat = { ok: 0, err: '', errAt: 0 };
  /** Los que la nube no acepta (demasiado grandes): no se insiste hasta que cambien */
  var bad = {};

  function ref(name) { return F().doc(DB(), 'users', uid, 'aparte', name); }
  function can() { return active && !!uid && !!DB() && !W.Auth.quiet && navigator.onLine !== false; }
  function isDirty(name) { var d = docs[name]; return !!d && Object.keys(d.dirty).length > 0; }
  function liveOk() { return !!(W.Live && W.Live.ok(LIVE)); }

  /** El índice de la nube. Estaba y ya no está: la cuenta se está eliminando en otro sitio (W.Sync lo averigua) */
  function see(snap) {
    if (!snap.exists()) {
      if (local.synced && local.synced === uid && W.Sync.vanished) { W.Sync.vanished(LIVE); return false; }
      cloud = {}; heard = true;
      return true;
    }
    if (W.Sync.back) W.Sync.back(LIVE);
    cloud = parseIndex(snap.data()); heard = true;
    if (local.synced !== uid) { local.synced = uid || ''; saveLocal(); }
    return true;
  }
  /** Lo que ha llegado de la nube para un documento, junto con lo de aquí. `sent`: lo que estaba pendiente al empezar */
  function apply(name, theirs, sent) {
    var mine = doc(name), base = { n: mine.n, items: mine.items, del: mine.del, dirty: Object.assign({}, mine.dirty) };
    if (sent) Object.keys(sent).forEach(function (id) { if (base.dirty[id] === sent[id]) delete base.dirty[id]; });
    if (!base.n) base.n = 1;
    var m = merge(base, theirs);
    m.doc.n = theirs.n;
    docs[name] = m.doc;
    save(name);
    if (m.here) tell('sync', name); else delete cache[name];
  }
  /** Baja un documento que ha cambiado en otro dispositivo */
  function pull(name) {
    var u = uid;
    return (heavy(name) ? open(name) : Promise.resolve(doc(name))).then(function () { return F().getDoc(ref(name)); }).then(function (s) {
      if (uid !== u || !active || W.Auth.quiet || local.drop[name]) return;
      if (s.exists()) { apply(name, parse(s.data()), null); return; }
      // El índice lo nombra y no está: lo que haya aquí se sube otra vez
      var d = doc(name);
      d.n = cloud[name];
      Object.keys(d.items).forEach(function (id) { d.dirty[id] = d.dirty[id] || d.items[id].at; });
      if (local.names[name]) save(name);
    });
  }
  /** Sube un documento: una transacción que lee lo que hay, lo junta y lo escribe con su número nuevo */
  function push(name) {
    var u = uid;
    return (heavy(name) ? open(name) : Promise.resolve(doc(name))).then(function () {
      var d = doc(name), sent = Object.assign({}, d.dirty);
      return F().runTransaction(DB(), function (tx) {
        return Promise.all([tx.get(ref(name)), tx.get(ref(INDEX))]).then(function (r) {
          var theirs = r[0].exists() ? parse(r[0].data()) : empty(), v = parseIndex(r[1].exists() ? r[1].data() : null), m = merge(doc(name), theirs);
          if (!m.there) return { theirs: theirs, v: v };
          var n = Math.max(theirs.n, Math.abs(v[name] || 0), d.n) + 1, text = pack(m.doc);
          if (text.length > TOO_BIG) throw { code: 'too-big' };
          tx.set(ref(name), { n: n, pack: text, at: Date.now() });
          v[name] = n;
          tx.set(ref(INDEX), { pack: packIndex(v), at: Date.now() });
          return { theirs: { n: n, items: m.doc.items, del: m.doc.del, dirty: {} }, v: v };
        });
      }).then(function (r) {
        if (uid !== u || !active) return;
        cloud = r.v;
        if (local.synced !== u) { local.synced = u || ''; saveLocal(); }
        apply(name, r.theirs, sent);
      });
    });
  }
  function dropRemote(name) {
    var u = uid, at = local.drop[name];
    return F().runTransaction(DB(), function (tx) {
      return tx.get(ref(INDEX)).then(function (s) {
        var v = parseIndex(s.exists() ? s.data() : null), n = Math.abs(v[name] || 0);
        if (v[name] === undefined) return v;
        tx.delete(ref(name));
        v[name] = -(n + 1);
        tx.set(ref(INDEX), { pack: packIndex(v), at: Date.now() });
        return v;
      });
    }).then(function (v) { if (uid !== u) return; cloud = v; if (local.drop[name] === at) { delete local.drop[name]; saveLocal(); } });
  }

  /** Lo que hay que hacer ahora, de uno en uno: borrar, bajar y subir; los pesados, los últimos */
  function jobs() {
    var out = [];
    Object.keys(local.drop).forEach(function (k) { out.push({ k: k, run: dropRemote, w: 0 }); });
    Object.keys(cloud).forEach(function (k) {
      if (!specOf(k) || local.drop[k]) return;
      var v = cloud[k], seen = docs[k] ? docs[k].n : local.names[k] && !heavy(k) ? doc(k).n : local.names[k] ? seenHeavy[k] || 0 : 0;
      if (v < 0) { if (local.names[k] && !isDirty(k)) forget(k); return; }
      if (v > seen) out.push({ k: k, run: isDirty(k) && !bad[k] ? push : pull, w: heavy(k) ? 2 : 1 });
    });
    Object.keys(local.names).forEach(function (k) {
      if (!heavy(k)) doc(k);
      if (isDirty(k) && !bad[k] && !out.some(function (x) { return x.k === k; })) out.push({ k: k, run: push, w: heavy(k) ? 2 : 1 });
    });
    return out.sort(function (a, b) { return a.w - b.w; });
  }
  /** El número de los pesados que aún no se han abierto en esta sesión (para no bajarlos otra vez) */
  var seenHeavy = {};
  function lookHeavy() {
    var names = Object.keys(local.names).filter(function (k) { return heavy(k) && !docs[k] && !(k in seenHeavy); });
    return names.reduce(function (pr, k) { return pr.then(function () { return inStore('readonly', function (s) { return s.get(k); }, function () { return memory[k]; }); }).then(function (raw) { var d = parse(raw); seenHeavy[k] = d.n; if (Object.keys(d.dirty).length && !docs[k]) docs[k] = d; }, function () { seenHeavy[k] = 0; }); }, Promise.resolve());
  }

  function fail(e) {
    var c = W.Sync.classify ? W.Sync.classify(e) : { kind: 'error' };
    stat.err = String((c && c.kind) || (e && e.code) || 'error'); stat.errAt = Date.now();
    clearTimeout(retryT);
    retryT = setTimeout(function () { run(); }, W.Sync.backoff ? W.Sync.backoff(tries++) : 30000);
  }
  /** Una vuelta: mira el índice (si no se está escuchando) y hace lo que toque. Nunca falla: lo pendiente se vuelve a intentar */
  function run() {
    clearTimeout(timer); timer = null;
    if (!can()) return Promise.resolve();
    if (running) { again = true; return running; }
    var u = uid;
    lastRun = Date.now();
    running = lookHeavy().then(function () { return heard && liveOk() ? true : F().getDoc(ref(INDEX)).then(function (s) { return uid === u && active && !W.Auth.quiet ? see(s) : false; }); }).then(function (go) {
      if (!go) return;
      var times = {}, step = function () {
        if (uid !== u || !can()) return Promise.resolve();
        // Ninguno más de cuatro veces por vuelta: si no se pone al día, algo va mal y se espera
        var j = jobs().filter(function (x) { return (times[x.k] || 0) < 4; })[0];
        if (!j) { stat.ok = Date.now(); stat.err = ''; tries = 0; clearTimeout(retryT); return Promise.resolve(); }
        times[j.k] = (times[j.k] || 0) + 1;
        return j.run(j.k).catch(function (e) {
          var code = String((e && e.code) || '').replace(/^firestore\//, '');
          if (code !== 'too-big' && code !== 'invalid-argument') throw e;
          bad[j.k] = 1;
          if (W.Errors) W.Errors.record('La nube no acepta ' + j.k + ' (' + code + ')', '', 'sync');
        }).then(step);
      };
      return step();
    }).catch(function (e) { if (uid === u && active) fail(e); }).then(function () {
      running = null;
      if (again) { again = false; return run(); }
    });
    return running;
  }
  function schedule() {
    Object.keys(docs).forEach(function (k) { if (isDirty(k)) delete bad[k]; });
    if (!active) return;
    clearTimeout(timer);
    timer = setTimeout(run, PUSH_DELAY);
  }
  function start(user) {
    stop();
    if (!user || !DB()) return;
    uid = user.uid; active = true; cloud = {}; heard = false; tries = 0;
    var u = uid;
    if (local.synced && local.synced !== uid) { clear(); local.synced = ''; }
    var listening = !!(W.Live && W.Live.available() && W.Live.watch(LIVE, function (L, d) { return L.docLive(d, 'users', u, 'aparte', INDEX); }, function (snap) { if (uid === u && active && !W.Auth.quiet && see(snap)) run(); }));
    // Escuchando, la primera vuelta la da lo primero que llega; si no llega, se pregunta
    if (listening) setTimeout(function () { if (uid === u && active && !heard) run(); }, 6000); else run();
    // Respaldo, si no se está escuchando: se mira cada cierto tiempo
    poll = setInterval(function () { if (!document.hidden && can() && !liveOk() && Date.now() - lastRun >= Math.max(30000, W.Sync.pollEvery(W.Sync.idleFor()))) run(); }, 10000);
  }
  function stop() {
    active = false; uid = null; cloud = {}; heard = false; again = false;
    clearTimeout(timer); clearTimeout(retryT); clearInterval(poll);
    if (W.Live) W.Live.stop(LIVE);
  }

  /* ---------- Limpieza, copia de seguridad y restablecer ---------- */
  /** Fuera de este dispositivo (al cerrar sesión). → Promise, cuando no queda nada */
  function clear() {
    Object.keys(local.names).forEach(function (k) { if (!heavy(k)) st().remove(PRE + k); });
    docs = {}; cache = {}; memory = {}; seenHeavy = {}; bad = {}; kept = {};
    local = { names: {}, heavy: {}, drop: {}, synced: '' };
    st().remove(IDX);
    writes = writes.catch(function () { /* da igual */ }).then(function () { return inStore('readwrite', function (s) { return s.clear(); }, function () { memory = {}; }); }).catch(function () { /* sin almacén */ });
    return writes;
  }

  /** Los elementos de una copia, en su documento. → cuántos no estaban */
  function restoreDoc(name, items) {
    var d = doc(name), col = name.split('-')[0], back = 0, any = false;
    items.forEach(function (x) {
      var at = heavy(name) ? null : where(col, x.id), cur = at ? doc(at).items[x.id] : d.items[x.id];
      if (cur && cur.at >= x.at) return;
      if (at && at !== name) { take(at, x.id, stamp(cur) - 1); save(at); tell('change', at); }
      put(name, x, cur ? x.at : stamp(null));
      any = true;
      if (!cur) back++;
    });
    if (any) { delete local.drop[name]; save(name); tell('change', name); }
    return back;
  }

  loadLocal();
  var tabT = null, tabKeys = {}, tabHeavy = {};
  window.addEventListener('storage', function (e) {
    if (!e.key || (e.key !== IDX && e.key.indexOf(PRE) !== 0) || e.newValue == null) return;
    tabKeys[e.key] = 1;
    // De un pesado solo llega cuándo se guardó. Cuenta lo que dice la otra, aunque lo último que se haya guardado ya sea de esta
    if (e.key === IDX) {
      try { var h = JSON.parse(e.newValue).heavy || {}; Object.keys(h).forEach(function (k) { if (h[k] !== local.heavy[k]) tabHeavy[k] = 1; }); } catch (err) { /* ilegible */ }
    }
    clearTimeout(tabT);
    tabT = setTimeout(fromTab, 60);
  });
  /** Lo que ha guardado otra pestaña */
  function fromTab() {
    var keys = Object.keys(tabKeys), heavies = Object.keys(tabHeavy), before = local, mend = false;
    tabKeys = {}; tabHeavy = {};
    if (st().foreign(IDX)) {
      loadLocal();
      // Lo que falta en lo suyo y aquí está sin subir es que las dos han guardado a la vez: se vuelve a apuntar
      Object.keys(before.names).forEach(function (k) { if (!local.names[k]) { if (isDirty(k)) { local.names[k] = before.names[k]; mend = true; } else { delete docs[k]; tell('gone', k); } } });
      if (mend) st().write(IDX, local);
      Object.keys(local.names).forEach(function (k) { if (!before.names[k]) { delete docs[k]; tell('tab', k); } });
      Object.keys(local.heavy).forEach(function (k) { if (local.heavy[k] > (before.heavy[k] || 0)) heavies.push(k); });
    }
    heavies.forEach(function (k, i) { if (docs[k] && heavies.indexOf(k) === i) open(k, true); });
    keys.forEach(function (key) {
      var name = key.slice(PRE.length);
      if (key === IDX || !docs[name] || !st().foreign(key)) return;
      if (join(name, parse(st().read(key)))) save(name);
    });
  }

  W.Vault = {
    define: define,
    sheet: sheet,
    batch: batch,
    /** fn(motivo, documento): 'change' (desde aquí), 'sync' (de la nube), 'tab' (otra pestaña), 'gone' */
    subscribe: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (x) { return x !== fn; }); }; },
    /** Sube lo pendiente ahora, como mucho en ms */
    flush: function (ms) {
      tries = 0;
      return Promise.race([writes.then(run), new Promise(function (r) { setTimeout(r, ms || 15000); })]);
    },
    /** Cuántos elementos solo están en este dispositivo */
    pending: function () {
      return Object.keys(local.names).reduce(function (n, k) { return n + (heavy(k) && !docs[k] ? 0 : Object.keys(doc(k).dirty).length); }, 0) + Object.keys(local.drop).length;
    },
    status: function () { return { on: active, live: liveOk(), busy: !!running, ok: stat.ok, err: stat.err, errAt: stat.errAt, pending: W.Vault.pending(), bad: Object.keys(bad) }; },
    start: start,
    stop: stop,
    now: run,

    /** Nada a medias (al eliminar la cuenta, con W.Auth.quiet) */
    idle: function () { return running || Promise.resolve(); },
    /** Al eliminar la cuenta: los documentos; el índice se borra al final, con lo que escuchan los demás dispositivos */
    deleteRemote: function () {
      var u = W.Auth.user.uid, col = F().collection(DB(), 'users', u, 'aparte');
      return F().getDocs(col).then(function (snap) {
        var refs = [];
        snap.forEach(function (d) { if (d.id !== INDEX) refs.push(F().doc(DB(), 'users', u, 'aparte', d.id)); });
        return W.Auth.erase(refs);
      }).then(function () { return F().doc(DB(), 'users', u, 'aparte', INDEX); });
    },
    /** Se vuelve a sincronizar. `lost`: en la nube puede faltar algo de lo de aquí; se sube todo otra vez */
    resume: function (lost) {
      var ready = Promise.resolve();
      if (lost) {
        local.synced = ''; saveLocal();
        ready = Promise.all(Object.keys(local.names).map(function (k) { return heavy(k) ? open(k) : null; })).then(function () {
          Object.keys(local.names).forEach(function (k) { var d = doc(k); d.n = 0; Object.keys(d.items).forEach(function (id) { d.dirty[id] = d.dirty[id] || d.items[id].at; }); save(k); });
        });
      }
      ready.then(function () { heard = false; run(); });
    },

    /** Fuera de este dispositivo. → Promise */
    clearLocal: function () { stop(); return clear(); },
    /** «Borrar todos los datos»: todo, aquí y en la nube */
    resetAll: function () {
      batch(function () {
        Object.keys(local.names).forEach(function (k) {
          if (heavy(k)) { dropDoc(k); return; }
          var d = doc(k);
          Object.keys(d.items).forEach(function (id) { take(k, id, stamp(d.items[id])); });
          save(k); tell('change', k);
        });
      });
      schedule();
    },
    /** ¿Hay documentos pesados sin abrir? Si no, la copia de seguridad puede hacerse al momento */
    cold: function () { return Object.keys(local.names).some(function (k) { return heavy(k) && !docs[k]; }); },
    /** Para la copia de seguridad: los pesados hay que abrirlos antes */
    warm: function () { return Promise.all(Object.keys(local.names).filter(heavy).map(function (k) { return open(k); })).then(function () { return undefined; }); },
    /** { documento: [elementos] } */
    data: function () {
      var out = {};
      Object.keys(local.names).forEach(function (k) { var d = heavy(k) ? docs[k] : doc(k), items = d ? list(d.items) : []; if (items.length) out[k] = items; });
      return out;
    },
    /**
     * Junta una copia con lo que hay: vuelve lo que falta, con la hora de ahora (así gana a su marca de borrado), y de lo que ya
     * está se queda lo más reciente. Los pesados que ya hay aquí se abren después, para juntarlos.
     * → cuántos elementos han vuelto de cada colección (de las pesadas, cuántos documentos): { eventos: 2, trazos: 1 }
     */
    restore: function (data) {
      var back = /** @type {Record<string, number>} */ ({}), later = [];
      if (!isObj(data)) return back;
      batch(function () {
        Object.keys(data).forEach(function (k) {
          if (!NAME.test(k) || !specOf(k) || !Array.isArray(data[k])) return;
          var items = list(parse({ items: data[k] }).items), col = k.split('-')[0];
          if (heavy(k) && local.names[k]) { later.push(function () { return open(k).then(function () { restoreDoc(k, items); }); }); return; }
          var n = restoreDoc(k, items);
          if (n) back[col] = (back[col] || 0) + (heavy(k) ? 1 : n);
        });
      });
      later.reduce(function (pr, f) { return pr.then(f); }, Promise.resolve()).then(schedule);
      return back;
    },
    /** Lógica pura, para las pruebas */
    _: { merge: merge, parse: parse, empty: empty, pack: pack }
  };

  if (W.Auth && W.Auth.onChange) {
    W.Auth.onChange(function (user) {
      if (user && W.Auth.isVerified && W.Auth.isVerified()) setTimeout(function () { if (W.Auth.db() && W.Auth.user) start(user); }, 900);
      else stop();
    });
  }
  window.addEventListener('online', function () { if (active) { heard = false; run(); } });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { fromTab(); if (active && Date.now() - lastRun > 10000 && !liveOk()) run(); } });
})(window.Whider);
