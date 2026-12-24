/**
 * Enseña unas capturas del teléfono, juntas y en pequeño, en la página de la ejecución de GitHub: en trozos de texto, que es lo
 * que se puede leer desde fuera sin descargar nada. Usa el Chrome que traen sus equipos.
 *
 *   node tests/android/fotos.js <título> <captura.png>…
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { conectar } = require('../../tools/cdp.js');

const [titulo, ...pedidas] = process.argv.slice(2);
const PUERTO = 9444, ALTO = 800, TROZO = 4000, TROZOS = 9;   // GitHub enseña diez avisos por paso
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const fotos = pedidas.filter((f) => fs.existsSync(f) && fs.statSync(f).size);
  if (!fotos.length) return console.log('No hay capturas que enseñar');
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'whider-fotos-'));
  const hoja = path.join(carpeta, 'hoja.html');
  fs.writeFileSync(hoja, '<body style="margin:0;background:#808;white-space:nowrap;font-size:0">' + fotos.map((f) => '<img style="height:' + ALTO + 'px;margin-right:6px" src="data:image/png;base64,' + fs.readFileSync(f).toString('base64') + '">').join(''));
  const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--remote-debugging-port=' + PUERTO, '--user-data-dir=' + path.join(carpeta, 'perfil'), 'file://' + hoja], { stdio: 'ignore' });
  chrome.on('error', (e) => { console.log('Sin Chrome no hay fotos: ' + e.message); process.exit(0); });
  try {
    let pagina = null;
    for (let i = 0; i < 80 && !pagina; i++) {
      pagina = await fetch('http://127.0.0.1:' + PUERTO + '/json/list').then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && x.url.startsWith('file:'))).catch(() => null);
      if (!pagina) await sleep(250);
    }
    const c = await conectar(pagina.webSocketDebuggerUrl);
    const ancho = await c.evalua(() => Promise.all(Array.from(document.images).map((i) => i.decode())).then(() => Array.from(document.images).reduce((n, i) => n + i.width + 6, 0)));
    let b = '';
    for (let escala = 1; !b || b.length > TROZO * TROZOS; escala -= .06) {
      b = (await c.pide('Page.captureScreenshot', { format: 'jpeg', quality: 45, captureBeyondViewport: true, clip: { x: 0, y: 0, width: ancho, height: ALTO, scale: escala } })).result.data;
    }
    for (let i = 0; i * TROZO < b.length; i++) console.log('::warning title=foto ' + titulo + ' ' + (i + 1) + '::' + b.slice(i * TROZO, (i + 1) * TROZO));
    c.cierra();
  } finally {
    chrome.kill();
  }
})().catch((e) => { console.log('No se han podido enseñar las fotos: ' + e.message); });
