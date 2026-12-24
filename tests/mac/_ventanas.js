/**
 * Una página de control para el iPhone: abierta desde su icono, qué ventanas encuentran a la app que las ha abierto y qué
 * comparten con ella. De eso depende que se vuelva a WHIDER después de entrar con Google (js/core/auth.js): la página de
 * Firebase busca a la app (window.opener) y, en ella, su marco. Las dos páginas son la misma dirección con dos nombres
 * (localhost y 127.0.0.1): para el navegador son dos webs distintas, como WHIDER y Firebase. También cuenta qué se lleva el
 * icono de lo que Safari tenía guardado al instalarla, y si una página aparte de la propia web puede entrar ella con Google
 * y pasarle la sesión a la app.
 * Lo medido en iOS 26.5 y 18.6: la ventana de otra web encuentra a la app y, un segundo después de cargarse, ve su marco (en
 * iOS 26.5, nada más cargarse, no lo vio). Una página de la propia web encuentra a la app y comparte lo guardado con ella, y
 * la ventana que abre esa página ve el marco de la página.
 */
/* global di, oye, guardado, marcos */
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
  /** Cuántos marcos ve en esa ventana, y si le deja mirar dentro */
  window.marcos = (o) => {
    try {
      const n = o.frames.length;
      let que = '';
      for (let i = 0; i < n; i++)
        try {
          que += ' ' + o.frames[i].location.pathname;
        } catch (e) {
          que += ' ' + e.name;
        }
      return n + ' marcos' + que;
    } catch (e) {
      return 'sus marcos no: ' + e.name;
    }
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
    // Una página de la propia web, que entra ella con Google
    aparte: () => window.open('/aparte.html', 'ventana1', medidas),
    // Como la abre Firebase en un navegador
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
  for (const b of document.querySelectorAll('button[data-caso]'))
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
function ventana(otraWeb) {
  const caso = new URLSearchParams(location.search).get('caso'),
    o = window.opener;
  if (o) o.postMessage({ caso }, '*');
  // Un momento después, por si quien la ha abierto acaba de cargarse
  setTimeout(
    () =>
      di(
        `   «${caso}» en ${location.hostname}: ${o ? 'encuentra a quien la abre, ' + marcos(o) : 'no encuentra a quien la abre'}` +
          ` · guardado: ${guardado('marca')} · marco: ${guardado('marco')} · galletas: ${document.cookie}`
      ),
    1000
  );
  document.cookie = 'recado=' + caso + '; max-age=900; path=/; samesite=strict';
  localStorage.setItem('recado', caso + ' ' + Date.now());
  new BroadcastChannel('recados').postMessage(caso);
  // Desde una página de la propia web, otra ventana con la otra web: ¿ve el marco de esta?
  document.getElementById('otra').onclick = () =>
    di('   abre otra: ' + !!window.open(otraWeb + '/ventana.html?caso=nieta-' + caso, 'nieta', 'width=500,height=600'));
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

/** La página aparte: entra ella, con los emuladores de Firebase, y le da la sesión a la app */
function aparte() {
  const F = /** @type {any} */ (window).WFB,
    cfg = /** @type {any} */ (window).WHIDER_CONFIG,
    R = F.browserPopupRedirectResolver,
    abre = R.prototype._openPopup,
    auth = F.initializeAuth(F.initializeApp(cfg.firebase, 'aparte'), {
      persistence: F.browserLocalPersistence,
      popupRedirectResolver: R
    });
  F.connectAuthEmulator(auth, cfg.emulator.auth, { disableWarnings: true });
  // Desde un icono, Firebase abre su ventana con un enlace que no sabe volver: aquí, como en un navegador
  R.prototype._openPopup = function () {
    Object.defineProperty(navigator, 'standalone', { value: false, configurable: true });
    return abre.apply(this, arguments).finally(() => delete (/** @type {any} */ (navigator).standalone));
  };
  di(`   aparte: ${window.opener ? 'encuentra a la app' : 'no encuentra a la app'} · guardado: ${guardado('marca')}`);
  document.getElementById('entra').onclick = () =>
    F.signInWithPopup(auth, new F.GoogleAuthProvider()).then(
      (r) => {
        di('   aparte: DENTRO con ' + r.user.email);
        window.opener.postMessage({ caso: 'sesión de ' + r.user.email }, location.origin);
        setTimeout(() => window.close(), 1500);
      },
      (e) => di('   aparte: ' + e.code)
    );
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
      '<button data-caso="aparte">En una página aparte</button><button data-caso="abrir">Con window.open</button>' +
        '<button data-caso="vacia">Primero la ventana</button><button data-caso="propia">De la propia web</button>' +
        '<button data-caso="misma">En la misma ventana</button>' +
        `<a href="x-safari-https://whider-red.vercel.app/app">Abrir en Safari</a><p><iframe src="${otraWeb}/marco.html" height="40"></iframe>`,
      codigo + `(${app})(${JSON.stringify(otraWeb)});`
    )
  );
  fs.writeFileSync(
    path.join(dist, 'aparte.html'),
    pagina('Aparte', '<button id="entra">Entrar aquí</button>', codigo + `(${aparte})();`).replace(
      '<script>',
      '<script src="/js/config.js"></script><script src="/js/vendor/firebase-auth.js"></script><script>'
    )
  );
  fs.writeFileSync(
    path.join(dist, 'ventana.html'),
    pagina(
      'Ventana',
      '<button id="otra">Otra ventana</button><button id="ida">Ir y volver</button><button id="cierra">Terminar</button>' +
        `<button id="vuelve">Volver a la app</button><iframe src="${otraWeb}/marco.html" height="40"></iframe>`,
      codigo + `(${ventana})(${JSON.stringify(otraWeb)});`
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
