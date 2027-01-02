// @ts-check
/**
 * WHIDER · El trazo: las marcas con las que la app dice las cosas. Todas salen de la W, que es una línea de cuatro trazos:
 *  - uno, la categoría (con su color y su nombre);
 *  - dos, hecho: es la mitad de la W;
 *  - cuatro, tu día completo: la W se va dibujando con lo que haces.
 * Y los títulos gemelos, con los que una sección enseña qué más hay en ella.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U;
  /** La W del logotipo (en su rejilla de 64) y su segunda mitad, que es la marca de hecho (en una de 24) */
  var LOGO = 'M12.5 22.5 23 45l9-15.5L41 45l11-28', TICK = 'M6.4 11.2 11.3 19.4 17.4 4.2', SLASH = 'M9.1 18.6 14.9 5.4';

  function svg(d, cls) { return U.svg('svg', { viewBox: '0 0 24 24', 'class': 'mk ' + cls, 'aria-hidden': 'true' }, [U.svg('path', { d: d, pathLength: '100' })]); }

  var Mark = {
    LOGO: LOGO,
    TICK: TICK,
    /** Hecho. `draw`: se dibuja (acaba de hacerse) */
    tick: function (draw) { return svg(TICK, 'mk-tick' + (draw ? ' draw' : '')); },
    /** Toca y está por hacer */
    slash: function () { return svg(SLASH, 'mk-slash'); },

    /**
     * La W con lo que llevas: w(hecho, total). `from`: lo hecho la última vez que se vio, para que avance desde ahí.
     * Con todo hecho queda entera; sin nada que hacer, apagada.
     */
    w: function (done, total, from) {
      var pct = function (n) { return total > 0 ? Math.round(Math.min(1, n / total) * 1000) / 10 : 0; };
      var line = U.svg('path', { d: LOGO, pathLength: '100', 'class': 'mk-w-now', style: 'stroke-dasharray:' + pct(from === undefined ? done : from) + ' 200' });
      var node = U.svg('svg', { viewBox: '8 12.5 48 37', 'class': 'mk mk-w' + (total > 0 && done >= total ? ' full' : '') + (done > 0 ? '' : ' zero'), 'aria-hidden': 'true' }, [U.svg('path', { d: LOGO, 'class': 'mk-w-all' }), line]);
      if (from !== undefined && from !== done) requestAnimationFrame(function () { requestAnimationFrame(function () { line.style.strokeDasharray = pct(done) + ' 200'; }); });
      return node;
    },

    /** La categoría: su trazo, del color que tenga, y su nombre (`bare`: solo el trazo, con el nombre para quien no lo ve) */
    cat: function (list, bare) {
      var tint = list && list.tint && W.Schema.LIST_TINTS[list.tint];
      return U.el('span.mk-cat' + (bare ? '.bare' : ''), { attrs: bare ? { title: list.name } : null }, [
        U.el('i', { style: tint ? { '--tint': tint.hex } : null, attrs: { 'aria-hidden': 'true' } }),
        U.el('span' + (bare ? '.sr-only' : ''), { text: list.name })
      ]);
    },

    /**
     * Títulos gemelos: twins([{ id, title }], id abierto, fn(id)). El abierto es el título de la pantalla; los demás, a su lado,
     * llevan a lo otro que hay en la sección. Con el teclado, las flechas pasan de uno a otro.
     */
    twins: function (items, active, onPick) {
      var go = function (id) { if (id !== active) onPick(id); };
      var row = U.el('div.twins', { attrs: { role: 'tablist' } }, items.map(function (x) {
        var on = x.id === active;
        return U.el('button.twin' + (on ? '.on' : ''), {
          attrs: { type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false', tabindex: on ? '0' : '-1', 'data-twin': x.id },
          on: { click: function () { go(x.id); } }
        }, [x.title]);
      }));
      row.addEventListener('keydown', function (e) {
        var step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        e.preventDefault(); e.stopPropagation();
        var i = items.map(function (x) { return x.id; }).indexOf(active), next = items[(i + step + items.length) % items.length];
        go(next.id);
        // La otra pantalla trae sus títulos: el foco sigue en el que se ha abierto
        requestAnimationFrame(function () { requestAnimationFrame(function () { var b = /** @type {any} */ (document.querySelector('.screen.active .twin.on')); if (b) b.focus(); }); });
      });
      return row;
    }
  };

  W.Mark = Mark;
})(window.Whider);
