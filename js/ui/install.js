// @ts-check
/**
 * WHIDER · Instalar la web como app
 *  - iPhone y iPad: Safari no tiene botón de instalar, así que se explica «Compartir → Añadir a pantalla de
 *    inicio». Importa: en iOS los avisos solo llegan con la web añadida a la pantalla de inicio (iOS 16.4+) y en pantalla.
 *    En el iPhone, desde iOS 26, «Compartir» suele estar dentro del menú de al lado de la dirección. Los pasos se
 *    prueban en un iPhone simulado (tests/mac/iphone.js).
 *  - Android y ordenador (Chrome, Edge…): el navegador ofrece instalarla (beforeinstallprompt); se guarda ese
 *    ofrecimiento para un botón «Instalar».
 * Una tarjeta discreta en Hoy cuando ya has empezado a usar WHIDER (se cierra para siempre) y una celda en
 * Ajustes. Nunca en las apps de Android y de escritorio ni si ya está instalada.
 *
 * En la dirección de antes de la web (config.js → links.old) no se ofrece instalarla: se dice cuál es la de ahora, en Hoy y al
 * entrar. No se lleva a nadie allí por su cuenta: lo que aún no se haya subido a la cuenta solo está en esta dirección.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var U = W.U, S = function () { return W.State; };
  var KEY = 'whider.installHint';
  var MOVED_KEY = 'whider.movedLater', MOVED_EVERY = 7 * 24 * 3600 * 1000;
  /** @type {any} */
  var deferred = null;

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    if (W.Router && W.Router.current && W.Router.current() === 'home') W.Router.refresh();
  });
  window.addEventListener('appinstalled', function () { deferred = null; mark('installed'); });

  function isApp() { var w = /** @type {any} */ (window); return !!(w.WhiderAndroid || w.WhiderDesktop); }
  function standalone() {
    return !!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || /** @type {any} */ (navigator).standalone === true);
  }
  /** La web abierta en su dirección de antes: la de ahora («https://whider.com»). En las demás, '' */
  function moved() {
    var links = (/** @type {any} */ (window).WHIDER_CONFIG || {}).links || {};
    return !isApp() && (links.old || []).indexOf(location.origin) >= 0 ? String(links.base || '') : '';
  }
  /** ¿Se puede ofrecer instalarla aquí? */
  function canInstall() { return !isApp() && !moved() && !standalone() && !U.embedded() && (U.ios() || !!deferred); }
  function dismissed() { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } }
  function mark(v) { try { localStorage.setItem(KEY, v || String(Date.now())); } catch (e) { /* sin almacenamiento */ } }

  function step(icon, title, text) {
    return U.el('li.in-step', [
      U.el('span.in-ic', { attrs: { 'aria-hidden': 'true' } }, [U.icon(icon)]),
      U.el('span.in-t', [U.el('b', { text: title }), U.el('small', { text: text })])
    ]);
  }
  /** Los pasos en el iPhone o el iPad */
  function sheet() {
    var ipad = /iPad/.test(navigator.userAgent || '') || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
    return W.Sheet.open({
      title: ipad ? W.t('Instalar en el iPad') : W.t('Instalar en el iPhone'), className: 'install',
      body: [
        U.el('ol.in-steps', [
          step('share', W.t('Pulsa Compartir'), ipad ? W.t('El botón del cuadrado con una flecha hacia arriba, arriba en Safari.') : W.t('El cuadrado con una flecha hacia arriba. Si no lo ves, está en el menú que hay junto a la dirección (··· o ≡).')),
          step('plus', W.t('Elige «Añadir a pantalla de inicio»'), W.t('Si no lo ves, pulsa «Ver más» o desliza la lista hacia arriba. Después, pulsa «Añadir».')),
          step('bell', W.t('Abre WHIDER desde su icono'), W.t('Se abre como una app, a pantalla completa, y funciona sin conexión. Con iOS 16.4 o posterior, también te avisa mientras está en pantalla.'))
        ]),
        U.el('p.hint', { text: W.t('En otros navegadores del iPhone, como Chrome, la opción también está en el menú Compartir. Tus datos siguen siendo los mismos.') })
      ]
    });
  }
  /** Instalar: el ofrecimiento del navegador o, en iOS, los pasos */
  function install() {
    if (deferred) {
      var d = deferred;
      deferred = null;
      d.prompt();
      return Promise.resolve(d.userChoice).then(function (c) {
        if (c && c.outcome === 'accepted') mark('installed');
        if (W.Router) W.Router.refresh();
      });
    }
    if (U.ios()) sheet();
    return Promise.resolve();
  }
  /** Qué se dice y el botón que lleva a la dirección de ahora (con la invitación que esté esperando, si la hay) */
  function movedParts(cls) {
    var name = { web: moved().replace(/^\w+:\/+|\/+$/g, '') }, icon = standalone();
    return {
      title: W.t('WHIDER ahora está en {web}', name),
      text: icon ? W.t('Ábrela en el navegador, entra con la misma cuenta e instálala otra vez: este icono usa la dirección de antes.')
        : W.t('Entra allí con la misma cuenta y tendrás lo mismo que aquí.'),
      go: U.el('button.btn.' + cls, { text: W.t('Ir a {web}', name), attrs: { type: 'button' }, on: { click: function () {
        var url = W.Invite.elsewhere();
        if (icon) U.openExternal(url); else location.assign(url);
      } } })
    };
  }
  function movedCard() {
    var last = 0;
    try { last = +(localStorage.getItem(MOVED_KEY) || 0); } catch (e) { /* sin almacenamiento */ }
    if (Date.now() - last < MOVED_EVERY) return null;
    var p = movedParts('sm.soft');
    return U.el('div.wn-card.in-card', { attrs: { role: 'status' } }, [
      U.el('span.wn-badge', { attrs: { 'aria-hidden': 'true' } }, [U.icon('external', 'xs')]),
      U.el('div.wn-text', [U.el('b', { text: p.title }), U.el('small', { text: p.text })]),
      p.go,
      U.el('button.circle-btn', { attrs: { type: 'button', 'aria-label': W.t('Cerrar') }, on: { click: function () {
        try { localStorage.setItem(MOVED_KEY, String(Date.now())); } catch (e) { /* sin almacenamiento */ }
        W.Router.refresh();
      } } }, [U.icon('close', 'xs')])
    ]);
  }
  /**
   * Lo mismo, en la pantalla para entrar (null si no toca). Con tareas o páginas en este navegador, no: puede que aún no estén
   * en ninguna cuenta y allí no saldrían. Primero se entra aquí, y después sale la tarjeta de Hoy.
   */
  function movedNote() {
    if (!moved() || W.Backup.hasData()) return null;
    var p = movedParts('block.primary');
    return U.el('div.auth-out', [U.el('p', [U.el('b', { text: p.title + '. ' }), p.text]), p.go]);
  }
  /** Tarjeta en Hoy: solo a quien ya ha empezado (alguna tarea) y no la ha cerrado */
  function card() {
    if (moved()) return movedCard();
    if (!canInstall() || dismissed() || !S() || !S().tasks.length) return null;
    var close = U.el('button.circle-btn', { attrs: { type: 'button', 'aria-label': W.t('Cerrar el aviso de instalar') }, on: { click: function () {
      mark();
      W.Toast.show({ text: W.t('Puedes instalarla cuando quieras desde Ajustes'), icon: 'info' });
      W.Router.refresh();
    } } }, [U.icon('close', 'xs')]);
    var go = U.el('button.btn.sm.soft', { text: U.ios() ? W.t('Ver cómo') : W.t('Instalar'), attrs: { type: 'button' }, on: { click: function () { install(); } } });
    return U.el('div.wn-card.in-card', { attrs: { role: 'status' } }, [
      U.el('span.wn-badge', { attrs: { 'aria-hidden': 'true' } }, [U.icon('download', 'xs')]),
      U.el('div.wn-text', [
        U.el('b', { text: U.ios() ? W.t('Instala WHIDER en tu iPhone') : W.t('Instala WHIDER') }),
        U.el('small', { text: U.ios() ? W.t('Se abre como una app y funciona sin conexión.') : W.t('Se abre en su propia ventana y funciona sin conexión.') })
      ]),
      go, close
    ]);
  }
  /** Celda de Ajustes (null si no toca) */
  function cell() {
    if (!canInstall()) return null;
    return W.UI.cell({ icon: 'download', title: U.ios() ? W.t('Instalar en el iPhone') : W.t('Instalar WHIDER'), sub: U.ios() ? W.t('A pantalla completa y sin conexión') : W.t('En su propia ventana y sin conexión'), onTap: function () { install(); } });
  }

  W.Install = { ios: U.ios, standalone: standalone, isApp: isApp, canInstall: canInstall, install: install, sheet: sheet, card: card, cell: cell, moved: moved, movedNote: movedNote };
})(window.Whider);
