// El aviso de una tarea en un Safari normal, sin WebDriver. Como una persona: se activan las notificaciones con el ratón, vence
// una tarea y se mira si el Mac lo enseña, arriba a la derecha o en su centro de notificaciones (el que abre el reloj). Para
// comparar, otro aviso sin nada de WHIDER: si tampoco se ve ese, es que ese Mac no los enseña.
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const { orden, sleep } = require('./_mac');

const PUERTO = 8654;
/** En la página: dice dónde está «Activar notificaciones» y qué avisos tiene Safari, y hace lo que se le contesta */
const PAGINA = `(function () {
  var W = window.Whider, n = {};
  var haz = {
    tarea: function () {
      var d = new Date(), hora = [d.getHours(), d.getMinutes()].map(function (x) { return String(x).padStart(2, '0'); }).join(':');
      W.State.addTask({ text: 'Sacar la basura', date: W.U.today(), time: hora, warn: true });
    },
    control: function () { new Notification('Control', { body: 'Esto es de control' }); }
  };
  function di() {
    var b = [].filter.call(document.querySelectorAll('#screen-home .cell'), function (c) {
      return /Activar notificaciones/.test(c.textContent) && c.getBoundingClientRect().height > 0;
    })[0];
    n.permiso = 'Notification' in window ? Notification.permission : 'no hay';
    n.foco = document.hasFocus();
    n.donde = null;
    if (b) {
      b.scrollIntoView({ block: 'center' });
      var r = b.getBoundingClientRect();
      n.donde = { x: screenX + (outerWidth - innerWidth) / 2 + r.x + r.width / 2, y: screenY + outerHeight - innerHeight + r.y + r.height / 2 };
    }
    navigator.serviceWorker.getRegistration()
      .then(function (g) { return g ? g.getNotifications() : []; })
      .then(function (l) { n.tiene = l.map(function (x) { return x.title + ': ' + x.body; }); })
      .then(function () { return fetch('http://localhost:${PUERTO}/', { method: 'POST', body: JSON.stringify(n) }); })
      .then(function (r) { return r.text(); })
      .then(function (que) { if (haz[que]) haz[que](); })
      .catch(function () {})
      .then(function () { setTimeout(di, 300); });
  }
  function empieza() {
    if (!(W.State && W.App && document.querySelector('#screen-home'))) return setTimeout(empieza, 200);
    if (!W.State.meta.onboarded) {
      W.State.setMeta('onboarded', true); // sin la presentación: se guarda y se vuelve a abrir
      return setTimeout(function () { location.reload(); }, 1500);
    }
    // Inicio ofrece activar las notificaciones cuando hay algo de lo que avisar
    W.State.addTask({ text: 'Regar las plantas', date: W.U.addDays(W.U.today(), 1), warn: true });
    di();
  }
  empieza();
})();`;

/**
 * @param {{ web: string, dist: string, ojos: any, foto: (que: string) => any }} o
 * @returns {Promise<{ permiso: string, safari?: string[], whider: string, control: string, seLee?: string }>}
 *   whider y control: dónde se ha visto cada aviso ('arriba', 'centro' o '')
 */
module.exports = async function aviso(o) {
  fs.writeFileSync(path.join(o.dist, 'aviso.js'), PAGINA);
  const app = fs.readFileSync(path.join(o.dist, 'app.html'), 'utf8');
  fs.writeFileSync(
    path.join(o.dist, 'aviso-whider.html'),
    app.replace('</body>', '<script src="aviso.js"></script>\n</body>')
  );
  let dice = null,
    haz = '';
  const oye = http.createServer((q, r) => {
    let t = '';
    q.on('data', (d) => (t += d));
    q.on('end', () => {
      if (t) dice = JSON.parse(t);
      r.writeHead(200, { 'access-control-allow-origin': '*' }).end(haz);
      haz = '';
    });
  });
  await new Promise((r) => oye.listen(PUERTO, () => r(0)));
  const hasta = async (f, segundos) => {
    for (let i = 0; i < segundos * 2 && !(dice && f(dice)); i++) await sleep(500);
    return !!dice && f(dice);
  };
  const lee = async (re, segundos) => o.ojos.texto(await o.ojos.espera(re, segundos));
  const res = { permiso: '', whider: '', control: '' };
  try {
    orden('open', ['-a', 'Safari', o.web + '/aviso-whider.html']);
    if (!(await hasta((d) => d.donde || d.permiso === 'granted', 60)))
      return { ...res, permiso: 'la página no contesta' };
    // El primer clic puede ser solo para la ventana, si estaba detrás
    for (let i = 0; i < 3 && dice.permiso === 'default'; i++) {
      if (dice.donde) o.ojos.pulsa(dice.donde);
      const l = await o.ojos.espera(/enviarte notificaciones|send you notifications/i, 10);
      const si = l.find((x) => /^(Permitir|Allow)$/.test(x.t.trim()));
      if (si) o.ojos.pulsa(si);
      await hasta((d) => d.permiso !== 'default', 10);
    }
    res.permiso = dice.permiso;
    if (res.permiso !== 'granted') return res;
    const vence = /hora l[ií]mite/i,
      control = /de control/i;
    haz = 'tarea';
    if (vence.test(await lee(vence, 30))) res.whider = 'arriba';
    haz = 'control';
    if (control.test(await lee(control, 12))) res.control = 'arriba';
    res.safari = dice.tiene;
    // Los que no se hayan visto pasar están donde los guarda el Mac: se abre con el reloj, arriba a la derecha
    const reloj = o.ojos
      .mira()
      .filter((x) => x.y < 40 && /\d[:.]\d\d/.test(x.t))
      .pop();
    if (reloj) o.ojos.pulsa(reloj);
    const c = await lee(vence, 10);
    if (!res.whider && vence.test(c)) res.whider = 'centro';
    if (!res.control && control.test(c)) res.control = 'centro';
    res.seLee = c.slice(0, 600);
    await o.foto('2-aviso');
    if (reloj) o.ojos.pulsa(reloj);
    return res;
  } finally {
    oye.close();
  }
};
