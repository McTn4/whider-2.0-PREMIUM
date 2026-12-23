/**
 * Abre la app YA INSTALADA, la misma que descarga la gente, y comprueba que funciona:
 *
 *   node scripts/probar-instalada.js <ejecutable>
 *
 * Con los datos vacíos sale la presentación. Después recorre las secciones, guarda una tarea, cierra la ventana y
 * vuelve a abrir: la tarea tiene que seguir ahí. Lo usa .github/workflows/desktop.yml en Windows, Mac y Linux: una
 * versión que no se abra no llega a publicarse.
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const VERSION = require('../package.json').version;

const EXE = process.argv[2];
const PUERTO = 9377;
const DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'whider-instalada-'));
const TAREA = 'Comprobar la app instalada';
const SECCIONES = ['home', 'tasks', 'calendar', 'notes', 'chats', 'friends'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fallos = [];
const ok = (c, m, x) => {
  const linea = m + (!c && x !== undefined ? '  → ' + JSON.stringify(x) : '');
  console.log((c ? 'OK   ' : 'FAIL ') + linea);
  if (!c) fallos.push(linea);
};
/** Al terminar: en GitHub, el resultado sale además en la página de la ejecución */
function fin(resumen) {
  const bien = !fallos.length;
  const texto = bien ? resumen : fallos.join(' · ');
  if (process.env.GITHUB_ACTIONS) console.log((bien ? '::notice' : '::error') + ' title=WHIDER instalada (' + process.platform + ')::' + texto.replace(/\r?\n/g, ' '));
  console.log(bien ? 'TODO OK · ' + texto : fallos.length + ' FALLOS');
  try { fs.rmSync(DATOS, { recursive: true, force: true }); } catch (e) { /* aún en uso */ }
  process.exit(bien ? 0 : 1);
}

/** Habla con la ventana por el protocolo de depuración de Chromium, sin instalar nada más */
async function conectar(url) {
  const ws = new WebSocket(url);
  await new Promise((r, x) => { ws.onopen = r; ws.onerror = () => x(new Error('la ventana no responde')); });
  const espera = new Map(), errores = [];
  let n = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const f = espera.get(m.id); espera.delete(m.id); if (f) f(m); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errores.push((d.exception && d.exception.description) || d.text);
    }
  };
  const pide = (method, params) => new Promise((r) => { n++; espera.set(n, r); ws.send(JSON.stringify({ id: n, method: method, params: params || {} })); });
  await pide('Runtime.enable');
  return {
    errores: errores,
    pide: pide,
    /** Ejecuta una función en la página y devuelve su resultado */
    evalua: async function (f) {
      const args = Array.prototype.slice.call(arguments, 1).map((x) => JSON.stringify(x)).join(',');
      const r = await pide('Runtime.evaluate', { expression: '(' + f + ')(' + args + ')', awaitPromise: true, returnByValue: true });
      const mal = r.error || r.result.exceptionDetails;
      if (mal) throw new Error((mal.exception && mal.exception.description) || mal.text || mal.message);
      return r.result.result.value;
    }
  };
}

