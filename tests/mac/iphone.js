/**
 * WHIDER en un iPhone (el simulador de Apple), con el sistema en español:
 *   node tests/mac/iphone.js prepara    crea y arranca un iPhone con el iOS más reciente; deja su nombre en $IPHONE
 *   node tests/mac/iphone.js instala    la instala con los pasos de la guía, la usa desde su icono y la abre sin conexión
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { preparar, orden, sleep } = require('./_mac');

const RAIZ = path.join(__dirname, '../..'),
  WEB = 'http://localhost:8651';
const { ok, visto, fin } = preparar('WHIDER instalada en un iPhone');
const simctl = (...a) => {
  const r = orden('xcrun', ['simctl', ...a], 400);
  if (!r.bien) throw new Error('simctl ' + a[0] + ': ' + r.texto.slice(0, 600));
  return r.texto;
};

async function prepara() {
  const sistemas = JSON.parse(simctl('list', 'runtimes', '-j')).runtimes.filter(
    (r) => r.isAvailable && r.platform === 'iOS'
  );
  visto('Sistemas', sistemas.map((r) => r.name + ' ' + r.buildversion).join(', '));
  const num = (v) => v.split('.').reduce((n, x, i) => n + Number(x) / 100 ** i, 0);
  const ios = sistemas.sort((a, b) => num(b.version) - num(a.version))[0];
  // Un iPhone corriente: el normal del último año que admite ese sistema
  const tipo = ios.supportedDeviceTypes
    .filter((t) => /^iPhone \d+$/.test(t.name))
    .sort((a, b) => Number(b.name.slice(7)) - Number(a.name.slice(7)))[0];
  const id = simctl('create', 'WHIDER', tipo.identifier, ios.identifier).split('\n').pop().trim();
  simctl('boot', id);
  simctl('bootstatus', id, '-b');
  for (const [k, ...v] of [
    ['AppleLanguages', '-array', 'es-ES'],
    ['AppleLocale', '-string', 'es_ES']
  ])
    simctl('spawn', id, 'defaults', 'write', '-g', k, ...v);
  // El teclado, en la pantalla: el del ordenador no lo tiene ningún iPhone
  orden('defaults', ['write', 'com.apple.iphonesimulator', 'ConnectHardwareKeyboard', '-bool', 'false']);
  simctl('shutdown', id);
  simctl('boot', id);
  simctl('bootstatus', id, '-b');
  fs.appendFileSync(process.env.GITHUB_ENV, 'IPHONE=' + id + '\nIPHONE_ES=' + tipo.name + ' con ' + ios.name + '\n');
  ok(true, tipo.name + ' con ' + ios.name + ', en español');
  process.exit(0);
}

/** Los elementos de la pantalla que tienen nombre, uno por línea (del «debugDescription» de Xcode) */
function elementos(f) {
  return fs
    .readFileSync(f, 'utf8')
    .split('\n')
    .map((l) => {
      const m = l.match(/^\s*(?:→)?\s*(\w+), 0x[0-9a-f]+, \{\{([-\d.]+), ([-\d.]+)\}, \{([-\d.]+), ([-\d.]+)\}\}(.*)$/);
      return m && /label: '|identifier: '/.test(m[6]) && !/^(Other|Window)$/.test(m[1])
        ? m[1] +
            ' ' +
            Math.round(+m[2]) +
            ',' +
            Math.round(+m[3]) +
            ' ' +
            Math.round(+m[4]) +
            '×' +
            Math.round(+m[5]) +
            m[6]
              .replace(/, (label|identifier|value|title): /g, ' $1=')
              .replace(/label=|identifier=/g, (x) => (x[0] === 'l' ? '' : '#'))
        : '';
    })
    .filter(Boolean)
    .join('\n');
}

async function instala() {
  const carpeta = path.join(process.env.RUNNER_TEMP, 'iphone');
  fs.mkdirSync(carpeta, { recursive: true });
  fs.writeFileSync(path.join(RAIZ, 'dist/js/config.js'), 'window.WHIDER_CONFIG = { firebase: null };\n');
  const web = spawn('python3', ['-I', 'tools/servir-web.py', '.', '8651'], { cwd: RAIZ, stdio: 'ignore' });
  for (
    let i = 0;
    i < 60 &&
    !(await fetch(WEB + '/app').then(
      (r) => r.ok,
      () => false
    ));
    i++
  )
    await sleep(250);

  const g = orden('xcodegen', [
    'generate',
    '--spec',
    path.join(__dirname, 'iphone/project.yml'),
    '--project',
    carpeta,
    '--project-root',
    path.join(__dirname, 'iphone')
  ]);
  if (!g.bien) throw new Error('xcodegen: ' + g.texto.slice(0, 1200));
  process.env.TEST_RUNNER_CARPETA = carpeta;
  process.env.TEST_RUNNER_WEB = WEB + '/app';
  const xcode = (accion, solo) => {
    const r = orden(
      'xcodebuild',
      [
        accion,
        '-project',
        path.join(carpeta, 'Prueba.xcodeproj'),
        '-scheme',
        'Instalar',
        '-destination',
        'id=' + process.env.IPHONE,
        '-derivedDataPath',
        path.join(carpeta, 'dd'),
        '-quiet',
        ...(solo ? ['-only-testing:Instalar/Instalar/' + solo] : [])
      ],
      600
    );
    const mal = r.texto
      .split('\n')
      .filter((l) => /error:/.test(l))
      .map((l) => l.replace(/^.*?error: /, ''));
    if (!r.bien) console.log(r.texto.slice(-6000));
    return { bien: r.bien, por: mal.join(' · ').slice(0, 1200) || (r.bien ? '' : r.texto.slice(-900)) };
  };
  const c = xcode('build-for-testing');
  if (!c.bien) throw new Error('no compila: ' + c.por);
  const uno = xcode('test-without-building', 'test1Instalar');
  ok(uno.bien, 'se instala con los pasos de la guía, se abre desde su icono y guarda la tarea', uno.por);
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
  if (uno.bien) {
    const dos = xcode('test-without-building', 'test2SinConexion');
    ok(dos.bien, 'sin conexión se abre igual, con la tarea', dos.por);
  }
  for (const f of fs
    .readdirSync(carpeta)
    .filter((x) => /\.txt$/.test(x))
    .sort((a, b) => parseInt(a) - parseInt(b)))
    visto(f.replace('.txt', ''), elementos(path.join(carpeta, f)));
  fin(
    process.env.IPHONE_ES +
      ': se instala con los pasos de la guía, se abre desde su icono, guarda lo que se escribe y funciona sin conexión'
  );
}

(process.argv[2] === 'prepara' ? prepara() : instala()).catch((e) => {
  console.log(
    '::error title=iPhone::' +
      String(e && e.message)
        .slice(0, 3000)
        .replace(/%/g, '%25')
        .replace(/\r?\n/g, '%0A')
  );
  process.exit(1);
});
