/**
 * WHIDER · Sincronización del Cuaderno
 *
 *  - Mis páginas: índice en users/{uid}/state/pages y cada página en users/{uid}/pages/{id}.
 *  - Páginas de equipo: índice dentro de spaces/{id} (campo «pages») y cada página en
 *    spaces/{id}/pages/{pid}. Solo los miembros del equipo pueden leerlas y cambiarlas.
 *  - Se fusiona bloque a bloque: si dos personas cambian bloques distintos de la misma página,
 *    se conservan los dos cambios; si cambian el mismo a la vez (los dos después de la última vez
 *    que este dispositivo vio la página en la nube), se queda el más reciente y, justo debajo, una
 *    nota con la otra versión: no se pierde ninguna de las dos.
 *  - Lo que cambia en la nube llega al momento: se escucha el índice de tus páginas y el de cada equipo (W.Live)
 *    y, cuando cambia, se sincroniza solo ese ámbito y se traen las páginas que han cambiado. Si no se puede
 *    escuchar, se vuelve a consultar como antes (cada 15-30 s y, la página de equipo abierta, cada 4 s).
 *  - El contenido se sube de 15 en 15 páginas (lo último que se ha escrito, primero) y, si quedan, se sigue enseguida.
 *    El índice solo anuncia la versión de un contenido (cv) cuando ese contenido ya está en la nube, y cada subida
 *    tiene una versión mayor que la que había: así los demás dispositivos siempre saben que hay algo nuevo.
 *  - Un contenido que aún no está en la nube (o está en una versión anterior a la que dice el índice) no se da por
 *    visto: se vuelve a traer en cuanto cambie el índice y, siempre, al abrir la página.
 *  - Firestore no admite listas dentro de listas: las filas de una tabla van a la nube como [{ c: [celdas] }] y se
 *    convierten de vuelta al traerlas (hasta la 1.0.1, una página con una tabla hacía fallar toda la sincronización).
 *  - Un documento de Firestore admite 40.000 entradas de índice, y cada ficha gasta unas 48: con cientos de páginas, las que
 *    no caben en el mapa van como texto en «pack» (readIdx y writeIdx; W.Sync.ENTRIES).
 *  - Si Firestore rechaza un contenido (no por la conexión, sino por lo que lleva), se prueba página a página: la que
 *    falla sola se aparta, con un aviso y en «Errores recientes», y el resto del Cuaderno se sigue sincronizando.
 *  - Aunque se escuche la nube, con el Cuaderno abierto se comprueba cada minuto y siempre al volver a la app: si una
 *    escucha se quedara colgada sin avisar (pasa en algunos móviles al cambiar de red o tras dormir), lo de los demás
 *    dispositivos llega igual. Lo que se escribe sin parar se sube al menos cada 5 s.
 *  - status() dice cómo va (para el Cuaderno: «En la nube», «Subiendo…», «Sin conexión», un error) y repair() vuelve a
 *    traer todas las páginas de la nube y las fusiona con las de aquí, sin borrar nada.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var P = function () { return W.Pages; };
  var F = function () { return W.Auth.sdk(); }, DB = function () { return W.Auth.db(); };
  var KEY = 'whider.pagesync.v1';
  var uid = null, active = false, timer = null, poll = null, livePoll = null, inFlight = null, queued = false, lastRun = 0, warnedBig = {};
  // Escuchas: huella del índice de cada ámbito que llegó de la nube y la que ya está sincronizada aquí; ámbitos por sincronizar
  var remoteIdx = {}, lastIdx = {}, queuedSome = {}, checkT = null, watching = {};
  // Ámbitos ya al día en esta sesión (sin fallos al traer páginas): los adjuntos solo se limpian en ellos
  var settled = {};
  // Pendiente de subir: borrados por ámbito; y versión del contenido que ya está en la nube
  // seen: cuándo vio este dispositivo por última vez cada página tal como está en la nube
  // miss: versión del índice con la que el contenido de una página aún no estaba en la nube (se vuelve a mirar cuando
  // el índice anuncie otra, y al abrir la página)
  var pend = (function () {
    try {
      var x = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (x && x.del) {
        x.cvs = x.cvs || {}; x.seen = x.seen || {}; x.miss = x.miss || {};
        // Hasta la 2.2.1, una página cuyo contenido aún no había llegado se daba por vista y se quedaba vacía: una vez,
        // se olvida qué se había visto para volver a traer el contenido de todas las páginas
        if ((x.v || 1) < 2) { x.cvs = {}; x.miss = {}; x.v = 2; }
        return x;
      }
    } catch (e) { /* vacío */ }
    return { v: 2, del: {}, cvs: {}, seen: {}, miss: {} };
  })();
  // Páginas que Firestore rechaza por su contenido: { id: { cv, v } }. Se vuelven a probar cuando cambian (otra cv) o
  // con otra versión de la app
  if (!pend.bad) pend.bad = {};
  var BATCH = 15, loops = 0, opened = {};
  // Ámbitos en los que la nube ha rechazado el índice por sus entradas aun con lo que ya había en el mapa: se reparte de nuevo
  var tight = {};
  // Cómo va: última vez que se sincronizó todo sin fallos, el último fallo y desde cuándo se pide subir algo
  var stat = { ok: 0, err: null, errAt: 0 }, firstAsk = 0, queuedForce = false;
  function notify() { try { document.dispatchEvent(new CustomEvent('whider:pagesync')); } catch (e) { /* sin documento */ } }
  var TOMB_DAYS = 45 * 86400000;

  // Lo que este apunte tenía la última vez que esta pestaña lo leyó o lo guardó
  var pendRaw = null;
  try { pendRaw = localStorage.getItem(KEY); } catch (e) { /* bloqueado */ }
  function savePend() {
    if (W.State.signedOut()) return;   // se ha cerrado la sesión en otra pestaña
    try {
      // Otra pestaña ha borrado páginas y aún no lo ha subido: esos borrados no se pierden al guardar los de aquí
      var now = localStorage.getItem(KEY), o = now && now !== pendRaw ? JSON.parse(now) : null;
      if (o && o.del) Object.keys(o.del).forEach(function (sk) {
        Object.keys(o.del[sk] || {}).forEach(function (id) { var d = pend.del[sk] = pend.del[sk] || {}; d[id] = Math.max(d[id] || 0, o.del[sk][id] || 0); });
      });
      localStorage.setItem(KEY, pendRaw = JSON.stringify(pend));
    } catch (e) { /* sin espacio */ }
  }
  /** Se olvida todo lo pendiente (otra cuenta) */
  function clearPend() {
    pend = { v: 2, del: {}, cvs: {}, seen: {}, miss: {}, bad: {} };
    try { localStorage.setItem(KEY, pendRaw = JSON.stringify(pend)); } catch (e) { /* sin espacio */ }
  }
  function ref() { var a = Array.prototype.slice.call(arguments); return F().doc.apply(null, [DB()].concat(a)); }
  function scopeKey(team) { return team ? 't:' + team : 'me'; }
  function idxRef(team) { return team ? ref('spaces', team) : ref('users', uid, 'state', 'pages'); }
  function pageRef(team, id) { return team ? ref('spaces', team, 'pages', id) : ref('users', uid, 'pages', id); }
  function teams() {
    var sp = (W.State.social && W.State.social.spaces) || {};
    return Object.keys(sp).filter(function (k) { return !sp[k].left; });
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function prune(del) {
    var out = {}, old = Date.now() - TOMB_DAYS;
    Object.keys(del || {}).forEach(function (k) { if (del[k] > old) out[k] = del[k]; });
    return out;
  }

  /* ---------- Fusiones ---------- */
  /** Nota con la versión que no ganó (id fijo: si los dos dispositivos la crean, es la misma) */
  function conflictCopy(bl) {
    var id = (String(bl.id) + '-v' + (bl.at || 0).toString(36)).slice(0, 60);
    return { id: id, t: 'callout', ic: 'alert', x: W.t('Otra versión (se editó a la vez en otro sitio):') + ' ' + (bl.x || ''), at: bl.at || 0 };
  }
  /**
   * mergeContent(a, b, since): fusión de dos versiones de una página (a, la de aquí; b, la de la nube). `since` es
   * cuándo vio este dispositivo la página en la nube por última vez: un bloque cambiado en los dos lados después de
   * ese momento es una edición a la vez, y se conservan las dos versiones. Con la misma hora de edición gana la de la
   * nube: la de aquí puede ser una copia que este dispositivo no supo leer entera (una versión anterior de la app con
   * una tabla, por ejemplo) y no debe pisar la buena.
   */
  function mergeContent(a, b, since) {
    a = a || { blocks: [], del: {}, cv: 0 }; b = b || { blocks: [], del: {}, cv: 0 };
    var del = {};
    [a.del || {}, b.del || {}].forEach(function (d) { Object.keys(d).forEach(function (k) { del[k] = Math.max(del[k] || 0, d[k]); }); });
    var map = {};
    [b.blocks || [], a.blocks || []].forEach(function (list) { list.forEach(function (bl) { var c = map[bl.id]; if (!c || (bl.at || 0) > (c.at || 0)) map[bl.id] = bl; }); });
    Object.keys(map).forEach(function (id) { if (del[id] && del[id] >= (map[id].at || 0)) delete map[id]; });
    // Ediciones a la vez del mismo bloque de texto: además del ganador, una nota con la otra versión
    var extra = {};
    if (since) {
      var ma = {}, mb = {};
      (a.blocks || []).forEach(function (bl) { ma[bl.id] = bl; });
      (b.blocks || []).forEach(function (bl) { mb[bl.id] = bl; });
      Object.keys(map).forEach(function (id) {
        var x = ma[id], y = mb[id];
        if (!x || !y || typeof x.x !== 'string' || typeof y.x !== 'string' || x.x === y.x) return;
        if ((x.at || 0) <= since || (y.at || 0) <= since) return;
        var copy = conflictCopy(map[id] === x ? y : x);
        if (!map[copy.id] && !del[copy.id]) extra[id] = copy;
      });
    }
    var primary = (a.cv || 0) >= (b.cv || 0) ? a : b, secondary = primary === a ? b : a;
    var order = (primary.blocks || []).map(function (x) { return x.id; }).filter(function (id) { return map[id]; });
    (secondary.blocks || []).forEach(function (bl, i) {
      if (!map[bl.id] || order.indexOf(bl.id) >= 0) return;
      var prev = i > 0 ? secondary.blocks[i - 1].id : null, pos = prev ? order.indexOf(prev) : -1;
      order.splice(pos + 1, 0, bl.id);
    });
    Object.keys(extra).forEach(function (id) {
      var c = extra[id];
      map[c.id] = c;
      order.splice(order.indexOf(id) + 1, 0, c.id);
    });
    return { blocks: order.map(function (id) { return map[id]; }), del: prune(del), cv: Math.max(a.cv || 0, b.cv || 0) };
  }
  /** Índice de un ámbito (mis páginas o un equipo): lo más reciente de cada ficha y los borrados */
  function mergeIndex(localItems, remote, team, pendingC) {
    remote = remote || {};
    var items = {}, del = Object.assign({}, remote.del || remote.pdel || {}), sk = scopeKey(team);
    Object.keys(pend.del[sk] || {}).forEach(function (k) { del[k] = Math.max(del[k] || 0, pend.del[sk][k]); });
    var R = remote.items || remote.pages || {};
    Object.keys(R).forEach(function (k) { var m = P().cleanMeta(R[k]); if (m) items[k] = m; });
    var moved = [];
    // Lo que se ha ido de este ámbito (pasó a otro equipo o a mis páginas) se marca como borrado aquí
    Object.keys(items).forEach(function (k) {
      var loc = P().get(k);
      if (loc && (loc.team || null) !== (team || null) && loc.at >= items[k].at) { del[k] = Math.max(del[k] || 0, loc.at); moved.push(k); }
    });
    // La ficha más reciente gana. La versión del contenido es la mayor de las dos, salvo en las páginas con cambios
    // aquí que aún no están en la nube: esas dicen la que ya hay en la nube (la suya la pone la vuelta que sube su
    // contenido). Si no, el índice anunciaría un contenido que aún no está y los demás se quedarían con la página vacía
    localItems.forEach(function (m) {
      var r = items[m.id], cv = pendingC && pendingC[m.id] ? (r ? r.cv || 0 : 0) : Math.max(m.cv || 0, r ? r.cv || 0 : 0);
      if (!r || m.at > r.at) items[m.id] = Object.assign({}, m, { cv: cv });
      else r.cv = cv;
    });
    Object.keys(items).forEach(function (k) { if (del[k] && del[k] >= items[k].at) delete items[k]; });
    return { items: items, del: prune(del), moved: moved };
  }
  /* ---------- Formato en la nube ---------- */
  /** Bloques para la nube: las filas de una tabla, como [{ c: [celdas] }] (Firestore no admite listas de listas) */
  function toCloud(blocks) {
    return (blocks || []).map(function (b) {
      return b && b.t === 'table' && Array.isArray(b.rows) ? Object.assign({}, b, { rows: b.rows.map(function (r) { return { c: Array.isArray(r) ? r : r && Array.isArray(r.c) ? r.c : [] }; }) }) : b;
    });
  }
  /** Bloques que llegan de la nube, en el formato de aquí (acepta también el de antes) */
  function fromCloud(blocks) {
    return (Array.isArray(blocks) ? blocks : []).map(function (b) {
      return b && b.t === 'table' && Array.isArray(b.rows) ? Object.assign({}, b, { rows: b.rows.map(function (r) { return Array.isArray(r) ? r : r && Array.isArray(r.c) ? r.c : []; }) }) : b;
    });
  }
  /** El contenido de una página tal y como está en la nube, en el formato de aquí */
  function remoteOf(d) { d = d || {}; return { blocks: fromCloud(d.blocks), del: d.del || {}, cv: d.cv || 0 }; }
  /**
   * ¿Firestore lo ha rechazado por lo que lleva (y no por la conexión o los permisos)? Listas dentro de listas, un
   * documento de más de 1 MB («exceeds the maximum allowed size»; en el emulador, «maximum entity size»), un texto que
   * no cabe («is longer than 1048487 bytes»), demasiadas entradas de índice o una transacción demasiado grande («Request
   * payload size exceeds the limit», «Transaction too big»).
   */
  function dataError(e) {
    var msg = String((e && e.message) || '');
    return !!e && (e.code === 'invalid-argument' || /nested arrays|invalid data|maximum (allowed|entity) size|exceeds the (maximum|limit)|longer than \d+ bytes|index entries|payload size|too big|too large/i.test(msg));
  }
  function isBad(m) { var x = pend.bad[m.id]; return !!x && x.cv === (m.cv || 0) && x.v === String(W.VERSION || ''); }
  /** Una página que Firestore no acepta: se aparta (hasta que cambie) y se avisa una vez */
  function markBad(m, e) {
    var known = pend.bad[m.id];
    pend.bad[m.id] = { cv: m.cv || 0, v: String(W.VERSION || '') };
    savePend();
    if (W.Errors) W.Errors.record('Cuaderno: la nube no acepta una página (' + ((e && e.code) || 'error') + ')', String((e && e.message) || '').slice(0, 300), 'pagesync');
    if (!known && W.Toast) W.Toast.show({ text: W.t('No se ha podido guardar «{name}» en la nube. El resto del Cuaderno sí se sincroniza.', { name: P().title(m) }), icon: 'cloud', duration: 8000 });
  }
  function fp(o) { return JSON.stringify(o); }
  /** Huella estable: no depende del orden de las claves (el de la nube no tiene por qué ser el de aquí) */
  function sfp(v) {
    if (Array.isArray(v)) return '[' + v.map(function (x) { return x === undefined ? 'null' : sfp(x); }).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).filter(function (k) { return v[k] !== undefined; }).sort().map(function (k) { return JSON.stringify(k) + ':' + sfp(v[k]); }).join(',') + '}';
    return JSON.stringify(v);
  }
  /** Huella del índice de un ámbito tal y como está en la nube (users/{uid}/state/pages o spaces/{id}) */
  function idxFp(team, d) { d = d || {}; return sfp([(team ? d.pages : d.items) || {}, (team ? d.pdel : d.del) || {}, d.pack || '']); }
  function strip(meta) { var m = clone(meta); delete m.team; return m; }
  /**
   * Una ficha para la nube: sin los valores de siempre, que son más de la mitad (el índice entero se descarga con cada cambio).
   * cleanMeta los repone al leerla, también en las versiones anteriores a la 2.3.5
   */
  var BLANK = null;
  function lean(m) {
    var out = {};
    if (!BLANK) {
      BLANK = P().cleanMeta({ id: 'blank', at: 0 });
      Object.keys(BLANK).forEach(function (k) { if (BLANK[k] && typeof BLANK[k] === 'object') BLANK[k] = sfp(BLANK[k]); });
    }
    Object.keys(m || {}).forEach(function (k) {
      var v = m[k];
      if (k === 'id' || k === 'at' || (k !== 'team' && (v && typeof v === 'object' ? sfp(v) : v) !== BLANK[k])) out[k] = v;
    });
    return out;
  }
  function leanAll(map) { var out = {}; Object.keys(map || {}).forEach(function (id) { out[id] = lean(map[id]); }); return out; }
  /** Una ficha para `pack`: tampoco lo que sale del contenido (extracto y enlaces) */
  function slim(m) { var out = lean(m); delete out.snip; delete out.links; return out; }
  /** Las fichas que van en `pack` */
  function unpack(d) {
    if (typeof d.pack !== 'string') return [];
    try { return JSON.parse(d.pack) || []; } catch (e) { console.warn('Cuaderno: índice ilegible'); return []; }
  }
  /** El índice de un ámbito, tal y como está en la nube → { items, del }, con lo que va en el mapa y en `pack` */
  function readIdx(team, d) {
    d = d || {};
    var items = Object.assign({}, team ? d.pages : d.items);
    unpack(d).forEach(function (x) {
      var loc = x && P().get(x.id), m = P().cleanMeta(Object.assign({ snip: loc ? loc.snip : '', links: loc ? loc.links : [] }, x));
      if (!m) return;
      // Puede estar en los dos (alguien del equipo, con una versión anterior, la ha escrito en el mapa): vale lo más reciente
      var y = items[m.id], cv = Math.max(m.cv, (y && y.cv) || 0);
      items[m.id] = Object.assign(strip(y && y.at > m.at ? y : m), { cv: cv });
    });
    return { items: items, del: (team ? d.pdel : d.del) || {} };
  }
  /**
   * El documento del índice para la nube, o null si ya dice eso. Si no cabe todo en el mapa, lo que ya estaba en él se queda, tal
   * cual, y lo demás va en `pack`: las versiones anteriores a la 2.3.5 solo ven el mapa y, si no fuera como lo escriben ellas, lo
   * escribirían otra vez, sin `pack`, y esta lo repondría, y así una y otra vez. Sin `pack` no pasa: las fichas van sin sus valores
   * vacíos, y que una versión anterior las escriba enteras no cuenta aquí como un cambio.
   */
  function writeIdx(team, remoteDoc, items, del) {
    var before = remoteDoc || {}, f = team ? 'pages' : 'items', inMap = tight[scopeKey(team)] ? {} : before[f] || {}, list = [], size = W.Sync.entries;
    var after = team ? Object.assign({}, before, { pdel: del }) : { v: 1, del: del };
    delete after.pack;
    after[f] = items;
    // (Se cuentan enteras, que es como las escribe una versión anterior)
    if (size(after) > W.Sync.ENTRIES) {
      var ids = Object.keys(items).sort(), map = after[f] = {}, n;
      ids.forEach(function (id) { if (inMap[id]) map[id] = items[id]; });
      n = size(after);
      ids.forEach(function (id) {
        if (map[id]) return;
        var k = size(items[id]);
        if (n + k <= W.Sync.ENTRIES) { map[id] = items[id]; n += k; } else list.push(slim(items[id]));
      });
      if (list.length) after.pack = JSON.stringify(list);
    }
    var light = leanAll(after[f]);
    if (!list.length) after[f] = light;
    if (remoteDoc && sfp(leanAll(before[f])) === sfp(light) && sfp(unpack(before)) === sfp(list) && sfp((team ? before.pdel : before.del) || {}) === sfp(del)) return null;
    // ¿Cabe? (la nube no admite documentos de más de 1 MiB)
    if (W.Sync.bytes(Object.assign({}, after, { pack: '' })) + W.Sync.bytes(list) > W.Sync.SIZE_MAX) throw { code: 'size', message: 'too many pages' };
    // (en el índice de uno, con otro nombre: así no sale entre lo que Sync escucha en users/{uid}/state)
    after[team ? 'updatedAt' : 'at'] = Date.now();
    return after;
  }

  /* ---------- Un ámbito ---------- */
  /** ¿El contenido fusionado aquí es distinto del de la nube? (entonces hay que subirlo) */
  function differs(mc, r) {
    return sfp((mc.blocks || []).map(P().cleanBlock).filter(Boolean)) !== sfp((r && r.blocks) || []) || sfp(mc.del || {}) !== sfp((r && r.del) || {});
  }
  /**
   * Sincroniza un ámbito → true si quedan contenidos por subir (se suben de 15 en 15 y se sigue enseguida).
   * `only`: solo esas páginas (para probarlas una a una); [] = solo el índice y lo que llegue de la nube.
   */
  function syncScope(team, only) {
    var I = P().index(), sk = scopeKey(team);
    var local = Object.keys(I.items).map(function (k) { return I.items[k]; }).filter(function (m) { return (m.team || null) === (team || null); });
    // Contenidos por subir: primero lo último que se ha escrito (sin las páginas que la nube no acepta)
    var dirtyAll = local.filter(function (m) { return (I.dirty[m.id] || 0) & 2; }).sort(function (a, b) { return (b.cv || 0) - (a.cv || 0); });
    var cands = dirtyAll.filter(function (m) { return !isBad(m); });
    var dirty = only ? cands.filter(function (m) { return only.indexOf(m.id) >= 0; }) : cands.slice(0, BATCH), pendingC = {};
    dirtyAll.forEach(function (m) { pendingC[m.id] = 1; });
    var result = null;
    return F().runTransaction(DB(), function (tx) {
      var iRef = idxRef(team);
      return tx.get(iRef).then(function (snap) {
        if (team && !snap.exists()) throw { code: 'not-found-team' };
        // Ya estaba en la nube y ahora no: no se vuelve a crear sin saber por qué ha desaparecido (W.Sync)
        if (!snap.exists() && known()) throw { code: 'vanished' };
        var remoteDoc = snap.exists() ? snap.data() : null;
        // Desde aquí hasta que esté guardado, lo que se cambie o se borre ya no va en esta subida
        var deletes = Object.assign({}, pend.del[sk]);
        var merged = mergeIndex(local, readIdx(team, remoteDoc), team, pendingC);
        var reads = dirty.map(function (m) { return tx.get(pageRef(team, m.id)); });
        return Promise.all(reads).then(function (snaps) {
          var contents = {};
          snaps.forEach(function (s, i) {
            var m = dirty[i], item = merged.items[m.id];
            if (!item) return;
            var remoteC = s.exists() ? remoteOf(s.data()) : null, rcv = remoteC ? remoteC.cv : 0;
            var mine = clone(P().content(m.id)); mine.cv = m.cv || 0;
            var mc = mergeContent(mine, remoteC, pend.seen[m.id] || 0);
            var out = { blocks: mc.blocks.map(P().cleanBlock).filter(Boolean), del: mc.del };
            if (fp(out).length > 950000) {
              out.blocks = out.blocks.map(function (b) { return b.t === 'img' && /^data:/.test(b.src || '') ? Object.assign({}, b, { src: '' }) : b; });
              if (!warnedBig[m.id]) { warnedBig[m.id] = 1; W.Toast.show({ text: W.t('Las imágenes de «{name}» son muy grandes para la nube: se quedan en este dispositivo.', { name: P().title(m) }), icon: 'cloud', duration: 6000 }); }
            }
            var cv = rcv;
            // Si en la nube ya está igual, no se reescribe. Si no, la versión que se sube es mayor que la que había (en
            // la página y en el índice): así los demás dispositivos ven siempre que hay algo nuevo y lo traen
            if (!remoteC || sfp(out.blocks) !== sfp(remoteC.blocks || []) || sfp(out.del) !== sfp(remoteC.del || {})) {
              cv = Math.max(mc.cv || 0, m.cv || 0, rcv + 1, (item.cv || 0) + 1);
              out.cv = cv; out.updatedAt = Date.now();
              tx.set(pageRef(team, m.id), Object.assign({}, out, { blocks: toCloud(out.blocks) }));
            }
            // Ahora sí: el índice anuncia la versión que ya está en la nube
            item.cv = Math.max(item.cv || 0, cv);
            contents[m.id] = { blocks: mc.blocks, del: mc.del, cv: cv, snapCv: m.cv || 0 };
          });
          merged.moved.concat(Object.keys(deletes)).forEach(function (k) { if (!contents[k]) tx.delete(pageRef(team, k)); });
          var idxOut = {}; Object.keys(merged.items).forEach(function (k) { idxOut[k] = strip(merged.items[k]); });
          // Lo que quedará en la nube al terminar: con esa huella, la escucha sabe que no hay nada nuevo
          var after = writeIdx(team, remoteDoc, idxOut, merged.del);
          if (after) tx.set(iRef, after);
          result = { merged: merged, contents: contents, deletes: deletes, remote: remoteDoc, idx: idxFp(team, after || remoteDoc) };
        });
      });
    }).then(function () {
      if (!result) return false;
      lastIdx[sk] = result.idx;
      if (team && W.People) W.People.seen(team, result.remote);
      var merged = result.merged;
      // Aplicar en local: fichas nuevas o más recientes, borrados y contenidos fusionados
      Object.keys(merged.items).forEach(function (k) {
        var m = Object.assign({}, merged.items[k], { team: team || null }), loc = P().get(k);
        // Una página que no estaba aquí (vuelve, por ejemplo, al entrar otra vez en su equipo): lo apuntado de cuando estuvo no vale
        if (!loc) ['cvs', 'seen', 'miss'].forEach(function (x) { delete pend[x][k]; });
        if (!loc || m.at > loc.at) P().applyMeta(m);
      });
      Object.keys(merged.del).forEach(function (k) { var loc = P().get(k); if (loc && (loc.team || null) === (team || null) && merged.del[k] >= loc.at) P().forget(k, merged.del[k]); });
      Object.keys(result.contents).forEach(function (k) {
        var c = result.contents[k], loc = P().get(k); if (!loc) return;
        // Si se siguió escribiendo durante la subida, se vuelve a fusionar con lo último (y queda por subir)
        var during = (loc.cv || 0) > c.snapCv;
        var now = clone(P().content(k)); now.cv = loc.cv || 0;
        var fin = during ? mergeContent(now, c) : c;
        P().applyContent(k, fin, Math.max(fin.cv || 0, loc.cv || 0));
        pend.cvs[k] = c.cv || 0; delete pend.miss[k];
        pend.seen[k] = Date.now();
        if (!during) P().clean(k, 2);
      });
      // Una ficha que ha cambiado durante la subida sigue por subir; una página borrada entonces, por borrar
      local.forEach(function (m) {
        var loc = P().get(m.id), sent = merged.items[m.id];
        if (((P().index().dirty[m.id] || 0) & 2) || (loc && sent && loc.at > sent.at)) return;
        P().clean(m.id, 1);
      });
      var left = pend.del[sk] || {};
      Object.keys(result.deletes).forEach(function (k) { if (left[k] === result.deletes[k]) delete left[k]; });
      if (!Object.keys(left).length) delete pend.del[sk];
      Object.keys(pend.miss).forEach(function (k) { if (!P().get(k)) delete pend.miss[k]; });
      Object.keys(pend.bad).forEach(function (k) { var x = P().get(k); if (!x || !isBad(x)) delete pend.bad[k]; });
      savePend();
      // Contenidos que han cambiado en otro dispositivo (o los cambió un compañero); no los que ya se sabe que aún no
      // han llegado a la nube con la versión que dice el índice
      var need = Object.keys(merged.items).filter(function (k) {
        var loc = P().get(k), v = merged.items[k].cv || 0;
        return loc && !result.contents[k] && v > (pend.cvs[k] || 0) && pend.miss[k] !== v && !(((P().index().dirty[k] || 0) & 2));
      });
      var more = !only && cands.length > dirty.length && Object.keys(result.contents).length > 0;
      return fetchContents(team, need, merged.items).then(function (failed) {
        // Al día solo si todo el contenido está aquí: si no, los adjuntos de esas páginas parecerían sin usar
        var behind = Object.keys(merged.items).some(function (k) { var v = merged.items[k].cv || 0; return v > 0 && pend.miss[k] === v && !!P().get(k); });
        if (failed || behind || more) delete settled[sk]; else settled[sk] = Date.now();
        if (sk === 'me' && !failed && W.Sync && W.Sync.arrived) W.Sync.arrived('pages');
        return more;
      });
    });
  }
  /**
   * Trae el contenido de esas páginas → número de las que no se pudieron traer. Un contenido que aún no está en la
   * nube, o que está en una versión anterior a la que dice el índice (`items`), no se da por visto: se apunta y se
   * vuelve a traer en cuanto el índice anuncie otra versión (y, siempre, al abrir la página).
   */
  function fetchContents(team, ids, items) {
    var chunks = [], failed = 0;
    for (var i = 0; i < ids.length; i += 8) chunks.push(ids.slice(i, i + 8));
    return chunks.reduce(function (pr, chunk) {
      return pr.then(function () {
        return Promise.all(chunk.map(function (id) {
          return F().getDoc(pageRef(team, id)).then(function (s) {
            var loc = P().get(id); if (!loc) return;
            var want = items && items[id] ? items[id].cv || 0 : 0;
            if (!s.exists()) { pend.miss[id] = want; return; }
            var r = remoteOf(s.data()), rcv = r.cv, mine = clone(P().content(id)); mine.cv = loc.cv || 0;
            var mc = mergeContent(mine, r, pend.seen[id] || 0);
            P().applyContent(id, mc, mc.cv);
            pend.cvs[id] = rcv;
            if (want > rcv) pend.miss[id] = want; else delete pend.miss[id];
            pend.seen[id] = Date.now();
            if (((P().index().dirty[id] || 0) & 2) === 0 && differs(mc, r)) P().index().dirty[id] = (P().index().dirty[id] || 0) | 2;
          }).catch(function () { failed++; /* sin permiso o sin conexión */ });
        }));
      });
    }, Promise.resolve()).then(function () { P().saveNow(); savePend(); return failed; });
  }

  /** ¿Alguna de mis páginas ya se había subido o traído? Entonces su índice tiene que estar en la nube */
  function known() {
    var I = P().index().items;
    return Object.keys(pend.cvs).some(function (k) { return I[k] && !I[k].team; });
  }

  /* ---------- Ciclo ---------- */
  /**
   * Sincroniza todos los ámbitos o solo los de `list` (null = mis páginas, o el id de un equipo). Con `force`, también
   * los que se escuchan y parecen al día (la comprobación de cada minuto y la de al volver a la app).
   */
  function run(list, force) {
    if (!active || !uid || !DB()) return Promise.resolve();
    if (inFlight) {
      if (Array.isArray(list)) list.forEach(function (t) { queuedSome[scopeKey(t)] = t; }); else { queued = true; if (force) queuedForce = true; }
      return inFlight;
    }
    if (navigator.onLine === false) { notify(); return Promise.resolve(); }
    if (W.Auth.quiet) return Promise.resolve();
    var mine = teams(), all = !Array.isArray(list);
    if (all) lastRun = Date.now();
    firstAsk = 0;
    var scopes = all ? [null].concat(mine) : list.filter(function (t) { return !t || mine.indexOf(t) >= 0; });
    // Sin nada por subir aquí, los ámbitos que se escuchan y no han cambiado en la nube no hace falta leerlos
    if (all && !force && !localDirt()) scopes = scopes.filter(function (t) { return !upToDate(t); });
    var again = {}, failed = null, halted = false;
    inFlight = scopes.reduce(function (pr, team) {
      return pr.then(function () {
        if (W.Auth.quiet) { halted = true; return null; }
        return syncScope(team).catch(function (e) {
          // La nube rechaza algo por lo que lleva: página a página, para que una sola no pare todo el Cuaderno
          if (dataError(e)) return isolate(team);
          throw e;
        }).then(function (more) { if (more) again[scopeKey(team)] = team; }).catch(function (e) {
          var sk = scopeKey(team);
          delete settled[sk];
          // Lo que no se ha podido sincronizar no se vuelve a pedir por la escucha hasta que vuelva a cambiar
          if (remoteIdx[sk] !== undefined) lastIdx[sk] = remoteIdx[sk];
          if (e && e.code === 'not-found-team') return;
          if (e && e.code === 'vanished') { halted = true; W.Sync.vanished('pages'); return; }
          if (e && e.code === 'permission-denied' && team) { console.warn('Cuaderno: sin acceso al equipo', team); return; }
          console.warn('Cuaderno:', e && (e.code || e.message) || e);
          failed = (e && e.code) || 'error';
          // Lo que no es de conexión queda apuntado (Ayuda → Errores recientes), para poder saber qué pasa
          if (W.Errors && e && e.code && (dataError(e) || !/unavailable|deadline-exceeded|aborted|cancelled|failed-precondition/.test(e.code)))
            W.Errors.record('Cuaderno: no se pudo sincronizar (' + e.code + ')', String(e.message || '').slice(0, 300), 'pagesync');
        });
      });
    }, Promise.resolve()).then(function () {
      inFlight = null;
      if (failed) { stat.err = failed; stat.errAt = Date.now(); } else if (!halted) { stat.ok = Date.now(); stat.err = null; }
      notify();
      // Quedan contenidos por subir (van de 15 en 15): otra vuelta enseguida, sin esperar a otro cambio
      var rest = Object.keys(again);
      if (rest.length && loops < 60) { loops++; rest.forEach(function (k) { queuedSome[k] = again[k]; }); } else loops = 0;
      if (queued) { var qf = queuedForce; queued = false; queuedForce = false; queuedSome = {}; return run(null, qf); }
      var some = Object.keys(queuedSome);
      if (some.length) { var next = some.map(function (k) { return queuedSome[k]; }); queuedSome = {}; return run(next); }
      watchIndexes();
      checkScopes();
      if (W.Files) W.Files.maintain(1500);
    });
    return inFlight;
  }

  /**
   * La nube ha rechazado una vuelta por lo que llevaba: primero se sube solo el índice (si falla él, se avisa del error
   * tal cual); después cada página por separado. La que falla sola se aparta con un aviso; las demás se suben.
   */
  function isolate(team) {
    var sk = scopeKey(team);
    return syncScope(team, []).catch(function (e) {
      if (tight[sk] || !/index entries/i.test(String(e && e.message))) throw e;
      tight[sk] = true;
      return syncScope(team, []);
    }).then(function () {
      var I = P().index();
      var list = Object.keys(I.items).map(function (k) { return I.items[k]; })
        .filter(function (m) { return (m.team || null) === (team || null) && ((I.dirty[m.id] || 0) & 2) && !isBad(m); })
        .sort(function (a, b) { return (b.cv || 0) - (a.cv || 0); }).slice(0, BATCH);
      return list.reduce(function (pr, m) {
        return pr.then(function () {
          return syncScope(team, [m.id]).catch(function (e) { if (dataError(e)) markBad(m, e); else throw e; });
        });
      }, Promise.resolve());
    }).then(function () { return syncScope(team); });
  }

  /* ---------- Escuchas (W.Live) ---------- */
  function liveKey(sk) { return 'pages:' + sk; }
  /** Escucha el índice de mis páginas y el de cada equipo (y deja de escuchar los equipos de los que sales) */
  function watchIndexes() {
    if (!active || !uid || !W.Live || !W.Live.available()) return;
    var want = { me: null }, u = uid;
    teams().forEach(function (t) { want[scopeKey(t)] = t; });
    Object.keys(watching).forEach(function (sk) { if (!(sk in want)) { W.Live.stop(liveKey(sk)); delete watching[sk]; delete remoteIdx[sk]; } });
    Object.keys(want).forEach(function (sk) {
      if (watching[sk]) return;
      var team = want[sk];
      watching[sk] = true;
      W.Live.watch(liveKey(sk), function (L, d) { return team ? L.docLive(d, 'spaces', team) : L.docLive(d, 'users', u, 'state', 'pages'); }, function (snap) {
        if (!active || uid !== u) return;
        if (!team && !snap.exists() && known()) { W.Sync.vanished('pages'); return; }
        if (!team && snap.exists()) W.Sync.back('pages');
        if (team && snap.exists() && W.People) W.People.seen(team, snap.data());
        remoteIdx[sk] = idxFp(team, snap.exists() ? snap.data() : null);
        clearTimeout(checkT);
        checkT = setTimeout(checkScopes, 250);
      });
    });
  }
  function unwatchIndexes() {
    Object.keys(watching).forEach(function (sk) { if (W.Live) W.Live.stop(liveKey(sk)); });
    watching = {}; remoteIdx = {}; lastIdx = {}; queuedSome = {}; clearTimeout(checkT);
  }
  /** Ámbitos cuyo índice en la nube ha cambiado desde la última vez que se sincronizaron aquí */
  function checkScopes() {
    if (!active || inFlight) return;
    var list = [];
    Object.keys(remoteIdx).forEach(function (sk) {
      if (remoteIdx[sk] === lastIdx[sk]) return;
      list.push(sk === 'me' ? null : sk.slice(2));
    });
    if (list.length) run(list);
  }
  /**
   * Con el Cuaderno abierto y escuchando: cada minuto, o cada 5 si nadie toca la app. Con más de 200 páginas, menos a menudo
   * (0,3 s por página), porque cada comprobación descarga el índice entero
   */
  function checkEvery() { return Math.max(W.Sync && W.Sync.idleFor() > 120000 ? 300000 : 60000, Object.keys(P().index().items).length * 300); }
  /** ¿Se escuchan todos los ámbitos? (entonces no hace falta consultar la nube cada cierto tiempo). Un equipo al
   *  que ya no tienes acceso no cuenta: consultarlo tampoco serviría */
  function liveAll() {
    if (!W.Live || !W.Live.available()) return false;
    return ['me'].concat(teams().map(scopeKey)).every(function (sk) { return watching[sk] && (W.Live.ok(liveKey(sk)) || W.Live.denied(liveKey(sk))); });
  }
  /** ¿Hay algo de este dispositivo por subir? (fichas o contenidos cambiados, o borrados pendientes) */
  function localDirt() {
    var d = P().index().dirty || {};
    if (Object.keys(d).some(function (k) { return d[k]; })) return true;
    return Object.keys(pend.del).some(function (sk) { return Object.keys(pend.del[sk] || {}).length > 0; });
  }
  /** Un ámbito al día: se escucha, la nube no ha cambiado desde la última vez y lo último se trajo entero */
  function upToDate(team) {
    var sk = scopeKey(team);
    return !!(watching[sk] && W.Live && W.Live.ok(liveKey(sk)) && settled[sk] && lastIdx[sk] !== undefined && remoteIdx[sk] === lastIdx[sk]);
  }
  /** Página de equipo abierta: lo que escriben los demás llega en unos segundos */
  function livePage() {
    if (!active || document.hidden) return;
    var id = W.State.activeScreen === 'notes' ? W.State.ui.page : null, m = id ? P().get(id) : null;
    if (!m || !m.team) return;
    // Escuchando el índice del equipo, los cambios de esta página llegan solos
    if (watching[scopeKey(m.team)] && W.Live && W.Live.ok(liveKey(scopeKey(m.team)))) return;
    F().getDoc(pageRef(m.team, id)).then(function (s) {
      if (!s.exists()) return;
      var r = remoteOf(s.data()), loc = P().get(id); if (!loc) return;
      if (r.cv <= (pend.cvs[id] || 0)) return;
      var mine = clone(P().content(id)); mine.cv = loc.cv || 0;
      var mc = mergeContent(mine, r, pend.seen[id] || 0);
      P().applyContent(id, mc, mc.cv);
      pend.cvs[id] = r.cv || 0; pend.seen[id] = Date.now(); savePend();
    }).catch(function () { /* sin conexión */ });
  }

  var PageSync = {
    mergeContent: mergeContent, readIdx: readIdx, writeIdx: writeIdx,
    start: function (user) {
      PageSync.stop();
      if (!user || !DB()) return;
      uid = user.uid; active = true;
      setTimeout(function () { run(); }, 1200);
      poll = setInterval(function () {
        if (document.hidden || !active) return;
        // Escuchando la nube (también los equipos nuevos): no hace falta consultarla cada poco. Aun así, con el Cuaderno
        // abierto se comprueba cada cierto tiempo, por si una escucha se hubiera quedado colgada sin avisar
        watchIndexes();
        if (liveAll()) { if (W.State.activeScreen === 'notes' && Date.now() - lastRun >= checkEvery()) run(null, true); return; }
        var every = W.State.activeScreen === 'notes' ? 15000 : 30000;
        // Sin tocar la app, cada vez menos a menudo (como la sincronización de tareas)
        if (W.Sync && W.Sync.idleFor) every = Math.max(every, W.Sync.pollEvery(W.Sync.idleFor()));
        if (Date.now() - lastRun >= every) run();
      }, 5000);
      livePoll = setInterval(livePage, 4000);
    },
    stop: function () { active = false; uid = null; settled = {}; clearTimeout(timer); clearInterval(poll); clearInterval(livePoll); unwatchIndexes(); stat = { ok: 0, err: null, errAt: 0 }; notify(); },
    /** ¿Se escucha la nube? (los cambios de otros dispositivos y del equipo llegan solos) */
    live: liveAll,
    /** Al cambiar de cuenta: se olvida lo pendiente de la anterior (borrados por subir, versiones vistas) */
    reset: function () { clearPend(); opened = {}; settled = {}; },
    /** Formato de la nube (para las pruebas) */
    toCloud: toCloud,
    fromCloud: fromCloud,
    /** ¿Las páginas de este ámbito ('me' o 't:<equipo>') están al día en esta sesión? */
    settled: function (sk) { return !!settled[sk]; },
    schedule: function () {
      if (!active) return;
      clearTimeout(timer);
      // Escribiendo sin parar, se sube igual cada 5 s como mucho
      if (!firstAsk) firstAsk = Date.now();
      timer = setTimeout(function () { run(); }, Date.now() - firstAsk > 5000 ? 0 : 900);
      notify();
    },
    now: function () { return run(null, true); },
    /**
     * Cómo va la sincronización del Cuaderno: on (hay cuenta y se sincroniza), live (los cambios de los demás llegan
     * al momento), busy (sincronizando ahora), ok (última vez que se sincronizó todo sin fallos), err (código del último
     * fallo, si la última vuelta falló), pending (páginas con cambios de aquí por subir), bad (páginas que la nube no
     * acepta), offline.
     */
    status: function () {
      var I = P().index(), d = I.dirty || {}, n = 0;
      Object.keys(d).forEach(function (k) { if (d[k] && I.items[k]) n++; });
      Object.keys(pend.del).forEach(function (sk) { n += Object.keys(pend.del[sk] || {}).length; });
      var bad = Object.keys(pend.bad).filter(function (k) { var m = P().get(k); return !!m && isBad(m); });
      return { on: !!(active && uid), live: !!(active && liveAll()), busy: !!inFlight, ok: stat.ok, err: stat.err, errAt: stat.errAt, pending: n, bad: bad, offline: navigator.onLine === false };
    },
    /**
     * «Volver a traer todo de la nube»: se olvida qué versión de cada página se había visto y se traen todas otra vez,
     * fusionadas con lo de aquí (no se borra nada; lo de aquí que la nube no tenga, se sube). También se vuelven a
     * probar las páginas que la nube no aceptaba.
     */
    repair: function () {
      if (!active) return Promise.resolve();
      pend.cvs = {}; pend.miss = {}; pend.bad = {}; savePend();
      settled = {}; opened = {}; lastIdx = {};
      return run(null, true);
    },
    /**
     * Al abrir una página: se trae su contenido de la nube (una lectura) y se fusiona con el de aquí, aunque ya se
     * hubiera dado por visto. Lo que se ve al abrirla es siempre lo último, pase lo que pase con los avisos.
     * → true si ha traído algo
     */
    refresh: function (id) {
      var m = P().get(id), u = uid;
      if (!m || !active || !u || !DB() || navigator.onLine === false) return Promise.resolve(false);
      // Una vez cada 20 s por página como mucho (abrir y cerrar seguido no gasta lecturas)
      if (Date.now() - (opened[id] || 0) < 20000) return Promise.resolve(false);
      opened[id] = Date.now();
      if (m.team && teams().indexOf(m.team) < 0) return Promise.resolve(false);
      // Con cambios aquí sin subir, la sincronización ya la fusiona con la de la nube
      if ((P().index().dirty[id] || 0) & 2) { PageSync.schedule(); return Promise.resolve(false); }
      return F().getDoc(pageRef(m.team || null, id)).then(function (s) {
        var loc = P().get(id);
        if (!s.exists() || !loc || !active || uid !== u || ((P().index().dirty[id] || 0) & 2)) return false;
        var r = remoteOf(s.data()), mine = clone(P().content(id)); mine.cv = loc.cv || 0;
        var mc = mergeContent(mine, r, pend.seen[id] || 0);
        P().applyContent(id, mc, mc.cv);
        pend.cvs[id] = r.cv || 0; delete pend.miss[id]; pend.seen[id] = Date.now(); savePend();
        // Aquí había algo que la nube no tenía: se sube
        if (differs(mc, r)) { P().index().dirty[id] = (P().index().dirty[id] || 0) | 2; PageSync.schedule(); }
        return true;
      }).catch(function () { return false; });
    },
    /** Borrado definitivo: también desaparece de la nube */
    removed: function (meta) {
      if (!meta) return;
      var sk = scopeKey(meta.team);
      pend.del[sk] = pend.del[sk] || {};
      pend.del[sk][meta.id] = Date.now();
      savePend();
    },
    /** Una página que vuelve de una copia: deja de estar pendiente de borrar y su contenido se sube otra vez entero */
    revived: function (id) {
      Object.keys(pend.del).forEach(function (sk) { delete pend.del[sk][id]; if (!Object.keys(pend.del[sk]).length) delete pend.del[sk]; });
      ['cvs', 'seen', 'miss', 'bad'].forEach(function (k) { delete pend[k][id]; });
      pendRaw = null; try { pendRaw = localStorage.getItem(KEY); } catch (e) { /* bloqueado */ }
      savePend();
    },
    /** Nada a medias: se resuelve cuando acaba la vuelta en curso (al eliminar la cuenta, con W.Auth.quiet) */
    idle: function () { return inFlight || Promise.resolve(); },
    /** Al eliminar la cuenta: borra de la nube todas tus páginas y devuelve su índice, que se borra al final */
    deleteRemote: function () {
      var u = W.Auth.user.uid;
      return W.Auth.eraseAll(F().collection(DB(), 'users', u, 'pages')).then(function () { return F().doc(DB(), 'users', u, 'state', 'pages'); });
    },
    /** Se vuelve a sincronizar. `lost`: en la nube puede faltar alguna de mis páginas; se suben todas (lo que ya esté, no se reescribe) */
    resume: function (lost) {
      if (lost) {
        var I = P().index();
        Object.keys(I.items).forEach(function (k) { if (!I.items[k].team) { I.dirty[k] = 3; delete pend.cvs[k]; } });
        P().saveNow(); savePend();
      }
      run(null, true);
    },
    /** Una página de equipo pasa a tus páginas: se quita del equipo */
    leaveTeam: function (id) {
      var m = P().get(id); if (!m || !m.team) return;
      [m].concat(P().descendants(id)).forEach(function (x) { PageSync.removed(x); });
    }
  };
  W.PageSync = PageSync;

  // Se enciende y se apaga con la sincronización de la cuenta
  if (W.Auth && W.Auth.onChange) {
    W.Auth.onChange(function (user) {
      if (user && W.Auth.isVerified && W.Auth.isVerified()) setTimeout(function () { if (W.Auth.db()) PageSync.start(user); }, 800);
      else PageSync.stop();
    });
  }
  window.addEventListener('online', function () { if (active) run(null, true); });
  window.addEventListener('offline', notify);
  // Al volver a la app (después de 10 s fuera), siempre se comprueba la nube: escuchando o no
  document.addEventListener('visibilitychange', function () { if (!document.hidden && active && Date.now() - lastRun > 10000) run(null, true); });
})(window.Whider);
