// Medida, no prueba: qué pasa en Safari con un clic de WebDriver si el botón que ha encontrado se vuelve a dibujar justo antes de
// pulsarlo. Una página sin nada de WHIDER. PRUEBAS=clics node tests/mac/safari.js
'use strict';
const CONTROL =
  '<!doctype html><meta charset="utf-8"><title>Dos botones</title><style>body{margin:0;height:100vh}#arriba{position:fixed;' +
  'top:0;left:0;right:0;height:62px;display:flex;justify-content:flex-end;align-items:center;padding-right:140px}</style>' +
  '<div id="arriba"></div><script>function pinta(){document.getElementById("arriba").innerHTML=' +
  '"<button class=dos style=height:36px>Nueva tarea</button>"}pinta()</script>';
/** Cuánto después de encontrarlo se vuelve a dibujar (ms). -1: antes de pulsar, seguro */
const TRAS = [null, -1, 0, 3, 6, 9, 12, 15, 18, 22, 27, 35, 50, 80];

module.exports = async function clics(n, o) {
  const { visto, sleep, control } = o;
  const cuenta = {};
  await control(CONTROL);
  await n.js(() => {
    window.llegan = 0;
    window.addEventListener('mousedown', () => window.llegan++, true);
  });
  const fin = Date.now() + Number(process.env.CLICS_S || 300) * 1000;
  while (Date.now() < fin)
    for (const tras of TRAS) {
      const c = (cuenta[tras === null ? 'sin volver a dibujarlo' : tras + ' ms'] ||= {
        llega: 0,
        caducado: 0,
        perdido: 0
      });
      const e = await n.busca('.dos');
      await n.js((ms) => {
        window.llegan = 0;
        if (ms === -1) window.pinta();
        else if (ms !== null) setTimeout(window.pinta, ms);
      }, tras);
      const error = await n.pulsa(e).then(
        () => '',
        (x) => x.message.slice(0, 60)
      );
      await sleep(250);
      if (error) {
        c.caducado++;
        c.error = error;
      } else if (await n.js(() => window.llegan)) c.llega++;
      else c.perdido++;
    }
  visto(
    'El botón se vuelve a dibujar tras encontrarlo',
    Object.entries(cuenta)
      .map(([k, c]) => k + ': ' + JSON.stringify(c))
      .join('\n')
  );
};
