// Medida, no prueba: cuántos clics de WebDriver no llegan a la página en Safari, y cuándo. PRUEBAS=clics node tests/mac/safari.js
'use strict';
const INTRO = '\uE007';

/** Un botón arriba a la derecha y otro a la izquierda, como «Nueva tarea» y el círculo de una tarea, sin nada de WHIDER */
const CONTROL =
  '<!doctype html><meta charset="utf-8"><title>Dos botones</title><style>body{margin:0;height:100vh}#arriba{position:fixed;' +
  'top:0;left:0;right:0;height:62px;display:flex;justify-content:flex-end;align-items:center;padding-right:140px}' +
  '#uno{position:absolute;left:44px;top:360px;width:24px;height:24px}</style><div id="arriba"></div><button id="uno">1</button>' +
  '<script>function pinta(){document.getElementById("arriba").innerHTML="<button class=dos style=height:36px>Nueva tarea</button>"}' +
  'pinta();document.getElementById("uno").onclick=function(){requestAnimationFrame(pinta)}</script>';

module.exports = async function clics(n, o) {
  const { visto, orden, sleep, foto, control } = o;
  const cuenta = {},
    perdidos = [];
  const espera = async (f, arg, ms) => {
    for (const hasta = Date.now() + (ms || 5000); Date.now() < hasta; await sleep(40))
      if (await n.js(f, arg)) return true;
    return false;
  };
  const oye = () =>
    n.js(() => {
      if (window.llegan) return;
      window.llegan = [];
      ['pointerdown', 'click'].forEach((t) =>
        window.addEventListener(
          t,
          (e) => window.llegan.push([t, Math.round(performance.now()), e.clientX, e.clientY]),
          true
        )
      );
      ['blur', 'focus'].forEach((t) =>
        window.addEventListener(t, () => window.llegan.push([t, Math.round(performance.now())]))
      );
    });
  /** Pulsa y dice si a la página le ha llegado algo */
  const pulsa = async (variante, css) => {
    const antes = await n.js(() => window.llegan.length);
    const t0 = Date.now();
    await n.clic(css);
    const llega = await espera((a) => window.llegan.slice(a).some((x) => x[0] === 'click'), antes, 1500);
    const c = (cuenta[variante] = cuenta[variante] || { veces: 0, perdidos: 0 });
    c.veces++;
    if (llega) return true;
    c.perdidos++;
    const delante = orden('bash', ['-c', 'lsappinfo info -only name "$(lsappinfo front)"'], 5).texto;
    if (perdidos.length < 3) await foto(perdidos.length ? 'perdido-' + perdidos.length : '9-perdido');
    const donde = await n.js((x) => {
      const r = document.querySelector(x).getBoundingClientRect();
      return {
        x: Math.round(r.x + r.width / 2),
        y: Math.round(r.y + r.height / 2),
        foco: document.hasFocus(),
        ultimos: window.llegan.slice(-4)
      };
    }, css);
    // ¿Y si se vuelve a pulsar, sin tocar nada más?
    const otra = await n.js(() => window.llegan.length);
    await n.clic(css);
    donde.alSegundo = await espera((a) => window.llegan.slice(a).some((x) => x[0] === 'click'), otra, 1500);
    perdidos.push({ variante, vez: c.veces, tardo: Date.now() - t0, delante, ...donde });
    return false;
  };
  const cierra = async () => {
    await n.js(() => {
      const W = window.Whider;
      for (let i = 0; i < 4 && W.Sheet.closeTop(); i++);
      W.State.tasks.slice().forEach((t) => W.State.removeTask(t.id));
    });
    await sleep(450);
  };
  const abre = async () => {
    await n.abre('/app');
    await espera(
      () =>
        !!(window.Whider && window.Whider.State && window.Whider.QuickAdd && document.querySelector('#topbar .tb-new')),
      0,
      20000
    );
    await n.js(() => {
      window.Whider.State.setMeta('onboarded', true);
      document.querySelector('#onboardingRoot').innerHTML = '';
    });
    await n.recarga();
    await espera(
      () => !!(window.Whider && window.Whider.QuickAdd && document.querySelector('#topbar .tb-new')),
      0,
      20000
    );
    await oye();
  };
  const campo = '#screen-home .composer input';
  /** Lo mismo que hace el recorrido antes de «Nueva tarea» */
  const desmarca = async () => {
    await n.escribe(campo, 'Comprar pan' + INTRO);
    await espera(() => window.Whider.State.tasks.length === 1);
    await n.clic('#screen-home .todo-sec .task .check');
    await espera(() => window.Whider.State.tasks.some((t) => t.done));
    await espera(() => !!document.querySelector('#screen-home .done-toggle'));
    if (!(await n.js(() => !!document.querySelector('#screen-home .done-sec .task .check'))))
      await n.clic('#screen-home .done-toggle');
    await sleep(400);
    await n.clic('#screen-home .done-sec .task .check');
    await espera(() => window.Whider.State.tasks.some((t) => !t.done));
  };
  const permiso = () => n.js(() => void navigator.permissions.query({ name: 'notifications' }));

  const fin = Date.now() + Number(process.env.CLICS_S || 540) * 1000;
  await abre();
  for (let i = 0; Date.now() < fin; i++) {
    if (i % 6 === 5) await abre();
    await desmarca();
    await permiso();
    await pulsa('como el recorrido', '#topbar .tb-new');
    await cierra();

    await desmarca();
    await sleep(1500);
    await pulsa('tras esperar 1,5 s', '#topbar .tb-new');
    await cierra();

    await desmarca();
    await pulsa('en el campo de añadir', campo);
    await cierra();

    await pulsa('sin nada antes', '#topbar .tb-new');
    await cierra();

    if (i % 3) continue;
    await control(CONTROL);
    await oye();
    for (let k = 0; k < 6; k++) {
      await n.clic('#uno');
      await pulsa('sin WHIDER', '.dos');
      await sleep(300);
    }
    await abre();
  }
  visto('Clics perdidos', JSON.stringify({ cuenta, perdidos: perdidos.slice(0, 12) }));
};
