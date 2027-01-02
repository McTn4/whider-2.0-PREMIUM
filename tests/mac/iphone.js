/**
 * WHIDER en un iPhone (el simulador de Apple), con el sistema en español:
 *   node tests/mac/iphone.js prepara    crea y arranca un iPhone con el iOS más reciente (o el de $IOS); deja su nombre en $IPHONE
 *   node tests/mac/iphone.js compila    la prueba de Xcode (iphone/Instalar.swift)
 *   node tests/mac/iphone.js instala    la instala con los pasos de la guía, la usa desde su icono, la abre sin conexión y la usa
 *                                       en Safari sin instalar
 *   node tests/mac/iphone.js entra      entra con la cuenta, en Safari y desde el icono (con los emuladores de Firebase)
 *   node tests/mac/iphone.js ensena 1   la primera foto (FOTOS="22-compartir 25-privacidad", esas; si no, las de siempre)
 * Con PRUEBAS="test1Instalar test2Usar", solo esas.
 */
'use strict';
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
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
const { ok, visto, foto, fin, roto } = preparar(
  /^entra/.test(process.argv[2]) ? 'Entrar con la cuenta en un iPhone' : 'WHIDER instalada en un iPhone'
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

/**
 * Los elementos de la pantalla que tienen nombre, uno por línea (del «debugDescription» de Xcode). Los de la página, al final:
 * si es larga no caben todos en un aviso, y lo que la tapa (un menú o un consejo de Safari) es lo que explica un fallo
 */
function elementos(f) {
  const dentro = [];
  let pagina = -1;
  return fs
    .readFileSync(f, 'utf8')
    .split('\n')
    .map((l) => {
      const m = l.match(/^\s*(?:→)?\s*(\w+), 0x[0-9a-f]+, \{\{([-\d.]+), ([-\d.]+)\}, \{([-\d.]+), ([-\d.]+)\}\}(.*)$/),
        sangria = l.search(/\S/);
      if (sangria <= pagina) pagina = -1;
      if (pagina < 0 && m && m[1] === 'WebView') pagina = sangria;
      const t = linea(m);
      if (!t || pagina < 0) return t;
      dentro.push(t);
      return '';
    })
    .filter(Boolean)
    .concat(dentro)
    .join('\n');
}
const linea = (m) =>
  m && /label: '|identifier: '/.test(m[6]) && !/^(Other|Window)$/.test(m[1])
    ? `${m[1]} ${Math.round(+m[2])},${Math.round(+m[3])} ${Math.round(+m[4])}×${Math.round(+m[5])}` +
      m[6]
        .replace(/, (label|identifier|value|title): /g, ' $1=')
        .replace(/label=|identifier=/g, (x) => (x[0] === 'l' ? '' : '#'))
    : '';

const CARPETA = path.join(process.env.RUNNER_TEMP || '', 'iphone'),
  PEDIDO = path.join(CARPETA, 'pedido.log');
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
    (/^test0/.test(solo) ? 1500 : 900) * Math.min(LENTO, 2)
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
      stdio: 'ignore',
      env: { ...process.env, WEB_REGISTRO: PEDIDO }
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
/**
 * Lo que le ha llegado a la página, más corto: sin los dedos que acaban en clic y con lo que se repite en una sola línea. Quién
 * tiene el cursor solo se cuenta tras tocar algo, hasta que sale el teclado
 */
const resumen = (t) =>
  toques
    .porHoras(t)
    .filter((l, i, a) => {
      if (/ focus(in|out)/.test(l)) return a.slice(Math.max(0, i - 8), i).some((x) => / click/.test(x));
      if (!/ (touch(start|end)|mouse(move|down))/.test(l)) return true;
      // Hasta el siguiente toque: si no, el clic del segundo escondía que el primero no lo había hecho
      const sigue = a.slice(i + 1, i + 9),
        otro = sigue.findIndex((x) => / (TOCA|touchstart)/.test(x));
      return !(otro < 0 ? sigue : sigue.slice(0, otro)).some((x) => / click/.test(x));
    })
    .reduce((a, l) => {
      const que = l.replace(/^[\d:.]+ /, ''),
        u = a[a.length - 1];
      if (u && u.que === que) u.veces++;
      else a.push({ l, que, veces: 1 });
      return a;
    }, /** @type {{ l: string, que: string, veces: number }[]} */ ([]))
    .map((x) => x.l + (x.veces > 1 ? ' ×' + x.veces : ''));
/** En trozos que caben en un aviso de GitHub */
const trozos = (lineas) =>
  lineas.reduce((a, l) => {
    const u = a[a.length - 1];
    if (u && u.length + l.length < 3500) a[a.length - 1] = u + '\n' + l;
    else a.push(l);
    return a;
  }, /** @type {string[]} */ ([]));
/**
 * Una de las pruebas. De las que usan el teclado se cuenta qué le ha llegado a la página; si falla, además, lo último que
 * había en pantalla. aMedias(registro) dice si se ha quedado sin hacer por el simulador: entonces se repite una vez, como
 * cuando Xcode no encuentra el iPhone y no llega a empezar, no consigue abrir Safari, el iPhone no le contesta qué hay en
 * pantalla (o qué apps hay abiertas), no llega a hacer un toque en el tiempo que se da, mide Safari a un tercio de su tamaño y
 * toca donde no es, o no ve un menú que está abierto; cuando Safari, recién creado el iPhone, tiene la primera página y no
 * empieza a leerla; cuando Safari, recién abierto, anula el primer toque (toques.anulado); o cuando a la página no le llega ni el
 * dedo del toque en «Omitir» (con el dedo y sin clic, es un fallo; lo mismo mira aMedias en «Continuar con Google»). Se dice siempre
 */
const SIMULADOR =
  /Unable to find a device|Timed out while (evaluating UI query|synthesizing event)|Failed to (launch com\.apple\.mobilesafari|get list of active applications: .*Timeout)|Xcode mide Safari a un tercio/;
function prueba(cual, que, aMedias = (_registro) => false) {
  if (process.env.PRUEBAS && !process.env.PRUEBAS.split(/[\s,]+/).includes(cual)) return false;
  const antes = toques.lee(TOQUES).length,
    yaPedido = toques.lee(PEDIDO).length,
    registro = () => toques.lee(TOQUES).slice(antes);
  let r = xcode('test-without-building', 'id=' + process.env.IPHONE, cual);
  const suyo = () =>
    toques.menuSinVer(registro()) ||
    toques.sinDedo(registro(), 'Omitir') ||
    toques.anulado(registro()) ||
    (!yaPedido && toques.sinLeer(toques.lee(PEDIDO))) ||
    aMedias(registro());
  if (!r.bien && (SIMULADOR.test(r.por) || suyo())) {
    visto('Se repite ' + cual, r.por, 'warning', true);
    orden('sleep', ['10']);
    r = xcode('test-without-building', 'id=' + process.env.IPHONE, cual);
  }
  if (!ok(r.bien, que, r.por)) ultimas.push(arboles().pop());
  // Si se llegó a pedir la app (o, con el dominio propio para entrar, la página de Google), y si contestó
  const pedido = toques
    .lee(PEDIDO)
    .slice(yaPedido)
    .split('\n')
    .filter((l) => /emulator|googleapis|firebase\.js|\/app\b|sw\.js/.test(l));
  if (!r.bien && pedido.length) visto('Lo pedido en ' + cual, pedido.slice(-45).join('\n'), 'warning');
  // Caben diez avisos de cada tipo por paso: si todo ha ido bien, basta el final, y de las que escriben
  if (!r.bien || /^test([236]|4Gir|9(Saf|Cam))/.test(cual))
    trozos(resumen(registro()))
      .slice(r.bien && !/^test6/.test(cual) ? -1 : -3)
      .forEach((t, i, a) => visto('Registro de ' + cual + (a.length > 1 ? ' ' + (i + 1) : ''), t));
  return r.bien;
}
/** Las notas de la prueba y lo que había en algunas pantallas (y siempre donde ha fallado) */
function cuenta(pantallas) {
  const notas = path.join(CARPETA, 'notas.txt');
  // Como advertencia: de los avisos corrientes caben diez, y ya los gastan los registros
  if (fs.existsSync(notas)) visto('Notas', fs.readFileSync(notas, 'utf8'), 'warning');
  const hay = arboles();
  for (const f of hay) console.log('     ' + f + ': ' + elementos(path.join(CARPETA, f)).replace(/\n/g, ' | '));
  for (const f of new Set([...pantallas.filter((x) => hay.includes(x)), ...ultimas]))
    if (f)
      visto(
        f.replace('.txt', ''),
        elementos(path.join(CARPETA, f)) || '(nada) ' + fs.readFileSync(path.join(CARPETA, f), 'utf8').slice(0, 900),
        'warning'
      );
  // La última pantalla, para la foto del final
  if (hay.length)
    fs.copyFileSync(path.join(CARPETA, hay.pop().replace('.txt', '.png')), path.join(CARPETA, 'ultima.png'));
}
/**
 * Una de las fotos: las de lo que ha fallado y, de las pedidas (o las de siempre), las que quepan hasta cinco; al final, la última.
 * Cada una va en su paso: son seis avisos de los diez que caben en él, y en todo el trabajo caben cincuenta
 */
async function ensena() {
  const deSiempre =
    '12-nueva 15-pagina 21-girado-teclado 22-compartir 25-privacidad 33-icono-pagina 34-icono-ventana 36-icono-dentro 38-google';
  const fallos = arboles()
    .filter((x) => /^falta/.test(x))
    .map((x) => x.replace('.txt', ''));
  const f = [...new Set(fallos.slice(0, 4).concat((process.env.FOTOS || deSiempre).split(/[\s,]+/)))]
    .filter((x) => fs.existsSync(path.join(CARPETA, x + '.png')))
    .slice(0, 5)
    .concat(fs.existsSync(path.join(CARPETA, 'ultima.png')) ? 'ultima' : [])[Number(process.argv[3]) - 1];
  if (f) foto(f + '.png', path.join(CARPETA, f + '.png'));
  acaba(0);
}
/** Lo que necesita la prueba de Xcode, que solo ve las variables que empiezan así */
const variables = (v) => {
  const todas = Object.assign({ CARPETA, LENTO: String(LENTO) }, v);
  for (const k of Object.keys(todas)) process.env['TEST_RUNNER_' + k] = todas[k];
};

/** Los archivos con ese nombre que han quedado en el disco del iPhone, en Archivos o en las descargas de Safari */
const enElDisco = (nombre) =>
  orden('find', [
    path.join(os.homedir(), 'Library/Developer/CoreSimulator/Devices', process.env.IPHONE, 'data/Containers'),
    ...['-name', nombre, '-newer', path.join(CARPETA, 'dd'), '-not', '-path', '*/tmp/*']
  ])
    .texto.split('\n')
    .filter((f) => /\.json$/.test(f));
/** La copia tiene que estar entera: con esa tarea, si se ha creado */
function copiaGuardada(donde, tarea) {
  const hay = enElDisco('whider-copia-*'),
    tareas = hay.map((f) => {
      try {
        return JSON.parse(fs.readFileSync(f, 'utf8')).tasks.map((t) => t.text);
      } catch (e) {
        return null;
      }
    });
  visto(
    'En el disco del iPhone',
    hay
      .map((f, i) => f.replace(/^.*Containers/, '') + ': ' + (tareas[i] ? tareas[i].join(', ') : 'NO SE LEE'))
      .join('\n') || 'nada'
  );
  ok(
    tareas.some((t) => t && (!tarea || t.includes(tarea))),
    'la copia ' + donde + ' tiene las tareas'
  );
}

async function instala() {
  fs.writeFileSync(
    path.join(RAIZ, 'dist/js/config.js'),
    `window.WHIDER_CONFIG = { firebase: null, links: { base: '${WEB}' } };` + toques.codigo
  );
  // Estas páginas de la web también cuentan qué les llega (con ?sin=registro, no: por si contarlo cambia lo que hace Safari)
  for (const pagina of ['index.html', 'i/index.html', 'cuenta/index.html']) {
    const f = path.join(RAIZ, 'dist', pagina),
      html = fs.readFileSync(f, 'utf8');
    if (!html.includes('</body>')) throw new Error(pagina + ' no tiene dónde poner el registro');
    fs.writeFileSync(
      f,
      html.replace(
        '</body>',
        () => `<script>if (!/sin=registro/.test(location.search))${toques.codigo}</script></body>`
      )
    );
  }
  const apunta = toques.escucha(TOQUES);
  fs.writeFileSync(path.join(RAIZ, 'dist/teclado.html'), `${toques.teclado}<script>${toques.codigo}</script>`);
  fs.writeFileSync(path.join(RAIZ, 'dist/ficheros.html'), toques.archivos);
  fs.writeFileSync(path.join(RAIZ, 'dist/cambios.html'), toques.cambios);
  fs.writeFileSync(path.join(RAIZ, 'dist/quieta.html'), `${toques.quieta}<script>${toques.codigo}</script>`);
  // Con su manifiesto, como WHIDER: sin él, iOS pone una barra con «Cerrar» en lo que se abre desde el icono
  const ficheros = { name: 'Ficheros', id: 'ficheros', start_url: '/ficheros.html', scope: '/', display: 'standalone' };
  fs.writeFileSync(path.join(RAIZ, 'dist/ficheros.json'), JSON.stringify(ficheros));
  const web = await sirve('.', WEB);
  variables({
    WEB: WEB + '/app',
    PORTADA: WEB + '/',
    INVITACION: WEB + '/i/',
    CUENTA: WEB + '/cuenta/',
    CONTROL: WEB + '/teclado.html',
    CAMBIOS: WEB + '/cambios.html',
    QUIETA: WEB + '/quieta.html',
    ARCHIVOS: WEB + '/ficheros.html'
  });
  // Un experimento, solo si se pide: con otro iOS puede cambiar lo que pasa con la app al descargar
  if (/test6Archivos/.test(process.env.PRUEBAS || ''))
    prueba('test6Archivos', 'qué hace iOS con una descarga y con otra página, desde el icono');
  if (/test6Descargas/.test(process.env.PRUEBAS || '')) {
    prueba('test6Descargas', 'qué hace Safari con una descarga que se acepta más tarde');
    const hay = ['prueba.json', 'suelta.json'].map((n) => n + ': ' + (enElDisco(n).length ? 'descargado' : 'NO ESTÁ'));
    visto('Descargas aceptadas más tarde', hay.join('\n'));
  }
  if (/test0Cambios/.test(process.env.PRUEBAS || '')) {
    const antes = toques.lee(TOQUES).length;
    prueba('test0Cambios', 'qué toques pierde Safari si una página cualquiera cambia mientras el dedo está puesto');
    const cuenta =
      toques
        .lee(TOQUES)
        .slice(antes)
        .match(/cambios ({.*})/g) || [];
    visto('Toques con cambios', (cuenta.pop() || 'nada').replace(/},/g, '\n'));
  }
  // Otro: los toques en la portada, uno por uno. Lo que le llega a ella y lo que se le pide a la web
  if (/test0Portada/.test(process.env.PRUEBAS || '')) {
    const antes = toques.lee(TOQUES).length,
      yaPedido = toques.lee(PEDIDO).length;
    prueba('test0Portada', 'cada toque en «Abrir WHIDER» de la portada abre la app');
    const cada = toques
      .porHoras(toques.lee(TOQUES).slice(antes) + '\n' + toques.lee(PEDIDO).slice(yaPedido))
      .filter((l) =>
        / (caso \d+|TOCA|touch\w+|click|contextmenu|pagehide|toque sin clic|parada|---|(pide GET|contesta \d+ a) \/app(\.html)?(\?|$))/.test(
          l
        )
      );
    for (const t of trozos(cada)) visto('Toques en la portada', t, 'notice', true);
  }
  // Y otros: qué toques se pierden con Safari recién abierto y el Mac lento, en otra web y en WHIDER, con sonido y sin él; y qué
  // toques se pierden en un enlace, con la vista previa de Safari y sin ella
  for (const [cual, que, titulo] of [
    [
      'test0Primero',
      'se hacen los toques con Safari recién abierto, con el Mac libre y con el Mac lento',
      'Toques con Safari recién abierto'
    ],
    [
      'test0Espera',
      'se da el primer toque con la página abierta desde hace 20 segundos',
      'El primer toque, a los 20 segundos'
    ],
    ['test0Enlace', 'se hacen en un enlace toques cada vez más largos', 'Toques en un enlace'],
    ['test0PrimerEnlace', 'se toca un enlace con Safari recién abierto y el Mac lento', 'El primer toque en un enlace'],
    ['test0Seguidos', 'se toca un enlace muchas veces, con el Mac libre y con el Mac lento', 'Toques en un enlace']
  ]) {
    experimento(cual, que, titulo);
  }
  // Y este, cada vez en un iPhone recién creado: copias de este, que no ha abierto nada todavía
  experimento(
    'test0Consejo',
    'se toca la página con el consejo de Safari en la pantalla',
    'Con el consejo de Safari',
    (una) => {
      const este = process.env.IPHONE;
      simctl('shutdown', este);
      for (const n of [1, 2, 3, 4]) {
        const otro = simctl('clone', este, 'WHIDER ' + n)
          .split('\n')
          .pop()
          .trim();
        simctl('boot', otro);
        simctl('bootstatus', otro, '-b');
        process.env.IPHONE = otro;
        una();
        simctl('shutdown', otro);
      }
      process.env.IPHONE = este;
      simctl('boot', este);
      simctl('bootstatus', este, '-b');
    }
  );
  prueba('test0Teclado', 'el teclado del iPhone sale al poner el cursor durante el toque', (registro) =>
    toques.sinDedo(registro, 'En el toque')
  );
  entradas(
    'test0Teclados',
    'se pone el cursor durante el toque muchas veces seguidas',
    toques.teclados,
    'El teclado, muchas veces'
  );
  // Si a la página no le ha llegado ni el dedo, el toque se lo ha quedado Safari, recién estrenado: se repite
  prueba('test0Toques', 'cada toque es un clic, también el primero', (registro) => {
    const primera = registro.split('sin=sonido')[0];
    return !/ (touchstart|click)/.test(primera) || toques.sinDedo(primera, 'Continuar');
  });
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
    if (prueba('test4Guardar', '«Guardar una copia» la deja en Archivos y se vuelve a la app'))
      copiaGuardada('de Archivos', 'Regar las plantas');
    prueba('test4Paginas', 'de la política de privacidad se vuelve a la app');
    const copiado = (que, debe) => {
      const t = simctl('pbpaste', process.env.IPHONE).trim();
      visto('En el portapapeles del iPhone', t);
      ok(debe.test(t), que + ' llega al portapapeles del iPhone');
    };
    if (prueba('test4CopiarTarea', 'en una tarea se toca «Copiar el texto»')) copiado('la tarea', /^Regar las plantas/);
    if (prueba('test4CopiarBloque', 'en una línea del Cuaderno se toca «Copiar»')) copiado('la línea', /^Dato 3$/);
    // Como si se hubiera copiado en otra app. Otra web: con «localhost» sería una página de la propia WHIDER
    execFileSync('xcrun', ['simctl', 'pbcopy', process.env.IPHONE], {
      input: `[las entradas](${WEB.replace('localhost', '127.0.0.1')}/privacidad/)`
    });
    prueba('test4Enlace', '«Pegar debajo» pone lo copiado en otra app, y un enlace se abre al tocarlo');
  }
  const compra = prueba(
    'test9Safari',
    'en Safari, sin instalarla, ni su barra ni el teclado tapan las de WHIDER',
    (registro) => toques.sinDedo(registro, 'Abrir WHIDER')
  );
  prueba('test9Mensaje', 'manteniendo pulsado un mensaje de un chat sale su menú, y se puede elegir en él');
  prueba('test9Campos', 'en Safari, al tocar un campo con la letra pequeña la página no se amplía');
  const yaTocado = toques.lee(TOQUES).length;
  if (
    prueba('test9Cambios', 'en Safari se completan tareas y se cambia de sección mientras no paran de llegar cambios')
  ) {
    const perdidos = toques.sinClic(toques.lee(TOQUES).slice(yaTocado));
    ok(!perdidos.length, 'ningún toque se pierde aunque llegue un cambio con el dedo puesto', perdidos.join('\n'));
  }
  if (prueba('test9Guardar', 'en Safari, la copia se descarga'))
    copiaGuardada('descargada en Safari', compra && 'Comprar pan');
  prueba('test9Invitacion', 'en Safari, el enlace de una invitación abre WHIDER');
  web.kill();
  for (let i = 0; i < 40 && (await responde(WEB)); i++) await sleep(250);
  if (hayIcono) prueba('test5SinConexion', 'sin conexión se abre igual, con la tarea y la página');

  const ampliada = toques
    .lee(TOQUES)
    .split('\n')
    .filter((l) => / ampliada /.test(l));
  ok(!ampliada.length, 'en todo el recorrido, el iPhone no amplía la página', ampliada.slice(0, 6).join('\n'));
  apunta.kill();
  // Entera caben justo sus avisos: lo que había en cada pantalla, solo si se piden unas pruebas
  cuenta(
    process.env.PRUEBAS
      ? [0, 1, 2, 3, 4]
          .map((i) => `60-ficheros-${i}.txt`)
          .concat(
            '22-compartir.txt',
            '23-archivos.txt',
            '24-guardada.txt',
            '25-privacidad.txt',
            '45-safari-pregunta.txt'
          )
      : []
  );
  fin(
    process.env.IPHONE_ES +
      ': se instala con los pasos de la guía, se abre desde su icono, guarda lo que se escribe, nada queda tapado (tampoco en Safari) y funciona sin conexión'
  );
}

