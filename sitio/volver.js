// @ts-check
/*
 * WHIDER · «Volver a WHIDER» en la portada y en la privacidad. En el iPhone, con la app abierta desde su icono, estas páginas se
 * abren encima de ella y a pantalla completa: sin este botón no hay con qué cerrarlas. En los demás sitios no sale.
 */
(function () {
  'use strict';
  if (/** @type {any} */ (navigator).standalone !== true) return;
  var b = document.body.appendChild(document.createElement('button'));
  b.type = 'button';
  b.textContent = /^en/.test(document.documentElement.lang) ? 'Back to WHIDER' : 'Volver a WHIDER';
  b.style.cssText = 'position:fixed;z-index:99;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);min-height:48px;padding:0 24px;'
    + 'border:0;border-radius:24px;background:#F2F2F2;color:#000;font:650 16px/1 system-ui,sans-serif;white-space:nowrap;box-shadow:0 6px 24px rgba(0,0,0,.5)';
  b.addEventListener('click', function () {
    window.close();
    // Si no se ha abierto desde la app, no se deja cerrar
    setTimeout(function () { location.href = '/app'; }, 500);
  });
})();
