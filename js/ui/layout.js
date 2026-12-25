/**
 * WHIDER · Diseño según la pantalla.
 *  - Móvil: pestañas abajo (dock) y hojas que suben desde abajo.
 *  - Ordenador (1000 px o más): barra superior, contenido ancho, diálogos centrados y
 *    el editor en un panel a la derecha.
 * Marca <html data-layout="desktop|mobile"> y avisa cuando cambia (al redimensionar la ventana).
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var QUERY = '(min-width: 1000px)';
  var mq = window.matchMedia ? window.matchMedia(QUERY) : null;
  var subs = [];
  var bridge = window.WhiderDesktop || null;
  var probe = null;

  /** Un punto invisible en la esquina de lo que está fijo: ahí se miden los márgenes del sistema y dónde ha quedado */
  function corner() {
    if (!probe) {
      probe = document.createElement('div');
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
        'padding:var(--safe-t) env(safe-area-inset-right, 0px) var(--safe-b) env(safe-area-inset-left, 0px)';
      document.body.appendChild(probe);
    }
    return probe;
  }

  var Layout = {
    /** true con diseño de ordenador */
    desktop: false,
    /** true dentro de la app de escritorio (Windows, macOS o Linux) */
    app: !!bridge,
    platform: bridge ? bridge.platform : '',
    /** Tecla de los atajos: ⌘ en Mac, Ctrl en los demás */
    mod: /Mac|iPhone|iPad/.test(navigator.platform || '') || (bridge && bridge.platform === 'darwin') ? '⌘' : 'Ctrl',

    apply: function () {
      var d = !!(mq && mq.matches);
      var changed = d !== Layout.desktop;
      Layout.desktop = d;
      document.documentElement.setAttribute('data-layout', d ? 'desktop' : 'mobile');
      // App de escritorio (Windows y macOS): con diseño de ordenador, la barra superior hace de franja de título, así que
      // los botones de la ventana se colocan a su altura; con el diseño de móvil, en la franja fina de siempre
      if (bridge && typeof bridge.setTitleBar === 'function') { try { bridge.setTitleBar(d ? 60 : 34); } catch (e) { /* opcional */ } }
      return changed;
    },

    /** fn(desktop) cada vez que se pasa de un diseño a otro */
    onChange: function (fn) { subs.push(fn); },

    /** Texto de un atajo: "Ctrl K" o "⌘ K" */
    keys: function (k) { return Layout.mod + ' ' + k; },

    /**
     * Alto de la franja de título de la app de escritorio (Windows y macOS: título y botones de la
     * ventana); 0 en el navegador y en Linux. Menús y ventanas flotantes no deben quedar debajo.
     */
    topInset: function () {
      var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--titlebar-h'));
      return isNaN(v) ? 0 : v;
    },

    /**
     * Márgenes que no se pueden tapar, en píxeles: arriba la franja de título (escritorio) o la
     * muesca y la barra de estado (móvil); abajo la barra de gestos. Se miden con un elemento
     * invisible porque env(safe-area-inset-*) solo se resuelve dentro de CSS.
     */
    insets: function () {
      var cs = getComputedStyle(corner());
      return { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0, right: parseFloat(cs.paddingRight) || 0 };
    },

    /**
     * Zona que se ve de verdad, en coordenadas de position: fixed; `below` es lo que queda tapado por debajo. Con el teclado
     * del iPhone (`keyboard`) es menos de media página: los demás móviles la encogen, y el iPhone la tapa y la va subiendo para
     * que se vea lo que se escribe. Lo que está fijo sube con ella, e innerHeight encoge otro tanto: por eso aquí no se usa.
     */
    viewport: function () {
      var vv = window.visualViewport, full = document.documentElement.clientHeight;
      var top = vv ? vv.offsetTop : 0, height = vv ? vv.height : full;
      return {
        top: top, height: height, bottom: top + height, width: vv ? vv.width : window.innerWidth,
        below: Math.max(0, full - top - height), keyboard: !!vv && full - vv.height * vv.scale > 120
      };
    },

    /**
     * Dónde está algo (un elemento, un trozo de texto o un rectángulo de getBoundingClientRect), en esas mismas coordenadas.
     * getBoundingClientRect cuenta desde lo que se ve, y con la página subida lo fijo ya no empieza ahí.
     */
    rect: function (x) {
      var r = x.getBoundingClientRect ? x.getBoundingClientRect() : x, moved = -corner().getBoundingClientRect().top;
      return { left: r.left, right: r.right, top: r.top + moved, bottom: r.bottom + moved, width: r.width, height: r.height };
    },

    /** Límites verticales para colocar menús y ventanas flotantes sin que nada los tape */
    safeArea: function (margin) {
      var m = margin == null ? 8 : margin, v = Layout.viewport(), ins = Layout.insets();
      return { top: v.top + ins.top + m, bottom: v.bottom - m - (v.keyboard ? 0 : ins.bottom), left: ins.left + m, right: v.width - ins.right - m };
    }
  };

  // Al girar el móvil con el teclado abierto, el campo en el que se escribe podía quedar fuera de la pantalla
  var typing = 0;
  window.addEventListener('resize', function () {
    clearTimeout(typing);
    if (Layout.desktop) return;
    typing = setTimeout(function () {
      var a = document.activeElement;
      if (a && a.matches('input, textarea, [contenteditable="true"]')) a.scrollIntoView({ block: 'nearest' });
    }, 120);
  });

  /**
   * En el iPhone y el iPad, las ventanas van en lo que deja libre el teclado. Los demás móviles encogen la página; el iPhone solo
   * la sube para que se vea el campo, y ni eso si el cursor llega a él con el teclado todavía saliendo: «Nueva tarea» se
   * quedaba entera detrás.
   */
  var room = 0, waiting = 0;
  function fit(id, v, free) {
    var n = document.getElementById(id);
    n.style.setProperty('--kb-top', (free ? v.top : 0) + 'px');
    n.style.setProperty('--kb-below', (free ? v.below : 0) + 'px');
    n.classList.toggle('over-kb', free > 0);
    n.classList.toggle('kb-low', free > 0 && free < 200);
  }
  function aboveKeyboard() {
    clearTimeout(waiting);
    var v = Layout.viewport(), free = v.keyboard ? v.height : 0;
    // Un chat, también: al subir la página se iban por arriba la cabecera y, si había pocos, todos los mensajes
    fit('screen-chats', v, free);
    // Al abrir un menú el teclado se va: mientras se elige, ni el menú ni su ventana se mueven
    if (W.Menu && W.Menu.isOpen()) { waiting = setTimeout(aboveKeyboard, 60); return; }
    fit('sheetRoot', v, free);
    if (free === room) return;
    room = free;
    if (free) setTimeout(showField, 300);
  }
  /** Con el teclado ya fuera (y su ventana, en su sitio), que se vea el campo en el que se escribe */
  function showField() {
    var a = /** @type {any} */ (document.activeElement), v = Layout.viewport();
    if (!v.keyboard || !a) return;
    if (document.getElementById('sheetRoot').contains(a)) {
      if (a.matches('input, textarea, [contenteditable="true"]')) a.scrollIntoView({ block: 'nearest' });
      return;
    }
    // Fuera de las ventanas (al responder en un chat), se sube la página si no lo ha hecho el iPhone
    var hidden = a.getBoundingClientRect().bottom + 16 - v.height;
    if (hidden > 0 && a.matches('input:not(.kb-hold), textarea')) window.scrollTo(0, v.top + hidden);
  }
  if (window.visualViewport && W.U.ios()) {
    document.documentElement.classList.add('ios');
    ['resize', 'scroll'].forEach(function (type) { window.visualViewport.addEventListener(type, aboveKeyboard); });
    // Y un momento después, por si no lo ha contado (al volver a la app, por ejemplo)
    var again = W.U.debounce(aboveKeyboard, 600);
    ['focusin', 'focusout', 'visibilitychange'].forEach(function (type) { document.addEventListener(type, again); });
  }

  Layout.apply();
  if (Layout.app) document.documentElement.classList.add('desktop-app', 'os-' + Layout.platform);
  if (mq) {
    var handler = function () { if (Layout.apply()) subs.forEach(function (fn) { try { fn(Layout.desktop); } catch (e) { console.error(e); } }); };
    if (mq.addEventListener) mq.addEventListener('change', handler); else if (mq.addListener) mq.addListener(handler);
  }

  W.Layout = Layout;
})(window.Whider);
