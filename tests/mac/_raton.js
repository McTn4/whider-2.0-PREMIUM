// Safari con el ratón de verdad, sin WebDriver: los clics los pone el sistema en un punto de la pantalla, como los de una
// persona. Mientras tanto la barra de arriba se vuelve a dibujar sin parar, como si llegaran cambios de otro dispositivo:
// ningún clic en «Nueva tarea» se puede perder. Para comparar, lo mismo en una página sin WHIDER.
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const { orden, sleep } = require('./_mac');

const PUERTO = 8653;
/** En la página: cuenta lo que llega al botón, lo vuelve a dibujar a cada momento y dice en qué punto de la pantalla está */
const CUENTA = `(function () {
  var W = window.Whider, n = { abajo: 0, arriba: 0, clics: 0, nueva: 0, pinta: 0 }, css = W ? '#topbar .tb-new' : '.dos';
  function pinta() {
    if (W) W.Topbar.refresh();
    else document.getElementById('arriba').innerHTML = '<button class="dos" style="height:36px;width:130px">Nueva tarea</button>';
    n.pinta++;
    setTimeout(pinta, 5 + Math.random() * 90);
  }
  function di() {
    var b = document.querySelector(css), r = b && b.getBoundingClientRect();
    if (r && r.width) n.donde = { x: screenX + (outerWidth - innerWidth) / 2 + r.x + r.width / 2, y: screenY + outerHeight - innerHeight + r.y + r.height / 2 };
    n.foco = document.hasFocus();
    n.tam = innerWidth + 'x' + innerHeight;
    fetch('http://localhost:${PUERTO}/' + (W ? 'whider' : 'dos'), { method: 'POST', mode: 'no-cors', body: JSON.stringify(n) }).catch(function () {});
    setTimeout(di, 300);
  }
  function empieza() {
    if (W && !(W.State && W.App && document.querySelector(css))) return setTimeout(empieza, 200);
    if (W && !W.State.meta.onboarded) {
      W.State.setMeta('onboarded', true); // sin la presentación: se guarda y se vuelve a abrir
      return setTimeout(function () { location.reload(); }, 1500);
    }
    if (W) W.App.newTask = function () { n.nueva++; };
    [['mousedown', 'abajo'], ['mouseup', 'arriba'], ['click', 'clics']].forEach(function (t) {
      window.addEventListener(t[0], function () { n[t[1]]++; }, true);
    });
    pinta();
    di();
  }
  empieza();
})();`;
const DOS =
  '<!doctype html><meta charset="utf-8"><title>Dos botones</title><style>body{margin:0;height:100vh}#arriba{position:fixed;top:0;left:0;' +
  'right:0;height:62px;display:flex;justify-content:flex-end;align-items:center;padding-right:140px}</style><div id="arriba"></div>' +
  '<script src="raton.js"></script>';

/**
 * @param {{ web: string, dist: string, ojos: any, veces: number, foto: (que: string) => any }} o
 * @returns {Promise<Record<string, any>>} por página, los clics dados y lo que le ha llegado
 */
module.exports = async function raton(o) {
  fs.writeFileSync(path.join(o.dist, 'raton.js'), CUENTA);
  fs.writeFileSync(path.join(o.dist, 'raton-dos.html'), DOS);
  const app = fs.readFileSync(path.join(o.dist, 'app.html'), 'utf8');
  fs.writeFileSync(
    path.join(o.dist, 'raton-whider.html'),
    app.replace('</body>', '<script src="raton.js"></script>\n</body>')
  );
  /** @type {Record<string, any>} */
  const dice = {};
  const oye = http.createServer((q, r) => {
    let t = '';
    q.on('data', (d) => (t += d));
    q.on('end', () => {
      if (q.method === 'POST') dice[(q.url || '').slice(1)] = JSON.parse(t);
      r.writeHead(204).end();
    });
  });
  await new Promise((r) => oye.listen(PUERTO, () => r(0)));
  const res = {};
  for (const que of ['dos', 'whider']) {
    delete dice[que];
    orden('open', ['-a', 'Safari', o.web + '/raton-' + que + '.html']);
    for (let i = 0; i < 120 && !(dice[que] && dice[que].donde && dice[que].pinta > 20); i++) await sleep(500);
    if (!dice[que]) {
      await o.foto('raton-' + que);
      res[que] = { error: 'la página no contesta' };
      continue;
    }
    // El primero, aparte: es el que hace caso a la ventana si estaba detrás
    o.ojos.pulsa(dice[que].donde);
    await sleep(1200);
    const antes = { ...dice[que] };
    await o.ojos.seguidos(antes.donde, o.veces);
    await sleep(1500);
    const d = dice[que];
    res[que] = { dados: o.veces, tam: d.tam, foco: d.foco, donde: d.donde };
    for (const k of ['abajo', 'arriba', 'clics', 'nueva', 'pinta']) res[que][k] = d[k] - antes[k];
    await o.foto('raton-' + que);
  }
  oye.close();
  return res;
};
