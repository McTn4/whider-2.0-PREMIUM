// Medida, no prueba: cuántos clics de WebDriver no llegan a la página en Safari según la pausa que haya desde el anterior.
// Una página con dos botones, sin nada de WHIDER. PRUEBAS=clics node tests/mac/safari.js
'use strict';
const CONTROL =
  '<!doctype html><meta charset="utf-8"><title>Dos botones</title><style>body{margin:0;height:100vh}button{position:fixed}' +
  '.uno{left:44px;top:360px;width:24px;height:24px}.dos{right:140px;top:13px;height:36px}.tres{right:140px;top:300px;height:36px}' +
  '</style><button class="uno">1</button><button class="dos">Nueva tarea</button><button class="tres">Otro sitio</button>';
const PAUSAS = [0, 50, 100, 150, 200, 300, 450, 700];

module.exports = async function clics(n, o) {
  const { visto, sleep, control } = o;
  const cuenta = {};
  await control(CONTROL);
  await n.js(() => {
    window.llegan = [];
    window.addEventListener('click', (e) => window.llegan.push([e.target.className, performance.now()]), true);
  });
  const fin = Date.now() + Number(process.env.CLICS_S || 420) * 1000;
  for (let i = 0; Date.now() < fin; i++)
    for (const css of ['.dos', '.tres'])
      for (const pausa of PAUSAS) {
        await n.js(() => (window.llegan.length = 0));
        await n.clic('.uno');
        if (pausa) await sleep(pausa);
        await n.clic(css);
        await sleep(250);
        const l = await n.js(() => window.llegan);
        const c = (cuenta[css + ' ' + pausa] = cuenta[css + ' ' + pausa] || { veces: 0, perdidos: 0, entre: [] });
        c.veces++;
        if (l.length < 2) c.perdidos++;
        else c.entre.push(l[1][1] - l[0][1]);
        await sleep(350);
      }
  const texto = Object.entries(cuenta).map(([k, c]) => {
    const e = c.entre.sort((a, b) => a - b);
    return (
      k +
      ' ms: ' +
      c.perdidos +
      ' de ' +
      c.veces +
      ' (entre los dos, ' +
      Math.round(e[0]) +
      '–' +
      Math.round(e[e.length - 1]) +
      ' ms)'
    );
  });
  visto('Clics perdidos según la pausa', texto.join('\n'));
};
