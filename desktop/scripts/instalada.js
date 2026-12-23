/**
 * Lo que comparten las pruebas con la app de ordenador YA INSTALADA (probar-instalada.js y probar-actualizacion.js):
 * abrirla con una carpeta de datos propia, preguntarle cosas por dentro, cerrarla como una persona y dar el resultado.
 */
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { conectar } = require('../../tools/cdp.js');

const PUERTO = 9377;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {string} exe     el ejecutable instalado
 * @param {string} titulo  de qué es el resultado, en la página de la ejecución de GitHub
 */
function preparar(exe, titulo) {
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'whider-instalada-'));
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
    if (process.env.GITHUB_ACTIONS) console.log((bien ? '::notice' : '::error') + ' title=' + titulo + ' (' + process.platform + ')::' + texto.replace(/\r?\n/g, ' '));
    console.log(bien ? 'TODO OK · ' + texto : fallos.length + ' FALLOS');
    try { fs.rmSync(datos, { recursive: true, force: true }); } catch (e) { /* aún en uso */ }
    process.exit(bien ? 0 : 1);
  }

  async function abrir() {
    const t0 = Date.now();
    const args = ['--remote-debugging-port=' + PUERTO, '--remote-allow-origins=*', '--lang=es-ES'];
    if (process.platform === 'linux' && process.getuid() === 0) args.push('--no-sandbox');
    const env = Object.assign({}, process.env, { WHIDER_E2E: '1', WHIDER_USER_DATA: datos, WHIDER_E2E_CONFIG: 'window.WHIDER_CONFIG = { firebase: null };' });
    // En Mac y Linux, con su propio grupo de procesos: así se pueden cortar todos a la vez
    const p = spawn(exe, args, { env: env, stdio: 'ignore', detached: process.platform !== 'win32' });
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
    /** Da la presentación por vista y vuelve a cargar la página */
    v.sinPresentacion = async function () {
      await v.evalua(() => { window.__vieja = true; localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() })); location.reload(); });
      await v.lista();
    };
    /** ¿Se ha cerrado ya? Espera hasta esos segundos */
    v.cerrada = async function (segundos) {
      for (let i = 0; i < segundos * 4 && !salida; i++) await sleep(250);
      return !!salida;
    };
    /** Cierra la ventana, como una persona. En el Mac la app sigue abierta sin ventana: ahí se sale después */
    v.cerrar = async function () {
      await v.evalua(() => window.WhiderDesktop.setSetting('closeToTray', false));
      v.pide('Runtime.evaluate', { expression: 'window.close()' });
      let sola = await v.cerrada(3);
      if (!sola && process.platform === 'darwin') p.kill();
      sola = await v.cerrada(7);
      if (!sola) p.kill('SIGKILL');
      await sleep(1500);
      return sola;
    };
    /** Corta la app a la fuerza, con todos sus procesos: un apagón, un «Forzar cierre» */
    v.cortar = async function () {
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F']);
      else process.kill(-p.pid, 'SIGKILL');
      await v.cerrada(10);
      await sleep(1500);
      return !!salida;
    };
    await v.lista();
    v.ms = Date.now() - t0;
    return v;
  }

  return { ok: ok, fin: fin, abrir: abrir };
}

module.exports = { preparar, sleep };
