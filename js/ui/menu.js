/**
 * WHIDER · Menús contextuales: aparecen junto al botón que los abre, con la opción
 * actual marcada. Sustituyen a las hojas para elegir entre pocas opciones.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U;
  var current = null;

  /*
   * Un menú puede salir con el dedo aún puesto (al mantener pulsado). Hasta que se levanta, lo que le llegue es de ese mismo toque:
   * el aviso del sistema, que en Android 9 y anteriores viene después, o el clic al soltar. Ni lo cierra ni elige nada.
   */
  var finger = false, opening = false, liftT = null;
  function lifted() { finger = false; clearTimeout(liftT); liftT = setTimeout(function () { opening = false; }, 300); }
  window.addEventListener('touchstart', function (e) {
    clearTimeout(liftT); finger = true; opening = false;
    // Que se levanta se escucha en lo que se ha tocado: si mientras tanto se redibuja la pantalla (llega un mensaje), a la ventana no le llega
    ['touchend', 'touchcancel'].forEach(function (ev) { e.target.addEventListener(ev, lifted, { passive: true, once: true }); });
  }, { capture: true, passive: true });

  function root() { return document.getElementById('sheetRoot'); }

  /** El ancla es un elemento o un punto { x, y } (menú del botón derecho) */
  function rectOf(anchor) {
    var el = !!anchor && typeof anchor.getBoundingClientRect === 'function', x = anchor && anchor.x || 0, y = anchor && anchor.y || 0;
    return Object.assign(W.Layout.rect(el ? anchor : { left: x, right: x, top: y, bottom: y, width: 0, height: 0 }), { point: !el });
  }

  /**
   * Coloca el menú junto a su ancla sin que se corte: dentro de lo que se ve (con el teclado del
   * móvil abierto, también), sin tapar la franja de título ni la muesca o la barra de gestos.
   * Se abre por el lado con más sitio y, si no cabe entero, se desplaza por dentro. Con `over`, antes de eso tapa su ancla.
   */
  function place(menu, anchor, over) {
    var r = rectOf(anchor), lim = W.Layout.safeArea(8);
    menu.style.maxHeight = '';
    var mw = menu.offsetWidth, mh = menu.scrollHeight;
    // Un menú en un punto se abre hacia la derecha salvo que no quepa
    var rightSide = r.point ? r.left + mw > lim.right : r.left + r.width / 2 > (lim.left + lim.right) / 2;
    var left = rightSide ? r.right - mw : r.left;
    left = U.clamp(left, lim.left, Math.max(lim.left, lim.right - mw));
    var gap = r.point ? 2 : 6;
    var spaceBelow = lim.bottom - (r.bottom + gap), spaceAbove = (r.top - gap) - lim.top;
    var below = mh <= spaceBelow || spaceBelow >= spaceAbove;
    var room = Math.min(lim.bottom - lim.top, Math.max(120, below ? spaceBelow : spaceAbove, over ? mh : 0));
    var h = Math.min(mh, room);
    menu.style.maxHeight = room + 'px';
    var top = below ? r.bottom + gap : r.top - gap - h;
    top = U.clamp(top, lim.top, Math.max(lim.top, lim.bottom - h));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    menu.style.setProperty('--ox', (rightSide ? mw - 12 : 12) + 'px');
    menu.style.setProperty('--oy', (top >= r.bottom ? 0 : h) + 'px');
  }

  var Menu = {
    /**
     * open(anchor, items, { title }) → Promise con el valor elegido (o undefined).
     * anchor: el botón que lo abre o un punto { x, y } de la pantalla.
     * items: [{ value, label, desc, icon, prio, on, destructive, gap, disabled }]  (prio: barras de prioridad; on: la que
     * está puesta, con su marca). opts.multi: se pueden marcar varias. opts.over: que se vea entero, aunque tape su ancla
     */
    open: function (anchor, items, opts) {
      opts = opts || {};
      Menu.close();
      opening = finger;
      return new Promise(function (resolve) {
        var chosen;
        var layer = U.el('div.menu-layer');
        var menu = U.el('div.menu', { attrs: { role: 'menu', 'aria-label': opts.title || W.t('Opciones') } });
        if (opts.title) menu.appendChild(U.el('div.menu-title', { text: opts.title }));
        items.forEach(function (it) {
          if (it.gap) menu.appendChild(U.el('div.menu-gap'));
          var lead = U.icon('check', 'mi-check');
          var trail = it.prio ? W.UI.prio(it.prio) : it.icon ? U.icon(it.icon, 'mi-ic') : null;
          var b = U.el('button.menu-item' + (it.on ? '.on' : '') + (it.destructive ? '.destructive' : ''), { attrs: { role: it.on == null ? 'menuitem' : opts.multi ? 'menuitemcheckbox' : 'menuitemradio' } }, [
            lead,
            U.el('span.mi-label', [it.label, it.desc ? U.el('span.mi-desc', { text: it.desc }) : null]),
            trail
          ]);
          if (it.on != null) b.setAttribute('aria-checked', it.on ? 'true' : 'false');
          if (it.disabled) b.disabled = true;
          b.addEventListener('click', function (e) { e.stopPropagation(); if (!opening) { chosen = it.value; api.close(); } });
          menu.appendChild(b);
        });
        layer.appendChild(menu);
        layer.addEventListener('click', function () { if (!opening) api.close(); });
        layer.addEventListener('contextmenu', function (e) { e.preventDefault(); if (!opening) api.close(); });
        // Con teclado: flechas para moverse e Intro para elegir
        menu.setAttribute('tabindex', '-1');
        menu.addEventListener('keydown', function (e) {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
          e.preventDefault();
          var items = U.$$('.menu-item:not(:disabled)', menu), i = items.indexOf(document.activeElement);
          if (!items.length) return;
          i = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : e.key === 'ArrowDown' ? (i + 1) % items.length : (i <= 0 ? items.length - 1 : i - 1);
          items[i].focus();
          items[i].scrollIntoView({ block: 'nearest' });
        });
        root().appendChild(layer);
        place(menu, anchor, opts.over);

        var closed = false, uncover = W.UI.cover(layer, { box: menu });
        var api = {
          close: function () {
            if (closed) return;
            closed = true;
            if (current === api) current = null;
            uncover();
            layer.classList.remove('open');
            setTimeout(function () { if (layer.parentNode) layer.parentNode.removeChild(layer); }, 200);
            resolve(chosen);
          }
        };
        current = api;
        requestAnimationFrame(function () { layer.classList.add('open'); });
      });
    },

    /**
     * Panel junto a un botón, como un menú pero con lo que se quiera dentro (el menú de tu cuenta en el ordenador):
     * panel(anchor, node, { title, cls, onClose }) → { close }. Se cierra con un clic fuera, con Escape o con Atrás.
     */
    panel: function (anchor, node, opts) {
      opts = opts || {};
      Menu.close();
      var layer = U.el('div.menu-layer');
      var menu = U.el('div.menu.menu-panel' + (opts.cls ? '.' + opts.cls : ''), { attrs: { role: 'dialog', 'aria-label': opts.title || W.t('Opciones'), tabindex: '-1' } }, [node]);
      // Lo de dentro no cierra el panel (los interruptores, por ejemplo); lo que abre otra cosa lo cierra antes
      menu.addEventListener('click', function (e) { e.stopPropagation(); });
      layer.appendChild(menu);
      layer.addEventListener('click', function () { api.close(); });
      layer.addEventListener('contextmenu', function (e) { e.preventDefault(); api.close(); });
      root().appendChild(layer);
      place(menu, anchor);
      var closed = false, uncover = W.UI.cover(layer, { box: menu });
      var api = {
        close: function () {
          if (closed) return;
          closed = true;
          if (current === api) current = null;
          uncover();
          layer.classList.remove('open');
          setTimeout(function () { if (layer.parentNode) layer.parentNode.removeChild(layer); }, 200);
          if (opts.onClose) try { opts.onClose(); } catch (e) { console.error(e); }
        }
      };
      current = api;
      requestAnimationFrame(function () { layer.classList.add('open'); });
      return api;
    },

    /** Selección simple: choose(anchor, { value, options:[{value,label,desc,icon,color}] }) */
    choose: function (anchor, o) {
      return Menu.open(anchor, o.options.map(function (op) {
        return Object.assign({}, op, { on: o.value === undefined ? undefined : op.value === o.value });
      }), { title: o.title && o.showTitle ? o.title : null });
    },

    isOpen: function () { return !!current; },
    close: function () { if (current) { current.close(); return true; } return false; }
  };

  window.addEventListener('resize', function () { Menu.close(); });
  W.Menu = Menu;
})(window.Whider);
