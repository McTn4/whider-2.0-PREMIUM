// WHIDER en el Safari de verdad: el del Mac y el del iPhone (el simulador de Apple). Lo maneja con WebDriver, que es como
// Safari se deja probar: pulsa y escribe como una persona. La web es la compilada (dist/), sin cuentas.
//   node tests/mac/safari.js mac
//   node tests/mac/safari.js iphone <UDID del simulador>
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { preparar, orden, pantalla, sleep, TMP } = require('./_mac');
const recorrido = require('./_recorrido');
const toques = require('./_toques');

const MOVIL = process.argv[2] === 'iphone',
  UDID = process.argv[3];
const RAIZ = path.join(__dirname, '../..'),
  WEB = 'http://localhost:8650',
  DRIVER = 'http://127.0.0.1:4455';
const { ok, visto, fin, roto } = preparar(MOVIL ? 'WHIDER en el iPhone (Safari)' : 'WHIDER en Safari (Mac)');
const EL = 'element-6066-11e4-a52e-4f735466cecf';

/* ---------- La web compilada, que se puede apagar ---------- */
let web = null;
async function red(hay) {
  if (hay) {
    web = spawn('python3', ['-I', 'tools/servir-web.py', '.', '8650'], { cwd: RAIZ, stdio: 'ignore' });
    for (let i = 0; i < 60; i++) {
      if (
        await fetch(WEB + '/app').then(
          (r) => r.ok,
          () => false
        )
      )
        return;
      await sleep(250);
    }
    throw new Error('la web no responde');
  }
  web.kill();
  for (
    let i = 0;
    i < 40 &&
    (await fetch(WEB + '/app').then(
      () => true,
      () => false
    ));
    i++
  )
    await sleep(250);
}

/* ---------- WebDriver ---------- */
let sesion = '';
async function pide(metodo, ruta, cuerpo) {
  const r = await fetch(DRIVER + ruta, {
    method: metodo,
    // Una conexión por petición: mientras se mira la pantalla no se atiende nada más, y la que esté abierta se corta
    headers: { 'content-type': 'application/json', connection: 'close' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
  });
  const j = await r.json();
  if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message);
  return j.value;
}
const s = (metodo, ruta, cuerpo) => pide(metodo, '/session/' + sesion + ruta, cuerpo);
async function js(f, ...args) {
  const r = await s('POST', '/execute/async', {
    script:
      'var a = [].slice.call(arguments), fin = a.pop(); Promise.resolve().then(function () { return (' +
      f +
      ').apply(null, a); }).then(function (v) { fin({ v: v === undefined ? null : v }); }, function (e) { fin({ e: String(e && e.message || e) }); });',
    args: args
  });
  if (r && r.e) throw new Error(r.e);
  return r ? r.v : null;
}
/** El primer elemento que se ve con ese selector (y ese texto). Espera hasta 10 segundos */
async function busca(css, t) {
  for (let i = 0; i < 40; i++) {
    const e = await js(
      (c, x) =>
        [...document.querySelectorAll(c)].find((n) => {
          const r = n.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            getComputedStyle(n).visibility !== 'hidden' &&
            (!x || n.innerText.includes(x))
          );
        }) || null,
      css,
      t || ''
    ).catch(() => null);
    if (e && e[EL]) return e[EL];
    await sleep(250);
  }
  throw new Error('no se ve ' + css + (t ? ' «' + t + '»' : ''));
}
/* En el iPhone, ¿el toque ha sido un clic? Si el simulador lo ha hecho durar tanto que Safari lo toma por una pulsación
   larga, no es cosa de WHIDER: se apunta y se pulsa de otra forma. Si ha sido un toque corto, sí: un clic perdido */
