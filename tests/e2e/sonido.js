// El sonido se prepara detrás del primer clic, nunca con el dedo puesto: al hacerlo la página se para un momento (en un iPhone lento,
// más de un segundo), y Safari, que la espera, entrega el toque tarde o lo pierde. Casi todo se prueba con un sonido de mentira que
// para la página a propósito y apunta cuándo se crea y qué suena; al final, con el del navegador.
const { pruebas, abrir, sleep } = require('./_nuevo');
const { ok, pasa } = pruebas('SONIDO');

/** Lo que tarda en prepararse el de mentira */
const LENTO = 150;
/** Las notas de cada sonido */
const BOTON = 1180,
  AVISO = [880, 1319],
  HECHA = [1047, 1568];

/** Va en la página antes que la app */
function deMentira(lento) {
  const S = (window.__sonido = { creado: [], suena: [], dedo: false, clic: 0 });
  for (const t of ['pointerdown', 'touchstart', 'mousedown']) addEventListener(t, () => (S.dedo = true), { capture: true, passive: true });
  for (const t of ['touchend', 'mouseup']) addEventListener(t, () => (S.dedo = false), { capture: true, passive: true });
  addEventListener('click', () => (S.clic = performance.now()), true);
  const valor = () => ({
    value: 0,
    setValueAtTime(v) {
      this.value = v;
    },
    exponentialRampToValueAtTime() {}
  });
  class Nodo {
    constructor(de) {
      this.de = de;
      this.gain = valor();
      this.frequency = valor();
    }
    connect() {}
    stop() {}
    start() {
      S.suena.push(this.de.state === 'running' ? Math.round(this.frequency.value) : 'callado');
    }
  }
  window.AudioContext = class {
    constructor() {
      const x = performance.now(),
        pantalla = document.querySelector('.screen.active');
      while (performance.now() - x < lento);
      S.creado.push({ dedo: S.dedo, pantalla: pantalla && pantalla.id, trasElClic: performance.now() - S.clic });
      this.state = 'suspended';
      this.currentTime = 0;
      this.destination = new Nodo(this);
    }
    createGain() {
      return new Nodo(this);
    }
    createOscillator() {
      return new Nodo(this);
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
  };
}
const mira = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__sonido)));
/** Lo mismo, cuando ya se ha preparado (o si en cinco segundos no lo ha hecho) */
const listo = async (p) => {
  await p.waitForFunction(() => window.__sonido.creado.length, null, { timeout: 5000 }).catch(() => {});
  await sleep(100);
  return mira(p);
};

/** Abre la app con un dedo: p.toca(selector, cuánto) lo pone en el centro, lo mantiene y lo levanta; p.pon y p.quita, por separado */
async function conDedo(b, mas) {
  const p = await abrir(b, { movil: true, next: false, antes: deMentira, dato: LENTO, ...mas });
  const cdp = await p.context().newCDPSession(p);
  p.pon = async (s) => {
    const c = await p.locator(s).first().boundingBox();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x + c.width / 2, y: c.y + c.height / 2 }] });
  };
  p.quita = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  p.toca = async (s, ms = 60) => {
    await p.pon(s);
    await sleep(ms);
    await p.quita();
  };
  return p;
}
const TAREAS = '.tab[data-go="tasks"]',
  INICIO = '.tab[data-go="home"]';

/* 1. Móvil · el primer toque: con el dedo puesto no se prepara nada, y después sí, una sola vez */
async function primero(b) {
  const p = await conDedo(b);
  await p.pon(TAREAS);
  await sleep(250);
  let s = await mira(p);
  ok(s.creado.length === 0, 'con el dedo puesto, el sonido no se prepara', s);
  await p.quita();
  s = await listo(p);
  ok(s.creado.length === 1 && !s.creado[0].dedo, 'al levantarlo, sí', s);
  ok(s.creado[0].pantalla === 'screen-tasks', 'cuando el botón ya ha respondido', s);
  // (con el equipo muy ocupado puede estar listo demasiado tarde: entonces calla)
  const suena = s.creado[0].trasElClic < 390;
  ok(suena || s.creado[0].trasElClic < 410 || !s.suena.length, 'el de ese primer botón no suena si ya es tarde', s);
  if (suena) ok(s.suena.join() === String(BOTON), 'ese primer botón suena', s);
  const antes = s.suena.length;
  await p.toca(INICIO);
  await sleep(300);
  s = await mira(p);
  ok(s.creado.length === 1 && s.suena.length === antes + 1, 'los siguientes suenan sin prepararlo otra vez', s);
  ok(!p.errs.length, 'sin errores', p.errs);
}

/* 2. Móvil · si se vuelve a tocar enseguida, espera también a que se levante esa vez */
async function seguidos(b) {
  const p = await conDedo(b);
  await p.toca(TAREAS, 30);
  await p.pon(INICIO);
  await sleep(300);
  let s = await mira(p);
  ok(s.creado.every((x) => !x.dedo), 'con dos toques muy seguidos, nunca con el dedo puesto', s);
  await p.quita();
  s = await listo(p);
  ok(s.creado.length === 1 && !s.creado[0].dedo, 'y al acabar queda preparado', s);
  ok(!p.errs.length, 'sin errores', p.errs);
}

