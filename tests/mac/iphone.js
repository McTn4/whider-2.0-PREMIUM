/**
 * WHIDER en un iPhone (el simulador de Apple), con el sistema en español:
 *   node tests/mac/iphone.js prepara    crea y arranca un iPhone con el iOS más reciente (o el de $IOS); deja su nombre en $IPHONE
 *   node tests/mac/iphone.js compila    la prueba de Xcode (iphone/Instalar.swift)
 *   node tests/mac/iphone.js instala    la instala con los pasos de la guía, la usa desde su icono, la abre sin conexión y la usa
 *                                       en Safari sin instalar
 *   node tests/mac/iphone.js entra      entra con la cuenta, en Safari y desde el icono (con los emuladores de Firebase)
 * Con PRUEBAS="test1Instalar test2Usar", solo esas.
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { preparar, orden, sleep, acaba } = require('./_mac');
const toques = require('./_toques');
const ventanas = require('./_ventanas');

const RAIZ = path.join(__dirname, '../..'),
  WEB = 'http://localhost:8651',
  CUENTAS = 'http://localhost:8652',
  // Con otro nombre que el emulador de Firebase, «Cuentas» es para el navegador otra web, como en la publicada. En «Propia» el
  // emulador sale en su misma dirección, como en la publicada con el dominio propio para entrar (docs/CONFIGURAR-CUENTAS.md)
  PROPIA = 'http://localhost:8654';
// En un Mac con Intel, el iPhone simulado va mucho más despacio
const LENTO = process.arch === 'x64' ? 4 : 1;
const { ok, visto, fin, roto } = preparar(
  process.argv[2] === 'entra' ? 'Entrar con la cuenta en un iPhone' : 'WHIDER instalada en un iPhone'
);
const simctl = (...a) => {
  const r = orden('xcrun', ['simctl', ...a], 1500);
  if (!r.bien) throw new Error('simctl ' + a[0] + ': ' + r.texto.slice(0, 600));
  return r.texto;
};

async function prepara() {
  const sistemas = JSON.parse(simctl('list', 'runtimes', '-j')).runtimes.filter(
    (r) => r.isAvailable && r.platform === 'iOS'
  );
  visto('Sistemas', sistemas.map((r) => r.name + ' ' + r.buildversion).join(', '));
  const num = (v) => v.split('.').reduce((n, x, i) => n + Number(x) / 100 ** i, 0);
  const ios = sistemas
    .filter((r) => !process.env.IOS || (r.version + '.').startsWith(process.env.IOS + '.'))
    .sort((a, b) => num(b.version) - num(a.version))[0];
  if (!ios) throw new Error('no hay ningún iOS ' + process.env.IOS);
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
  // El teclado, en la pantalla (el del ordenador no lo tiene ningún iPhone) y sin la explicación de la primera vez
  orden('defaults', ['write', 'com.apple.iphonesimulator', 'ConnectHardwareKeyboard', '-bool', 'false']);
  simctl(
    ...['spawn', id, 'defaults', 'write', 'com.apple.keyboard.preferences'],
    ...['DidShowContinuousPathIntroduction', '-bool', 'true']
  );
  simctl('shutdown', id);
  simctl('boot', id);
  simctl('bootstatus', id, '-b');
  fs.appendFileSync(process.env.GITHUB_ENV, 'IPHONE=' + id + '\nIPHONE_ES=' + tipo.name + ' con ' + ios.name + '\n');
  ok(true, tipo.name + ' con ' + ios.name + ', en español');
  acaba(0);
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

const CARPETA = path.join(process.env.RUNNER_TEMP || '', 'iphone');
function xcode(accion, destino, solo) {
  const r = orden(
    'xcodebuild',
    [
      accion,
      '-project',
      path.join(__dirname, 'iphone/Prueba.xcodeproj'),
      '-scheme',
      'Instalar',
      '-destination',
      destino,
      '-derivedDataPath',
      path.join(CARPETA, 'dd'),
      // Con «-quiet» no dice por qué falla una prueba
      solo ? '-only-testing:Instalar/Instalar/' + solo : '-quiet'
    ],
    900 * Math.min(LENTO, 2)
  );
  const mal = r.texto
    .split('\n')
    .filter((l) => /error:/.test(l))
    .map((l) => l.replace(/^.*?error: (-\[.*?\] : (failed - )?)?/, ''));
  if (!r.bien) console.log(r.texto.slice(-6000));
  return { bien: r.bien, por: mal.join(' · ').slice(0, 1200) || (r.bien ? '' : r.texto.slice(-900)) };
}

async function compila() {
  fs.mkdirSync(CARPETA, { recursive: true });
  const c = xcode('build-for-testing', 'generic/platform=iOS Simulator');
  if (!c.bien) throw new Error('no compila: ' + c.por);
  ok(true, 'la prueba compila');
  acaba(0);
}

/** Sirve una web compilada (la de esa carpeta) y espera a que conteste */
async function sirve(carpeta, url, cuentas) {
  const web = spawn(
    'python3',
    ['-I', 'tools/servir-web.py', carpeta, new URL(url).port, ...(cuentas ? [cuentas] : [])],
    {
      cwd: RAIZ,
      stdio: 'ignore'
    }
  );
  for (let i = 0; i < 60 && !(await responde(url)); i++) await sleep(250);
  return web;
}
const responde = (url) =>
  fetch(url + '/app').then(
    (r) => r.ok,
    () => false
  );

