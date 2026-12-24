/**
 * Qué le llega a la página en el iPhone: los toques, las teclas que no son letras, las medidas de lo que se ve cuando sale o
 * se va el teclado, y los errores. Un toque tiene que ser un clic; si no lo es, aquí se ve por qué: el dedo no se levanta,
 * dura tanto que Safari lo toma por una pulsación larga (le pasa al simulador cuando el Mac va muy cargado), la página está
 * parada… Se añade a la web de la prueba y apunta en un archivo:
 *   node tests/mac/_toques.js <puerto> <archivo>
 */
'use strict';
const http = require('http');
const fs = require('fs');
const { spawn } = require('child_process');

const PUERTO = 8653;

/** Va dentro de la página. Con ?sin=sonido o ?sin=historial se le quita a la app lo que hace en el primer toque */
function apunta(puerto) {
  const sin = new URLSearchParams(location.search).get('sin');
  if (sin === 'sonido') window.AudioContext = window.webkitAudioContext = undefined;
  if (sin === 'historial') History.prototype.pushState = () => {};
  // La hora (minutos y segundos), que la prueba de Xcode pone también a sus toques
  const T = (window.__toques = { clics: 0, baja: 0, dura: null }),
    hora = (ms) => new Date(ms).toISOString().slice(14, 23),
    ahora = () => hora(Date.now());
  let lineas = [],
    espera = 0,
    cargando = true;
  const di = (x) => {
    lineas.push(ahora() + ' ' + x);
    if (espera) return;
    espera = setTimeout(() => {
      espera = 0;
      const body = lineas.join('\n') + '\n';
      lineas = [];
      fetch('http://localhost:' + puerto, { method: 'POST', mode: 'no-cors', body, keepalive: true }).catch(() => {});
    }, 200);
  };
  di(
    '--- ' +
      (navigator.standalone ? 'icono ' : 'Safari ') +
      location.pathname +
      location.search +
      ' · empieza a cargar a las ' +
      hora(performance.timeOrigin)
  );
  const cual = (n) => {
    const b = n && n.closest && (n.closest('button, a, input, textarea, [contenteditable]') || n);
    return b ? ' ' + (b.getAttribute('aria-label') || b.textContent || b.tagName).trim().slice(0, 24) : '';
  };
  const oye = (tipos, fn) => {
    for (const t of tipos.split(' ')) addEventListener(t, (e) => fn(e, t), { capture: true, passive: true });
  };
  oye('pointerdown pointerup pointercancel', (e, t) => {
    if (t === 'pointerdown') Object.assign(T, { baja: performance.now(), dura: null });
    else T.dura = Math.round(performance.now() - T.baja);
  });
  oye('touchstart touchend touchcancel click contextmenu popstate pagehide focusin', (e, t) => {
    if (t === 'click') T.clics++;
    di(t + cual(e.target));
  });
  oye('keydown keyup', (e, t) => {
    if (e.key.length > 1 && (t === 'keydown' || e.key === 'Shift'))
      di(
        (t === 'keyup' ? 'suelta ' : 'tecla ') +
          (e.shiftKey ? 'Mayús+' : '') +
          e.key +
          (e.code && e.code !== e.key ? ' de ' + e.code : '') +
          (e.isComposing ? ' (a medias)' : '')
      );
  });
  oye('beforeinput', (e) => {
    if (e.inputType !== 'insertText') di('pide ' + e.inputType);
  });
  document.addEventListener('visibilitychange', () => di('visible: ' + document.visibilityState));
  addEventListener('error', (e) =>
    di(
      'ERROR ' +
        e.message +
        ' ' +
        String((e.error && e.error.stack) || '')
          .replace(/\n/g, ' < ')
          .slice(0, 300)
    )
  );
  /**
   * Lo que se ve de la página: alto de la ventana y de la parte sin teclado, cuánto se ha desplazado, y dónde quedan la barra
   * del Cuaderno, su menú y la barra de abajo (desde lo primero que se ve). Con «sin avisar», lo que ha cambiado sin que Safari
   * lo cuente a la página
   */
  const v = window.visualViewport;
  let vista = '';
  const mide = (por) => {
    const donde = (css) => {
      const n = document.querySelector(css),
        r = n && n.getBoundingClientRect();
      return r && r.height ? Math.round(r.top) + '-' + Math.round(r.bottom) : 'no';
    };
    const alto = document.documentElement.clientHeight,
      x =
        (alto - v.height > 120 ? 'teclado sí' : 'teclado no') +
        ` · ventana ${innerHeight} (${alto}) · se ve ${Math.round(v.height)} desde ${Math.round(v.offsetTop)}` +
        ` · página ${Math.round(scrollY)} · barra ${donde('.kb-bar.show')} · menú ${donde('.bk-menu')}` +
        ` · abajo ${donde('.dock')}`;
    if (x !== vista) di('vista ' + por + ' · ' + (vista = x));
  };
  v.addEventListener('resize', () => mide('resize'));
  v.addEventListener('scroll', () => mide('scroll'));
  // La página, parada: nada de lo que se toque llega hasta que sigue (si no se ve, es normal)
  let antes = performance.now();
  setInterval(() => {
    const x = performance.now();
    if (x - antes > 600 && !document.hidden) di('parada ' + Math.round(x - antes) + ' ms');
    antes = x;
    // Hasta entonces la pantalla de carga tapa la app: una persona no ve qué tocar, pero Xcode sí
    const carga = document.getElementById('splash');
    if (cargando && document.readyState !== 'loading' && (!carga || carga.classList.contains('hide'))) {
      cargando = false;
      di('se va la pantalla de carga');
    }
    if (document.body) mide('sin avisar');
  }, 100);
}

module.exports = {
  puerto: PUERTO,
  codigo: '\n(' + apunta + ')(' + PUERTO + ');\n',
  /** Empieza a apuntar en ese archivo, en otro proceso (el de la prueba se queda esperando a Xcode) */
  escucha: (archivo) => spawn(process.execPath, [__filename, String(PUERTO), archivo], { stdio: 'ignore' }),
  lee: (archivo) => (fs.existsSync(archivo) ? fs.readFileSync(archivo, 'utf8') : '')
};

if (require.main === module)
  http
    .createServer((q, r) => {
      let t = '';
      q.on('data', (d) => (t += d));
      q.on('end', () => {
        if (t) fs.appendFileSync(process.argv[3], t);
        r.end();
      });
    })
    .listen(Number(process.argv[2]), 'localhost');
