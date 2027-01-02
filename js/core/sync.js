// @ts-check
/**
 * WHIDER · Sincronización con la nube (Cloud Firestore: «lite» para subir, el completo para escuchar)
 *
 * Modelo "local primero": todo se guarda al instante en el dispositivo y, con sesión
 * iniciada, se sincroniza con users/{uid}/state/app (los apuntes, que pueden ser largos,
 * van aparte en users/{uid}/state/notes, en la misma transacción). Cada subida es una TRANSACCIÓN que
 * lee la versión de la nube, la FUSIONA con la local y escribe el resultado, así dos
 * dispositivos nunca se pisan:
 *  - Tareas, marcas personales, hábitos, automatizaciones y listas personalizadas: gana la
 *    modificación más reciente de cada elemento.
 *  - Registro de hábitos: en cada día gana la marca más reciente (así desmarcar también se sincroniza).
 *  - Borrados: se recuerdan para que no "resuciten" desde otro dispositivo.
 *  - Historial diario, enfoque y récords: se conserva el valor más alto.
 *  - Personaje y enfoque compartido: gana el cambio más reciente.
 * Se sube al abrir y tras cada cambio. Lo que cambia en la nube llega al momento: se escucha (W.Live) lo que
 * guardan los demás dispositivos y se fusiona aquí igual que al subir. Si no se puede
 * escuchar (sin conexión, un fallo o sin el SDK de escuchas), se vuelve a mirar la nube como antes: cada
 * 15 s si estás usando la app, cada minuto tras 2 min sin tocarla y cada 5 min tras 15 min.
 * Sin conexión no pasa nada: los datos ya están guardados y se suben al volver la red.
 * Si algo falla, el error se clasifica (conexión, sesión, permisos, choque con otro dispositivo,
 * límite de uso, tamaño o servidor), se explica en Ajustes y se reintenta solo cuando tiene sentido,
 * cada vez más espaciado (2 s, 4 s, 8 s… hasta 5 min).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var F = function () { return W.Auth.sdk(); }, S = function () { return W.State; }, U2 = function () { return W.U; };
  var ref = null, notesRef = null, timer = null, poll = null, applying = false, active = false, uid = null, lastPush = 0;
  var dirty = false, inFlight = null, queued = false, firstSyncPromise = null;
  // El archivo de completadas: lo que se está subiendo (y cuántas veces a la vez), quién espera a que acabe, y si ya se ha mirado
  var archiving = null, filing = 0, unfiled = false, afterFiling = null, bringing = false, looked = false;
  var listeners = [];
  // Con la app a la vista se mira la nube cada 15 s; un cambio se sube a los 0,6 s
  var POLL_EVERY = 15000, PUSH_DELAY = 600;
  // Firestore admite hasta 1 MiB por documento: se avisa a partir de 700 KB y no se intenta pasar de 1 MB
  var SIZE_WARN = 700 * 1024, SIZE_MAX = 1000 * 1000;
  /*
   * Firestore apunta en sus índices cada dato de un mapa (dos entradas por dato) y rechaza los documentos con más de 40.000
   * entradas. Lo pasan unos cientos de páginas del Cuaderno y, con los años, las marcas de lo borrado o el historial de los
   * antiguos hábitos; entonces dejaría de sincronizarse todo. Por eso, a partir de ENTRIES, lo que más ocupa va como texto en
   * `pack`, que solo gasta dos (aquí, los campos de HEAVY; en el Cuaderno, las páginas que no caben en el mapa:
   * js/core/pagesync.js). Por debajo, todo va como siempre: es lo que entienden las versiones anteriores a la 2.3.5. El
   * emulador de Firebase no aplica ese límite: las pruebas lo imitan (tests/e2e/muchos-datos.js).
   */
  var ENTRIES = 30000;
  /** Entradas de índice de un valor, como las cuenta Firestore: cada dato, dos; una lista o un mapa, dos y lo que llevan dentro */
  function entries(v) {
    if (v === undefined) return 0;
    if (!v || typeof v !== 'object') return 2;
    if (Array.isArray(v)) return 2 + v.length;
    return Object.keys(v).reduce(function (n, k) { return n + entries(v[k]); }, 2);
  }
  /**
   * El documento de las tareas, listo para la nube: las tareas, sin sus campos vacíos (W.Schema.leanTask), y si pasa de ENTRIES,
   * lo de HEAVY va como texto (en ese orden, lo que haga falta)
   */
  function shut(doc) {
    var out = Object.assign({}, doc), n, packed = {};
    if (Array.isArray(doc.tasks)) out.tasks = doc.tasks.map(W.Schema.leanTask);
    n = entries(out);
    if (n <= Sync.ENTRIES) return out;
    HEAVY.some(function (k) {
      if (out[k] === undefined) return false;
      n -= entries(out[k]); packed[k] = out[k]; delete out[k];
      return n <= Sync.ENTRIES;
    });
    out.pack = JSON.stringify(packed);
    return out;
  }
  /** El documento tal y como era antes de shut */
  function open(doc) {
    if (!doc) return doc;
    var out = Object.assign({}, doc), packed = {};
    if (Array.isArray(doc.tasks)) out.tasks = doc.tasks.map(W.Schema.fullTask);
    if (typeof doc.pack !== 'string') return out;
    delete out.pack;
    try { packed = JSON.parse(doc.pack) || {}; } catch (e) { console.warn('Sincronización: pack ilegible'); }
    return Object.assign(packed, out);
  }
  /** Lo que ocupa en la nube un documento de shut, en bytes (por lo alto) */
  function weigh(sent) { return utf8Size(JSON.stringify(Object.assign({}, sent, { pack: '' }))) + utf8Size(sent.pack || ''); }
  // Lo que puede ir como texto en el documento de las tareas
  var HEAVY = ['habitLog', 'doneLog', 'focus', 'sync'];
  var retryTimer = null, retryN = 0, lastInput = Date.now();
  // Cuánto se espera, en un dispositivo recién estrenado, antes de decir que tus datos aún no han llegado
  var MISSING_AFTER = 2500, startAt = 0;
  // Desde cuándo hay cambios sin subir: se guarda para saberlo también al volver a abrir la app
  var PENDING = 'whider.unsynced';
  // Escuchas: lo último que ha llegado de cada documento, la versión ya fusionada aquí y si hay que mirarlo al acabar una subida
  var remote = { app: undefined, notes: undefined }, seen = { app: -1, notes: -1 }, pullT = null, pullAfterPush = false;

  function tell(s) { listeners.forEach(function (fn) { try { fn(s); } catch (e) { console.error(e); } }); }
  function utf8Size(str) { return new TextEncoder().encode(str).length; }
  /** Espera antes de reintentar: 2, 4, 8… s (o desde 1 min si la nube está al límite), hasta 5 min, ±20 % */
  function backoff(n, slow, rnd) {
    var base = Math.min(300000, (slow ? 60000 : 2000) * Math.pow(2, Math.max(0, n)));
    return Math.round(base * (0.8 + (rnd === undefined ? Math.random() : rnd) * 0.4));
  }
  /** Cada cuánto mirar la nube según el tiempo que llevas sin tocar la app */
  function pollEvery(idle) { return idle < 120000 ? POLL_EVERY : idle < 900000 ? 60000 : 300000; }

  /* Fusión de dos versiones de la misma tarea: gana la editada más tarde, pero los campos que la
     otra cambió después (según su hora, «ft») se conservan. Algunos campos van juntos. */
  var FIELD_GROUPS = { done: ['done', 'doneOn', 'doneAt', 'spawnedId'], date: ['date', 'dom', 'warnedAt', 'remindedAt'], repeat: ['repeat', 'days'] };
  function stampOf(x) { return x.updatedAt || x.createdAt || 0; }
  /**
   * El tiempo dedicado a una tarea solo suma: se queda el mayor. Menos en una de cada día, que empieza de cero cada día: ahí
   * cuenta el de la última vez que se hizo, y solo entre los de ese mismo día, el mayor.
   */
  function spentIn(win, lose) {
    var a = win.focusMin || 0, b = lose.focusMin || 0;
    var X = W.Schema, da = X.isRoutine(win) ? X.workedOn(win) : '', db = X.isRoutine(win) ? X.workedOn(lose) : '';
    return da === db ? Math.max(a, b) : da > db ? a : b;
  }
  function mergeTask(x, y) {
    var sx = stampOf(x), sy = stampOf(y);
    var win = sy > sx ? y : x, lose = win === x ? y : x;
    var fw = win.ft || {}, fl = lose.ft || {};
    var keys = Object.keys(fl).filter(function (k) { return (fl[k] || 0) > (fw[k] || 0); });
    var spent = spentIn(win, lose);
    if (!keys.length && spent === (win.focusMin || 0)) return win;
    var out = Object.assign({}, win, { ft: Object.assign({}, fw) });
    keys.forEach(function (k) {
      (FIELD_GROUPS[k] || [k]).forEach(function (f) { out[f] = lose[f]; });
      out.ft[k] = fl[k];
    });
    out.focusMin = spent;
    out.updatedAt = Math.max(sx, sy);
    return out;
  }

  /* ---------- Lo de esta cuenta ha desaparecido de la nube ---------- */
  var gone = null, goneT = null; // lo que falta (app: tareas y ajustes · pages: el Cuaderno · aparte: W.Vault) y desde cuándo (at)
  /**
   * Estaba en la nube y ya no está. O la cuenta se está eliminando desde otro dispositivo (primero sus datos y enseguida
   * ella) o alguien los ha borrado a mano en Firebase. Hasta saberlo, desde aquí no se sube nada: los datos de una cuenta
   * eliminada volverían a la nube, y ya nadie podría borrarlos.
   */
  function vanished(what) {
    if (gone) { gone[what] = true; return; }
    if (!active || W.Auth.quiet) return; // se está eliminando desde aquí
    gone = { at: Date.now() }; gone[what] = true;
    W.Auth.quiet = true;
    Sync.setStatus('connecting');
    askGone(gone, 0);
  }
  /** Vuelve a estar: al final no se eliminó */
  function back(what) {
    if (!gone || !gone[what]) return;
    delete gone[what];
    if (!gone.app && !gone.pages && !gone.aparte) endGone(false);
  }
  function endGone(lost) { gone = null; clearTimeout(goneT); W.Auth.resume(lost); }
  function askGone(g, n) {
    W.Auth.wasDeleted(uid).then(function (yes) {
      if (gone !== g) return;
      if (yes) { W.App.accountGone(); return; }
      // Ha pasado de sobra lo que puede tardar en eliminarse y sigue existiendo: lo de aquí vuelve a la nube
      if (yes === false && Date.now() - g.at > Sync.goneWait) { endGone(true); return; }
      goneT = setTimeout(function () { askGone(g, n + 1); }, Math.min(15000, 1000 * Math.pow(2, n)));
    });
  }

  /*
   * ---------- Escuchas (W.Live) ----------
   * La copia de las tareas puede ocupar cientos de KB, y el plan gratuito de Firebase deja descargar 10 GiB al mes entre todos: solo
   * se escucha lo que se guarde después de la última versión fusionada aquí (la hora de cada versión es siempre mayor que la de la
   * anterior, vayan como vayan los relojes). Así no se vuelve a descargar entera al abrir la app, al volver a ella ni al guardar
   * desde aquí. Si la nube no admitiera esa consulta, se escucha el documento, como hasta la 2.3.4 (`whole`).
   * El de los apuntes existe siempre, aunque esté vacío: si desaparece, es que se está eliminando la cuenta.
   */
  var whole = false, unheard = false;
  function liveOk() { return !!(W.Live && W.Live.ok('sync:app') && W.Live.ok('sync:notes')); }
  function watch() {
    if (!active || !uid || !W.Live || !W.Live.available()) return;
    var u = uid, there = false;
    remote = { app: undefined, notes: undefined };
    W.Live.watch('sync:notes', function (L, d) { return L.docLive(d, 'users', u, 'state', 'notes'); }, function (snap) {
      if (!active || uid !== u) return;
      if (!snap.exists() && there && S().meta.synced === u) { vanished('app'); return; }
      if (snap.exists()) { there = true; back('app'); }
      heard('notes', snap.exists() ? snap.data() || null : null);
    });
  }
  /** Las tareas: se empieza al acabar la primera subida, y otra vez tras guardar algo desde aquí */
  function watchApp() {
    if (!active || !uid || !W.Live || !W.Live.available()) return;
    var u = uid;
    W.Live.watch('sync:app', function (L, d) {
      return whole ? L.docLive(d, 'users', u, 'state', 'app') : L.queryLive(L.collectionLive(d, 'users', u, 'state'), L.whereLive('updatedAt', '>', seen.app));
    }, function (snap) {
      if (!active || uid !== u) return;
      var x = null;
      if (whole) x = snap.exists() ? snap : null;
      else snap.forEach(function (y) { if (y.id === 'app') x = y; });
      if (whole && !x && S().meta.synced === u) { vanished('app'); return; }
      if (x) back('app');
      // (false: no hay ninguna versión posterior a la que ya está aquí)
      heard('app', x ? x.data() || null : whole ? null : false);
    }, {
      onError: function (e) {
        var code = String((e && e.code) || '').replace(/^firestore\//, '');
        if (!active || uid !== u || whole || !/^(permission-denied|failed-precondition|invalid-argument|unimplemented)$/.test(code)) return;
        whole = true;
        watchApp();
      }
    });
  }
  function heard(k, data) {
    remote[k] = data;
    clearTimeout(pullT);
    pullT = setTimeout(pull, 120);
  }
  function unwatch() {
    clearTimeout(pullT); pullAfterPush = false; unheard = false;
    remote = { app: undefined, notes: undefined }; seen = { app: -1, notes: -1 };
    if (W.Live) { W.Live.stop('sync:app'); W.Live.stop('sync:notes'); }
  }
  /** Lo que ha llegado de la nube (de otro dispositivo) se fusiona con lo de aquí, como al subir */
  function pull() {
    if (!active || remote.app === undefined || remote.notes === undefined) return;
    // Durante una subida se espera a que acabe: la transacción ya fusiona lo que haya en la nube
    if (inFlight) { pullAfterPush = true; return; }
    var main = open(remote.app || null), noteDoc = remote.notes;
    var ua = main ? main.updatedAt || 0 : 0, un = noteDoc ? noteDoc.updatedAt || 0 : 0;
    // Lo que se escuchó antes de guardar algo desde aquí ya está fusionado
    if (!whole && ua <= seen.app) { main = null; ua = seen.app; }
    if (ua !== seen.app || un !== seen.notes) {
      seen.app = ua; seen.notes = un;
      var notes = noteDoc && Array.isArray(noteDoc.notes) ? noteDoc.notes : (main && main.notes) || [];
      var rem = main || noteDoc ? Object.assign({}, main || {}, { notes: notes }) : null;
      if (rem) {
        var local = S().snapshot(), merged = Sync.merge(local, rem);
        var toArchive = leftOut(merged, local, rem);
        if (toArchive.length && S().addToArchive(toArchive)) Sync.archiveRemote(toArchive, true);
        if (!Sync.same(merged, local)) {
          applying = true;
          try { S().applySnapshot(merged, 'sync'); } finally { applying = false; }
        }
      }
    }
    bringArchive();
    // Al día con la nube (también al recuperar la conexión, si no queda nada por subir)
    if (!dirty && !inFlight && (Sync.status === 'synced' || Sync.status === 'connecting' || Sync.status === 'offline')) Sync.setStatus('synced');
  }

  /** Lo que la marca de archivo deja fuera, de aquí o de la nube, va al archivo: no se pierde. Lo borrado no vuelve */
  function leftOut(merged, local, rem) {
    var m = merged.sync || {}, st = S();
    if (!m.archivedBefore) return [];
    return (local.tasks || []).concat((rem && rem.tasks) || []).filter(function (t) {
      return st.isArchived(t, m.archivedBefore) && st.touchedAt(t) > Math.max(m.resetAt || 0, (m.deleted || {})[t.id] || 0);
    });
  }
  /**
   * Trae del archivo de la nube las completadas que aquí faltan: en un dispositivo nuevo, todas (hasta las que guarda cada uno); si
   * las ha archivado otro, las de los meses que han cambiado desde la última vez. Se mira al cambiar la marca de archivo y una vez
   * cada vez que se abre la app
   */
  function bringArchive() {
    var st = S(), mark = st.syncMeta.archivedBefore || 0, reset = st.syncMeta.resetAt || 0, last = st.meta.archiveAt || 0, u = uid, found = [], PAGE = 20;
    var more = mark > (st.meta.archiveMark || 0);
    if (!active || bringing || filing || !mark || st.meta.archiveErase || (looked && !more)) return;
    // Un día de margen, por si el reloj de otro dispositivo va atrasado
    var col = F().collection(W.Auth.db(), 'users', u, 'archive'), since = F().where('updatedAt', '>', more ? last - 86400000 : last);
    var next = function (until) {
      var q = [col, since].concat(until ? F().where('updatedAt', '<', until) : [], F().orderBy('updatedAt', 'desc'), F().limit(PAGE));
      return F().getDocs(F().query.apply(null, q)).then(function (snap) {
        var at = 0;
        snap.forEach(function (d) { var x = d.data(); at = x.updatedAt; last = Math.max(last, at); found = found.concat(x.tasks || []); });
        return snap.size === PAGE && found.length < 5000 ? next(at) : null;
      });
    };
    bringing = true;
    next(0).then(function () {
      if (!active || uid !== u) return;
      looked = true;
      var n = st.addToArchive(found.filter(function (t) { return t && t.id && t.done && st.touchedAt(t) > reset && !st.find(t.id); }));
      if (last !== st.meta.archiveAt) st.setMeta('archiveAt', last);
      if (more) st.setMeta('archiveMark', mark);
      if (!n) return;
      applying = true;
      try { st.notify('sync'); } finally { applying = false; }
    }).catch(function (e) { console.warn('Archivo:', (e && e.code) || e); /* se prueba otra vez con la siguiente sincronización */ })
      .then(function () { bringing = false; });
  }
  /** «Restablecer todo»: también el archivo de la nube. Si ahora no se puede, con la siguiente sincronización */
  function eraseArchive() {
    var u = uid;
    if (!active || filing) return;
    filing++;
    archiving = W.Auth.eraseAll(F().collection(W.Auth.db(), 'users', u, 'archive')).then(function () {
      if (uid !== u) return false;
      S().setMeta('archiveErase', false);
      // Lo que se haya archivado mientras tanto (al recuperar una copia, por ejemplo) sí se queda
      return !!S().archived().length;
    }, function (e) { console.warn('Archivo:', (e && e.code) || e); }).then(filed).then(function (more) {
      if (more && active && uid === u) Sync.archiveRemote(S().archived(), true);
    });
  }
  function filed(did) {
    if (--filing === 0) { unfiled = false; bringArchive(); }
    return did;
  }

  /** Desde cuándo hay cambios de este dispositivo sin subir. Se recuerda aunque se cierre la app */
  function setPending(on) {
    if (on && Sync.pendingSince) return;
    Sync.pendingSince = on ? Date.now() : null;
    try { if (on) localStorage.setItem(PENDING, String(Sync.pendingSince)); else localStorage.removeItem(PENDING); } catch (e) { /* bloqueado */ }
  }

  var Sync = {
    status: 'off',       // off · connecting · synced · pending · offline · unverified · error
    lastAt: null,
    /** Último error: { kind, text, retry, code, at } (kind: connection, auth, unverified, permissions, conflict, quota, size, server) */
    lastError: null,
    /** Primer cambio de este dispositivo que aún no está en la nube */
    pendingSince: null,
    /** Próximo reintento programado (marca de tiempo) */
    retryAt: null,
    /** Tamaño del documento principal en la última subida (bytes) y sus límites */
    size: 0,
    SIZE_WARN: SIZE_WARN,
    SIZE_MAX: SIZE_MAX,
    mergeTask: mergeTask,
    backoff: backoff,
    pollEvery: pollEvery,
    /** ¿Se está escuchando la nube (los cambios de otros dispositivos llegan solos)? */
    live: liveOk,
    /** Milisegundos desde la última vez que se tocó la app (lo usan también el Cuaderno y Personas) */
    idleFor: function () { return Date.now() - lastInput; },
    onStatus: function (fn) { listeners.push(fn); },

    /**
     * Traduce un fallo de la nube a algo que se entiende y dice si tiene sentido reintentar.
     * ctx: { offline, verified }
     */
    classify: function (e, ctx) {
      ctx = ctx || {};
      var code = String((e && e.code) || '').replace(/^firestore\//, ''), msg = String((e && e.message) || '');
      // (con el SDK ligero, lo que la nube rechaza por lo que lleva llega como «failed-precondition»)
      if (code === 'size' || (/^(invalid-argument|failed-precondition)$/.test(code) && /size|bytes|too large|exceed|index entries/i.test(msg))) {
        return { kind: 'size', retry: false, text: W.t('Tus datos ya no caben en la copia de la nube (máximo 1 MB). Siguen a salvo en este dispositivo: archiva las tareas completadas antiguas en Ajustes → Datos.') };
      }
      if (ctx.offline || code === 'unavailable' || code === 'deadline-exceeded' || /network|failed to fetch|offline|load failed/i.test(msg)) {
        return { kind: 'connection', retry: true, text: W.t('Sin conexión con la nube. Tus cambios están guardados aquí y se subirán solos.') };
      }
      if (code === 'unauthenticated') return { kind: 'auth', retry: false, text: W.t('La sesión ha caducado. Vuelve a iniciar sesión para seguir guardando en la nube.') };
      if (code === 'permission-denied') {
        return ctx.verified === false
          ? { kind: 'unverified', retry: false, text: W.t('Verifica tu correo para activar la copia en la nube.') }
          : { kind: 'permissions', retry: false, text: W.t('La nube no ha aceptado los cambios. Cierra sesión y vuelve a entrar; si sigue pasando, escríbenos.') };
      }
      if (code === 'aborted' || code === 'failed-precondition') return { kind: 'conflict', retry: true, text: W.t('Otro dispositivo estaba guardando a la vez. Se vuelve a intentar enseguida.') };
      if (code === 'resource-exhausted') return { kind: 'quota', retry: true, slow: true, text: W.t('La nube está al límite de uso. Se volverá a intentar en unos minutos.') };
      return { kind: 'server', retry: true, text: W.t('La nube no responde bien ahora mismo. Se volverá a intentar.') };
    },

    setStatus: function (s) {
      try { document.documentElement.setAttribute('data-sync', s); } catch (e) { /* sin documento (pruebas) */ }
      if (Sync.status === s && s !== 'synced') return;
      Sync.status = s;
      if (s === 'synced') Sync.lastAt = Date.now();
      tell(s);
    },
    /**
     * Dispositivo recién estrenado: ¿falta por llegar lo que la cuenta ya tenía en la nube? ('app' = tareas y ajustes; 'pages' =
     * Cuaderno). Lo normal es que llegue en un segundo: solo se dice (W.UI.arriving) si tarda más o si la nube no responde
     */
    missing: function (part) {
      var w = S().meta.waiting;
      return !!(uid && w && w[part || 'app'] && (Date.now() - startAt > MISSING_AFTER || /^(error|offline|unverified)$/.test(Sync.status)));
    },
    /** Esa parte ya está aquí */
    arrived: function (part) {
      var w = S().meta.waiting;
      if (!w || !w[part]) return;
      var left = {}; Object.keys(w).forEach(function (k) { if (k !== part) left[k] = 1; });
      S().setMeta('waiting', Object.keys(left).length ? left : null);
    },

    /* ---------- Fusión (función pura, sin efectos) ---------- */
    merge: function (a, b) {
      if (!b) return a;
      if (!a) return b;
      var sa = a.sync || {}, sb = b.sync || {};
      var deleted = {};
      [sa.deleted || {}, sb.deleted || {}].forEach(function (d) {
        Object.keys(d).forEach(function (k) { deleted[k] = Math.max(deleted[k] || 0, d[k]); });
      });
      var stamp = function (x) { return x.updatedAt || x.createdAt || 0; };

      // Tareas: por tarea gana la más reciente, campo a campo si las dos traen la hora de sus campos
      var byId = {};
      (a.tasks || []).concat(b.tasks || []).forEach(function (t) {
        if (!t || !t.id) return;
        byId[t.id] = byId[t.id] ? mergeTask(byId[t.id], t) : t;
      });
      // Lo completado antes de la marca de archivo vive en el archivo, no en la copia principal
      var archivedBefore = Math.max(sa.archivedBefore || 0, sb.archivedBefore || 0);
      var tasks = Object.keys(byId).map(function (k) { return byId[k]; })
        .filter(function (t) { return !(deleted[t.id] && deleted[t.id] >= stamp(t)); })
        .filter(function (t) { return !(archivedBefore && t.done && (t.doneAt || 0) < archivedBefore); })
        .sort(function (x, y) { return (x.createdAt || 0) - (y.createdAt || 0); });

      var newer = function (key, field) { return (sa[key] || 0) >= (sb[key] || 0) ? a[field] : b[field]; };
      // Categorías: el nombre, el color y el orden, los del lado que las cambió más tarde. Las que ha creado cada uno se
      // juntan (si no, crear una en el móvil sin conexión y otra en el ordenador hacía desaparecer la primera, y sus
      // tareas se quedaban sin categoría) y las quitadas (marca «list:<id>») no vuelven.
      // Si nadie las ha tocado nunca (las dos en 0), las que tengan alguna: un dispositivo recién estrenado, que
      // empieza sin categorías, no deja sin la suya a las tareas de la cuenta.
      var listsAt = Math.max(sa.listsAt || 0, sb.listsAt || 0);
      var listsOf = function () {
        var la = sa.listsAt || 0, lb = sb.listsAt || 0;
        if (!la && !lb) return (a.lists && a.lists.length ? a.lists : b.lists) || a.lists;
        var base = la >= lb ? a : b, other = base === a ? b : a, have = {}, before = base.lists || [];
        // ¿El último cambio lo hizo una versión que anota lo que quita («list:*»)? Si no, lo que falta en su lista es que lo quitó
        var marks = (((base.sync || {}).deleted || {})['list:*'] || 0) >= listsAt;
        var out = before.filter(function (l) { have[l.id] = true; return !deleted['list:' + l.id]; });
        var changed = out.length !== before.length;
        if (la && lb) (other.lists || []).forEach(function (l) {
          if (!l || !l.id || have[l.id] || deleted['list:' + l.id]) return;
          if (marks) { out.push(l); changed = true; } else deleted['list:' + l.id] = listsAt;
        });
        // Lo juntado va un paso por delante de los dos lados: así lo aceptan también las versiones anteriores
        if (changed) { listsAt++; deleted['list:*'] = Math.max(deleted['list:*'] || 0, listsAt); }
        return out;
      };

      // Si un dispositivo restableció los datos después de los cambios del otro, ese reinicio manda
      var resetA = sa.resetAt || 0, resetB = sb.resetAt || 0;
      var logsFrom = resetA > resetB ? [a] : resetB > resetA ? [b] : [a, b];
      var maxMap = function (field, inner) {
        var out = {};
        logsFrom.forEach(function (src) {
          var m = src[field] || {};
          Object.keys(m).forEach(function (d) {
            if (inner) {
              var cur = out[d] || { min: 0, sessions: 0 };
              out[d] = { min: Math.max(cur.min, m[d].min || 0), sessions: Math.max(cur.sessions, m[d].sessions || 0) };
            } else out[d] = Math.max(out[d] || 0, m[d] || 0);
          });
        });
        return out;
      };

      // Completadas por día: el recuento más alto de los dos, salvo si uno desmarcó después una tarea de ese día (doneLogAt)
      var doneLog = maxMap('doneLog', false), undoneA = sa.doneLogAt || {}, undoneB = sb.doneLogAt || {}, doneLogAt = {}, oldest = Date.now() - 120 * 86400000;
      Object.keys(Object.assign({}, undoneA, undoneB)).forEach(function (d) {
        var x = undoneA[d] || 0, y = undoneB[d] || 0;
        if (Math.max(x, y) > oldest) doneLogAt[d] = Math.max(x, y);
        if (x !== y && logsFrom.length === 2) doneLog[d] = ((x > y ? a : b).doneLog || {})[d] || 0;
      });

      // Récords
      var ra = a.records || {}, rb = b.records || {};
      var recSources = logsFrom.map(function (src) { return src.records || {}; });
      var best = {};
      recSources.forEach(function (r) {
        Object.keys(r.best || {}).forEach(function (k) {
          if (!best[k] || r.best[k].value > best[k].value) best[k] = r.best[k];
        });
      });
      var hist = {};
      recSources.forEach(function (r) { (r.history || []).forEach(function (h) { hist[h.id] = h; }); });
      var marks = {};
      (ra.custom || []).concat(rb.custom || []).forEach(function (m) {
        if (!m || !m.id) return;
        var prev = marks[m.id];
        var entries = {};
        (prev ? prev.entries : []).concat(m.entries || []).forEach(function (e) { if (e && e.id) entries[e.id] = e; });
        var base = !prev || (m.updatedAt || 0) > (prev.updatedAt || 0) ? m : prev;
        marks[m.id] = Object.assign({}, base, {
          updatedAt: Math.max(m.updatedAt || 0, prev ? prev.updatedAt || 0 : 0),
          entries: Object.keys(entries).map(function (k) { return entries[k]; })
            .filter(function (e) { return !deleted['entry:' + e.id]; })
            .sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : (x.at || 0) - (y.at || 0); })
        });
      });
      var custom = Object.keys(marks).map(function (k) { return marks[k]; })
        .filter(function (m) { return !(deleted['mark:' + m.id] && deleted['mark:' + m.id] >= (m.updatedAt || 0)); });

      // Hábitos, automatizaciones y listas personalizadas: por elemento, gana el más reciente
      var newestById = function (field, prefix) {
        var map = {};
        (a[field] || []).concat(b[field] || []).forEach(function (x) {
          if (x && x.id && (!map[x.id] || stamp(x) > stamp(map[x.id]))) map[x.id] = x;
        });
        return Object.keys(map).map(function (k) { return map[k]; })
          .filter(function (x) { return !(deleted[prefix + x.id] && deleted[prefix + x.id] >= stamp(x)); })
          .sort(function (x, y) { return (x.order || 0) - (y.order || 0) || (x.createdAt || 0) - (y.createdAt || 0); });
      };
      // El registro de un hábito borrado se va con él (si ha vuelto de una copia, se queda)
      var habits = newestById('habits', 'habit:'), habitLog = {}, alive = {};
      habits.forEach(function (h) { alive[h.id] = true; });
      logsFrom.forEach(function (src) {
        var L = src.habitLog || {};
        Object.keys(L).forEach(function (hid) {
          if (deleted['habit:' + hid] && !alive[hid]) return;
          var days = L[hid] || {}, out = habitLog[hid] || (habitLog[hid] = {});
          Object.keys(days).forEach(function (d) {
            var e = days[d];
            if (e && (!out[d] || (e.at || 0) > (out[d].at || 0))) out[d] = e;
          });
        });
      });

      var ma = a.meta || {}, mb = b.meta || {};
      var newest = function (x, y) { if (!x) return y || null; if (!y) return x; return (y.at || 0) > (x.at || 0) ? y : x; };

      // Amigos, dispositivos y enfoque compartido
      var soa = a.social || {}, sob = b.social || {};
      var perKey = function (ka, kb, field) {
        var out = {};
        [ka || {}, kb || {}].forEach(function (m) { Object.keys(m).forEach(function (k) { if (!out[k] || (m[k][field] || 0) > (out[k][field] || 0)) out[k] = m[k]; }); });
        return out;
      };
      var cheers = {};
      (soa.cheers || []).concat(sob.cheers || []).forEach(function (c) { if (c && c.id) cheers[c.id] = c; });

      var lists = listsOf() || a.lists || b.lists;
      return {
        v: 1,
        tasks: tasks,
        lists: lists,
        settings: newer('settingsAt', 'settings') || a.settings || b.settings,
        profile: newer('profileAt', 'profile') || a.profile || b.profile,
        focus: maxMap('focus', true),
        doneLog: doneLog,
        records: {
          best: best,
          history: Object.keys(hist).map(function (k) { return hist[k]; }).sort(function (x, y) { return (x.at || 0) - (y.at || 0); }).slice(-300),
          custom: custom
        },
        habits: habits,
        habitLog: habitLog,
        rules: newestById('rules', 'rule:'),
        filters: newestById('filters', 'filter:'),
        notes: newestById('notes', 'note:'),
        templates: newestById('templates', 'tpl:'),
        character: newest(a.character, b.character),
        social: {
          friends: perKey(soa.friends, sob.friends, 'at'),
          devices: perKey(soa.devices, sob.devices, 'seen'),
          focus: newest(soa.focus, sob.focus),
          spaces: perKey(soa.spaces, sob.spaces, 'at'),
          code: soa.code || sob.code || null,
          enabled: (soa.enabledAt || 0) >= (sob.enabledAt || 0) ? !!soa.enabled : !!sob.enabled,
          enabledAt: Math.max(soa.enabledAt || 0, sob.enabledAt || 0),
          cheers: Object.keys(cheers).map(function (k) { return cheers[k]; }).sort(function (x, y) { return x.at - y.at; }).slice(-30),
          invites: perKey(soa.invites, sob.invites, 'at'),
          chats: (function () {
            // Lo leído es lo máximo de los dos lados; silenciar y fijar, lo último que se cambió
            var out = perKey(soa.chats, sob.chats, 'at'), A = soa.chats || {}, B = sob.chats || {};
            Object.keys(out).forEach(function (k) { out[k] = Object.assign({}, out[k], { read: Math.max((A[k] || {}).read || 0, (B[k] || {}).read || 0) }); });
            return out;
          })()
        },
        meta: {
          createdAt: Math.min(ma.createdAt || Date.now(), mb.createdAt || Date.now()),
          onboarded: !!(ma.onboarded || mb.onboarded)
        },
        sync: {
          deleted: deleted,
          settingsAt: Math.max(sa.settingsAt || 0, sb.settingsAt || 0),
          listsAt: listsAt,
          profileAt: Math.max(sa.profileAt || 0, sb.profileAt || 0),
          resetAt: Math.max(resetA, resetB),
          archivedBefore: archivedBefore || undefined,
          doneLogAt: Object.keys(doneLogAt).length ? doneLogAt : undefined
        }
      };
    },

    /** Representación estable para comparar versiones */
    fingerprint: function (snap) {
      if (!snap) return '';
      var copy = JSON.parse(JSON.stringify(snap));
      delete copy.updatedAt; delete copy.device;
      (copy.tasks || []).sort(function (x, y) { return x.id < y.id ? -1 : 1; });
      var stable = function (v) {
        if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
        if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
        return JSON.stringify(v);
      };
      return stable(copy);
    },
    /** ¿Dicen lo mismo? Casi siempre son idénticos, y comparar el texto cuesta diez veces menos: la huella, solo si difiere */
    same: function (x, y) { return JSON.stringify(x) === JSON.stringify(y) || Sync.fingerprint(x) === Sync.fingerprint(y); },

    /* ---------- Ciclo de vida ---------- */
    /** Se resuelve tras la primera sincronización (o a los pocos segundos si no hay red) */
    firstSync: function () { return firstSyncPromise || Promise.resolve(); },

    start: function (user) {
      Sync.stop();
      if (!user || !W.Auth.db()) return Promise.resolve();
      var st = S();
      uid = user.uid;
      // Los datos locales eran de otra cuenta: se limpian antes de cargar los de esta
      if (st.meta.owner && st.meta.owner !== uid) st.clearLocal();
      // Dispositivo recién estrenado: lo que la cuenta ya tenía está por llegar (en una recién creada no hay nada que esperar)
      if (st.meta.owner !== uid && !W.Auth.isNew()) st.setMeta('waiting', { app: 1, pages: 1 });
      st.setMeta('owner', uid);
      st.setMeta('guest', false);
      ref = F().doc(W.Auth.db(), 'users', uid, 'state', 'app');
      notesRef = F().doc(W.Auth.db(), 'users', uid, 'state', 'notes');
      active = true;
      Sync.setStatus('connecting');
      var resolveFirst;
      firstSyncPromise = new Promise(function (r) { resolveFirst = r; });
      // Lo que quedó sin subir la última vez (se cerró la app sin conexión)
      try { Sync.pendingSince = +localStorage.getItem(PENDING) || null; } catch (e) { /* bloqueado */ }
      // Si tarda más de 5 s, se sigue sin esperarla (y se toma como no hecha)
      setTimeout(function () { resolveFirst(false); }, 5000);
      // true si la primera sincronización ha ido bien (con lo de la nube ya aquí); false si no (push no falla nunca:
      // lo que no se pudo subir se ve en el estado)
      // La app se cerró mientras se eliminaba la cuenta, y no se llegó a eliminar: a la nube puede faltarle algo de aquí
      if (st.meta.deleting) setTimeout(function () { if (active) W.Auth.resume(true); }, 0);
      var u = uid;
      Sync.push(true).then(function () {
        if (uid === u && !(W.Live && W.Live.has('sync:app'))) watchApp();
        resolveFirst(Sync.status === 'synced' || Sync.status === 'pending');
      }, function () { resolveFirst(false); });
      startAt = Date.now(); looked = false;
      if (st.meta.waiting) setTimeout(function () { if (active) tell(Sync.status); }, MISSING_AFTER + 50);
      watch();
      clearInterval(poll);
      // Respaldo: solo se mira la nube cada cierto tiempo si no se está escuchando
      poll = setInterval(function () {
        if (!document.hidden && active && !dirty && !inFlight && !liveOk() && Date.now() - lastPush >= pollEvery(Date.now() - lastInput)) Sync.push();
      }, 5000);
      return firstSyncPromise;
    },
    stop: function () {
      active = false;
      if (gone) { gone = null; clearTimeout(goneT); W.Auth.quiet = false; }
      unwatch();
      ref = null; notesRef = null; uid = null; dirty = false;
      clearTimeout(timer); clearInterval(poll); clearTimeout(retryTimer);
      retryN = 0; Sync.retryAt = null; Sync.lastError = null; Sync.pendingSince = null;
      Sync.setStatus('off');
    },
    restart: function () { if (W.Auth.user) return Sync.start(W.Auth.user); return Promise.resolve(); },

    /** Llamado tras cada cambio local */
    schedule: function () {
      if (!active || applying) return;
      dirty = true;
      setPending(true);
      clearTimeout(timer);
      Sync.setStatus('pending');
      timer = setTimeout(function () { Sync.push(); }, PUSH_DELAY);
    },

    /**
     * Sube los cambios: transacción que lee la nube, fusiona y escribe.
     * Si la versión fusionada trae novedades de otro dispositivo, se aplican en local.
     */
    push: function (initial) {
      clearTimeout(timer);
      clearTimeout(retryTimer); Sync.retryAt = null;
      if (!active || !ref) return Promise.resolve();
      if (inFlight) { queued = true; return inFlight; }
      if (W.Auth.quiet) return Promise.resolve();
      // Lo que se acaba de archivar, primero a su sitio: los demás dispositivos lo buscan en cuanto ven que ya no está aquí
      if (filing) return afterFiling || (afterFiling = archiving.then(function () { afterFiling = null; return Sync.push(initial); }));
      var myRef = ref, myNotes = notesRef, me = uid;
      dirty = false;
      lastPush = Date.now();
      if (navigator.onLine === false) { Sync.setStatus('offline'); dirty = true; return Promise.resolve(); }
      inFlight = F().runTransaction(W.Auth.db(), function (tx) {
        return tx.get(myRef).then(function (snap) {
          return tx.get(myNotes).then(function (nsnap) {
            var main = snap.exists() ? open(snap.data()) : null;
            // Ya estaba en la nube y ahora no: no se vuelve a crear sin saber por qué ha desaparecido
            if (!main && S().meta.synced === me) throw { code: 'vanished' };
            var noteDoc = nsnap.exists() ? nsnap.data() : null;
            var mainAt = main ? main.updatedAt || 0 : 0, notesAt = noteDoc ? noteDoc.updatedAt || 0 : 0;
            var remoteNotes = noteDoc && Array.isArray(noteDoc.notes) ? noteDoc.notes : (main && main.notes) || [];
            var remote = main || noteDoc ? Object.assign({}, main || {}, { notes: remoteNotes }) : null;
            var local = S().snapshot();
            var merged = Sync.merge(local, remote);
            var toArchive = leftOut(merged, local, remote);
            var changedLocal = !Sync.same(merged, local);
            // Documento principal (sin los apuntes)
            var mainOut = JSON.parse(JSON.stringify(merged));
            delete mainOut.notes;
            var mainPrev = main ? Object.assign({}, main) : null;
            if (mainPrev) delete mainPrev.notes;
            // Antes de escribir: ¿cabe? (un documento de más de 1 MiB lo rechaza la nube)
            var sent = shut(mainOut), bytes = weigh(sent);
            Sync.size = bytes;
            if (bytes > Sync.SIZE_MAX) throw { code: 'size', bytes: bytes };
            if (!mainPrev || !Sync.same(mainOut, mainPrev)) {
              sent.updatedAt = mainAt = Math.max(Date.now(), mainAt + 1);
              sent.device = /Android/i.test(navigator.userAgent) ? 'android' : window.WhiderDesktop ? 'desktop' : 'web';
              // Lo que se guarda desde aquí no hace falta que vuelva: se deja de escuchar hasta que esté guardado
              if (!whole && W.Live && W.Live.has('sync:app')) { W.Live.stop('sync:app'); unheard = true; }
              tx.set(myRef, sent);
            }
            // Apuntes, en su propio documento (existe siempre: ver «Escuchas»)
            var notesOut = { notes: JSON.parse(JSON.stringify(merged.notes || [])) };
            if (!noteDoc || !Sync.same(notesOut, { notes: remoteNotes })) {
              notesOut.updatedAt = Math.max(Date.now(), notesAt + 1);
              notesAt = notesOut.updatedAt;
              tx.set(myNotes, notesOut);
            }
            return { merged: merged, changedLocal: changedLocal, toArchive: toArchive, mainAt: mainAt, notesAt: notesAt };
          });
        });
      }).then(function (r) {
        if (myRef !== ref) return;
        // Esto es lo que hay ahora en la nube y ya está fusionado aquí: cuando lo traiga la escucha, no hay nada que hacer
        seen.app = r.mainAt; seen.notes = r.notesAt;
        if (unheard) { unheard = false; watchApp(); }
        if (S().meta.synced !== me) S().setMeta('synced', me);
        Sync.arrived('app');
        if (r.toArchive && r.toArchive.length && S().addToArchive(r.toArchive)) Sync.archiveRemote(r.toArchive, true);
        if (r.changedLocal) {
          // Se vuelve a fusionar con el estado actual por si hubo cambios durante la subida
          var cur = S().snapshot();
          var finalMerged = Sync.merge(cur, r.merged);
          if (!Sync.same(finalMerged, cur)) {
            applying = true;
            try { S().applySnapshot(finalMerged, 'sync'); } finally { applying = false; }
          }
        }
        retryN = 0; Sync.lastError = null;
        if (!dirty) setPending(false);
        Sync.setStatus(dirty ? 'pending' : 'synced');
        // Cerca del límite de 1 MB: se archivan solas las completadas de hace más de un año
        if (S().meta.archiveErase) eraseArchive();
        else if (Sync.size > Sync.SIZE_WARN && Sync.autoArchive()) { /* se sube a su sitio y se guarda otra vez */ }
        // Un archivo que no llegó a subirse se vuelve a intentar (juntar por id no duplica nada)
        else if (S().meta.archivePending && !filing) Sync.archiveRemote(S().archived(), true);
        else bringArchive();
      }).catch(function (e) {
        if (myRef === ref && unheard) { unheard = false; watchApp(); }
        dirty = true;
        if (e && e.code === 'vanished') { vanished('app'); return; }
        setPending(true);
        var c = Sync.classify(e, { offline: navigator.onLine === false, verified: W.Auth.isVerified() });
        Sync.lastError = Object.assign({ code: (e && e.code) || '', at: Date.now() }, c);
        // Demasiado grande: se archiva lo completado hace tiempo y se vuelve a intentar una vez
        if (c.kind === 'size' && Sync.autoArchive()) { c = Object.assign({}, c, { retry: true }); Sync.lastError.retry = true; }
        if (c.kind === 'connection') Sync.setStatus('offline');
        else if (c.kind === 'unverified') Sync.setStatus('unverified');
        else { console.warn('Sincronización:', (e && e.code) || e); Sync.setStatus('error'); }
        // Reintentos espaciados (sin red se espera a que vuelva: lo avisa el navegador)
        if (c.retry && navigator.onLine !== false && active) {
          var wait = backoff(retryN++, c.slow);
          Sync.retryAt = Date.now() + wait;
          retryTimer = setTimeout(function () { retryTimer = null; Sync.retryAt = null; if (active) Sync.push(); }, wait);
        }
      }).then(function () {
        inFlight = null;
        if (queued) { queued = false; return Sync.push(); }
        if (pullAfterPush) { pullAfterPush = false; clearTimeout(pullT); pullT = setTimeout(pull, 0); }
      });
      return inFlight;
    },
    /** Intenta subir lo pendiente (también al archivo) antes de cerrar sesión (máx. 4 s) */
    flush: function () {
      if (!active) return Promise.resolve();
      return Promise.race([Sync.push().then(function () { return archiving; }), new Promise(function (r) { setTimeout(r, 4000); })]);
    },
    vanished: vanished, back: back,
    ENTRIES: ENTRIES, entries: entries, open: open,
    /** Lo que ocupa en la nube, en bytes (por lo alto) */
    bytes: function (o) { return utf8Size(JSON.stringify(o)); },
    /** El documento de las tareas, listo para la nube (también lo usa el servidor) */
    shut: shut,
    /** Cuánto se espera (ms) a saber si la cuenta se está eliminando: más de lo que tarda, con mala conexión, en el otro dispositivo */
    goneWait: 300000,
    /** Nada a medias: se resuelve cuando acaba lo que se esté subiendo (al eliminar la cuenta, con W.Auth.quiet) */
    idle: function () {
      gone = null; clearTimeout(goneT);
      return Promise.all([inFlight, archiving]);
    },
    /** Al eliminar la cuenta: borra el archivo de completadas y devuelve lo que se borra al final (tareas, ajustes y apuntes) */
    deleteRemote: function () {
      var db = W.Auth.db(), u = W.Auth.user.uid;
      return W.Auth.eraseAll(F().collection(db, 'users', u, 'archive')).then(function () {
        return ['app', 'notes'].map(function (k) { return F().doc(db, 'users', u, 'state', k); });
      });
    },
    /** Se vuelve a subir como siempre. `lost`: en la nube puede faltar algo de lo que hay aquí */
    resume: function (lost) {
      if (lost) {
        S().setMeta('synced', '');
        if (S().archived().length) S().setMeta('archivePending', true);
      }
      Sync.push();
    },
    /** Identificador de la cuenta conectada (o null) */
    uid: function () { return uid; },
    statusText: function () {
      var since = Sync.pendingSince && Date.now() - Sync.pendingSince > 60000 ? ' · ' + W.t('cambios sin subir desde {when}', { when: W.U.fmtRel(Sync.pendingSince - Date.now()) }) : '';
      var next = Sync.retryAt ? ' · ' + W.t('nuevo intento {when}', { when: W.U.fmtRel(Sync.retryAt - Date.now()) }) : '';
      switch (Sync.status) {
        case 'synced': return W.t('Sincronizado') + (liveOk() ? ' · ' + W.t('al momento') : Sync.lastAt ? ' · ' + W.U.fmtRel(Sync.lastAt - Date.now()) : '');
        case 'pending': return W.t('Guardando en la nube…');
        case 'connecting': return W.t('Conectando…');
        case 'offline': return W.t('Sin conexión · tus cambios se subirán al volver') + since;
        case 'unverified': return W.t('Verifica tu correo para activar la copia en la nube');
        case 'error': return (Sync.lastError ? Sync.lastError.text : W.t('No se pudo sincronizar')) + next + since;
        default: return W.t('Solo en este dispositivo');
      }
    },
    /**
     * Archivo en la nube: users/{uid}/archive/{AAAA-MM-n}, cuatro documentos por mes (n = 0…3, fijo para
     * cada tarea según su id) para que ninguno se acerque al límite de 1 MB. Se juntan por id: subir dos
     * veces lo mismo no duplica nada. `late`: la marca de archivo ya está en la nube, así que hay que avisar a
     * los demás dispositivos de que esto acaba de llegar.
     */
    archiveRemote: function (list, late) {
      if (!active || !uid || !list || !list.length) return Promise.resolve(false);
      if (W.Auth.quiet) { S().setMeta('archivePending', true); return Promise.resolve(false); }
      var groups = {}, u = uid, st = S(), wrote = false;
      list.forEach(function (t) {
        var h = 0;
        for (var i = 0; i < String(t.id).length; i++) h = (h + String(t.id).charCodeAt(i)) % 4;
        var d = new Date(t.doneAt || t.createdAt || Date.now()), k = d.getFullYear() + '-' + W.U.pad(d.getMonth() + 1) + '-' + h;
        (groups[k] = groups[k] || []).push(t);
      });
      // Si la app se cierra a medias, se termina al volver a abrirla
      filing++; S().setMeta('archivePending', true);
      archiving = Object.keys(groups).reduce(function (pr, k) {
        return pr.then(function () {
          var r = F().doc(W.Auth.db(), 'users', u, 'archive', k);
          return F().runTransaction(W.Auth.db(), function (tx) {
            return tx.get(r).then(function (s) {
              var d = (s.exists() && s.data()) || {}, byId = {};
              (d.tasks || []).forEach(function (t) { if (t && t.id) byId[t.id] = t; });
              // Las que ya están (las ha archivado otro dispositivo) no se escriben otra vez
              var add = groups[k].filter(function (t) { return !byId[t.id] || st.touchedAt(byId[t.id]) < st.touchedAt(t); });
              if (!add.length) return;
              // Copia limpia (Firestore no admite campos «undefined»)
              JSON.parse(JSON.stringify(add.map(W.Schema.leanTask))).forEach(function (t) { byId[t.id] = t; });
              tx.set(r, { tasks: Object.keys(byId).map(function (id) { return byId[id]; }), updatedAt: Math.max(Date.now(), (d.updatedAt || 0) + 1) });
              wrote = true;
            });
          });
        });
      }, archiving || Promise.resolve()).then(function () {
        // Con otra tanda detrás, o si ha fallado alguna de antes, sigue habiendo algo por subir
        if (filing === 1 && !unfiled && S().meta.archivePending) S().setMeta('archivePending', false);
        if (late && wrote && active && uid === u) S().stirArchive();
        return true;
      }, function (e) {
        console.warn('Archivo:', (e && e.code) || e);
        unfiled = true;
        S().setMeta('archivePending', true);
        return false;
      }).then(filed);
      return archiving;
    },
    /**
     * Archiva lo completado hace más de un año. Si la copia ya no cabe en la nube, además, lo más antiguo de lo que queda, hasta que
     * vuelva a haber sitio: quien completa muchas tareas al día llena 1 MB en unos meses → ¿archivó algo?
     */
    autoArchive: function () {
      var st = S(), day = 86400000, gone = st.archiveDone(Date.now() - 400 * day);
      if (Sync.size > Sync.SIZE_MAX) [180, 90, 60, 30, 14, 7, 1].some(function (n) {
        var main = Object.assign({}, st.snapshot());
        delete main.notes;
        if (weigh(shut(main)) < Sync.SIZE_MAX * 0.9) return true;
        gone = gone.concat(st.archiveDone(Date.now() - n * day));
        return false;
      });
      if (!gone.length) return false;
      Sync.archiveRemote(gone);
      if (W.Toast) W.Toast.show({ text: W.t('{n} al archivo (Ajustes → Datos)', { n: U2().plural(gone.length, 'tarea completada hace tiempo pasa', 'tareas completadas hace tiempo pasan') }), icon: 'inbox', duration: 6000 });
      return true;
    },
    /** ¿Hay cambios de este dispositivo que no han llegado a la nube por un fallo? */
    unsaved: function () { return !!Sync.pendingSince && (Sync.status === 'offline' || Sync.status === 'error' || Sync.status === 'unverified'); }
  };

  window.addEventListener('online', function () { if (active) Sync.push(); });
  // Actividad: al volver a usar la app tras un rato sin tocarla, se trae lo último enseguida
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function () {
      var was = lastInput;
      lastInput = Date.now();
      if (active && !dirty && !inFlight && !liveOk() && lastInput - was > 120000 && lastInput - lastPush > POLL_EVERY) Sync.push();
    }, { passive: true, capture: true });
  });
  // Al volver a la app se traen los cambios hechos en otros dispositivos (si se está escuchando, ya llegan solos)
  document.addEventListener('visibilitychange', function () {
    if (!active) return;
    if (document.hidden) { if (dirty) Sync.push(); } else if (dirty || !liveOk()) Sync.push();
  });
  W.Sync = Sync;
})(window.Whider);
