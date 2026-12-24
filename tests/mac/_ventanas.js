/**
 * Una página de control para el iPhone: abierta desde su icono, qué ventanas encuentran a la app que las ha abierto y qué
 * comparten con ella. De eso depende que se vuelva a WHIDER después de entrar con Google (js/core/auth.js): la página de
 * Firebase busca a la app (window.opener) y, en ella, su marco. Las dos páginas son la misma dirección con dos nombres
 * (localhost y 127.0.0.1): para el navegador son dos webs distintas, como WHIDER y Firebase. También cuenta qué se lleva el
 * icono de lo que Safari tenía guardado al instalarla.
 */
/* global di, oye, guardado */
'use strict';
const fs = require('fs');
const path = require('path');

/** Va dentro de las tres páginas: lo que cuentan, y el recado que la ventana deja por cada camino */
function comun(puerto) {
  window.di = (x) =>
    fetch('http://localhost:' + puerto, { method: 'POST', mode: 'no-cors', body: x + '\n', keepalive: true }).catch(
      () => {}
    );
  window.guardado = (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return 'no deja';
    }
  };
  window.oye = (quien) => {
    addEventListener(
      'message',
      (e) => e.data && e.data.caso && di(`   ${quien}: le llega «${e.data.caso}» por mensaje`)
    );
    addEventListener(
      'storage',
      (e) => e.key === 'recado' && di(`   ${quien}: le llega «${e.newValue}» por lo guardado`)
    );
    new BroadcastChannel('recados').onmessage = (e) => di(`   ${quien}: le llega «${e.data}» por el canal`);
  };
}

/** La app: cada botón abre la ventana de una manera */
function app(otraWeb) {
  oye('app');
  di(
    '--- app ' +
      (navigator.standalone ? 'desde el icono' : 'en Safari') +
      (location.hash ? ' · vuelve ' + location.hash : '') +
      ` · guardado: ${guardado('marca')} · galletas: ${document.cookie}`
  );
  localStorage.setItem('marca', navigator.standalone ? 'la del icono' : 'la de Safari');
  if (!navigator.standalone) document.cookie = 'traspaso=de-Safari; max-age=900; path=/; samesite=strict';
  let galletas = document.cookie;
  setInterval(() => {
    if (document.cookie !== galletas) di('   app: le llega por las galletas: ' + (galletas = document.cookie));
  }, 500);
  const medidas = 'location=yes,resizable=yes,statusbar=yes,toolbar=no,width=500,height=600,top=0,left=0';
  const casos = {
    // Como la abre Firebase desde un icono
    enlace(url) {
      const a = document.createElement('a'),
        e = document.createEvent('MouseEvent');
      a.href = url;
      a.target = 'ventana1';
      e.initMouseEvent('click', true, true, window, 1, 0, 0, 0, 0, false, false, false, false, 1, null);
      a.dispatchEvent(e);
    },
    // Como la abre en un navegador
    abrir: (url) => window.open(url, 'ventana2', medidas),
    // Primero la ventana y después la dirección
    vacia(url) {
      const w = window.open('', 'ventana3', medidas);
      if (w) setTimeout(() => (w.location.href = url), 300);
      return w;
    },
    // Una página de la propia web
    propia: (url) => window.open(url.replace(otraWeb, location.origin), 'ventana4', medidas),
    misma: (url) => void (location.href = url)
  };
  for (const b of document.querySelectorAll('button'))
    b.onclick = () => {
      const caso = b.dataset.caso,
        w = casos[caso](otraWeb + '/ventana.html?caso=' + caso);
      di(`${caso}: la app ${w ? 'tiene la ventana' : 'no tiene la ventana'}`);
      if (!w) return;
      const mira = setInterval(() => {
        if (!w.closed) return;
        clearInterval(mira);
        di(`   app: ve cerrarse la ventana «${caso}»`);
      }, 200);
      // Al recibir el recado después de haber pasado por otra web, la app la cierra (como Firebase)
      addEventListener(
        'message',
        (e) => e.data && e.data.caso === 'vuelta-' + caso && setTimeout(() => w.close(), 2000)
      );
    };
  document.addEventListener('visibilitychange', () => di('   app: ' + document.visibilityState));
}