/* ---------- Lo que se ha visto en cada paso ---------- */
const arboles = () =>
  fs
    .readdirSync(CARPETA)
    .filter((x) => /^(\d|falta).*\.txt$/.test(x))
    .map((x) => ({ x, t: fs.statSync(path.join(CARPETA, x)).mtimeMs }))
    .sort((a, b) => a.t - b.t)
    .map((f) => f.x);
const ultimas = [],
  TOQUES = path.join(CARPETA, 'toques.log');
/** Lo que le ha llegado a la página, más corto: sin los dedos que acaban en clic y con lo que se repite en una sola línea */
const resumen = (t) =>
  t
    .split('\n')
    .filter(
      (l, i, a) =>
        !/ focusin/.test(l) && !(/ touch(start|end)/.test(l) && a.slice(i, i + 9).some((x) => / click/.test(x)))
    )
    .reduce((a, l) => {
      const que = l.replace(/^[\d:.]+ /, ''),
        u = a[a.length - 1];
      if (u && u.que === que) u.veces++;
      else a.push({ l, que, veces: 1 });
      return a;
    }, /** @type {{ l: string, que: string, veces: number }[]} */ ([]))
    .map((x) => x.l + (x.veces > 1 ? ' ×' + x.veces : ''))
    .reduce((a, l) => {
      // En trozos que caben en un aviso de GitHub
      const u = a[a.length - 1];
      if (u && u.length + l.length < 3500) a[a.length - 1] = u + '\n' + l;
      else a.push(l);
      return a;
    }, /** @type {string[]} */ ([]));
/**
 * Una de las pruebas. De las que usan el teclado se cuenta qué le ha llegado a la página; si falla, además, lo último que
 * había en pantalla. aMedias(registro) dice si se ha quedado sin hacer por el simulador: entonces se repite una vez
 */
