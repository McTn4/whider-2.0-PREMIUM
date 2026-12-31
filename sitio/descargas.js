// @ts-check
/*
 * WHIDER · Enlaces de descarga (los usan la portada y las invitaciones)
 * Todas las direcciones están aquí. Apuntan a la última versión estable publicada en GitHub («Latest»:
 * releases/latest/download/…), así que no cambian con cada versión.
 * Cuando WHIDER esté en Google Play, pon su enlace en «play» y las dos páginas lo ofrecerán en lugar de
 * «Google Play · Próximamente».
 * Cada dispositivo descarga solo su versión: en un móvil o una tableta, las de ordenador no se descargan y se dice por qué.
 */
(function () {
  'use strict';
  var REL = 'https://github.com/McTn4/whider-2.0-PREMIUM/releases/latest/download/';

  var D = window.WhiderDescargas = {
    // La versión de verdad (la de las descargas) y el número que se enseña («WHIDER 1.0»); los pone tools/version.js
    version: '2.3.10',
    publico: '1.0',
    /** Ficha de Google Play (vacío mientras no esté publicada) */
    play: '',
    /** La app en el navegador */
    app: '/app',
    /** Instaladores para ordenador (los publica GitHub Actions en cada versión) */
    ordenador: {
      windows: { nombre: 'Windows', archivo: 'WHIDER-Setup.exe', url: REL + 'WHIDER-Setup.exe' },
      // Mac: el de Apple Silicon (M1 o posterior, casi todos desde 2020); el de Intel, en «otras»
      mac: { nombre: 'macOS', archivo: 'WHIDER-mac-arm64.dmg', url: REL + 'WHIDER-mac-arm64.dmg' },
      linux: { nombre: 'Linux', archivo: 'WHIDER-linux.AppImage', url: REL + 'WHIDER-linux.AppImage' }
    },
    /** Otras descargas para el mismo sistema */
    otras: {
      'mac-intel': { nombre: 'macOS', archivo: 'WHIDER-mac-x64.dmg', url: REL + 'WHIDER-mac-x64.dmg' },
      'linux-deb': { nombre: 'Linux', archivo: 'WHIDER-linux.deb', url: REL + 'WHIDER-linux.deb' }
    },
    /** Datos de la publicación (tamaño de cada instalador) */
    publicacion: 'https://api.github.com/repos/McTn4/whider-2.0-PREMIUM/releases/latest',

    /** El dispositivo de quien visita: windows, mac, linux, android, ios u otro */
    plataforma: function () {
      var ua = navigator.userAgent || '';
      var p = String((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');
      if (/Android/i.test(ua) || /Android/i.test(p)) return 'android';
      if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(p) && navigator.maxTouchPoints > 1)) return 'ios';
      // Android con «Sitio de ordenador» (en muchas tabletas ya viene puesto): dice que es Linux, pero es táctil y con ARM
      if (/^Linux (arm|aarch)/i.test(navigator.platform || '') && navigator.maxTouchPoints > 1) return 'android';
      if (/CrOS|Chrome OS/i.test(ua + ' ' + p)) return 'otro';
      if (/Win/i.test(p) || /Windows/i.test(ua)) return 'windows';
      if (/Mac/i.test(p) || /Mac OS X|Macintosh/i.test(ua)) return 'mac';
      if (/Linux|X11/i.test(p + ' ' + ua)) return 'linux';
      return 'otro';
    },
    esMovil: function (pl) { pl = pl || D.plataforma(); return pl === 'android' || pl === 'ios'; },

    /**
     * En un móvil, el enlace a una versión de ordenador no descarga nada: al pulsarlo se dice que no es compatible.
     * @param {HTMLElement} a el enlace
     * @param {string} so windows, mac, linux, mac-intel o linux-deb
     */
    soloOrdenador: function (a, so) {
      var abre = function (/** @type {Event} */ e) { e.preventDefault(); D.noCompatible(so); };
      a.removeAttribute('href');
      a.setAttribute('role', 'button');
      a.setAttribute('tabindex', '0');
      a.setAttribute('aria-haspopup', 'dialog');
      a.addEventListener('click', abre);
      a.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') abre(e); });
    },
    /** «No es compatible con tu dispositivo»: dónde funciona esa versión y cuál es la de este */
    noCompatible: function (so) {
      var en = /^en\b/i.test(document.documentElement.lang), ios = D.plataforma() === 'ios', nombre = (D.ordenador[so] || D.otras[so]).nombre;
      var pc = nombre === 'macOS' ? (en ? 'a Mac' : 'un Mac') : (en ? 'a computer with ' : 'un ordenador con ') + nombre;
      var T = en ? {
        titulo: 'Not compatible with your device',
        donde: 'WHIDER for ' + nombre + ' only works on ' + pc + '. To download it, open ' + location.host + ' on that computer.',
        este: ios ? 'On this device, open WHIDER in Safari and add it to your Home Screen.' : D.play ? 'For this device, download it from Google Play.'
          : 'For this device, it’s coming soon to Google Play. Meanwhile, you can use it in your browser.',
        abrir: D.play && !ios ? 'Go to Google Play' : 'Open WHIDER in the browser', cerrar: 'Close'
      } : {
        titulo: 'No es compatible con tu dispositivo',
        donde: 'WHIDER para ' + nombre + ' solo funciona en ' + pc + '. Para descargarla, abre ' + location.host + ' en ese ordenador.',
        este: ios ? 'En este dispositivo, abre WHIDER en Safari y añádela a la pantalla de inicio.' : D.play ? 'Para este dispositivo, descárgala en Google Play.'
          : 'Para este dispositivo llegará pronto a Google Play. Mientras tanto, puedes usarla en el navegador.',
        abrir: D.play && !ios ? 'Ir a Google Play' : 'Abrir WHIDER en el navegador', cerrar: 'Cerrar'
      };
      var d = /** @type {any} */ (document.querySelector('.no-pc'));
      if (!d) {
        d = document.createElement('dialog');
        if (!d.showModal) { window.alert(T.titulo + '\n\n' + T.donde + ' ' + T.este); return; } // navegadores de antes de 2022
        d.className = 'no-pc';
        d.setAttribute('aria-labelledby', 'no-pc-t');
        d.innerHTML = '<style>' +
          '.no-pc { width: min(400px, calc(100vw - 36px)); padding: 0; border: 0; border-radius: 20px; background: #1C1E22; color: #ECEDEF; font: inherit; box-shadow: 0 0 0 1px #2E3138 inset, 0 24px 60px rgba(0, 0, 0, .5); }' +
          '.no-pc::backdrop { background: rgba(0, 0, 0, .62); }' +
          '.no-pc div { padding: 24px 22px 22px; text-align: left; }' +
          '.no-pc h2 { margin: 0 0 10px; color: #ECEDEF; font-size: 21px; font-weight: 700; line-height: 1.25; letter-spacing: -.02em; }' +
          '.no-pc p { margin: 0 0 10px; color: #A9ADB4; font-size: 16px; line-height: 1.5; }' +
          '.no-pc a, .no-pc button { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 50px; margin: 10px 0 0; padding: 0 16px; border: 0; border-radius: 12px; font: inherit; font-size: 16px; font-weight: 600; text-decoration: none; cursor: pointer; }' +
          '.no-pc a { margin-top: 20px; background: #ECEDEF; color: #121316; } .no-pc button { background: rgba(255, 255, 255, .08); color: #ECEDEF; }' +
          '.no-pc a:focus-visible, .no-pc button:focus-visible { outline: 2px solid #FFF; outline-offset: 3px; }' +
          '</style><div><h2 id="no-pc-t"></h2><p></p><p></p><a></a><button type="button"></button></div>';
        d.querySelector('button').addEventListener('click', function () { d.close(); });
        // Tocar fuera también la cierra
        d.addEventListener('click', function (/** @type {Event} */ e) { if (e.target === d) d.close(); });
        document.body.appendChild(d);
      }
      var p = d.querySelectorAll('p'), a = d.querySelector('a');
      d.querySelector('h2').textContent = T.titulo;
      p[0].textContent = T.donde;
      p[1].textContent = T.este;
      a.textContent = T.abrir;
      a.href = D.play && !ios ? D.play : D.app;
      d.querySelector('button').textContent = T.cerrar;
      d.showModal();
    },

    /** Procesador del ordenador: 'arm', 'x86' o null si el navegador no lo dice (Safari y Firefox no lo dicen) */
    arquitectura: function () {
      var ua = /** @type {any} */ (navigator).userAgentData;
      if (!ua || !ua.getHighEntropyValues) return Promise.resolve(null);
      return ua.getHighEntropyValues(['architecture']).then(function (/** @type {any} */ v) {
        return v && (v.architecture === 'arm' || v.architecture === 'x86') ? v.architecture : null;
      }, function () { return null; });
    },

    /** Tamaño de cada instalador en MB, leído de GitHub. Si no responde, null (se muestra sin tamaño). */
    tamanos: function () {
      if (!window.fetch) return Promise.resolve(null);
      var ctl = window.AbortController ? new AbortController() : null;
      var t = setTimeout(function () { if (ctl) ctl.abort(); }, 4000);
      return fetch(D.publicacion, { signal: ctl ? ctl.signal : undefined, headers: { Accept: 'application/vnd.github+json' } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          clearTimeout(t);
          if (!j || !j.assets) return null;
          var m = {};
          j.assets.forEach(function (a) { if (a && a.name && a.size) m[a.name] = Math.max(1, Math.round(a.size / 1e6)) + ' MB'; });
          return m;
        })
        .catch(function () { clearTimeout(t); return null; });
    }
  };
})();
