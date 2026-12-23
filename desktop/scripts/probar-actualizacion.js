/**
 * Una WHIDER YA INSTALADA de una versión anterior, ¿pasa a la última publicada sin perder nada? De verdad, con GitHub:
 *
 *   node scripts/probar-actualizacion.js <ejecutable de la versión anterior> [cerrar]
 *
 *  - Windows y Linux AppImage: la encuentra sola, la descarga y la instala al pulsar «Reiniciar ahora», y vuelve a
 *    abrirse. Con «cerrar», la instala al cerrar la ventana.
 *  - Mac y Linux .deb: avisa y da el instalador de este ordenador, que se pone encima como lo haría una persona.
 *
 * Lo usa .github/workflows/actualizacion.yml cuando ya está publicada. Cambia la WHIDER instalada y cierra las que
 * haya abiertas: no es para el ordenador de nadie.
 */
'use strict';
const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { preparar, sleep } = require('./instalada.js');

const EXE = process.argv[2], AL_CERRAR = process.argv[3] === 'cerrar';
const PUBLICADA = 'https://github.com/McTn4/whider-2.0-PREMIUM/releases/';
const WIN = process.platform === 'win32', MAC = process.platform === 'darwin', APPIMAGE = /\.AppImage$/.test(EXE || '');
const SOLA = WIN || APPIMAGE;
const { ok, fin, abrir } = preparar(EXE, 'WHIDER actualizada');

/** Ejecuta una orden y devuelve lo que escribe. Si falla, se para la prueba */
function orden(cual, args) {
  const r = spawnSync(cual, args, { encoding: 'utf8' });
  if (r.error || r.status) throw new Error(cual + ': ' + ((r.error && r.error.message) || r.stderr || 'código ' + r.status).trim());
  return r.stdout;
}

/** La versión que hay instalada, sin abrirla: la de su package.json, que va dentro de app.asar */
function instalada() {
  const f = fs.openSync(path.join(path.dirname(EXE), MAC ? '../Resources' : 'resources', 'app.asar'), 'r');
  try {
    const leer = (largo, desde) => { const b = Buffer.alloc(largo); fs.readSync(f, b, 0, largo, desde); return b; };
    const cabecera = leer(16, 0);
    const pkg = JSON.parse(leer(cabecera.readUInt32LE(12), 16).toString()).files['package.json'];
    return JSON.parse(leer(pkg.size, 8 + cabecera.readUInt32LE(4) + Number(pkg.offset)).toString()).version;
  } finally { fs.closeSync(f); }
}

/** Los procesos de WHIDER abiertos, y el instalador de Windows mientras trabaja */
function procesos() {
  if (!WIN) return orden('ps', ['-eo', 'pid=,comm=']).split('\n').map((l) => /^\s*(\d+)\s+whider$/.exec(l)).filter(Boolean).map((m) => m[1]);
  return orden('tasklist', ['/FO', 'CSV', '/NH']).split('\n').filter((l) => /^"WHIDER\.exe"/i.test(l)).map((l) => l.split('","')[1]);
}
function instalando() { return WIN && /^"WHIDER-Setup\.exe"/im.test(orden('tasklist', ['/FO', 'CSV', '/NH'])); }
/** Cierra la que se ha abierto sola, para volver a abrirla y mirarla por dentro */
async function cerrarTodas() {
  if (WIN) spawnSync('taskkill', ['/IM', 'WHIDER.exe', '/T', '/F']);
  else procesos().forEach((pid) => { try { process.kill(+pid, 'SIGTERM'); } catch (e) { /* ya no está */ } });
  await hasta(() => !procesos().length, 20);
}
async function hasta(f, segundos) {
  for (const fin = Date.now() + segundos * 1000; Date.now() < fin; await sleep(500)) {
    let v = false;
    try { v = f(); } catch (e) { /* a medio instalar */ }
    if (v) return true;
  }
  return false;
}

/** Mac y Linux .deb: se baja el instalador que ha dado la app y se pone encima */
function ponerEncima(url) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'whider-nueva-')), path.basename(url));
  orden('curl', ['-sSfL', '--retry', '4', '-o', f, url]);
  if (!MAC) { orden(process.getuid() ? 'sudo' : 'env', ['apt-get', 'install', '-y', f]); return; }
  const app = EXE.split('/Contents/')[0], disco = f + '-abierto';
  orden('hdiutil', ['attach', f, '-nobrowse', '-quiet', '-mountpoint', disco]);
  fs.rmSync(app, { recursive: true });
  orden('cp', ['-R', disco + '/WHIDER.app', app]);
  orden('hdiutil', ['detach', disco, '-quiet']);
}

/** Lo que tiene guardado la persona */
const guardado = () => {
  const W = window.Whider;
  return {
    tareas: W.State.tasks.map((t) => [t.text, t.date, t.time || '', !!t.done].join(' | ')).sort(),
    paginas: W.Pages.all().map((m) => m.title + ': ' + JSON.stringify(W.Pages.content(m.id).blocks)).sort(),
    tema: W.State.settings.theme
  };
};