function prueba(cual, que, aMedias = (_registro) => false) {
  if (process.env.PRUEBAS && !process.env.PRUEBAS.split(/[\s,]+/).includes(cual)) return false;
  const antes = toques.lee(TOQUES).length;
  let r = xcode('test-without-building', 'id=' + process.env.IPHONE, cual);
  if (!r.bien && aMedias(toques.lee(TOQUES).slice(antes))) {
    visto('Se repite ' + cual, r.por);
    r = xcode('test-without-building', 'id=' + process.env.IPHONE, cual);
  }
  if (!ok(r.bien, que, r.por)) ultimas.push(arboles().pop());
  // Caben diez avisos por paso: si todo ha ido bien, basta el final
  if (!r.bien || /^test([2349]|6V)/.test(cual))
    resumen(toques.lee(TOQUES).slice(antes))
      .slice(r.bien && cual !== 'test6Ventanas' ? -1 : -3)
      .forEach((t, i, a) => visto('Registro de ' + cual + (a.length > 1 ? ' ' + (i + 1) : ''), t));
  return r.bien;
}
/** Las notas de la prueba y lo que había en algunas pantallas (y siempre donde ha fallado) */
function cuenta(pantallas) {
  const notas = path.join(CARPETA, 'notas.txt');
  if (fs.existsSync(notas)) visto('Notas', fs.readFileSync(notas, 'utf8'));
  const hay = arboles();
  for (const f of hay) console.log('     ' + f + ': ' + elementos(path.join(CARPETA, f)).replace(/\n/g, ' | '));
  for (const f of new Set([...pantallas.filter((x) => hay.includes(x)), ...ultimas]))
    if (f) visto(f.replace('.txt', ''), elementos(path.join(CARPETA, f)));
  // La última pantalla, para la foto del final
  if (hay.length)
    fs.copyFileSync(path.join(CARPETA, hay.pop().replace('.txt', '.png')), path.join(CARPETA, 'ultima.png'));
}
/** Lo que necesita la prueba de Xcode, que solo ve las variables que empiezan así */
const variables = (v) => {
  const todas = Object.assign({ CARPETA, LENTO: String(LENTO) }, v);
  for (const k of Object.keys(todas)) process.env['TEST_RUNNER_' + k] = todas[k];
};

async function instala() {
  fs.writeFileSync(path.join(RAIZ, 'dist/js/config.js'), 'window.WHIDER_CONFIG = { firebase: null };' + toques.codigo);
  const apunta = toques.escucha(TOQUES);
  // Dos botones que ponen el cursor en un campo: uno durante el toque y otro justo después
  fs.writeFileSync(
    path.join(RAIZ, 'dist/teclado.html'),
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Teclado</title>' +
      '<p><button onclick="c.focus()">En el toque</button><p><button onclick="setTimeout(()=>c.focus(),60)">Después</button>' +
      '<p><button onclick="c.blur()">Quitar</button><p><input id="c" aria-label="Campo">'
  );
  const web = await sirve('.', WEB);
  variables({ WEB: WEB + '/app', PORTADA: WEB + '/', CONTROL: WEB + '/teclado.html' });
  prueba('test0Teclado', 'el teclado del iPhone sale al poner el cursor durante el toque');
  prueba('test0Toques', 'cada toque es un clic, también el primero');
  prueba('test1Instalar', 'se instala con los pasos de la guía, se abre desde su icono y guarda la tarea');
  // Con la app puesta, lo demás se prueba igual aunque algo de la instalación haya fallado
  const hayIcono = fs.existsSync(path.join(CARPETA, '10-tarea.png'));
  if (hayIcono) {
    prueba(
      'test2Usar',
      'se crea una tarea con el «+», sale en el Calendario y se escribe una página larga del Cuaderno'
    );
    prueba('test3Bloques', 'en una página se ponen casillas y tablas sin que se cierre el teclado');
    prueba('test4Girado', 'con el iPhone girado, la muesca no tapa nada, y se ve lo que se escribe');
  }
  prueba('test9Safari', 'en Safari, sin instalarla, ni su barra ni el teclado tapan las de WHIDER');
  web.kill();
  for (let i = 0; i < 40 && (await responde(WEB)); i++) await sleep(250);
  if (hayIcono) prueba('test5SinConexion', 'sin conexión se abre igual, con la tarea y la página');

  apunta.kill();
  cuenta([]);
  fin(
    process.env.IPHONE_ES +
      ': se instala con los pasos de la guía, se abre desde su icono, guarda lo que se escribe, nada queda tapado (tampoco en Safari) y funciona sin conexión'
  );
}