/* 3. Móvil · si va tan apurado que el clic tarda en llegar después de levantar el dedo, se le espera */
async function clicTarde(b) {
  const p = await conDedo(b);
  await p.evaluate((s) => {
    const n = document.querySelector(s),
      r = n.getBoundingClientRect(),
      t = new Touch({ identifier: 1, target: n, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 });
    n.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t], changedTouches: [t] }));
    n.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t] }));
  }, TAREAS);
  await sleep(700);
  let s = await mira(p);
  ok(!s.creado.length, 'con el dedo levantado y el clic en camino, no se prepara', s);
  await p.evaluate((x) => document.querySelector(x).click(), TAREAS);
  s = await listo(p);
  ok(s.creado.length === 1 && s.creado[0].pantalla === 'screen-tasks', 'cuando llega, sí, y el botón ya ha respondido', s);
  ok(!p.errs.length, 'sin errores', p.errs);
}

/* 4. Móvil · un aviso que llega antes de tocar nada suena con el primer toque, aunque no sea en un botón */
async function antesDeTocar(b) {
  const p = await conDedo(b);
  await p.evaluate(() => Whider.Audio.chime());
  await sleep(300);
  let s = await mira(p);
  ok(!s.creado.length && !s.suena.length, 'sin haber tocado nada, no suena (el navegador no lo deja)', s);
  await p.toca('.screen.active .inner');
  s = await listo(p);
  ok(s.creado.length === 1 && AVISO.every((n) => s.suena.includes(n)), 'suena con el primer toque', s);
  ok(!p.errs.length, 'sin errores', p.errs);
}

/* 5. Móvil · con los sonidos apagados no se prepara nada; con los de los botones apagados sí, que un aviso puede llegar luego solo */
async function apagados(b) {
  const p = await conDedo(b, { ajustes: { sound: false } });
  await p.toca(TAREAS);
  await sleep(400);
  let s = await mira(p);
  ok(!s.creado.length, 'con los sonidos apagados no se prepara', s);
  await p.evaluate(() => {
    Whider.State.setSetting('sound', true);
    Whider.State.setSetting('sounds', Object.assign({}, Whider.State.settings.sounds, { buttons: false }));
  });
  await p.toca(INICIO);
  s = await listo(p);
  ok(s.creado.length === 1 && !s.suena.length, 'al encenderlos, con el toque siguiente (y el botón, apagado, calla)', s);
  await p.evaluate(() => Whider.Audio.chime());
  s = await mira(p);
  ok(s.suena.join() === AVISO.join(), 'un aviso que llega solo suena en el acto', s);
  ok(!p.errs.length, 'sin errores', p.errs);
}

/* 6. Ordenador · con el ratón y con el teclado */
async function ordenador(b) {
  const p = await abrir(b, { next: false, antes: deMentira, dato: LENTO, tareas: { a: { text: 'Informe', date: '2027-01-15' } } });
  const c = await p.locator('.screen.active .task-row .check, .screen.active .check').first().boundingBox();
  await p.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await p.mouse.down();
  await sleep(250);
  let s = await mira(p);
  ok(!s.creado.length, 'con el botón del ratón pulsado no se prepara', s);
  await p.mouse.up();
  s = await listo(p);
  ok(s.creado.length === 1 && !s.creado[0].dedo, 'al soltarlo, sí', s);
  await p.waitForFunction((id) => Whider.State.find(id).done, p.ids.a, { timeout: 5000 }).catch(() => {});
  s = await mira(p);
  ok((await p.tarea('a')).done && HECHA.every((n) => s.suena.includes(n)), 'y suena que la tarea está hecha', s.suena);
  ok(!p.errs.length, 'sin errores', p.errs);

  const q = await abrir(b, { next: false, antes: deMentira, dato: LENTO });
  await q.keyboard.press('Tab');
  s = await listo(q);
  ok(s.creado.length === 1, 'con el teclado también queda preparado', s);
  ok(!q.errs.length, 'sin errores', q.errs);
}

/* 7. Con el sonido del navegador: tras el primer toque queda en marcha, y un aviso que llega solo puede sonar */
async function deVerdad(b) {
  const p = await conDedo(b, {
    antes: () => {
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor() {
          super();
          window.__real = (window.__real || []).concat(this);
        }
      };
    }
  });
  await p.toca(TAREAS);
  await p.waitForFunction(() => window.__real && window.__real[0].state === 'running', null, { timeout: 5000 }).catch(() => {});
  const e = await p.evaluate(() => (window.__real || []).map((x) => x.state));
  ok(e.join() === 'running', 'el del navegador queda en marcha con el primer toque', e);
  await p.evaluate(() => Whider.Audio.chime());
  await p.toca(INICIO);
  await sleep(200);
  ok((await p.evaluate(() => window.__real.length)) === 1, 'y no se crea otro');
  ok(!p.errs.length, 'sin errores', p.errs);
}

pasa([primero, seguidos, clicTarde, antesDeTocar, apagados, ordenador, deVerdad]);
