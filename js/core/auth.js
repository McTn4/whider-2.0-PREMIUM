/**
 * WHIDER · Cuentas de usuario (Firebase Authentication)
 *  - Desde la 2.1 se entra solo con Google, Microsoft o Apple:
 *    · Web: la ventana de cada uno. Con el dominio propio (WHIDER_CONFIG.ownAuthDomain), en el móvil se entra en la
 *      misma pestaña (redirección), sin abrir otra. Sin él, desde su icono en el iPhone, en la página entrar/ (pageSignIn).
 *    · Android: Google con el selector nativo de cuentas (o en el navegador, si con él no se puede); Microsoft y Apple, en
 *      el navegador (página entrar/ de la web), que vuelve a la app con la sesión (onBrowserLink → adopt).
 *    · Ordenador: los tres en el navegador del sistema (desktop/lib/acceso.js); Google devuelve su credencial y
 *      Microsoft y Apple, la sesión (adopt).
 *  - Solo se ofrece lo que Firebase tiene activado (checkProviders): un botón que no puede funcionar no se enseña.
 *  - Los mensajes son para quien usa la app: qué ha pasado y qué puede hacer. Lo técnico (la firma, los dominios…) se apunta
 *    en Ayuda → Errores recientes, y cómo se arregla está en docs/CONFIGURAR-CUENTAS.md, para quien la publica.
 *  - Las cuentas con correo y contraseña de antes siguen entrando (y recuperan la contraseña); ya no se crean nuevas.
 *  - Cierre de sesión y eliminación de la cuenta
 *
 * El SDK de Firebase se carga en segundo plano DESPUÉS de mostrar la app, así el arranque es inmediato (en la pantalla
 * de acceso, enseguida: preload).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var CFG = window.WHIDER_CONFIG || {};
  var F = null, app = null, auth = null, db = null, storage = null, liveDb = null;
  var listeners = [], readyResolve, ready = new Promise(function (r) { readyResolve = r; });
  var loadPromise = null, initialized = false, nativeGoogle = null, browserWait = null;
  // Acceso por redirección (web): el proveedor con el que se empezó, para enseñarlo esperando a la vuelta
  var REDIRECT_FLAG = 'whider.googleRedirect', REDIRECT_WAIT = 30000;
  var redirectPending = '', redirectDone, redirectResult = new Promise(function (r) {
    redirectDone = function (v) { redirectPending = ''; r(v); };
  });
  try { redirectPending = sessionStorage.getItem(REDIRECT_FLAG) || ''; } catch (e) { /* sin almacenamiento */ }
  if (redirectPending === '1') redirectPending = 'google.com'; // la marca de antes de la 1.0
  // Acceso en el navegador del sistema (Android): el código que vuelve con la sesión, para no aceptar otra
  var BROWSER_STATE = 'whider.authState';
  /** Con qué se puede entrar (más el correo y la contraseña de las cuentas que ya existían) */
  var PROVIDERS = { 'google.com': 'Google', 'microsoft.com': 'Microsoft', 'apple.com': 'Apple' };
  // Qué proveedores tiene activados Firebase (checkProviders): { at, ok: { 'apple.com': false, … } }
  var PROVIDERS_KEY = 'whider.providers', PROVIDERS_TTL = 6 * 3600000, providersCheck = null;
  /** Respuestas de Firebase que dicen que un proveedor no se puede usar (no está activado o le falta configuración) */
  var PROVIDER_OFF = /OPERATION_NOT_ALLOWED|CONFIGURATION_NOT_FOUND|INVALID_PROVIDER_ID/;

  var ERRORS = {
    'auth/email-already-in-use': W.t('Ya existe una cuenta con este correo. Inicia sesión.'),
    'auth/invalid-email': W.t('El correo no es válido.'),
    'auth/missing-email': W.t('Escribe tu correo.'),
    'auth/weak-password': W.t('La contraseña es demasiado débil.'),
    'auth/missing-password': W.t('Escribe tu contraseña.'),
    'auth/wrong-password': W.t('Correo o contraseña incorrectos.'),
    'auth/user-not-found': W.t('Correo o contraseña incorrectos.'),
    'auth/invalid-credential': W.t('Correo o contraseña incorrectos.'),
    'auth/invalid-login-credentials': W.t('Correo o contraseña incorrectos.'),
    'auth/user-disabled': W.t('Esta cuenta está desactivada.'),
    'auth/too-many-requests': W.t('Demasiados intentos. Espera unos minutos y vuelve a probar.'),
    'auth/network-request-failed': W.t('Sin conexión. Comprueba tu internet e inténtalo de nuevo.'),
    'auth/popup-closed-by-user': W.t('Has cerrado la ventana de inicio de sesión.'),
    'auth/cancelled-popup-request': W.t('Inicio de sesión cancelado.'),
    'auth/popup-blocked': W.t('Tu navegador ha bloqueado la ventana para entrar. Pulsa otra vez el botón.'),
    'auth/account-exists-with-different-credential': W.t('Ya tienes una cuenta de WHIDER con ese correo. Entra con el método que usaste la primera vez (por ejemplo, Google).'),
    'auth/requires-recent-login': W.t('Por seguridad, vuelve a iniciar sesión y repite la acción.'),
    'auth/operation-not-allowed': W.t('Este método de acceso aún no está disponible. Entra con otro.'),
    'auth/unauthorized-domain': W.t('Desde esta dirección no se puede entrar. Abre WHIDER en {web}.', { web: String((CFG.links && CFG.links.base) || location.origin).replace(/^\w+:\/+|\/+$/g, '') }),
    'auth/internal-error': W.t('Error del servidor de cuentas. Inténtalo de nuevo.'),
    'whider/load': W.t('No se pudo cargar el sistema de cuentas. Comprueba tu conexión.'),
    'whider/old': isAndroid()
      ? W.t('Para entrar, actualiza Chrome y «Android System WebView» en Google Play y vuelve a abrir WHIDER.')
      : W.t('Este navegador es demasiado antiguo para entrar en WHIDER. Actualízalo o usa otro.'),
    'whider/google-cancelled': W.t('Inicio de sesión con Google cancelado.'),
    'whider/google-timeout': W.t('No se completó el acceso con Google en el navegador. Inténtalo de nuevo.'),
    'whider/google-config': W.t('No se ha podido entrar con Google desde la app. Hazlo en el navegador: al terminar, vuelves aquí.'),
    'whider/google-no-account': W.t('No hay ninguna cuenta de Google en este móvil. Añádela en Ajustes del teléfono → Cuentas, o entra en el navegador.'),
    'whider/google-unavailable': W.t('Google no está disponible ahora mismo en este dispositivo. Inténtalo de nuevo.'),
    'whider/browser-cancelled': W.t('Inicio de sesión cancelado.'),
    'whider/browser-timeout': W.t('No se completó el acceso en el navegador. Inténtalo de nuevo.'),
    'whider/browser-unavailable': W.t('No se pudo abrir el acceso en el navegador. Inténtalo de nuevo.'),
    'whider/browser-invalid': W.t('El acceso que llegó del navegador no es válido. Vuelve a intentarlo desde WHIDER.'),
    'whider/delete': W.t('No se ha podido eliminar la cuenta porque la nube no responde. Tu cuenta sigue ahí: vuelve a intentarlo dentro de un rato.'),
    'whider/delete-quota': W.t('No se ha podido eliminar la cuenta porque la nube ha llegado a su límite de uso de hoy. Tu cuenta sigue ahí: vuelve a intentarlo mañana.')
  };

  /** `detail`: lo que ha dicho el sistema. No se enseña (no ayuda a quien quiere entrar): queda en Errores recientes */
  function err(code, detail) {
    var e = new Error(code);
    e.code = code;
    if (detail && !/cancelled$/.test(code)) note(code + ' · ' + detail);
    return e;
  }
  function note(what) { if (W.Errors) W.Errors.record(what, '', 'cuenta'); }
  function emit() { listeners.forEach(function (fn) { try { fn(Auth.user); } catch (e) { console.error(e); } }); }
  function isAndroid() { return !!(window.WhiderAndroid && typeof window.WhiderAndroid.googleSignIn === 'function'); }
  /** App de escritorio: Google se abre en el navegador del ordenador y devuelve aquí sus credenciales */
  function isDesktopApp() { return !!(window.WhiderDesktop && typeof window.WhiderDesktop.googleSignIn === 'function'); }
  /**
   * La web publicada entra por su propio dominio (vercel.json lleva /__/auth/ a Firebase) si WHIDER_CONFIG.ownAuthDomain:
   * así el navegador no aísla la vuelta del proveedor y se puede entrar en la misma pestaña. Exige que Google, Microsoft
   * y Apple acepten https://<la web>/__/auth/handler como dirección de vuelta (docs/CONFIGURAR-CUENTAS.md).
   */
  function ownDomain() {
    if (!CFG.ownAuthDomain || !CFG.links || !CFG.links.base) return false;
    try { return new URL(CFG.links.base).origin === location.origin; } catch (e) { return false; }
  }
  /**
   * ¿Se ha abierto desde su icono en el iPhone o el iPad? Ahí iOS separa la app de lo que abre en otra web, y la ventana de
   * Firebase no puede devolverle la sesión: se entra en una página aparte de la propia web (pageSignIn), que sí la encuentra.
   */
  function fromIcon() { return /** @type {any} */ (navigator).standalone === true && !ownDomain(); }
  /** Móvil o tableta (táctil y sin ratón): allí una ventana para entrar se abre como otra pestaña */
  function touchDevice() {
    try { return window.matchMedia('(hover: none) and (pointer: coarse)').matches; } catch (e) { return false; }
  }
  /** La configuración de Firebase de este despliegue (con el dominio propio para entrar, si se usa) */
  function firebaseConfig() {
    var c = {};
    Object.keys(CFG.firebase).forEach(function (k) { c[k] = CFG.firebase[k]; });
    if (ownDomain()) c.authDomain = location.host;
    return c;
  }
  /** Lo que se sabe de cada proveedor ({ at, ok: { 'apple.com': false, … } }) o null */
  function readProviders() {
    try {
      var o = JSON.parse(localStorage.getItem(PROVIDERS_KEY) || 'null');
      return o && o.ok && typeof o.ok === 'object' ? o : null;
    } catch (e) { return null; }
  }
  /** Proveedor de Firebase para Microsoft o Apple (o Google), con lo que pedimos a cada uno */
  function oauthProvider(id) {
    var p = id === 'google.com' ? new F.GoogleAuthProvider() : new F.OAuthProvider(id);
    if (id === 'google.com' || id === 'microsoft.com') p.setCustomParameters({ prompt: 'select_account' });
    if (id === 'apple.com') {
      p.addScope('email');
      p.addScope('name');
      p.setCustomParameters({ locale: W.I18n && W.I18n.lang === 'en' ? 'en_US' : 'es_ES' });
    }
    return p;
  }
  function randomState() {
    var a = new Uint8Array(24);
    (window.crypto || {}).getRandomValues ? window.crypto.getRandomValues(a) : a.forEach(function (x, i) { a[i] = Math.floor(Math.random() * 256); });
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  /** Lo que se guardó al empezar un acceso en el navegador del móvil ({ s, at }), o null */
  function readBrowserState() {
    try { return JSON.parse(localStorage.getItem(BROWSER_STATE) || 'null'); } catch (e) { return null; }
  }
  /** La sesión que trae la vuelta a la app (base64url de JSON), o null */
  function decodeSession(b64url) {
    try {
      var b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
      var bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, function (c) { return c.charCodeAt(0); })));
    } catch (e) { return null; }
  }
  /** La sesión que se abrió en el navegador del sistema, tal como Firebase la guarda (solo lo necesario) */
  function cleanSession(o) {
    if (!o || typeof o !== 'object' || typeof o.uid !== 'string' || !o.uid || !o.stsTokenManager || typeof o.stsTokenManager.refreshToken !== 'string') return null;
    var str = function (v) { return typeof v === 'string' ? v : undefined; };
    var t = o.stsTokenManager;
    return {
      uid: o.uid, email: str(o.email), emailVerified: o.emailVerified === true, isAnonymous: false,
      displayName: str(o.displayName), photoURL: str(o.photoURL),
      providerData: Array.isArray(o.providerData) ? o.providerData.filter(function (x) { return x && typeof x.providerId === 'string'; }).slice(0, 5) : [],
      stsTokenManager: { refreshToken: t.refreshToken, accessToken: str(t.accessToken), expirationTime: typeof t.expirationTime === 'number' ? t.expirationTime : undefined },
      createdAt: str(o.createdAt), lastLoginAt: str(o.lastLoginAt),
      apiKey: CFG.firebase && CFG.firebase.apiKey, appName: '[DEFAULT]'
    };
  }

  /*
   * La última sesión de este dispositivo, solo en memoria. Cuando una sesión deja de valer, Firebase la quita sin decir por
   * qué; con ella se le puede preguntar si es que la cuenta se ha eliminado desde otro dispositivo (wasDeleted).
   */
  var last = null;
  /** La que está guardada, leída antes de que Firebase la revise al abrir la app */
  function rememberStored() {
    var key = 'firebase:authUser:' + CFG.firebase.apiKey + ':[DEFAULT]';
    var keep = function (o) { var c = cleanSession(o); if (c && !last) last = { uid: c.uid, token: c.stsTokenManager.refreshToken }; };
    try {
      keep(JSON.parse(localStorage.getItem(key) || 'null'));
      var q = window.indexedDB.open('firebaseLocalStorageDb');
      q.onupgradeneeded = function () { q.transaction.abort(); }; // aún no existe: crearla es cosa de Firebase
      q.onerror = function (e) { e.preventDefault(); };
      q.onsuccess = function () {
        var d = q.result, close = function () { d.close(); };
        try {
          var r = d.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').get(key);
          r.onsuccess = function () { close(); keep(r.result && r.result.value); };
          r.onerror = close;
        } catch (e) { close(); }
      };
    } catch (e) { /* sin almacenamiento */ }
  }

  /* ---------- Eliminar la cuenta ---------- */
  /** Un paso del borrado: si la nube no contesta en 30 s, ha fallado (si no, se quedaría esperando sin decir nada) */
  function step(p) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(err('deadline-exceeded')); }, 30000);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }
  /**
   * Todo lo de esta cuenta en la nube. Primero solo se lee (sin conexión, o con la nube al límite, se acaba aquí sin haber
   * tocado nada). Después, lo que puede ser mucho: archivos, páginas, archivo de completadas y equipos. Y al final, de una
   * vez, lo que escuchan los demás dispositivos: así ven desaparecer sus datos justo cuando desaparece la cuenta.
   * meta.deleting queda puesto mientras tanto: si algo falla, o se cierra la app a mitad, se vuelve a subir todo (resume).
   */
  function eraseCloud(u) {
    var parts = [W.Files, W.PageSync, W.Vault, W.Sync, W.People, W.Claude].filter(function (M) { return M && M.deleteRemote; });
    // Nada debe volver a subirse mientras se borra: se espera a lo que esté a medias
    return step(Promise.all(parts.map(function (M) { return M.idle ? M.idle() : null; }))).then(function () {
      // Si la nube no le deja ni leer lo suyo (cuentas de antes, con el correo sin verificar), nunca le ha dejado guardar nada
      return step(F.getDoc(F.doc(db, 'users', u.uid, 'state', 'app'))).catch(function (e) { if (e && e.code === 'permission-denied') return null; throw e; });
    }).then(function (snap) {
      if (!snap) return null;
      // Recién entrado (para eliminarla desde la web), lo de la nube puede no haber llegado aún aquí
      var cloud = (snap.exists() && snap.data()) || {}, end = [];
      W.State.setMeta('deleting', true);
      return parts.reduce(function (pr, M) {
        return pr.then(function () { return M.deleteRemote(cloud); }).then(function (refs) { end = end.concat(refs || []); });
      }, Promise.resolve()).then(function () { return Auth.erase(end); });
    });
  }
  /** El último paso. Si se corta la conexión se repite: en la nube ya no queda nada de la cuenta */
  function removeUser(u, tries) {
    var was = last;
    last = null; // la elimina este dispositivo: al cerrarse la sesión no hay nada que preguntar
    return F.deleteUser(u).catch(function (e) {
      var code = e && e.code;
      // Se eliminó en el intento anterior, aunque no llegara la respuesta
      if (code === 'auth/user-token-expired' || code === 'auth/user-not-found') return F.signOut(auth);
      last = was;
      if (code === 'auth/network-request-failed' && tries > 1) return new Promise(function (r) { setTimeout(r, 1500); }).then(function () { return removeUser(u, tries - 1); });
      throw e;
    });
  }

  /** Carga js/vendor/firebase.js bajo demanda (una sola vez) */
  function load() {
    if (loadPromise) return loadPromise;
    loadPromise = new Promise(function (resolve, reject) {
      if (window.WFB) { resolve(window.WFB); return; }
      var s = document.createElement('script');
      s.src = 'js/vendor/firebase.js';
      s.async = true;
      // Descargada pero sin arrancar: un navegador (o la vista web de un móvil sin actualizar) que no la entiende
      s.onload = function () { window.WFB ? resolve(window.WFB) : reject(err(window.AbortController ? 'whider/load' : 'whider/old')); };
      s.onerror = function () { loadPromise = null; reject(err('whider/load')); };
      document.head.appendChild(s);
    });
    return loadPromise;
  }

  /**
   * Web: la ventana del proveedor (en el ordenador, pequeña y encima de la app, que no se recarga). Con el dominio
   * propio, en el móvil (donde esa ventana sería otra pestaña) o si el navegador la bloquea, en la misma pestaña.
   * Sin el dominio propio no se redirige nunca: los navegadores aíslan lo que guarda firebaseapp.com y la vuelta se
   * perdería sin avisar (si bloquean la ventana, se pide pulsar otra vez: el segundo toque ya la abre al momento).
   */
  function webSignIn(provider, id) {
    if (ownDomain() && touchDevice()) return redirectTo(provider, id);
    return F.signInWithPopup(auth, provider).then(function (c) { return c.user; }).catch(function (e) {
      if (ownDomain() && e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) return redirectTo(provider, id);
      throw e;
    });
  }
  function redirectTo(provider, id) {
    try { sessionStorage.setItem(REDIRECT_FLAG, id); } catch (x) { /* sin almacenamiento */ }
    // La página se va al proveedor y esto no contesta nunca. Al volver atrás sin entrar, el navegador puede enseñarla tal
    // como estaba, sin cargarla de nuevo: entonces se da por cancelado y los botones vuelven a servir
    return new Promise(function (resolve, reject) {
      window.addEventListener('pageshow', function back(e) {
        if (!e.persisted) return; // la página, que acaba de cargar
        window.removeEventListener('pageshow', back);
        try { sessionStorage.removeItem(REDIRECT_FLAG); } catch (x) { /* sin almacenamiento */ }
        reject(err('auth/redirect-cancelled-by-user'));
      });
      F.signInWithRedirect(auth, provider).catch(reject);
    });
  }

  function setup() {
    if (initialized) return;
    initialized = true;
    F = window.WFB;
    app = F.initializeApp(firebaseConfig());
    var opts = { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence] };
    // En Android el acceso con Google es nativo: no hace falta el sistema de ventanas web
    // (que descarga un iframe de Google en cada arranque)
    if (!isAndroid() && !isDesktopApp()) opts.popupRedirectResolver = F.browserPopupRedirectResolver;
    if (W.State && W.State.meta.owner) rememberStored();
    auth = F.initializeAuth(app, opts);
    // Los correos de la cuenta (verificarla, cambiar la contraseña), en el idioma de la app
    auth.languageCode = W.I18n.lang;
    db = F.getFirestore(app);
    if (CFG.emulator) {
      F.connectAuthEmulator(auth, CFG.emulator.auth, { disableWarnings: true });
      F.connectFirestoreEmulator(db, CFG.emulator.firestoreHost, CFG.emulator.firestorePort);
    }
    var first = true;
    F.onAuthStateChanged(auth, function (u) {
      Auth.user = u;
      if (u) last = { uid: u.uid, token: u.refreshToken };
      if (first) { first = false; readyResolve(u); }
      emit();
    });
    // Solo si se empezó un acceso por redirección en la web: su resultado (o su error) para la pantalla de acceso
    if (redirectPending && !isAndroid() && !isDesktopApp()) {
      try { sessionStorage.removeItem(REDIRECT_FLAG); } catch (e) { /* sin almacenamiento */ }
      F.getRedirectResult(auth).then(function (r) { redirectDone(r && r.user ? { user: r.user } : null); }, function (e) { redirectDone({ error: e }); });
      // Con mala conexión, Firebase puede tardar en contestar: el botón espera, y si no llega a hacerlo se dice. (Si contesta
      // más tarde, se entra igual)
      setTimeout(function () { redirectDone({ error: err('auth/network-request-failed') }); }, REDIRECT_WAIT);
    } else redirectDone(null);
    setTimeout(function () { if (first) { first = false; readyResolve(Auth.user); } }, 8000);
  }

  /** Espera a que Firebase esté cargado y la sesión restaurada */
  function whenReady() {
    return load().then(function () { setup(); return ready; });
  }

  var Auth = {
    user: null,
    /** Mientras es true, la app no sube nada: se está eliminando la cuenta, aquí o quizá desde otro dispositivo (W.Sync) */
    quiet: false,
    db: function () { return db; },
    /** Firebase Storage para los adjuntos: solo con WHIDER_CONFIG.storage y un storageBucket (si no, null) */
    storage: function () {
      if (storage) return storage;
      if (!app || !F || !F.getStorage || !CFG.storage || !(CFG.firebase && CFG.firebase.storageBucket)) return null;
      storage = F.getStorage(app);
      if (CFG.emulator && CFG.emulator.storagePort) F.connectStorageEmulator(storage, CFG.emulator.storageHost || '127.0.0.1', CFG.emulator.storagePort);
      return storage;
    },
    /**
     * Firestore completo, solo para escuchar en tiempo real (W.Live). Leer una vez, escribir y las transacciones
     * siguen con «lite» (Auth.db()). null si no hay sesión de Firebase, si el paquete no lo trae o si
     * WHIDER_CONFIG.live es false: entonces cada módulo consulta la nube cada cierto tiempo, como antes.
     */
    liveDb: function () {
      if (liveDb) return liveDb;
      if (!app || !F || !F.getFirestoreLive || !F.onSnapshot || CFG.live === false) return null;
      liveDb = F.getFirestoreLive(app);
      if (CFG.emulator) F.connectFirestoreEmulatorLive(liveDb, CFG.emulator.firestoreHost, CFG.emulator.firestorePort);
      return liveDb;
    },
    sdk: function () { return F; },
    configured: function () { return !!(CFG.firebase && CFG.firebase.apiKey); },
    loaded: function () { return !!F; },
    ready: function () { return ready; },
    whenReady: whenReady,
    onChange: function (fn) { listeners.push(fn); },

    /** Arranca la carga en segundo plano (no bloquea la interfaz); al volver de entrar por redirección, enseguida */
    init: function () {
      if (!Auth.configured()) { readyResolve(null); redirectDone(null); return; }
      var go = function () {
        whenReady().catch(function (e) { console.warn('Firebase no disponible:', e && e.code); readyResolve(null); redirectDone(null); });
      };
      if (redirectPending) go();
      else if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 600 }); else setTimeout(go, 120);
    },
    /**
     * Pantalla de acceso: descarga ya el SDK (sin arrancarlo, para no adelantarse a quien escucha la sesión), así la
     * ventana del proveedor se abre en cuanto se pulsa el botón. Promesa con el error, si no se puede cargar (sin conexión
     * se reintenta al pulsar), o null.
     */
    preload: function () {
      return Auth.configured() ? load().then(function () { return null; }, function (e) { return e; }) : Promise.resolve(null);
    },
    /** Web: el proveedor de un acceso por redirección que está volviendo ('' si no hay ninguno) */
    redirecting: function () { return redirectPending; },
    /** Su resultado: { user }, { error } o null (no lo había, o se volvió sin entrar) */
    redirectResult: function () { return redirectResult; },

    /* ---------- Proveedores activados ---------- */
    /** ¿Se puede entrar con este proveedor? true (Firebase lo tiene activado), false (no) o null (aún no se sabe) */
    available: function (id) {
      var k = readProviders();
      return k && typeof k.ok[id] === 'boolean' ? k.ok[id] : null;
    },
    /**
     * Pregunta a Firebase qué proveedores tiene activados con la misma petición con la que empieza cada acceso
     * (createAuthUri), sin abrir nada: así no se ofrece un botón que solo puede dar error (Apple sin configurar del
     * todo, por ejemplo) y aparece solo en cuanto se configura. Solo cuenta lo que Firebase responde con seguridad: sin
     * conexión, en el emulador o con otro error, se queda lo que se supiera. Se recuerda unas horas.
     * Promesa con { 'google.com': true, 'apple.com': false, … }.
     */
    checkProviders: function (force) {
      var k = readProviders();
      if (!force && k && Date.now() - (k.at || 0) < PROVIDERS_TTL) return Promise.resolve(k.ok);
      if (providersCheck) return providersCheck;
      if (!Auth.configured() || !window.fetch || navigator.onLine === false) return Promise.resolve(k ? k.ok : {});
      var emu = CFG.emulator && CFG.emulator.auth;
      // El emulador de Auth no tiene createAuthUri (responde 501, un error más en la consola): ahí solo se pregunta si
      // la prueba lo pide (emulator.providers, con las respuestas simuladas)
      if (emu && !CFG.emulator.providers) return Promise.resolve(k ? k.ok : {});
      var url = (emu ? String(emu).replace(/\/+$/, '') + '/' : 'https://') + 'identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=' + encodeURIComponent(CFG.firebase.apiKey);
      var handler = 'https://' + CFG.firebase.authDomain + '/__/auth/handler';
      var ok = {}, answered = false;
      if (k) Object.keys(k.ok).forEach(function (id) { ok[id] = k.ok[id]; });
      providersCheck = Promise.all(Object.keys(PROVIDERS).map(function (id) {
        return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ providerId: id, continueUri: handler }) })
          .then(function (r) {
            return r.json().catch(function () { return null; }).then(function (j) {
              var msg = j && j.error ? String(j.error.message || '') : '';
              if (r.ok && j && j.authUri) { ok[id] = true; answered = true; }
              else if (msg && PROVIDER_OFF.test(msg)) { ok[id] = false; answered = true; }
            });
          })
          .catch(function () { /* sin conexión: lo que se supiera */ });
      })).then(function () {
        providersCheck = null;
        if (answered) try { localStorage.setItem(PROVIDERS_KEY, JSON.stringify({ at: Date.now(), ok: ok })); } catch (e) { /* sin almacenamiento */ }
        return ok;
      });
      return providersCheck;
    },

    /* ---------- Validación ---------- */
    validEmail: function (email) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email); },

    /* ---------- Acciones ---------- */
    /** Solo las cuentas con correo y contraseña de antes de la 2.1 (ya no se crean nuevas) */
    login: function (email, password) {
      return whenReady().then(function () {
        return F.signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      }).then(function (c) { return c.user; });
    },
    google: function () {
      if (isAndroid()) {
        if (!CFG.googleWebClientId) return Promise.reject(err('whider/google-config', 'falta googleWebClientId en js/config.js'));
        // El selector de cuentas se abre a la vez que se termina de cargar Firebase
        var token = new Promise(function (resolve, reject) {
          nativeGoogle = { resolve: resolve, reject: reject };
          try { window.WhiderAndroid.googleSignIn(CFG.googleWebClientId); } catch (e) { nativeGoogle = null; reject(err('whider/google-unavailable')); }
        });
        return Promise.all([token, whenReady()]).then(function (r) {
          return F.signInWithCredential(auth, F.GoogleAuthProvider.credential(r[0]));
        }).then(function (c) { return c.user; });
      }
      if (isDesktopApp()) {
        // Se abre el navegador del ordenador (Google no permite entrar desde ventanas integradas)
        return Promise.all([window.WhiderDesktop.googleSignIn(), whenReady()]).then(function (r) {
          var res = r[0] || {};
          if (!res.ok) throw err(res.kind === 'cancelled' ? 'whider/google-cancelled' : res.kind === 'timeout' ? 'whider/google-timeout' : 'whider/google-unavailable', res.detail || '');
          return F.signInWithCredential(auth, F.GoogleAuthProvider.credential(res.idToken || null, res.accessToken || null));
        }).then(function (c) { return c.user; });
      }
      if (fromIcon()) return Auth.pageSignIn('google.com');
      return whenReady().then(function () { return webSignIn(oauthProvider('google.com'), 'google.com'); });
    },
    /**
     * Microsoft o Apple. En la web, la ventana de Firebase (o la misma pestaña: webSignIn).
     * En el ordenador y en Android se entra en el navegador del sistema (como con Google en el ordenador): Firebase
     * no abre sus ventanas desde la app, y Microsoft no deja pasar su credencial de una app a otra.
     */
    oauth: function (id) {
      if (!PROVIDERS[id]) return Promise.reject(err('auth/operation-not-allowed'));
      if (id === 'google.com') return Auth.google();
      if (isDesktopApp() && typeof window.WhiderDesktop.browserSignIn === 'function') {
        return Promise.all([window.WhiderDesktop.browserSignIn(id), whenReady()]).then(function (r) {
          var res = r[0] || {};
          if (!res.ok) throw err(res.kind === 'cancelled' ? 'whider/browser-cancelled' : res.kind === 'timeout' ? 'whider/browser-timeout' : 'whider/browser-unavailable', res.detail || '');
          return Auth.adopt(res.user);
        });
      }
      // Android: la pestaña se abre al momento (adoptar la sesión a la vuelta no necesita el SDK ya cargado)
      if (window.WhiderAndroid) return Auth.browserSignIn(id);
      if (fromIcon()) return Auth.pageSignIn(id);
      return whenReady().then(function () { return webSignIn(oauthProvider(id), id); });
    },
    microsoft: function () { return Auth.oauth('microsoft.com'); },
    apple: function () { return Auth.oauth('apple.com'); },
    /**
     * Android: abre la página de acceso de la web en una pestaña del navegador dentro de la app (o en el navegador, en
     * versiones de la app sin pestañas). Al terminar, la página vuelve a la app con whider://auth?s=…&u=… (ver
     * onBrowserLink) y la pestaña se cierra. El código «s» se guarda aquí para no aceptar otra sesión.
     */
    browserSignIn: function (id) {
      var state = randomState();
      try { localStorage.setItem(BROWSER_STATE, JSON.stringify({ s: state, at: Date.now() })); } catch (e) { return Promise.reject(err('whider/browser-unavailable')); }
      var url = Auth.signInPage() + '?p=' + encodeURIComponent(id) + '&s=' + state + '&to=android' + (W.I18n && W.I18n.lang === 'en' ? '&lang=en' : '');
      if (Auth.inAppTab()) window.WhiderAndroid.openAuth(url); else W.U.openExternal(url);
      // Si la app se cierra mientras tanto, la vuelta se acepta igual (el código está guardado). Si vuelves a la app sin
      // terminar en el navegador, el botón deja de esperar; la vuelta, si llega después, también vale.
      return new Promise(function (resolve, reject) {
        var wait = { resolve: resolve, reject: reject }, hidden = false;
        browserWait = wait;
        var onVis = function () {
          if (document.visibilityState === 'hidden') { hidden = true; return; }
          if (!hidden) return;
          document.removeEventListener('visibilitychange', onVis);
          setTimeout(function () { if (browserWait === wait) { browserWait = null; reject(err('whider/browser-cancelled')); } }, 2500);
        };
        document.addEventListener('visibilitychange', onVis);
      });
    },
    /**
     * iPhone, desde su icono (fromIcon): se entra en la página entrar/ de esta misma web, encima de la app, que espera a que le
     * pase la sesión. Se abre ya, durante el toque: si no, Safari la bloquearía. El código «s» es para no aceptar otra sesión.
     */
    pageSignIn: function (id) {
      var state = randomState();
      var w = window.open('entrar/?p=' + encodeURIComponent(id) + '&s=' + state + '&to=icono' + (W.I18n && W.I18n.lang === 'en' ? '&lang=en' : ''), 'whider-entrar');
      if (!w) return Promise.reject(err('auth/popup-blocked'));
      return new Promise(function (resolve, reject) {
        var end = function () { clearInterval(look); window.removeEventListener('message', got); };
        var got = function (e) {
          if (e.origin !== location.origin || !e.data || e.data.s !== state) return;
          end();
          w.close();
          Auth.adopt(decodeSession(String(e.data.u))).then(resolve, reject);
        };
        // Cerrada sin haber entrado (con un momento de margen, por si la sesión viene de camino)
        var look = setInterval(function () { if (w.closed) { clearInterval(look); setTimeout(function () { end(); reject(err('whider/browser-cancelled')); }, 800); } }, 400);
        window.addEventListener('message', got);
      });
    },
    /** La página de acceso de la web publicada (la que abre Android para Microsoft y Apple) */
    signInPage: function () {
      return String((CFG.links && CFG.links.base) || location.origin).replace(/\/+$/, '') + '/entrar/';
    },
    /**
     * Android: ¿la página de acceso se abre en una pestaña dentro de la app? Solo con el dominio propio: así la página
     * entra en esa misma pestaña, sin ventanas (fuera de él necesita una ventana emergente, que en esas pestañas no
     * vuelve bien, y se abre el navegador como siempre).
     */
    inAppTab: function () {
      var A = window.WhiderAndroid;
      return !!(CFG.ownAuthDomain && A && typeof A.openAuth === 'function');
    },
    /** Android: deja la pestaña preparada para abrir esa página al momento (mientras se ve la pantalla de acceso) */
    prepareBrowser: function () {
      if (Auth.inAppTab() && typeof window.WhiderAndroid.prepareAuth === 'function') try { window.WhiderAndroid.prepareAuth(Auth.signInPage()); } catch (e) { /* opcional */ }
    },
    /** «Cancelar» mientras se entra en el navegador (Android) */
    cancelBrowserSignIn: function () {
      var wait = browserWait; browserWait = null;
      if (wait) wait.reject(err('whider/browser-cancelled'));
    },
    /** Vuelve de la página de acceso (Android): whider://auth?s=CÓDIGO&u=SESIÓN (base64url de JSON) */
    onBrowserLink: function (url) {
      var wait = browserWait; browserWait = null;
      var fail = function (code) { var e = err(code); if (wait) wait.reject(e); else if (W.Toast) W.Toast.show({ text: Auth.message(e), type: 'danger' }); };
      var saved = readBrowserState();
      // Sin un acceso empezado desde aquí (o la misma vuelta repetida, ya con la sesión dentro): no se hace nada
      if (!saved && !wait) return Promise.resolve(false);
      // Un solo intento por acceso: si no vale, hay que volver a empezar desde la app
      try { localStorage.removeItem(BROWSER_STATE); } catch (e) { /* sin almacenamiento */ }
      var m = /[?&]s=([0-9a-f]{16,64})(?:&|$)/.exec(url), u = /[?&]u=([A-Za-z0-9_-]+)/.exec(url);
      if (!saved || !m || m[1] !== saved.s || Date.now() - (saved.at || 0) > 15 * 60000) return fail('whider/browser-invalid');
      var json = u ? decodeSession(u[1]) : null;
      if (!json) return fail('whider/browser-invalid');
      return Auth.adopt(json).catch(function (e) { fail((e && e.code) || 'whider/browser-invalid'); });
    },
    /**
     * Adopta la sesión abierta en el navegador del sistema (ordenador y Android): se guarda donde Firebase busca la
     * sesión al arrancar (su almacenamiento local, como cuando se comparte entre pestañas) y se recarga la app.
     */
    adopt: function (json) {
      var user = cleanSession(json);
      if (!user || !CFG.firebase || !CFG.firebase.apiKey) return Promise.reject(err('whider/browser-invalid'));
      var key = 'firebase:authUser:' + CFG.firebase.apiKey + ':[DEFAULT]';
      return (auth ? F.signOut(auth) : Promise.resolve()).catch(function () { /* sin sesión previa */ }).then(function () {
        localStorage.setItem(key, JSON.stringify(user));
        location.reload();
        return new Promise(function () { /* la app se recarga ya con la sesión */ });
      });
    },
    /**
     * La app Android devuelve aquí el token de Google, o el error con su detalle técnico.
     * kind: cancelled · config · no-account · unavailable
     */
    onNativeGoogle: function (idToken, kind, detail) {
      var p = nativeGoogle; nativeGoogle = null;
      if (!p) return;
      if (idToken) { p.resolve(idToken); return; }
      // «[16] Cancelled by user»: se ha cerrado la lista de cuentas (hasta la 2.3.9, la app de Android lo daba por «config»)
      if (/cancell?ed by/i.test(detail || '')) kind = 'cancelled';
      p.reject(err('whider/google-' + (/^(cancelled|config|no-account)$/.test(kind) ? kind : 'unavailable'), detail));
    },
    resetPassword: function (email) {
      return whenReady().then(function () { return F.sendPasswordResetEmail(auth, email.trim().toLowerCase()); });
    },
    resendVerification: function () {
      return whenReady().then(function () { return Auth.user ? F.sendEmailVerification(Auth.user) : null; });
    },
    /** Comprueba si ya se verificó el correo (y renueva el token para que la nube lo reconozca) */
    refresh: function () {
      if (!Auth.user) return Promise.resolve(null);
      return F.reload(Auth.user).then(function () { return Auth.user.getIdToken(true); }).then(function () { emit(); return Auth.user; });
    },
    /** Mantiene el nombre de la cuenta igual que el del perfil de la app */
    updateName: function (name) {
      if (!Auth.user || !F || !name) return Promise.resolve();
      return F.updateProfile(Auth.user, { displayName: name }).catch(function () { /* sin conexión: se queda en el perfil */ });
    },
    logout: function () {
      last = null;
      if (isAndroid() && typeof window.WhiderAndroid.googleSignOut === 'function') {
        try { window.WhiderAndroid.googleSignOut(); } catch (e) { /* opcional */ }
      }
      return auth ? F.signOut(auth) : Promise.resolve();
    },
    /**
     * Elimina la cuenta y todo lo suyo en la nube: tareas y ajustes, el Cuaderno y sus archivos, el archivo de completadas,
     * el perfil público, el código de contacto, el buzón, los bloqueos, la pertenencia a equipos y las conexiones con Claude.
     * La cuenta va la última, y solo si la nube ha confirmado que lo demás está borrado: sin ella, nadie podría borrar lo
     * que quedara. Si algo falla, la cuenta sigue existiendo, se vuelve a subir lo que falte y se puede repetir.
     * Firebase exige un inicio de sesión reciente: si no lo es, se pide antes de borrar nada. Se mira con las horas del
     * servidor (las del token), no con el reloj del dispositivo.
     */
    deleteAccount: function () {
      var u = Auth.user;
      if (!u) return Promise.resolve();
      return u.getIdTokenResult(true).then(function (t) {
        var signedAt = Date.parse(t.authTime), now = Date.parse(t.issuedAtTime);
        if (signedAt && now && now - signedAt > 4 * 60000) throw { code: 'auth/requires-recent-login' };
        Auth.quiet = true;
        return eraseCloud(u);
      }).then(function () { return removeUser(u, 3); }).then(function () { Auth.quiet = false; }, function (e) {
        var code = String((e && e.code) || ''), was = Auth.quiet;
        if (was) { console.warn('Eliminar la cuenta:', code || e); Auth.resume(false); }
        throw /^auth\//.test(code) ? e : err(code === 'resource-exhausted' ? 'whider/delete-quota' : 'whider/delete', code);
      });
    },
    step: step,
    /** Se vuelve a subir como siempre. `lost`: en la nube puede faltar algo de lo que hay aquí, y se sube otra vez */
    resume: function (lost) {
      Auth.quiet = false;
      if (W.State.meta.deleting) { lost = true; W.State.setMeta('deleting', false); }
      [W.Sync, W.PageSync, W.Vault, W.Files, W.People].forEach(function (M) { if (M && M.resume) M.resume(lost); });
    },
    /**
     * Borra documentos de la nube, o falla: nadie debe dar por borrado lo que sigue ahí. Un lote demasiado grande para la
     * nube se parte en dos. Lo que no le deja tocar a esta cuenta (p. ej., un equipo del que ya la han quitado) no es suyo.
     */
    erase: function (refs) {
      var go = function (part) {
        if (!part.length) return Promise.resolve();
        var b = F.writeBatch(db);
        part.forEach(function (r) { b.delete(r); });
        return step(b.commit()).catch(function (e) {
          var denied = e && e.code === 'permission-denied', m = part.length >> 1;
          if (!denied && !(e && e.code === 'invalid-argument')) throw e;
          if (m) return go(part.slice(0, m)).then(function () { return go(part.slice(m)); });
          if (!denied) throw e;
        });
      };
      var chain = Promise.resolve(), each = function (part) { chain = chain.then(function () { return go(part); }); };
      for (var i = 0; i < refs.length; i += 200) each(refs.slice(i, i + 200));
      return chain;
    },
    /** Borra una colección entera de la nube, de 50 en 50 documentos (los de una página o un mes pueden ser grandes) */
    eraseAll: function (col, before) {
      return step(F.getDocs(F.query(col, F.limit(50)))).then(function (snap) {
        var refs = [];
        snap.forEach(function (d) { refs.push(d.ref); });
        if (before && refs[0] && refs[0].id === before) throw err('internal'); // lo que se acaba de borrar sigue ahí
        return Auth.erase(refs).then(function () { return refs.length < 50 ? null : Auth.eraseAll(col, refs[0].id); });
      });
    },
    /**
     * ¿Se ha eliminado esta cuenta? Lo dice el servidor de cuentas, con la última sesión que hubo aquí → true · false (sigue
     * existiendo) · null (no se sabe: sin conexión, o la sesión ha dejado de valer por otra cosa)
     */
    wasDeleted: function (id) {
      if (!last || last.uid !== id) return Promise.resolve(null);
      var url = (CFG.emulator ? CFG.emulator.auth + '/' : 'https://') + 'securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(CFG.firebase.apiKey);
      return fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(last.token)
      }).then(function (r) {
        if (r.ok) return false;
        return r.json().then(function (j) { return /^USER_NOT_FOUND/.test((j && j.error && j.error.message) || '') ? true : null; });
      }).catch(function () { return null; });
    },

    isVerified: function () {
      var u = Auth.user;
      if (!u) return false;
      return u.emailVerified || u.providerData.some(function (p) { return !!PROVIDERS[p.providerId]; });
    },
    /** ¿Cuenta recién creada? Entonces no hay nada suyo en la nube que esperar */
    isNew: function () {
      var m = Auth.user && Auth.user.metadata;
      return !!m && Math.abs(Date.parse(m.lastSignInTime) - Date.parse(m.creationTime)) < 3000;
    },
    /** 'google', 'microsoft', 'apple' o 'password' (las cuentas con correo de antes) */
    provider: function () {
      var u = Auth.user;
      if (!u) return null;
      var p = u.providerData.filter(function (x) { return !!PROVIDERS[x.providerId]; })[0];
      return p ? p.providerId.split('.')[0] : 'password';
    },
    /** El nombre del proveedor para enseñarlo («Google», «Microsoft», «Apple») */
    providerName: function () {
      var p = Auth.provider();
      return p && p !== 'password' ? PROVIDERS[p + '.com'] : null;
    },
    message: function (e) {
      var code = e && (e.code || e.message);
      if (code && !ERRORS[code]) note(code);
      return ERRORS[code] || W.t('No se ha podido completar. Inténtalo de nuevo dentro de un momento.');
    }
  };

  W.Auth = Auth;
})(window.Whider);
