/**
 * WHIDER · Conexión con Claude (Ajustes → Claude): si Claude está conectado, desde cuándo y cuándo lo usó por última
 * vez, y desconectarlo desde la propia app.
 *
 * El servidor de la conexión (servidor/conexion.js) apunta cada una en users/{uid}/conexiones/claude:
 *   { clientes: { c<16 cifras hex>: { nombre, tipo: 'claude' | 'local' | 'otro', desde, uso } } }   (milisegundos)
 * y antes de cada uso comprueba que sigue ahí. Quitar una (o borrar el documento entero, «Desconectar Claude») la
 * corta al momento: Claude ya no puede ver ni cambiar tus tareas hasta que vuelvas a conectarlo desde Claude.
 * Se lee al abrir la página y se escucha mientras está abierta (W.Live; sin él, se vuelve a leer al volver a la app).
 *
 * Ajustes → Claude llega con la versión siguiente a WHIDER 1.0 (2.3.3): en la 1.0 no se enseña (available()), aunque
 * el conector de Claude funcione igual. WHIDER_CONFIG.claude la enseña (true) o la quita (false) en cualquier versión.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var n = 0;
  /** La última versión sin Ajustes → Claude (WHIDER 1.0) */
  var SIN = '2.3.3';
  function num(v) { return String(v || '').replace(/-.*/, '').split('.').map(function (x) { return parseInt(x, 10) || 0; }); }
  /** ¿La versión a es posterior a la b? (las de prueba, 2.4.0-beta.1, cuentan como su versión: 2.4.0) */
  function after(a, b) {
    var x = num(a), y = num(b);
    for (var i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }

  function base() { return ((window.WHIDER_CONFIG || {}).links || {}).base || 'https://whider-red.vercel.app'; }
  function F() { return W.Auth && W.Auth.sdk ? W.Auth.sdk() : null; }
  function uid() { return W.Auth && W.Auth.user ? W.Auth.user.uid : null; }
  function ref() {
    var f = F(), db = W.Auth && W.Auth.db ? W.Auth.db() : null, u = uid();
    return f && db && u ? f.doc(db, 'users', u, 'conexiones', 'claude') : null;
  }
  /** Las conexiones apuntadas, de la usada más recientemente a la que menos */
  function parse(data) {
    var c = (data && data.clientes) || {};
    return Object.keys(c).filter(function (id) { return /^c[0-9a-f]{16}$/.test(id) && c[id] && typeof c[id] === 'object'; }).map(function (id) {
      var x = c[id];
      return {
        id: id,
        name: typeof x.nombre === 'string' ? x.nombre.slice(0, 80) : '',
        kind: x.tipo === 'local' || x.tipo === 'otro' ? x.tipo : 'claude',
        since: Number(x.desde) || 0,
        used: Number(x.uso) || 0
      };
    }).sort(function (a, b) { return (b.used || b.since) - (a.used || a.since); });
  }

  var Claude = {
    /** La página de conectores de Claude (donde se añade el conector personalizado) */
    connectors: 'https://claude.ai/customize/connectors',
    /** Claude Code: el plugin de WHIDER (el conector y tres habilidades) */
    plugin: 'claude plugin install whider --marketplace McTn4/whiderplugin',
    /** La dirección que se pega en Claude */
    url: function () { return base() + '/mcp'; },
    /** Cuántas conexiones había en la última lectura (null: todavía no se sabe) */
    last: null,
    /** ¿Se enseña Ajustes → Claude en esta versión? */
    available: function () {
      var c = (window.WHIDER_CONFIG || {}).claude;
      return c === true || c === false ? c : after(W.VERSION, SIN);
    },
    parse: parse,
    /**
     * Mira las conexiones de tu cuenta: cb({ list, error }) al leerlas y con cada cambio (list null si no se pudo
     * leer; error: el código del fallo). Devuelve { stop, refresh }.
     */
    watch: function (cb) {
      var r = ref(), u = uid(), stopped = false, key = 'claude:' + (++n);
      if (!r) { cb({ list: [], error: 'signed-out' }); return { stop: function () {}, refresh: function () {} }; }
      var deliver = function (data, err) {
        if (stopped || uid() !== u) return;
        var list = err ? null : parse(data);
        if (list) Claude.last = list.length;
        cb({ list: list, error: err || null });
      };
      var read = function () {
        F().getDoc(r).then(function (snap) { deliver(snap.exists() ? snap.data() : null); },
          function (e) { deliver(null, String((e && e.code) || 'error').replace(/^firestore\//, '')); });
      };
      read();
      var live = !!(W.Live && W.Live.available() && W.Live.watch(key, function (L, d) { return L.docLive(d, 'users', u, 'conexiones', 'claude'); },
        function (snap) { deliver(snap.exists() ? snap.data() : null); }));
      // Sin escucha al momento: al volver a la app (por ejemplo, de conectar Claude) se vuelve a leer
      var onVisible = function () { if (!document.hidden && !(live && W.Live.ok(key))) read(); };
      document.addEventListener('visibilitychange', onVisible);
      return {
        stop: function () {
          stopped = true;
          document.removeEventListener('visibilitychange', onVisible);
          if (live) W.Live.stop(key);
        },
        refresh: function () { if (!(live && W.Live.ok(key))) read(); }
      };
    },
    /** Quita una conexión (id) o todas (sin id). Claude deja de poder usar tus tareas al momento. */
    disconnect: function (id) {
      var r = ref(), f = F();
      if (!r) return Promise.reject({ code: 'signed-out' });
      if (!id) return f.deleteDoc(r);
      var change = {};
      change['clientes.' + id] = f.deleteField();
      // Si el documento ya no está, no queda nada que quitar
      return f.updateDoc(r, change).catch(function (e) { if (!/not-found/.test(String(e && e.code))) throw e; });
    },
    /** Al eliminar la cuenta: el registro de las conexiones también se borra */
    deleteRemote: function () {
      var r = ref();
      return r ? F().deleteDoc(r).catch(function () { /* sin permiso o sin conexión */ }) : Promise.resolve();
    }
  };

  // Al cambiar de cuenta, lo de la anterior no vale
  if (W.Auth && W.Auth.onChange) W.Auth.onChange(function () { Claude.last = null; });
  W.Claude = Claude;
})(window.Whider);