/** Un experimento con los toques, solo si se pide: de cada caso, cuántos son un clic; y lo que les pasa a los que no */
function experimento(cual, que, titulo, hazla = (una) => una()) {
  if (!(process.env.PRUEBAS || '').split(/[\s,]+/).includes(cual)) return;
  const antes = toques.lee(TOQUES).length;
  hazla(() => prueba(cual, que));
  const casos = toques.porCasos(toques.lee(TOQUES).slice(antes));
  for (const t of trozos(casos.cuenta)) visto(titulo, t, 'notice', true);
  for (const t of trozos(casos.sueltos).slice(0, 5)) visto('Los que no son un clic', t, 'warning', true);
}

/** Otro, también solo si se pide: entrar con la cuenta muchas veces seguidas. Cada vez, lo que se tarda; y enteras, las lentas */
function entradas(cual, que, lee = toques.entradas, titulo = 'Entrar muchas veces') {
  if (!(process.env.PRUEBAS || '').split(/[\s,]+/).includes(cual)) return;
  const antes = toques.lee(TOQUES).length,
    yaPedido = toques.lee(PEDIDO).length;
  prueba(cual, que);
  const casos = lee(toques.lee(TOQUES).slice(antes) + '\n' + toques.lee(PEDIDO).slice(yaPedido));
  for (const t of trozos(casos.cuenta)) visto(titulo, t, 'notice', true);
  for (const t of trozos(casos.lentas).slice(0, 8)) visto('Las que tardan', t, 'warning', true);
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
  // Desde el icono no se abre con «?como=vuelta»: lo dice la configuración
  const icono = /test0VueltaIcono(Sin)?/.exec(process.env.PRUEBAS || '') || [],
    opciones = icono[0] ? `window.TOQUES = 'como=vuelta${icono[1] ? '&sin=trabajador' : ''}';` : '';
  cambia('js/config.js', () => 'window.WHIDER_CONFIG = ' + JSON.stringify(config) + ';' + opciones + toques.codigo);
  cambia('app.html', (t) =>
    t.replace(
      'name="apple-mobile-web-app-title" content="WHIDER"',
      `name="apple-mobile-web-app-title" content="${nombre}"`
    )
  );
  cambia('manifest.json', (t) => t.replace(/"(name|short_name)": "WHIDER"/g, `"$1": "${nombre}"`));
  // Lo del emulador va siempre directo a él, como /__/auth/ en la publicada
  const mide = /test0(Vuelta|Fuera)/.test(process.env.PRUEBAS || '') ? toques.trabajador : '';
  cambia('sw.js', (t) => t.replace('(__|api)', '(__|api|emulator)') + mide);
  return copia;
}

