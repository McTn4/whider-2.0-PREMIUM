/**
 * Qué le llega a la página en cada toque del iPhone. Un toque tiene que ser un clic; si no lo es, aquí se ve por qué: el
 * dedo no se levanta, dura tanto que Safari lo toma por una pulsación larga (le pasa al simulador cuando el Mac va muy
 * cargado), la página está parada… Se añade a la web de la prueba y apunta en un archivo:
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
  const T = (window.__toques = { clics: 0, baja: 0, dura: null }),
    ahora = () => Math.round(performance.now());
  let lineas = [],
    espera = 0;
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
  di('--- ' + (navigator.standalone ? 'icono ' : 'Safari ') + location.pathname + location.search);
  const tipos =
    'touchstart touchend touchcancel pointerdown pointerup pointercancel mousedown click contextmenu popstate pagehide resize';
  for (const t of tipos.split(' '))
    addEventListener(
      t,
      (e) => {
        const n = e.target;
        if (t === 'pointerdown') Object.assign(T, { baja: performance.now(), dura: null });
        if (/^pointer(up|cancel)$/.test(t)) T.dura = Math.round(performance.now() - T.baja);
        if (t === 'click') T.clics++;
        di(
          t +
            (n && n.closest
              ? ' ' + ((n.closest('button, a, input') || n).textContent || n.className).trim().slice(0, 24)
              : '')
        );
      },
      { capture: true, passive: true }
    );
  document.addEventListener('visibilitychange', () => di('visible: ' + document.visibilityState));
  addEventListener('error', (e) => di('ERROR ' + e.message));
  // La página, parada: nada de lo que se toque llega hasta que sigue
  let antes = performance.now();
  setInterval(() => {
    const x = performance.now();
    if (x - antes > 600) di('parada ' + Math.round(x - antes) + ' ms');
    antes = x;
  }, 100);
}

module.exports = {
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
