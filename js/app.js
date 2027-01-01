/**
 * WHIDER · Arranque de la aplicación
 * La interfaz se muestra al instante con los datos locales; las cuentas y la nube
 * se cargan después, en segundo plano.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = W.State;
  var CFG = window.WHIDER_CONFIG || {};

  /** Aplica tamaño de texto, densidad, animaciones, la prioridad en color (opcional) y si se ve Personas */
  /** El tema que toca ahora: el elegido o, con «Como el sistema», el del dispositivo */
  var themeQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function resolvedTheme() {
    var t = S.settings.theme;
    if (t === 'system') return themeQuery && themeQuery.matches ? 'light' : 'dark';
    return t === 'light' ? 'light' : 'dark';
  }
  if (themeQuery && themeQuery.addEventListener) themeQuery.addEventListener('change', function () { if (S.settings.theme === 'system') applyAppearance(); });
  function applyTheme() {
    var th = resolvedTheme(), html = document.documentElement, sys = S.settings.theme === 'system';
    // Cuenta también si sigue al sistema: de «Claro» a «Como el sistema» (con el sistema en claro) no cambia el
    // tema, pero el ordenador tiene que pasar a seguir al sistema
    var key = th + (sys ? ':sys' : '');
    if (applyTheme.last === key && html.getAttribute('data-theme') === th) return th;
    applyTheme.last = key;
    html.setAttribute('data-theme', th);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', th === 'light' ? '#F6F7F9' : '#121316');
    // La barra de título del ordenador y las barras del sistema en Android, a juego
    var D = window.WhiderDesktop, A = window.WhiderAndroid;
    try { if (D && D.setTheme) D.setTheme(th, sys); } catch (e) { /* sin puente */ }
    try { if (A && typeof A.setLightBars === 'function') A.setLightBars(th === 'light'); } catch (e) { /* sin puente */ }
    return th;
  }

  function applyAppearance() {
    var cfg = S.settings, html = document.documentElement;
    var th = applyTheme();
    html.setAttribute('data-text', cfg.textSize);
    html.setAttribute('data-density', cfg.density);
    html.setAttribute('data-motion', cfg.reduceMotion ? 'reduced' : 'full');
    html.setAttribute('data-contrast', cfg.contrast === 'high' ? 'high' : 'normal');
    html.setAttribute('data-prio-color', cfg.prioColor ? 'on' : 'off');
    // Personas, fuera si no la usas (su botón del móvil y su sección del ordenador: controls.js y topbar.js)
    html.setAttribute('data-people', cfg.peopleTab === false ? 'off' : 'on');
    // Personalización del ordenador: contenido a todo el ancho
    html.setAttribute('data-wide', cfg.desk && cfg.desk.wide ? 'true' : 'false');
    // El tamaño de texto se aplica antes de pintar en el siguiente arranque
    // (y el tema: «sys» si sigue al del dispositivo)
    try { localStorage.setItem('whider.ui', JSON.stringify({ t: cfg.textSize, th: th, sys: cfg.theme === 'system' })); } catch (e) { /* opcional */ }
    W.Profile.refreshAll();
  }

  /** Pantalla de carga: se mantiene lo justo para ver cómo se traza la W */
  var splashDone = false;
  function hideSplash(now) {
    var sp = document.getElementById('splash');
    if (!sp || splashDone) return;
    var min = 0;   // sin esperas: en cuanto la app está lista
    setTimeout(function () {
      if (splashDone) return;
      splashDone = true;
      sp.classList.add('hide');
      setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 600);
    }, Math.max(0, min - performance.now()));
  }

  /**
   * Widget «Hoy» de Android (android/…/TodayWidget.java). Recibe las tareas de hoy y las hechas hoy (para el
   * progreso), las empezadas, las vencidas y las de la próxima semana: el widget decide qué toca hoy, así sigue al día
   * después de medianoche aunque no abras la app. «o» es el orden de la app: importancia y después el plazo.
   * Lo que marcas en el widget vuelve con widgetActions().
   */
  var widgetT = null, booted = false;
  function widgetPayload() {
    var st = S, td = U.today(), end = U.addDays(td, 8), wd = st.settings.widget || {};
    var byPrio = function (a, b) { return ((st.PRIORITIES[a.highlight] || { rank: 3 }).rank - (st.PRIORITIES[b.highlight] || { rank: 3 }).rank) || st.compareDeadline(a, b); };
    var today = [], doing = [], late = [], next = [];
    st.tasks.forEach(function (t) {
      if (t.date === td || (t.done && t.doneOn === td)) today.push(t);
      else if (t.done) return;
      else if (st.isDoing(t)) doing.push(t);
      else if (t.date && t.date < td) late.push(t);
      else if (t.date && t.date <= end) next.push(t);
    });
    next.sort(function (a, b) { return st.compareDeadline(a, b); });
    var pick = today.concat(doing, late.sort(byPrio), next).slice(0, 90).sort(byPrio);
    return {
      v: 2, day: td, show: wd.show === 'next' ? 'next' : 'today', showDone: wd.done !== false,
      tasks: pick.map(function (t, i) {
        return { id: t.id, text: t.text, date: t.date || '', time: t.time || '', tl: t.time ? U.fmtTime(t.time) : '',
          prio: t.highlight || 'none', done: !!t.done, on: t.done ? t.doneOn || '' : '', r: W.Schema.isRoutine(t), doing: st.isDoing(t), o: i };
      })
    };
  }
  function pushWidget(now) {
    var b = window.WhiderAndroid;
    if (!b || typeof b.updateWidget !== 'function') return;
    clearTimeout(widgetT);
    var send = function () {
      widgetT = null;
      try { b.updateWidget(JSON.stringify(widgetPayload())); } catch (e) { /* app antigua */ }
    };
    if (now) send(); else widgetT = setTimeout(send, 800);
  }

  /** Lo que se marcó en el widget con la app cerrada o detrás: se aplica aquí, con el día y la hora en que se marcó */
  function widgetActions() {
    var b = window.WhiderAndroid;
    if (!booted || !b || typeof b.takeWidgetActions !== 'function') return 0;
    var list;
    try { list = JSON.parse(b.takeWidgetActions() || '[]'); } catch (e) { list = []; }
    if (!Array.isArray(list) || !list.length) return 0;
    var n = 0;
    S.batch(function () {
      list.forEach(function (a) {
        if (!a || typeof a.id !== 'string') return;
        var t = S.find(a.id);
        if (!t || t.done === !!a.done) return;
        S.setDone(t.id, !!a.done, typeof a.at === 'number' ? a.at : 0);
        n++;
      });
    });
    // Aunque no cambie nada (la tarea ya no existe…), el widget vuelve a lo que de verdad hay
    pushWidget();
    return n;
  }

  /** ¿Puede abrirse algo desde fuera? (no mientras se pide la cuenta o se presenta la app) */
  function canOpen() {
    return booted && !(W.AuthScreen && W.AuthScreen.isOpen()) && !(W.Onboarding && W.Onboarding.isOpen());
  }
  /** Una tarea, desde su nombre en el widget de Android. false: la app aún no está lista (Android lo reintenta) */
  function openTask(id) {
    if (!canOpen()) return false;
    var t = S.find(String(id || ''));
    if (!t) { W.Router.go('home'); return true; }
    W.Editor.open(t.id);
    return true;
  }
  /**
   * Una pantalla, desde el widget, los accesos directos del icono o un aviso de Android:
   * «newtoday» (el + del widget) crea una tarea para hoy; «newtask», una tarea nueva según dónde estás.
   */
  function openScreen(id) {
    if (!canOpen()) return false;
    if (id === 'newtoday') W.QuickAdd.open({ date: U.today() });
    else if (id === 'newtask') newTaskFromContext();
    else W.Router.go(String(id || 'home'));
    return true;
  }

  /** Nueva tarea según dónde estás: el día del calendario, la lista abierta… */
  function newTaskFromContext() {
    var id = S.activeScreen, preset = {}, v = S.ui.taskView;
    if (id === 'calendar') preset.date = S.ui.calSelected;
    if (id === 'tasks' && v) {
      if (v.type === 'list') preset.listId = v.id;
      else if (v.id === 'flagged') preset.highlight = 'star';
      else if (v.id === 'scheduled' || v.id === 'today') preset.date = U.today();
    }
    W.QuickAdd.open(preset);
  }

  /**
   * Atrás (Android/Escape): menús y hojas → acceso/presentación → página anterior → pestaña inicial → salir.
   * En el ordenador, Escape no cambia de sección: solo cierra y vuelve dentro de la sección.
   */
  function handleBack(opts) {
    if (W.Files && W.Files.closePreview()) return true;
    if (W.Sheet.closeTop()) return true;
    if (W.Select && W.Select.active()) { W.Select.clear(); return true; }
    if (W.AuthScreen.isOpen()) return W.AuthScreen.back();
    if (W.Onboarding.isOpen()) return W.Onboarding.back();
    var cur = W.Screens[S.activeScreen];
    if (cur && cur.back && cur.back(opts)) return true;
    if (opts && opts.keyboard && W.Layout.desktop) return false;
    var start = W.Router.real(S.settings.startScreen || 'home');
    if (S.activeScreen !== start) { W.Router.go(start); return true; }
    return false;
  }

  /* ---------- Trabajo pesado fuera del toque del usuario ---------- */
  var idle = window.requestIdleCallback || function (fn) { return setTimeout(fn, 60); };
  var lateWork = { timer: null };
  /** Tras completar algo: el aviso de «todo hecho por hoy», sin estorbar al toque */
  function scheduleLateWork() {
    if (lateWork.timer) return;
    lateWork.timer = setTimeout(function () {
      lateWork.timer = null;
      idle(function () { dayDoneNotice(); });
    }, 350);
  }

  /** Todo lo de hoy hecho: un aviso sobrio, una vez al día (sin celebraciones de juego) */
  function dayDoneNotice() {
    var s = S.stats();
    if (s.todayTotal > 0 && s.todayDone === s.todayTotal && S.meta.celebrated !== U.today()) {
      S.setMeta('celebrated', U.today());
      W.Audio.success();
      W.Toast.show({ text: W.t('Todo lo de hoy está hecho.'), type: 'success', icon: 'check', duration: 3500 });
      W.Router.refresh();
    }
  }

  /* ---------- Cuentas ---------- */
  var onboardingChecked = false, whenCloud = null, arriving = '';
  /** Tras entrar (o al abrir, si no hay cuentas configuradas): presentación solo si hace falta */
  function afterAuth() {
    var user = W.Auth.user, fresh = !!user && W.Auth.isNew();
    whenCloud = null;
    var go = function (synced) {
      if (onboardingChecked) { openShared(); return; }
      // La nube tarda: a quien ya tenía cuenta no se le presenta la app por si acaso, encima de lo que esté haciendo.
      // Se mira cuando conteste
      if (synced === false && !fresh && !S.meta.onboarded) { whenCloud = go; return; }
      onboardingChecked = true;
      // Una vez por dispositivo, ya con lo de la nube: fuera las categorías de ejemplo de versiones anteriores
      // que nadie usa (si la nube no respondió, se intenta la próxima vez)
      if (!S.meta.exampleListsChecked && synced !== false) {
        S.dropExampleLists();
        S.setMeta('exampleListsChecked', true);
      }
      // Quien entra en otro dispositivo sin haberla hecho puede estar ya escribiendo, o con algo abierto, cuando contesta la
      // nube: no se le pone encima. Sale la próxima vez que abra WHIDER, o antes de una invitación (introduce)
      var busy = !!user && !fresh && (W.Sheet.isOpen() || W.UI.isField(document.activeElement));
      if (S.meta.onboarded || busy) openShared(); else W.Onboarding.start();
    };
    // Con cuenta, se espera a la primera sincronización: si ya hiciste la presentación en otro
    // dispositivo, no se repite (ni se piden de nuevo nombre y color). Una cuenta nueva no tiene nada que esperar
    if (fresh) { adoptGoogleProfile(user); go(); }
    else if (user) W.Sync.firstSync().then(go); else go();
  }

  /** La presentación que no salió por no interrumpir: una invitación necesita antes tu nombre, que se pone ahí */
  function introduce() { if (onboardingChecked && !S.meta.onboarded) W.Onboarding.start(); }

  /** Datos de Google (nombre y foto) solo si el perfil no tiene ninguno; nunca pisan los tuyos */
  function adoptGoogleProfile(user) {
    var prof = S.getProfile() || {}, patch = {};
    if (!S.displayName() && user.displayName) patch.name = user.displayName;
    if (!prof.photo && !prof.photoURL && user.photoURL) patch.photoURL = user.photoURL;
    if (!prof.email && user.email) patch.email = user.email;
    if (Object.keys(patch).length) S.setProfile(patch, { stamp: false });
  }

  /*
   * Enlace https://…/#cuenta (página de privacidad y Google Play: «eliminar tu cuenta sin la app»):
   * en cuanto hay sesión se abre Ajustes → Cuenta, donde está «Eliminar la cuenta».
   */
  var wantsAccount = /^#\/?cuenta$/.test(location.hash || '');
  function openAccountIfAsked() {
    if (!wantsAccount || !W.Auth.user || !W.Auth.isVerified()) return;
    wantsAccount = false;
    setTimeout(function () { if (!W.Settings.isOpen()) W.Settings.open('account'); }, 400);
  }

  function onUser(user) {
    if (user) {
      var wasOpen = W.AuthScreen.isOpen();
      W.Sync.start(user).then(function () {
        adoptGoogleProfile(user);
        if (W.Auth.isVerified()) {
          openAccountIfAsked();
          if (W.Invite) W.Invite.retryPending();
          if (W.People && W.People.ready()) { W.People.publish(); W.People.poll(true); }
          if (W.Chat) W.Chat.refreshList();
        }
      });
      if (wasOpen) {
        if (W.Auth.isVerified()) { W.AuthScreen.close(); afterAuth(); }
        else W.AuthScreen.showVerify();
      } else if (!onboardingChecked) afterAuth();
    } else {
      W.Sync.stop();
      // La sesión se cerró fuera de la app (caducada o revocada): se pide entrar otra vez. Los datos siguen aquí
      if (S.meta.owner && !W.AuthScreen.isOpen()) W.AuthScreen.open({ again: true });
      // …salvo que se haya cerrado porque la cuenta se ha eliminado desde otro dispositivo
      if (S.meta.owner) W.Auth.wasDeleted(S.meta.owner).then(function (yes) { if (yes && S.meta.owner && !W.Auth.user) accountGone(); });
    }
    applyAppearance();
    W.Router.refresh();
  }

  /*
   * Al cerrar la sesión, los datos de la cuenta se quitan de este dispositivo. Por eso antes se sube lo que falte y, si
   * algo no llega a la nube, se dice qué es y se elige: volver a intentarlo, guardar una copia o cerrarla igualmente.
   */
  /** Lo que solo está en este dispositivo, dicho con palabras ([] = todo está en la nube) */
  function unsaved() {
    var out = [], pages = W.PageSync ? W.PageSync.status().pending : 0, files = W.Files ? W.Files.unsaved() : 0;
    if (W.Sync.pendingSince) out.push(W.t('Los últimos cambios en tus tareas y ajustes'));
    if (pages) out.push(U.plural(pages, 'página del Cuaderno', 'páginas del Cuaderno'));
    if (files) out.push(U.plural(files, 'archivo adjunto', 'archivos adjuntos'));
    var msgs = W.Chat ? W.Chat.unsent().length : 0;
    if (msgs) out.push(U.plural(msgs, 'mensaje sin enviar', 'mensajes sin enviar'));
    if (W.People && W.People.blocksWaiting()) out.push(W.t('A quién has bloqueado o desbloqueado'));
    return out;
  }
  /**
   * Sube todo lo pendiente: tareas y ajustes, Cuaderno, archivos y bloqueos (como mucho 25 s). Los mensajes que no salieron solo
   * se vuelven a enviar si se pide (`again`): quien los escribió puede haber decidido dejarlos.
   */
  function uploadAll(again) {
    if (W.Notes && W.Notes.save) W.Notes.save();
    var all = W.Sync.flush().then(function () { return W.PageSync ? W.PageSync.now() : null; }).then(function () { return W.Files ? W.Files.flush(20000) : null; })
      .then(function () { return W.People && W.People.blocksWaiting() ? W.People.loadBlocked() : null; }).then(function () { return again && W.Chat ? W.Chat.resend() : null; });
    return Promise.race([all, new Promise(function (r) { setTimeout(r, 25000); })]).catch(function () { /* queda pendiente */ });
  }
  /** Algo no ha llegado a la nube: 'retry' · 'again' (volver a entrar) · 'leave' (cerrar igualmente) · 'stay' */
  function askLeave(left) {
    return new Promise(function (resolve) {
      var choice = 'stay', err = W.Sync.pendingSince ? W.Sync.lastError : null, off = navigator.onLine === false, expired = !off && !!err && err.kind === 'auth';
      var pick = function (v) { return function () { choice = v; sh.close(); }; };
      var btn = function (cls, text, fn) { return U.el('button.btn.block.' + cls, { text: text, attrs: { type: 'button' }, on: { click: fn } }); };
      var sh = W.Sheet.open({
        title: W.t('Hay cambios sin subir'),
        body: [
          U.el('p.sheet-lead-text', { text: off ? W.t('No hay conexión a internet.') : expired ? W.t('La sesión ha caducado.') : W.t('No se ha podido guardar todo en tu cuenta.') }),
          W.UI.section({ header: W.t('Solo está en este dispositivo'), items: left.map(function (t) { return W.UI.cell({ title: t }); }),
            footer: expired ? W.t('Entra otra vez con la misma cuenta y se subirá solo.') : W.t('Si cierras la sesión ahora, se borra.') }),
          U.el('div.leave-actions', [
            expired ? btn('primary', W.t('Volver a entrar'), pick('again')) : btn('primary', W.t('Volver a intentarlo'), pick('retry')),
            btn('soft', W.t('Guardar una copia'), function () { W.Backup.download(); }),
            btn('danger', W.t('Cerrar sesión y borrarlo'), pick('leave'))
          ])
        ],
        onClose: function () { resolve(choice); }
      });
    });
  }
  /** Vuelve a pedir la cuenta sin tocar nada de lo que hay aquí: al entrar con la misma, se sube lo pendiente */
  function signInAgain() {
    return W.Auth.logout().catch(function () { /* se pide igualmente */ }).then(function () { if (!W.AuthScreen.isOpen()) W.AuthScreen.open({ again: true }); });
  }
  function leave() {
    return W.Auth.logout().catch(function () { /* se cierra igualmente */ }).then(function () {
      W.Sync.stop();
      S.clearLocal();
      onboardingChecked = false;
      applyAppearance();
      W.Router.go('home');
      W.AuthScreen.open();
    });
  }
  var leaving = false;
  function logout(again) {
    if (leaving) return Promise.resolve();
    leaving = true;
    var note = null, slow = setTimeout(function () { note = W.Toast.show({ text: W.t('Subiendo lo que falta…'), icon: 'cloud', duration: 26000 }); }, 700);
    return uploadAll(again === true).then(function () {
      clearTimeout(slow); W.Toast.hide(note);
      var left = unsaved();
      return left.length ? askLeave(left) : 'leave';
    }).then(function (choice) {
      leaving = false;
      return choice === 'retry' ? logout(true) : choice === 'again' ? signInAgain() : choice === 'leave' ? leave() : null;
    });
  }

  var deleting = false;
  function deleteAccount() {
    if (deleting) return;
    deleting = true;
    // Con muchas páginas o archivos tarda: se dice que está en ello
    var note = null, slow = setTimeout(function () { note = W.Toast.show({ text: W.t('Eliminando tu cuenta y sus datos…'), icon: 'trash', duration: 600000 }); }, 700);
    var done = function () { deleting = false; clearTimeout(slow); W.Toast.hide(note); };
    W.Auth.deleteAccount().then(function () {
      done();
      S.clearLocal();
      onboardingChecked = false;
      applyAppearance();
      W.Router.go('home');
      W.AuthScreen.open();
      W.Toast.show({ text: W.t('Tu cuenta y sus datos se han eliminado'), icon: 'trash' });
    }).catch(function (e) {
      done();
      W.Toast.show({ text: W.Auth.message(e), type: 'danger', duration: 9000 });
      // Firebase pide haber entrado hace poco: se vuelve a entrar y se repite (aquí no se ha borrado nada)
      if (e && e.code === 'auth/requires-recent-login') signInAgain();
    });
  }

  /** La cuenta se ha eliminado desde otro dispositivo: en este tampoco se queda nada de ella */
  function accountGone() {
    return leave().then(function () { W.Toast.show({ text: W.t('Esta cuenta se ha eliminado desde otro dispositivo. Aquí también se han borrado sus datos.'), icon: 'trash', duration: 12000 }); });
  }

  /** Android: la primera vez tras actualizar desde la versión 3, copia los datos del origen antiguo */
  function migrateFromFileOrigin() {
    var b = window.WhiderAndroid;
    if (location.protocol !== 'file:' || !b || typeof b.migrationPending !== 'function' || !b.migrationPending()) return false;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('whider') === 0) b.storeSet(k, localStorage.getItem(k));
      }
    } catch (e) { /* sin datos antiguos */ }
    b.migrationDone();
    return true;
  }

  function initServiceWorker() {
    if (window.WhiderAndroid) return; // En el APK la app ya se sirve desde el propio teléfono
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* opcional */ });
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    navigator.serviceWorker.register('./sw.js').catch(function (err) { console.warn('Service Worker no registrado:', err); });
  }

  /** App de escritorio: órdenes del menú, de la bandeja y de los atajos del sistema */
  function initDesktopApp() {
    var D = window.WhiderDesktop;
    if (!D || typeof D.onCommand !== 'function') return;
    // Preferencias propias de la app (abrir al iniciar, seguir en la bandeja, versión)
    D.getSettings().then(function (p) { W.DesktopPrefs = p || {}; }).catch(function () { W.DesktopPrefs = {}; });
    D.onCommand(function (cmd) {
      if (cmd === 'new-task') { if (!W.QuickAdd.isOpen()) newTaskFromContext(); }
      else if (cmd === 'search') { if (!W.Palette.isOpen()) W.Palette.open(); }
      else if (cmd === 'settings') { if (!W.Settings.isOpen()) W.Settings.open(); }
      else if (cmd === 'shortcuts') W.Keys.help();
      else if (cmd === 'new-note' || cmd === 'new-page') W.Notes.open(null);
      else if (cmd.indexOf('invite:') === 0) { if (W.Invite) W.Invite.open(cmd.slice(7)); }
      else if (cmd === 'data') { if (!W.Settings.isOpen()) W.Settings.open('data'); }
      else if (cmd === 'updates') { if (!W.Settings.isOpen()) W.Settings.open('desktop'); }
      else if (cmd === 'whats-new') W.WhatsNew.open();
      else if (cmd.indexOf('go:') === 0) W.Router.go(cmd.slice(3));
    });
  }

  /** Android: la primera vez, el texto sigue el tamaño de letra del sistema (después manda Ajustes) */
  function adoptSystemFontScale() {
    var b = window.WhiderAndroid;
    if (!b || typeof b.fontScale !== 'function' || S.meta.fontScaleSeen) return;
    var fs;
    try { fs = +b.fontScale() || 1; } catch (e) { fs = 1; }
    S.setMeta('fontScaleSeen', true);
    if (S.settings.textSize !== 'm') return;
    if (fs >= 1.3) S.setSetting('textSize', 'xl');
    else if (fs >= 1.12) S.setSetting('textSize', 'l');
  }

  function init() {
    if (migrateFromFileOrigin()) return;
    // En otro idioma, los textos fijos de la página (barra inferior, nombres de cada pantalla…)
    // Desde la 2.0, Personas es una sola pantalla: la de los chats
    if (W.PeopleHub.on()) U.$('#screen-chats').setAttribute('aria-label', 'Personas');
    if (W.I18n && W.I18n.lang !== 'es') W.I18n.dom(document.body);
    // La app de escritorio (menús, bandeja y avisos) y Android (canal de avisos, widget y mensajes), en el mismo idioma
    var Dk = window.WhiderDesktop, An = window.WhiderAndroid;
    try { if (Dk && Dk.setLang && W.I18n) Dk.setLang(W.I18n.lang); } catch (e) { /* sin puente */ }
    try { if (An && typeof An.setLang === 'function' && W.I18n) An.setLang(W.I18n.lang); } catch (e) { /* sin puente */ }
    adoptSystemFontScale();
    applyAppearance();
    // Hábitos de versiones anteriores → tareas de cada día; las de cada día que quedaron sin hacer, a hoy
    S.tidyRoutines();

    S.subscribe(function (reason) {
      if (/^settings|^profile/.test(reason)) applyAppearance();
      W.Router.refresh();
      W.Notify.emitBadge();
      if (reason === 'done') scheduleLateWork();
      // Lo llegado de la nube puede traer hábitos (de una versión anterior) o días sin hacer
      if (reason === 'sync' || reason === 'purge') setTimeout(function () { S.tidyRoutines(); }, 0);
      if (reason === 'purge') setTimeout(function () { W.Sync.schedule(); }, 0);
      else if (reason !== 'sync') W.Sync.schedule();
    });

    // Estado de la nube: tu foto dice si hay cambios sin subir y la barra superior se pone al día
    W.Sync.onStatus(function (s) {
      W.AccountMenu.refreshLabels();
      if (W.Topbar) W.Topbar.refresh();
      if (s === 'synced' && whenCloud) { var late = whenCloud; whenCloud = null; late(true); }
      // Dispositivo recién estrenado: el aviso de que tus datos aún no han llegado sale, cambia o se quita
      var note = W.Sync.missing() || W.Sync.missing('pages') ? s : '';
      if (note !== arriving) { arriving = note; W.Router.refresh(); }
    });
    // Android: el widget «Hoy» recibe las tareas de hoy cada vez que cambian
    pushWidget();
    S.subscribe(function () { pushWidget(); });
    W.Keys.init();
    W.Topbar.init();
    W.Doing.init();
    W.People.init();
    W.Chat.init();
    // Los chats y las solicitudes cambian el contador de Personas (arriba en el móvil y en la barra superior)
    W.Chat.subscribe(function (r) { if (r === 'list') { W.Notify.emitBadge(); W.Topbar.refresh(); } });
    W.People.subscribe(function (r) { if (r === 'requests' || r === 'poll') { W.Notify.emitBadge(); W.Topbar.refresh(); } });
    // Al pasar de móvil a ordenador (o al revés) se vuelve a pintar con el otro diseño
    W.Layout.onChange(function () { W.Menu.close(); W.Router.refresh(); W.Topbar.refresh(); });
    initDesktopApp();
    // Versiones nuevas: en el ordenador y en el APK instalado desde GitHub
    W.Updates.init();
    // Copia automática del día (ordenador y Android), sin prisa
    W.Backup.init();
    // Calendarios suscritos: lo que toque actualizar, sin prisa, y cada hora con la app abierta
    if (W.Calendars) W.Calendars.init();

    // Refrescar fechas y avisos si la app sigue abierta al cambiar de día
    var day = U.today();
    setInterval(function () { if (U.today() !== day) { day = U.today(); S.tidyRoutines(); W.Router.refresh(); pushWidget(); } }, 60000);
    document.addEventListener('visibilitychange', function () {
      // Al salir: lo pendiente se guarda y el widget queda al día; al volver, lo marcado en el widget
      if (document.hidden) { S.flush(); if (widgetT) pushWidget(true); return; }
      W.Router.refresh();
      widgetActions();
    });

    document.getElementById('fab').addEventListener('click', function () { newTaskFromContext(); });
    var sp = document.getElementById('splash');
    if (sp) sp.addEventListener('click', function () { hideSplash(true); });

    // Una invitación en la dirección (#i=… o ?c=…): se guarda y se abre cuando la app esté lista
    if (W.Invite) W.Invite.fromLocation();
    W.Router.init(S.settings.startScreen);
    // Web instalada: «Compartir con WHIDER» llega como /app?title=…&text=…&url=…
    try {
      var qs = new URLSearchParams(location.search);
      if (qs.get('text') || qs.get('url') || qs.get('title')) {
        var shared = { title: qs.get('title') || '', text: [qs.get('text') || '', qs.get('url') || ''].filter(Boolean).join(' ') };
        if (history.replaceState) history.replaceState(null, '', location.pathname + location.hash);
        setTimeout(function () { W.App.receiveShare(shared); }, 700);
      }
    } catch (e) { /* sin parámetros */ }

    // Decisión inmediata (sin esperar a Firebase): quien ya tiene sesión entra directo; sin sesión, a entrar con
    // Google, Microsoft o Apple (lo que hubiera en el dispositivo sin cuenta se queda y se une a la cuenta al entrar)
    var accounts = W.Auth.configured();
    var mustSignIn = accounts && CFG.requireAccount !== false;
    if (mustSignIn && !S.meta.owner) { S.forgetAside(); W.AuthScreen.open(); }
    else if (!mustSignIn) afterAuth();

    // Lo demás, cuando la pantalla ya está pintada
    requestAnimationFrame(function () {
      setTimeout(function () {
        W.Notify.init();
        if (accounts) { W.Auth.onChange(onUser); W.Auth.init(); }
        initServiceWorker();
        if (W.Invite) W.Invite.ready();
      }, 0);
    });
    document.documentElement.classList.add('ready');
    hideSplash();
    // Lista para abrir lo que pidan el widget, los accesos directos o los avisos; y lo marcado en el widget
    booted = true;
    widgetActions();
    // Lo que se compartió con WHIDER mientras la app se estaba abriendo
    if (S.meta.onboarded) openShared();
  }

  /**
   * Algo compartido desde otra app («Compartir con WHIDER» en Android o en la web instalada): se abre
   * una tarea nueva con el asunto (o la primera línea) como título y el resto y el enlace en las notas.
   * Si aún se está pidiendo la cuenta o presentando la app, espera (también si para entrar hay que ir a otra página y
   * volver): openShared() lo abre en cuanto se puede, igual que una invitación que estuviera esperando.
   */
  var SHARED = 'whider.shared';
  function openShared() {
    if (!canOpen()) return;
    if (W.Invite && W.Auth.user && W.Auth.isVerified()) W.Invite.retryPending();
    try {
      var d = JSON.parse(sessionStorage.getItem(SHARED) || 'null');
      sessionStorage.removeItem(SHARED);
      if (d) receiveShare(d);
    } catch (e) { /* sin almacenamiento */ }
  }
  function receiveShare(d) {
    var text = String((d && d.text) || '').trim(), title = String((d && d.title) || '').trim();
    if (!text && !title) return;
    if (!canOpen()) { try { sessionStorage.setItem(SHARED, JSON.stringify({ text: text, title: title })); } catch (e) { /* sin almacenamiento */ } return; }
    var url = (text.match(/https?:\/\/\S+/) || [])[0] || '';
    var rest = text.replace(url, '').trim();
    var name = title || rest.split('\n')[0] || url;
    var notes = [title ? rest : rest.split('\n').slice(1).join('\n'), url].filter(Boolean).join('\n').trim();
    var fit = W.Schema.fitText(name, notes);
    W.Editor.open(null, { text: fit.text, notes: fit.notes.slice(0, 2000), date: null });
  }

  W.App = { handleBack: handleBack, applyAppearance: applyAppearance, afterAuth: afterAuth, introduce: introduce, logout: logout, signInAgain: signInAgain, deleteAccount: deleteAccount, accountGone: accountGone, newTask: newTaskFromContext, hideSplash: hideSplash, receiveShare: receiveShare, openShared: openShared,
    openTask: openTask, openScreen: openScreen, widgetActions: widgetActions, widgetPayload: widgetPayload };

  // En otro idioma, primero su catálogo (js/i18n/<idioma>.js); en español no hay que esperar a nada
  function start() { if (W.I18n && W.I18n.lang !== 'es') W.I18n.ready().then(init); else init(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window.Whider);