const sinAdornos = (html) => html.replace(/<link href="https:[^>]*>|<script src="https:[^>]*><\/script>/g, '');
/**
 * Los emuladores de Firebase y, con ellos en marcha, entra(). Esperan un minuto a arrancar, y en un Mac muy cargado no llegan: si
 * la prueba no ha empezado, se intenta otra vez
 */
const EMPEZADA = path.join(CARPETA, 'empezada');
async function entrar() {
  // Si la misma cuenta le llega dos veces a la app (aquí, cuando todo va tan lento que la prueba toca otra vez), el marco del
  // emulador saca un aviso que deja parada a WHIDER y en blanco la ventana. El de Google, el de la web publicada, no tiene ninguno
  const marco = path.join(RAIZ, 'node_modules/firebase-tools/lib/emulator/auth/handlers.js');
  fs.writeFileSync(marco, fs.readFileSync(marco, 'utf8').replace(/\balert\(/g, 'console.log('));
  // Y su ventana de cuentas pide unos adornos a otras webs: hasta que contestan (y a veces no lo hacen) no atiende ningún toque
  const ventana = path.join(RAIZ, 'node_modules/firebase-tools/lib/emulator/auth/widget_ui.js');
  fs.writeFileSync(ventana, sinAdornos(fs.readFileSync(ventana, 'utf8')));
  for (let quedan = 2; ; quedan--) {
    let texto = '';
    const p = spawn(
      'npx',
      'firebase emulators:exec --only auth,firestore --project demo-whider'
        .split(' ')
        .concat('node tests/mac/iphone.js entra'),
      { cwd: RAIZ, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    for (const s of [p.stdout, p.stderr])
      s.on('data', (d) => {
        process.stdout.write(d);
        texto = (texto + d).slice(-3000);
      });
    const codigo = await new Promise((r) => p.on('close', r));
    if (!codigo || fs.existsSync(EMPEZADA)) return acaba(codigo ? 1 : 0);
    if (!quedan) throw new Error('los emuladores de Firebase no arrancan: ' + texto);
    visto('Los emuladores no arrancan y se intenta otra vez', texto, 'warning', true);
    await sleep(15000);
  }
}

/**
 * Entrar con la cuenta: la ventana de Google es la de los emuladores de Firebase (y, en la web publicada, solo se mira que
 * Google enseñe su página)
 */
async function entra() {
  fs.mkdirSync(CARPETA, { recursive: true });
  fs.writeFileSync(EMPEZADA, '');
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
    PUBLICADA: 'https://whider.com/app'
  });
  // Un experimento, solo si se pide: con otro iOS puede cambiar lo que una ventana ve de la app que la abre
  if (/test6Ventanas/.test(process.env.PRUEBAS || ''))
    prueba(
      'test6Ventanas',
      'qué ventanas encuentran a la app que las abre desde su icono',
      (registro) => !/la app (no )?tiene la ventana/.test(registro)
    );
  // Otro: alguna vez, al primer toque en «Continuar con Google», el iPhone le ha quitado el dedo a la página (touchcancel)
  experimento(
    'test0Google',
    'se toca «Continuar con Google» muchas veces, con Safari recién abierto',
    'El primer toque para entrar'
  );
  // Y otro: una vez, al volver de Google en Safari, la red de la página se quedó parada más de un minuto («Sin conexión»)
  entradas('test0Vuelta', 'se entra con Google muchas veces seguidas desde Safari');
  entradas('test0VueltaSin', 'se entra con Google muchas veces seguidas desde Safari, sin el service worker');
  entradas('test0VueltaIcono', 'se entra con Google muchas veces seguidas desde el icono');
  entradas('test0VueltaIconoSin', 'se entra con Google muchas veces seguidas desde el icono, sin el service worker');
  // ¿Y si se sale de Safari un rato y se vuelve?
  for (const [cual, con] of [
    ['test0Fuera', ''],
    ['test0FueraSin', ', sin el service worker']
  ])
    entradas(cual, 'se sale de Safari y se vuelve muchas veces' + con, toques.salidas, 'Salir de Safari y volver');
  // Primero desde el icono: la sesión de Safari se queda abierta, y para instalarla hace falta ver la pantalla de entrar. (Si a la
  // página no le llega ni el dedo, el toque se lo ha quedado el simulador, como con «Omitir»)
  prueba(
    'test7EntrarIcono',
    'desde el icono se entra con Google, se vuelve y la sesión se queda; cerrar la ventana sin entrar no lo bloquea',
    (registro) => toques.sinDedo(registro, 'Continuar con Google')
  );
  prueba('test7EntrarMisma', 'con el dominio propio para entrar, desde el icono se entra en la misma ventana');
  prueba('test7EntrarSafari', 'en Safari se entra con Google y se vuelve a WHIDER');
  prueba('test8Google', 'en la web publicada, Google enseña su página para entrar');
  webs.forEach((w) => w.kill());
  apunta.kill();
  cuenta([
    '33-icono-pagina.txt',
    '34-icono-ventana.txt',
    '35-icono-sin-google.txt',
    '35-icono-cerrada.txt',
    '36-icono-dentro.txt',
    '38-google.txt'
  ]);
  fin(process.env.IPHONE_ES + ': se entra con la cuenta en Safari y desde el icono, y la sesión se queda');
}

({ prepara, compila, instala, entrar, entra, ensena })[process.argv[2]]().catch(roto);