/** La ventana: ¿encuentra a la app y su marco? Deja el recado por todos los caminos */
function ventana() {
  const caso = new URLSearchParams(location.search).get('caso'),
    o = window.opener;
  let marcos = 0;
  try {
    for (let i = 0; o && i < o.frames.length; i++)
      try {
        if (o.frames[i].location.pathname === '/marco.html') {
          marcos++;
          o.frames[i].postMessage({ caso }, '*');
        }
      } catch {
        /* es de otra web */
      }
    if (o) o.postMessage({ caso }, '*');
  } catch (e) {
    di('   ventana: ' + e.message);
  }
  di(
    `   ventana «${caso}» en ${location.host}: ${o ? 'encuentra a la app' : 'no encuentra a la app'}, ${marcos} marcos · ` +
      `guardado aquí: ${guardado('marca')} · del marco: ${guardado('marco')} · galletas: ${document.cookie} · ` +
      `icono: ${navigator.standalone}`
  );
  document.cookie = 'recado=' + caso + '; max-age=900; path=/; samesite=strict';
  localStorage.setItem('recado', caso + ' ' + Date.now());
  new BroadcastChannel('recados').postMessage(caso);
  document.getElementById('otra').onclick = () =>
    di('   ventana: abre otra: ' + !!window.open('/ventana.html?caso=nieta-' + caso, 'nieta', 'width=500,height=600'));
  document.getElementById('cierra').onclick = () => window.close();
  // Como al entrar con Google: a otra web y de vuelta
  document.getElementById('ida').onclick = () => {
    const vuelta = location.href.replace('caso=', 'caso=vuelta-'),
      otra = location.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
    location.href = `http://${otra}:${location.port}/ida.html?a=${encodeURIComponent(vuelta)}`;
  };
  document.getElementById('vuelve').onclick = () =>
    (location.href = location.href.replace('127.0.0.1', 'localhost').replace(/ventana.*/, 'ventanas.html#' + caso));
}

/** El marco de la otra web, dentro de la app: lo que hace el de Firebase */
function marco() {
  oye('marco');
  localStorage.setItem('marco', 'la del marco');
}

const pagina = (titulo, cuerpo, codigo) =>
  '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
  '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Ventanas">' +
  `<title>${titulo}</title><style>button{display:block;margin:10px;padding:12px;font-size:18px}</style>${cuerpo}<script>${codigo}</script>`;

/** Deja las páginas en esa carpeta, que se sirve en ese puerto; lo que cuentan va al puerto de apuntar */
module.exports = function prepara(dist, puerto, apuntar) {
  const otraWeb = 'http://127.0.0.1:' + puerto,
    codigo = `(${comun})(${apuntar});`;
  fs.writeFileSync(
    path.join(dist, 'ventanas.html'),
    pagina(
      'Ventanas',
      '<button data-caso="enlace">Con un enlace</button><button data-caso="abrir">Con window.open</button>' +
        '<button data-caso="vacia">Primero la ventana</button><button data-caso="propia">De la propia web</button>' +
        `<button data-caso="misma">En la misma ventana</button><iframe src="${otraWeb}/marco.html" height="40"></iframe>`,
      codigo + `(${app})(${JSON.stringify(otraWeb)});`
    )
  );
  fs.writeFileSync(
    path.join(dist, 'ventana.html'),
    pagina(
      'Ventana',
      '<button id="otra">Otra ventana</button><button id="ida">Ir y volver</button><button id="cierra">Terminar</button>' +
        '<button id="vuelve">Volver a la app</button>',
      codigo + `(${ventana})();`
    )
  );
  fs.writeFileSync(path.join(dist, 'marco.html'), pagina('Marco', 'marco', codigo + `(${marco})();`));
  fs.writeFileSync(
    path.join(dist, 'ida.html'),
    pagina(
      'Otra web',
      'Otra web',
      "setTimeout(() => (location.href = new URLSearchParams(location.search).get('a')), 700)"
    )
  );
};