(async () => {
  if (!EXE || !fs.existsSync(EXE)) throw new Error('no está instalada en ' + EXE);
  setTimeout(() => { ok(false, 'ha tardado más de 10 minutos'); fin(); }, 600000).unref();
  const aviso = await (await fetch(PUBLICADA + 'latest/download/latest-linux.yml')).text();
  const nueva = (/^version: (\S+)$/m.exec(aviso) || [])[1], suma = (/url: WHIDER-linux\.AppImage\s+sha512: (\S+)/.exec(aviso) || [])[1];
  if (!nueva || !suma) throw new Error('GitHub no dice cuál es la última: ' + aviso.slice(0, 200));
  const puesta = () => (APPIMAGE ? crypto.createHash('sha512').update(fs.readFileSync(EXE)).digest('base64') === suma : instalada() === nueva);

  let a = await abrir();
  const antigua = await a.evalua(() => window.Whider.VERSION);
  ok(antigua !== nueva && !puesta(), 'está instalada una anterior a la ' + nueva, antigua);
  await a.sinPresentacion();
  await a.evalua(() => {
    const W = window.Whider, hoy = W.U.today();
    W.State.addTask({ text: 'Comprar el regalo', date: hoy, time: '19:30' });
    W.State.setDone(W.State.addTask({ text: 'Ya hecha', date: hoy }).id, true);
    W.State.setSetting('theme', 'light');
    W.Pages.create({ title: 'Lista de la compra', blocks: [W.Pages.block('p', 'Pan y leche')] });
  });
  await sleep(1500);
  const antes = await a.evalua(guardado);

  // Sin tocar nada: la app lo mira sola medio minuto después de abrirse. Si GitHub no contesta, se le vuelve a pedir
  const t0 = Date.now();
  let e = {}, vista = 0;
  for (let i = 0; i < 480 && ['ready', 'available'].indexOf(e.state) < 0; i++) {
    await sleep(500);
    e = await a.evalua(() => window.WhiderDesktop.updates.state());
    if (!vista && e.version) vista = Date.now() - t0;
    if (e.state === 'error' && i % 60 === 59) await a.evalua(() => { window.WhiderDesktop.updates.check(); });
  }
  const lista = Date.now() - t0;
  ok(e.version === nueva && e.state === (SOLA ? 'ready' : 'available'), SOLA ? 'encuentra sola la ' + nueva + ' y la descarga' : 'avisa de la ' + nueva, e);
  const boton = SOLA ? 'Reiniciar ahora' : 'Descargar';
  ok(await a.cumple((texto) => Array.from(document.querySelectorAll('button')).some((b) => b.innerText.trim() === texto), boton), 'y lo dice en la app, con «' + boton + '»');

  const anteriores = SOLA ? procesos() : [];
  if (!SOLA) {
    const archivo = MAC ? 'WHIDER-mac-' + (process.arch === 'arm64' ? 'arm64' : 'x64') + '.dmg' : 'WHIDER-linux.deb';
    ok(e.url === PUBLICADA + 'download/v' + nueva + '/' + archivo, 'con el instalador de este ordenador', e.url);
    await a.cerrar();
    ponerEncima(e.url);
  } else if (AL_CERRAR) {
    await a.evalua(() => window.WhiderDesktop.setSetting('closeToTray', false));
    a.pide('Runtime.evaluate', { expression: 'window.close()' });
  } else {
    a.evalua((texto) => { Array.from(document.querySelectorAll('button')).find((b) => b.innerText.trim() === texto).click(); }, boton).catch(() => {});
  }
  ok(await a.cerrada(40), 'se cierra para instalarla');
  ok(await hasta(() => puesta() && !instalando(), 180), 'queda instalada la ' + nueva);
  if (SOLA) {
    // Los de la anterior tardan un momento en irse: solo cuentan los que no estaban, y tienen que seguir ahí
    const nuevos = () => procesos().filter((pid) => anteriores.indexOf(pid) < 0);
    let abierta = await hasta(() => nuevos().length > 0, AL_CERRAR ? 10 : 60);
    await sleep(5000);
    abierta = abierta && nuevos().length > 0;
    ok(abierta === !AL_CERRAR, AL_CERRAR ? 'y no se vuelve a abrir' : 'y se vuelve a abrir sola', nuevos());
    await cerrarTodas();
  }

  a = await abrir();
  const version = await a.evalua(() => window.Whider.VERSION);
  ok(version === nueva, 'al abrirla es la ' + nueva, version);
  const despues = await a.evalua(guardado);
  ok(JSON.stringify(despues) === JSON.stringify(antes), 'con las mismas tareas, páginas y ajustes', { antes: antes, despues: despues });
  await sleep(2000);
  ok(!(await a.evalua(() => window.Whider.Onboarding.isOpen())), 'y sin volver a la presentación');
  for (let i = 0; i < 6 && e.state !== 'latest'; i++) {
    if (i) await sleep(20000);
    e = await a.evalua(() => window.WhiderDesktop.updates.check());
  }
  ok(e.state === 'latest', 'ya dice que es la última', e);
  ok(!a.errores.length, 'sin errores', a.errores);
  await a.cerrar();
  const como = !SOLA ? 'avisa a los ' + Math.round(vista / 1000) + ' s y, con el instalador encima,' : 'la encuentra a los ' + Math.round(vista / 1000) + ' s, la tiene a los ' + Math.round(lista / 1000) + ' y, al ' + (AL_CERRAR ? 'cerrarla,' : 'pulsar «Reiniciar ahora», se instala, se abre sola y');
  fin(path.basename(EXE) + ' de la ' + antigua + ' a la ' + nueva + ': ' + como + ' sigue con las mismas tareas, páginas y ajustes');
})().catch((x) => { ok(false, x.message); fin(); });