const largos = [];
const clics = () => js(() => (window.__toques ? window.__toques.clics : -1));
async function llega(e, antes) {
  if (antes < 0) return;
  let t = null;
  for (let i = 0; i < 16; i++) {
    t = await js(() => window.__toques);
    if (!t || t.clics !== antes) return;
    await sleep(250);
  }
  if (t.dura !== null && t.dura < 400) return ok(false, 'cada toque es un clic', t);
  largos.push(t.dura === null ? 'sin levantar' : t.dura + ' ms');
  await js((x) => x.click(), { [EL]: e });
}
const n = {
  js,
  abre: (r) => s('POST', '/url', { url: WEB + r }),
  recarga: () => s('POST', '/refresh', {}),
  async clic(css, t) {
    for (let i = 0; ; i++) {
      try {
        const e = await busca(css, t);
        // En un iPhone simulado el toque puede durar tanto que un enlace enseña su previsualización en vez de abrirse
        if (MOVIL && (await js((x) => (x.matches('a[href]') ? (x.click(), true) : false), { [EL]: e }))) return;
        const antes = MOVIL ? await clics() : 0;
        await s('POST', '/element/' + e + '/click', {});
        if (MOVIL) await llega(e, antes);
        return;
      } catch (e) {
        // Se ha vuelto a dibujar o aún se está moviendo: como una persona, lo intenta otra vez
        if (i > 5 || !/stale|intercepted|not interactable|no such element/.test(e.message))
          throw new Error(css + (t ? ' «' + t + '»' : '') + ': ' + e.message, { cause: e });
        await sleep(500);
      }
    }
  },
  async escribe(css, t) {
    await s('POST', '/element/' + (await busca(css)) + '/value', { text: t });
  },
  async tecla(t) {
    const a = await s('GET', '/element/active');
    await s('POST', '/element/' + a[EL] + '/value', { text: t });
  }
};
/**
 * La pantalla de verdad, para mirarla después: $RUNNER_TEMP/fotos/<que>.png. Además se lee: que la página tenga un
 * texto no quiere decir que se vea. Hay Mac de GitHub que no enseñan lo que pinta Safari, ni siquiera una
 * página con un título y nada más (seVe): en ellos se mira la imagen que da el propio Safari y, si tampoco sale en
 * ella, solo se comprueba que todo funcione.
 */
const FOTOS = path.join(process.env.RUNNER_TEMP || TMP, MOVIL ? 'fotos-iphone' : 'fotos');
let ojos = null,
  /** @type {'pantalla' | 'imagen' | 'nada'} */
  seVe = 'pantalla';
async function captura(que, re) {
  const f = path.join(FOTOS, que + '.png');
  if (seVe === 'nada') re = null;
  fs.mkdirSync(FOTOS, { recursive: true });
  for (let i = 0; ; i++) {
    if (MOVIL) orden('xcrun', ['simctl', 'io', UDID, 'screenshot', f]);
    else if (seVe === 'pantalla' || !re) orden('screencapture', ['-x', f]);
    else fs.writeFileSync(f, Buffer.from(await s('GET', '/screenshot'), 'base64'));
    if (!re) return true;
    const t = ojos.texto(ojos.lee(f));
    if (re.test(t) || i === 5) return ok(re.test(t), que + ': se ve lo que tiene que verse', t.slice(0, 400));
    await sleep(1500);
  }
}
async function control() {
  fs.writeFileSync(
    path.join(RAIZ, 'dist/control.html'),
    '<!doctype html><meta charset="utf-8"><title>Control</title><h1><font size="7">Esto se ve</font></h1>'
  );
  await n.abre('/control.html');
  const titulo = /Esto se ve/i,
    f = path.join(TMP, 'control.png');
  const pantalla = ojos.texto(await ojos.espera(titulo, 10));
  fs.writeFileSync(f, Buffer.from(await s('GET', '/screenshot'), 'base64'));
  const imagen = ojos.texto(ojos.lee(f));
  seVe = titulo.test(pantalla) ? 'pantalla' : titulo.test(imagen) ? 'imagen' : 'nada';
  visto(
    'Una página con un título y nada más',
    JSON.stringify({ seVe, enLaPantalla: pantalla.slice(0, 300), enLaImagenDeSafari: imagen })
  );
}
/** Al crear una tarea con aviso, Safari pregunta por las notificaciones en una ventana suya: se pulsa «Permitir» en ella */
async function permiso() {
  const l = await ojos.espera(/enviarte notificaciones|send you notifications/i, 30);
  await captura('2-permiso');
  const si = l.find((x) => /^(Permitir|Allow)$/.test(x.t.trim()));
  ok(!!si, 'al crear una tarea con aviso, Safari pide permiso para las notificaciones', ojos.texto(l).slice(0, 600));
  if (si) ojos.pulsa(si);
}
/** Los avisos salen fuera de la página, arriba a la derecha */
async function aviso(re) {
  const l = ojos.texto(await ojos.espera(re, 40));
  await captura('2-aviso');
  const dice = await js(() =>
    navigator.serviceWorker
      .getRegistration()
      .then((r) => (r ? r.getNotifications() : []))
      .then((x) => x.map((y) => y.title + ': ' + y.body))
  ).catch((e) => e.message);
  visto('El aviso', JSON.stringify({ sale: re.test(l), dice: dice, seLee: l.slice(0, 500) }));
}