async function abrir() {
  const t0 = Date.now();
  const args = ['--remote-debugging-port=' + PUERTO, '--remote-allow-origins=*', '--lang=es-ES'];
  if (process.platform === 'linux' && process.getuid() === 0) args.push('--no-sandbox');
  const env = Object.assign({}, process.env, { WHIDER_E2E: '1', WHIDER_USER_DATA: DATOS, WHIDER_E2E_CONFIG: 'window.WHIDER_CONFIG = { firebase: null };' });
  const p = spawn(EXE, args, { env: env, stdio: 'ignore' });
  let salida = null;
  p.on('error', (e) => { salida = e.message; });
  p.on('exit', (c, s) => { salida = 'se ha cerrado (' + (s || c) + ')'; });

  let v = null;
  for (let i = 0; i < 240 && !v; i++) {
    if (salida) throw new Error('no se abre: ' + salida);
    try {
      const lista = await (await fetch('http://127.0.0.1:' + PUERTO + '/json/list')).json();
      const pagina = lista.find((x) => x.type === 'page' && x.url.indexOf('app://whider') === 0);
      if (pagina) v = await conectar(pagina.webSocketDebuggerUrl);
    } catch (e) { /* todavía no */ }
    if (!v) await sleep(250);
  }
  if (!v) throw new Error('no ha abierto su ventana en 60 segundos');

  /** ¿Se cumple esto en la página? Espera hasta 20 segundos: hay equipos lentos */
  v.cumple = async function (f, dato) {
    for (let i = 0; i < 80; i++) {
      if (await v.evalua(f, dato).catch(() => false)) return true;
      await sleep(250);
    }
    return false;
  };
  v.lista = async function () {
    const bien = await v.cumple(() => !window.__vieja && !!(window.Whider && window.Whider.State && document.querySelector('.screen.active')));
    if (!bien) throw new Error('no llega a enseñar la primera pantalla');
  };
  /** Cierra la ventana, como una persona. En el Mac la app sigue abierta sin ventana: ahí se sale después */
  v.cerrar = async function () {
    await v.evalua(() => window.WhiderDesktop.setSetting('closeToTray', false));
    v.pide('Runtime.evaluate', { expression: 'window.close()' });
    for (let i = 0; i < 40 && !salida; i++) {
      await sleep(250);
      if (i === 12 && process.platform === 'darwin') p.kill();
    }
    const sola = !!salida;
    if (!sola) p.kill('SIGKILL');
    await sleep(1500);
    return sola;
  };
  await v.lista();
  v.ms = Date.now() - t0;
  return v;
}

(async () => {
  if (!EXE || !fs.existsSync(EXE)) throw new Error('no está instalada en ' + EXE);
  setTimeout(() => { ok(false, 'ha tardado más de 4 minutos'); fin(); }, 240000).unref();

  let a = await abrir();
  const primera = a.ms;
  ok(await a.evalua(() => window.Whider.VERSION) === VERSION, 'es la versión ' + VERSION, await a.evalua(() => window.Whider.VERSION));
  const ajustes = await a.evalua(() => window.WhiderDesktop.getSettings());
  ok(ajustes && ajustes.version === VERSION, 'la ventana y la app de ordenador se entienden', ajustes);
  ok(await a.cumple(() => window.Whider.Onboarding.isOpen()), 'la primera vez sale la presentación');

  // Se da por vista y se vuelve a cargar la página
  await a.evalua(() => { window.__vieja = true; localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() })); location.reload(); });
  await a.lista();
  const vacias = [];
  for (const id of SECCIONES) {
    await a.evalua((x) => window.Whider.Router.go(x), id);
    const llena = await a.cumple((x) => { const s = document.querySelector('.screen.active'); return s.id === 'screen-' + x && s.innerText.trim().length > 10; }, id);
    if (!llena) vacias.push(id);
    await sleep(400);
  }
  ok(!vacias.length, 'se abren todas las secciones', vacias);
  await a.evalua((texto) => { const W = window.Whider; W.State.addTask({ text: texto, date: W.U.today() }); W.Router.go('home'); }, TAREA);
  const seVe = (texto) => document.querySelector('.screen.active').innerText.indexOf(texto) >= 0;
  ok(await a.cumple(seVe, TAREA), 'una tarea nueva sale en Inicio');
  const errores = a.errores.concat(await a.evalua(() => window.Whider.Errors.list().map((e) => e.m || e.message || String(e))));
  ok(await a.cerrar(), 'se cierra al cerrar la ventana');

  a = await abrir();
  ok(await a.cumple(seVe, TAREA), 'al volver a abrir, la tarea sigue ahí');
  await sleep(2000);
  ok(!(await a.evalua(() => window.Whider.Onboarding.isOpen())), 'y ya no sale la presentación');
  ok(!errores.concat(a.errores).length, 'sin errores', errores.concat(a.errores));
  const segunda = a.ms;
  await a.cerrar();
  fin('Versión ' + VERSION + ': se abre en ' + (primera / 1000).toFixed(1) + ' s (' + (segunda / 1000).toFixed(1) + ' s la segunda vez), funcionan todas las secciones y la tarea guardada sigue al volver a abrir');
})().catch((e) => { ok(false, e.message); fin(); });