/** Una copia de la web con las cuentas de los emuladores de Firebase y otro nombre, para que su icono no se confunda */
const EMULADOR = 'http://127.0.0.1:9099';
function conCuentas(nombre, url, mas) {
  const copia = path.join(process.env.RUNNER_TEMP, nombre);
  fs.cpSync(path.join(RAIZ, 'dist'), path.join(copia, 'dist'), { recursive: true });
  fs.copyFileSync(path.join(RAIZ, 'vercel.json'), path.join(copia, 'vercel.json'));
  const cambia = (f, fn) =>
    fs.writeFileSync(path.join(copia, 'dist', f), fn(fs.readFileSync(path.join(copia, 'dist', f), 'utf8')));
  const config = {
    firebase: {
      apiKey: 'demo-key',
      authDomain: 'demo-whider.firebaseapp.com',
      projectId: 'demo-whider',
      appId: '1:1:web:1'
    },
    requireAccount: true,
    links: { base: url },
    emulator: { auth: mas ? url : EMULADOR, firestoreHost: '127.0.0.1', firestorePort: 8085 },
    ...mas
  };
  cambia('js/config.js', () => 'window.WHIDER_CONFIG = ' + JSON.stringify(config) + ';' + toques.codigo);
  cambia('app.html', (t) =>
    t.replace(
      'name="apple-mobile-web-app-title" content="WHIDER"',
      `name="apple-mobile-web-app-title" content="${nombre}"`
    )
  );
  cambia('manifest.json', (t) => t.replace(/"(name|short_name)": "WHIDER"/g, `"$1": "${nombre}"`));
  // Lo del emulador va siempre directo a él, como /__/auth/ en la publicada
  cambia('sw.js', (t) => t.replace('(__|api)', '(__|api|emulator)'));
  return copia;
}

/**
 * Entrar con la cuenta: la ventana de Google es la de los emuladores de Firebase (y, en la web publicada, solo se mira que
 * Google enseñe su página)
 */
async function entra() {
  const cuentas = conCuentas('Cuentas', CUENTAS),
    propia = conCuentas('Propia', PROPIA, { ownAuthDomain: true });
  ventanas(path.join(cuentas, 'dist'), new URL(CUENTAS).port, toques.puerto);
  // Una cuenta que ya existe: la ventana la ofrece y se entra con un toque
  const r = await fetch(EMULADOR + '/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      postBody:
        'providerId=google.com&id_token=' +
        encodeURIComponent(JSON.stringify({ sub: 'google-1', email: 'persona@example.com', email_verified: true })),
      requestUri: 'http://localhost',
      returnSecureToken: true
    })
  });
  if (!r.ok) throw new Error('el emulador no crea la cuenta: ' + (await r.text()).slice(0, 300));
  const webs = [await sirve(cuentas, CUENTAS), await sirve(propia, PROPIA, EMULADOR)],
    apunta = toques.escucha(TOQUES);
  variables({
    CUENTAS: CUENTAS + '/app',
    PROPIA: PROPIA + '/app',
    VENTANAS: CUENTAS + '/ventanas.html',
    PUBLICADA: 'https://whider-red.vercel.app/app'
  });
  prueba(
    'test6Ventanas',
    'qué ventanas encuentran a la app que las abre desde su icono',
    (registro) => !/la app (no )?tiene la ventana/.test(registro)
  );
  // Primero desde el icono: la sesión de Safari se queda abierta, y para instalarla hace falta ver la pantalla de entrar
  prueba(
    'test7EntrarIcono',
    'desde el icono se entra con Google, se vuelve y la sesión se queda; cerrar la ventana sin entrar no lo bloquea'
  );
  prueba('test7EntrarMisma', 'con el dominio propio para entrar, desde el icono se entra en la misma ventana');
  prueba('test7EntrarSafari', 'en Safari se entra con Google y se vuelve a WHIDER');
  prueba('test8Google', 'en la web publicada, Google enseña su página para entrar');
  webs.forEach((w) => w.kill());
  apunta.kill();
  cuenta([
    '31-safari-ventana.txt',
    '34-icono-ventana.txt',
    '35-icono-cerrada.txt',
    '36-icono-dentro.txt',
    '38-google.txt'
  ]);
  fin(process.env.IPHONE_ES + ': se entra con la cuenta en Safari y desde el icono, y la sesión se queda');
}

({ prepara, compila, instala, entra })[process.argv[2]]().catch(roto);