(async () => {
  // Sin cuentas: aquí no se puede entrar con la de nadie
  fs.writeFileSync(
    path.join(RAIZ, 'dist/js/config.js'),
    'window.WHIDER_CONFIG = { firebase: null };' + (MOVIL ? toques.codigo : '\n')
  );
  const apuntes = path.join(TMP, 'toques.log'),
    apunta = MOVIL ? toques.escucha(apuntes) : null;
  await red(true);
  ojos = pantalla();
  orden('sudo', ['safaridriver', '--enable']);
  // En español: WHIDER empieza en el idioma del aparato
  if (!MOVIL) {
    orden('defaults', ['write', '-g', 'AppleLanguages', '-array', 'es-ES', 'en-US']);
    orden('defaults', ['write', '-g', 'AppleLocale', '-string', 'es_ES']);
    // La primera vez que se abre en un Mac recién encendido puede tardar más de lo que espera WebDriver
    orden('open', ['-a', 'Safari']);
    await sleep(25000);
    orden('osascript', ['-e', 'quit app "Safari"']);
    await sleep(3000);
  } else {
    // Lo mismo en el iPhone
    orden('xcrun', ['simctl', 'openurl', UDID, WEB + '/app'], 300);
    await sleep(60000);
    captura('0-safari');
  }
  const driver = spawn('safaridriver', ['-p', '4455'], { stdio: ['ignore', 'inherit', 'inherit'] });
  for (
    let i = 0;
    i < 40 &&
    !(await fetch(DRIVER + '/status').then(
      (r) => r.ok,
      () => false
    ));
    i++
  )
    await sleep(250);
  const quiero = MOVIL
    ? { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': UDID }
    : { browserName: 'Safari' };
  let v = null;
  for (let i = 0; !v; i++) {
    try {
      v = await pide('POST', '/session', { capabilities: { alwaysMatch: quiero } });
    } catch (e) {
      console.log('     sesión, intento ' + (i + 1) + ': ' + e.message.slice(0, 300));
      if (i === 4) throw e;
      // En el iPhone, unas veces le cuesta abrirlo y otras encontrarlo ya abierto: se prueba de las dos formas
      if (MOVIL) orden('xcrun', ['simctl', i % 2 ? 'launch' : 'terminate', UDID, 'com.apple.mobilesafari'], 120);
      await sleep(5000);
    }
  }
  sesion = v.sessionId;
  visto('Navegador', JSON.stringify(v.capabilities));
  await s('POST', '/timeouts', { script: 20000, pageLoad: 60000 });
  if (!MOVIL) await s('POST', '/window/rect', { x: 0, y: 25, width: 1280, height: 800 }).catch(() => {});
  visto(
    'La ventana',
    JSON.stringify(
      await js(
        () =>
          new Promise((r) => {
            let n = 0;
            const cuenta = () => {
              n++;
              requestAnimationFrame(cuenta);
            };
            requestAnimationFrame(cuenta);
            setTimeout(
              () =>
                r({
                  idioma: navigator.language,
                  visible: document.visibilityState,
                  foco: document.hasFocus(),
                  fotogramas: n,
                  tam: innerWidth + '×' + innerHeight
                }),
              1000
            );
          })
      )
    )
  );
  let llega = true;
  try {
    if (!MOVIL) await control();
    // En el iPhone, Safari no da notificaciones a una web sin instalar
    await recorrido(n, ok, {
      movil: MOVIL,
      red,
      permiso: MOVIL ? undefined : permiso,
      aviso: MOVIL ? undefined : aviso,
      foto: captura,
      visto
    });
  } catch (e) {
    llega = false;
    ok(false, 'el recorrido llega al final', e.message.slice(0, 600));
  }
  await captura(llega ? '9-final' : '9-donde-se-queda').catch(() => {});
  const cap = v.capabilities;
  await s('DELETE', '').catch(() => {});
  driver.kill();
  web.kill();
  if (apunta) {
    apunta.kill();
    visto(
      'Toques',
      (largos.length ? 'demasiado largos: ' + largos.join(', ') + '\n' : '') + toques.lee(apuntes).slice(0, 3600)
    );
  }
  fin(
    (MOVIL ? 'iOS ' + (cap['safari:platformVersion'] || '') + ', ' : '') +
      'Safari ' +
      cap.browserVersion +
      ': la portada, la presentación, tareas, calendario, Cuaderno y ajustes funcionan; al recargar sigue todo y se abre sin conexión' +
      (seVe === 'nada' ? ' (este Mac no enseña lo que pinta Safari: el aspecto no se ha mirado)' : '') +
      (largos.length ? ' (' + largos.length + ' toques le han salido demasiado largos al simulador)' : '')
  );
})().catch(roto);
