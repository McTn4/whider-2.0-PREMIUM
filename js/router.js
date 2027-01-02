/**
 * WHIDER · Navegación: cinco secciones (Inicio, Tareas, Calendario, Cuaderno y Personas, con sus chats y equipos), las
 * mismas en la barra inferior del móvil y en la barra superior del ordenador. URL sincronizada (#pantalla).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U;
  var TABS = { home: 1, tasks: 1, calendar: 1, notes: 1, friends: 1 };
  // Con lo nuevo, Personas es una sola pantalla, la de los chats, con los contactos y los equipos en su lista (js/screens/people.js)
  function oneScreen() { return !!W.PeopleHub && W.PeopleHub.on(); }
  // Sin lo nuevo, las hermanas no están: se abre su sección
  function real(id) { return id === 'friends' && oneScreen() ? 'chats' : TWIN[id] && !isNew() ? PARENT[id] : id; }
  function isTab(id) { return TABS[id] === 1 || TWIN[id] === 1 || (id === 'chats' && oneScreen()); }
  function isNew() { return !!W.Next && W.Next.on(); }
  // Pantallas que cuelgan de una sección (su pestaña queda marcada): los chats, de Personas
  var PARENT = { chats: 'friends' };
  /* Las pantallas de cada sección, con sus títulos uno al lado del otro (con lo nuevo). La primera es la de la pestaña */
  var FAMILY = { home: ['home', 'space', 'results'], tasks: ['tasks', 'routines'], notes: ['notes', 'drawings'] }, TWIN = {};
  Object.keys(FAMILY).forEach(function (k) { FAMILY[k].slice(1).forEach(function (id) { PARENT[id] = k; TWIN[id] = 1; }); });
  /*
   * Rutas antiguas → pantalla. Los hábitos pasaron a ser tareas de cada día; Enfoque, Estadísticas, Informes,
   * Automatizaciones, Marcas, el Perfil y «Más» ya no existen: llevan a lo más parecido.
   */
  var ALIASES = { records: ['home'], achievements: ['home'], alerts: ['home'], agenda: ['calendar'], profile: ['home'], progress: ['home'],
    habits: ['tasks'], focus: ['home'], stats: ['home'], reports: ['home'], automations: ['tasks'], more: ['home'], people: ['friends'] };
  // Con lo nuevo, los hábitos y las estadísticas vuelven a tener su pantalla
  var NOW = { habits: 'routines', stats: 'results', reports: 'results', progress: 'results', records: 'results', achievements: 'results' };
  function aliasOf(id) { return ALIASES[id] ? (isNew() && W.Screens[NOW[id]] ? NOW[id] : ALIASES[id][0]) : null; }
  var refreshQueued = false, lastTab = 'home';

  function screenFromHash() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    if (h === 'cuenta') return null;   // Ajustes → Cuenta en cuanto haya sesión (W.App)
    if (ALIASES[h] || h === 'settings') return h;
    return W.Screens[h] ? h : null;
  }

  /** La barra superior muestra el título pequeño y una sombra al hacer scroll */
  function watchScroll(screen) {
    var on = false, ticking = false;
    screen.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        var now = screen.scrollTop > 40;
        if (now !== on) { on = now; screen.classList.toggle('scrolled', on); }
      });
    }, { passive: true });
  }

  /** Título de la ventana (y de la franja superior en la app de escritorio) */
  function setTitle(text) {
    document.title = text;
    var bar = document.getElementById('titlebar');
    if (bar) bar.textContent = text;
  }

  /** fresh: la pantalla estaba oculta, así que la animación empieza sola (sin forzar una maquetación para reiniciarla) */
  function animate(root, kind, fresh) {
    if (U.reducedMotion()) return;
    if (!fresh) {
      root.classList.remove('push', 'pop', 'enter');
      void root.offsetWidth;
    }
    root.classList.add(kind);
    clearTimeout(root._animT);
    root._animT = setTimeout(function () { root.classList.remove(kind); }, 420);
  }

  /*
   * Atrás del navegador (y el gesto de atrás de la app instalada desde la web): cierra lo que haya abierto o vuelve al
   * inicio, como en la app de Android, y solo sale de WHIDER cuando ya no queda nada que cerrar. Para enterarse, la app
   * tiene siempre una entrada de más en el historial (desde el primer toque: los navegadores se saltan las que se crean
   * solas) y la repone cada vez que se usa.
   */
  var guarded = false;
  function guard() {
    if (guarded) return;
    try { history.pushState({ whider: 1 }, '', location.href); guarded = true; } catch (e) { /* sin historial */ }
  }
  function watchBack() {
    if (window.WhiderAndroid || window.WhiderDesktop || !history.pushState || !/^https?:$/.test(location.protocol)) return;
    guarded = !!(history.state && history.state.whider);
    ['pointerup', 'keydown'].forEach(function (type) { document.addEventListener(type, guard, { capture: true, passive: true }); });
    window.addEventListener('popstate', function (e) {
      // Adelante, de vuelta a la entrada de más
      if (e.state && e.state.whider) { guarded = true; return; }
      if (!guarded) return;
      guarded = false;
      // La dirección, la de la pantalla que se ve (la entrada de abajo tenía la de cuando se creó)
      try { history.replaceState(null, '', '#' + (W.State.activeScreen || 'home')); } catch (err) { /* sin historial */ }
      if (W.App.handleBack()) { guard(); return; }
      history.back();
      // Sin nada detrás (la app instalada o una pestaña nueva), el siguiente Atrás la cierra
      if (!W.Layout.desktop) setTimeout(function () { if (!document.hidden && !guarded) W.Toast.show({ text: W.t('Pulsa atrás otra vez para salir'), duration: 2200 }); }, 350);
    });
  }

  /** Vuelve a pintar la pantalla abierta, sin cortar lo que se esté escribiendo en ella */
  function repaint() {
    refreshQueued = false;
    var id = W.State.activeScreen;
    if (!id || !W.Screens[id]) return;
    var root = document.getElementById('screen-' + id);
    var y = root.scrollTop;
    W.UI.keepCaret(root, function () { W.Screens[id].render(root, false); });
    // Solo si había bajado: asignarlo obliga a maquetar en el acto
    if (y) root.scrollTop = y;
    if (W.Topbar) W.Topbar.refresh();
    if (W.Select && W.Select.active()) W.Select.repaint();
  }

  var Router = {
    init: function (initial) {
      watchBack();
      // Un solo oyente para todas las pestañas
      var dock = document.querySelector('.dock');
      if (dock) dock.addEventListener('click', function (e) {
        var b = e.target.closest('.tab');
        if (b) Router.go(b.getAttribute('data-go'));
      });
      U.$$('.screen').forEach(watchScroll);
      window.addEventListener('hashchange', function () {
        var s = screenFromHash();
        if (s && s !== W.State.activeScreen) Router.go(s);
      });
      // Accesos directos de la app instalada: #new-task y #new-note
      var h0 = (location.hash || '').replace(/^#\/?/, '');
      if (h0 === 'new-task' || h0 === 'new-note') {
        Router.go(initial || 'home', { initial: true });
        setTimeout(function () { if (h0 === 'new-task') W.App.newTask(); else W.Notes.open(null); }, 700);
        return;
      }
      var first = screenFromHash();
      Router.go(first && first !== 'settings' ? first : (initial || 'home'), { initial: true });
      if (first === 'settings') setTimeout(function () { W.Settings.open(); }, 300);
    },

    current: function () { return W.State.activeScreen; },
    /** La pantalla que se abre de verdad con ese nombre */
    real: real,
    /** La sección (la pestaña) de una pantalla */
    section: function (id) { return PARENT[id] || id; },
    /** Las pantallas de la sección, para los títulos gemelos: [{ id, title }] */
    family: function (id) {
      return (FAMILY[PARENT[id] || id] || []).filter(function (x) { return !!W.Screens[x]; }).map(function (x) { return { id: x, title: W.Screens[x].twin || W.Screens[x].title }; });
    },

    go: function (id, opts) {
      opts = opts || {};
      if (id === 'settings') { W.Settings.open(); return; }
      if (ALIASES[id]) { id = aliasOf(id); if (W.State.activeScreen === id && !opts.initial) { Router.refresh(); return; } }
      if (!W.Screens[id]) id = 'home';
      var prev = W.State.activeScreen;
      // Al ir a Personas se ve la lista entera y, en el móvil, aunque hubiera una conversación a medias
      if (id === 'friends' && oneScreen() && prev !== 'chats') { W.State.ui.peopleQuery = ''; if (!W.Layout.desktop) W.State.ui.chat = null; }
      id = real(id);
      var root = document.getElementById('screen-' + id);
      if (prev === id && !opts.initial) {
        // Volver a tocar la pestaña: primero a la portada, después arriba del todo
        if (W.Screens[id].reset && W.Screens[id].reset()) return;
        if (root.scrollTop > 0) root.scrollTo({ top: 0, behavior: U.reducedMotion() ? 'auto' : 'smooth' });
        return;
      }
      if (isTab(prev)) lastTab = prev;
      // Un menú abierto pertenece a la pantalla anterior (p. ej. al cambiar desde la bandeja o un aviso)
      if (W.Menu && W.Menu.close) W.Menu.close();
      document.body.setAttribute('data-screen', id);
      if (W.Select) W.Select.clear(true);
      // Y lo que la pantalla anterior tuviera flotando encima (en el Cuaderno, el buscador o la selección de bloques)
      if (prev && prev !== id && W.Screens[prev].leave) W.Screens[prev].leave();
      W.State.activeScreen = id;
      U.$$('.screen').forEach(function (s) {
        var on = s === root;
        s.classList.toggle('active', on);
        s.classList.remove('push', 'pop', 'enter');
        s.setAttribute('aria-hidden', on ? 'false' : 'true');
      });
      root.classList.remove('scrolled');

      Router.markTabs(id);

      if (history.replaceState && location.protocol !== 'file:') {
        try { history.replaceState(history.state, '', '#' + id); } catch (e) { /* sin historial */ }
      }
      setTitle(id === 'home' ? 'WHIDER' : W.Screens[id].title + ' · WHIDER');
      W.Screens[id].render(root, true);
      // Arriba del todo, ya con lo nuevo (antes se maquetaba también lo que había antes de pintar)
      root.scrollTop = 0;
      if (!opts.initial) animate(root, isTab(id) ? 'enter' : 'push', true);
      if (W.Topbar) W.Topbar.refresh();
    },

    /** Marca la pestaña de la pantalla abierta (o la de su sección: los chats, Personas) */
    markTabs: function (id) {
      var tab = PARENT[id] || id;
      U.$$('.tab').forEach(function (b) {
        // Siempre un booleano: toggle(x, undefined) no fuerza, alterna (y encendía las demás pestañas)
        var on = b.getAttribute('data-go') === tab;
        b.classList.toggle('active', on);
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
    },

    /** Vuelve a la última sección en la que estabas (desde una pantalla que cuelga de otra) */
    back: function () { Router.go(lastTab || 'home'); },

    /** Animación de una página dentro de la pestaña actual ('push' o 'pop') */
    animate: function (kind) {
      if (W.Select) W.Select.clear(true);
      var root = document.getElementById('screen-' + W.State.activeScreen);
      if (!root) return;
      root.classList.remove('scrolled');
      animate(root, kind);
      if (W.Topbar) W.Topbar.refresh();
    },

    /** Vuelve a pintar la pantalla actual tras un cambio (varios cambios seguidos = un solo pintado; nunca a medio clic) */
    refresh: function () {
      if (refreshQueued) return;
      refreshQueued = true;
      requestAnimationFrame(function () { W.UI.afterPress(repaint); });
    }
  };

  W.Router = Router;
})(window.Whider);
