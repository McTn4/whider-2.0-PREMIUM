/**
 * WHIDER descargada con el navegador en un Mac: ¿puede abrirla quien sigue los pasos de la portada?
 *
 * La app no lleva la firma de pago de Apple, así que macOS no la abre hasta que se permite en Ajustes del Sistema →
 * Privacidad y seguridad. Hace lo mismo que esa persona, mirando la pantalla y pulsando en ella:
 *  - la abre y comprueba que macOS la frena con ese aviso, y no con «está dañada», que no deja abrirla de ningún modo;
 *  - la permite en Ajustes del Sistema y comprueba que se abre (en los Mac con Intel de GitHub, «Ajustes del Sistema» no
 *    enseña su ventana: ahí se le quita la marca de descargada y se comprueba que la versión para Intel funciona);
 *  - comprueba que la portada llama a cada sitio como lo llama macOS, en español y en inglés.
 *
 * Solo para un Mac de usar y tirar (los de GitHub): crea una cuenta de administración para poder escribir su contraseña.
 * Uso: node tests/mac/descarga.js <WHIDER-mac-….dmg>
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { preparar, orden, pantalla, sleep, TMP } = require('./_mac');

const DMG = path.resolve(process.argv[2] || '');
const APP = '/Applications/WHIDER.app';
const CUENTA = 'prueba';
const CLAVE = 'whider-prueba';
const { ok, visto, foto, fin, roto } = preparar('WHIDER descargada en un Mac');
const abierta = () => orden('pgrep', ['-f', APP + '/Contents/MacOS/WHIDER']).bien;

/* ---------- La portada llama a cada sitio como macOS ---------- */
// Los textos de macOS en cada idioma, de sus propios archivos
const NOMBRES = `
import plistlib, glob, json
out = {'en': [], 'es': []}
otros = {}
for s in ['/System/Library/ExtensionKit/Extensions/SecurityPrivacyExtension.appex', '/System/Library/CoreServices/CoreServicesUIAgent.app', '/System/Applications/System Settings.app']:
    for f in glob.glob(s + '/Contents/**/*.loctable', recursive=True):
        try: d = plistlib.load(open(f, 'rb'))
        except Exception: continue
        en, es = d.get('en') or {}, d.get('es') or {}
        for k, v in en.items():
            if v in ('Done', 'OK', 'Move to Trash', 'Move to Bin') and isinstance(es.get(k), str): otros[v] = sorted(set(otros.get(v, []) + [es[k]]))
            if v in ('Open Anyway', 'Privacy & Security', 'System Settings') and isinstance(es.get(k), str):
                if v not in out['en']: out['en'].append(v)
                if es[k] not in out['es']: out['es'].append(es[k])
print(json.dumps([out, otros], ensure_ascii=False))
`;
function nombres() {
  const f = path.join(TMP, 'nombres.py');
  fs.writeFileSync(f, NOMBRES);
  const [n, otros] = JSON.parse(orden('python3', ['-I', f]).texto);
  visto('Como lo llama macOS', JSON.stringify(n) + '\nOtros botones de esos avisos: ' + JSON.stringify(otros));
  for (const [idioma, html] of [
    ['es', 'sitio/index.html'],
    ['en', 'sitio/en/index.html']
  ]) {
    const portada = fs.readFileSync(path.join(__dirname, '../..', html), 'utf8').replace(/&amp;/g, '&');
    ok(
      n[idioma].length >= 3 && n[idioma].every((t) => portada.includes(t)),
      'la portada en «' + idioma + '» usa los nombres de macOS (' + n[idioma].join(', ') + ')',
      n[idioma].filter((t) => !portada.includes(t))
    );
  }
}

(async () => {
  const version = orden('sw_vers', ['-productVersion']).texto + ' ' + os.arch();
  nombres();
  orden('sudo', ['spctl', '--global-enable']);
  const estado = orden('spctl', ['--status']).texto;
  ok(/enabled/.test(estado), 'macOS revisa las apps descargadas', estado);
  const { png, mira, texto, espera, pulsa, baja, teclea } = pantalla();

  /* ---------- Descargada con Safari y arrastrada a Aplicaciones con el Finder ---------- */
  orden('xattr', [
    '-w',
    'com.apple.quarantine',
    '0083;' + Math.floor(Date.now() / 1000).toString(16) + ';Safari;' + orden('uuidgen', []).texto,
    DMG
  ]);
  const vol = orden('hdiutil', ['attach', DMG, '-nobrowse']).texto.match(/\/Volumes\/[^\n]+/);
  if (!vol) throw new Error('no se abre el .dmg');
  const copia = orden('osascript', [
    '-e',
    'tell application "Finder" to duplicate (POSIX file "' +
      vol[0].trim() +
      '/WHIDER.app" as alias) to (POSIX file "/Applications" as alias) with replacing'
  ]);
  const marca = orden('xattr', ['-p', 'com.apple.quarantine', APP]);
  if (!ok(marca.bien, 'WHIDER está en Aplicaciones, marcada como descargada', copia.texto + ' ' + marca.texto))
    return fin('');

  /* ---------- Se abre como una persona ---------- */
  orden('open', [APP]);
  // En un Mac con Intel recién encendido puede tardar más de un minuto
  let l = await espera(/not opened|verify|malware|damaged/i, 240);
  visto('1. Al abrirla', texto(l));
  ok(!abierta(), 'macOS no la abre a la primera');
  ok(
    /could not verify|malware/i.test(texto(l)) && !/damaged/i.test(texto(l)),
    'y lo dice con el aviso que se puede permitir, no con «está dañada»',
    texto(l).slice(0, 600)
  );
  const listo = l.find((x) => /^(Done|OK)$/i.test(x.t.trim()));
  if (listo) pulsa(listo);
  else teclea('key code 53');
  await sleep(1500);

  /* ---------- Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente ---------- */
  const LISTA = /Appearance|Bluetooth|Accessibility|Notifications|Wallpaper/;
  const ventanas = () =>
    orden('osascript', [
      '-e',
      'tell application "System Events" to tell process "System Settings" to get {name, position, size} of windows'
    ]).texto;
  // En los Mac de GitHub puede quedarse abierta sin enseñar su ventana: se cierra y se vuelve a abrir, ya en su apartado
  for (let i = 0; i < 4 && !LISTA.test(texto(l)); i++) {
    if (i) orden('killall', ['System Settings']);
    await sleep(i ? 2000 : 0);
    if (i % 2) orden('open', ['x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension']);
    else orden('open', ['-a', 'System Settings']);
    l = await espera(LISTA, 40);
    console.log('     ventanas: ' + ventanas());
  }
  visto('2. Ajustes del Sistema', texto(l) + '\n' + ventanas());
  // El apartado está en la lista de la izquierda, más abajo
  const apartado = () => l.filter((x) => /Privacy & Security/i.test(x.t)).sort((a, b) => a.x - b.x)[0];
  for (let i = 0; i < 5 && !apartado(); i++) {
    const s = l.find((x) => LISTA.test(x.t));
    if (!s) break;
    baja(s, 6);
    await sleep(1200);
    l = mira();
  }
  if (!LISTA.test(texto(l)) && os.arch() === 'x64') {
    orden('killall', ['System Settings']);
    orden('xattr', ['-dr', 'com.apple.quarantine', APP]);
    orden('open', [APP]);
    l = await espera(/Continuar|Continue/, 90);
    visto('3. Sin la marca de descargada', texto(l));
    if (
      !ok(
        abierta() && /WHIDER/.test(texto(l)) && /Continuar|Continue/.test(texto(l)),
        'la app para Intel se abre y enseña su bienvenida',
        texto(l).slice(0, 600)
      )
    )
      foto('al final', png);
    return fin(
      'macOS ' +
        version +
        ': la frena con el aviso que se puede permitir. Este Mac no enseña Ajustes del Sistema: permitirla se comprueba en los otros. La app para Intel se abre'
    );
  }
  if (!ok(!!apartado(), 'en Ajustes del Sistema está «Privacy & Security»', texto(l).slice(0, 900))) {
    foto('ajustes', png);
    return fin('');
  }
  const lado = apartado();
  pulsa(lado);
  l = await espera(/FileVault|Location Services|Lockdown|Allow applications|Open Anyway/i, 60);
  // El botón está al final del apartado, en la parte derecha de la ventana
  const [vx, vy, ancho, alto] = (/(\d+), (\d+), (\d+), (\d+)/.exec(ventanas()) || []).slice(1).map(Number);
  const derecha = ancho ? { x: vx + ancho * 0.65, y: vy + alto * 0.6 } : { x: lado.x + 420, y: lado.y - 60 };
  for (let i = 0; i < 12 && !/Open Anyway/i.test(texto(l)); i++) {
    baja(derecha, 12);
    await sleep(1200);
    l = mira();
  }
  visto('3. En Privacidad y seguridad', texto(l));
  const boton = l.find((x) => /Open Anyway/i.test(x.t));
  if (!ok(!!boton, 'en Privacidad y seguridad sale el botón para permitirla', texto(l).slice(0, 900))) {
    foto('ajustes', png);
    return fin('');
  }

  // Pide la contraseña de quien administra el Mac: aquí, la de una cuenta hecha para la prueba
  const creada = orden('sudo', ['sysadminctl', '-addUser', CUENTA, '-password', CLAVE, '-admin']).texto;
  // Creada así, vale para entrar, pero esa pregunta la rechaza («ODErrorCredentialsMethodNotSupported»): la contraseña no queda
  // guardada como la de las cuentas normales hasta que se le pone otra vez
  const puesta = orden('sudo', ['dscl', '.', '-passwd', '/Users/' + CUENTA, CLAVE]).texto;
  const quien = (c) => {
    const t = orden('dscl', ['.', '-read', '/Users/' + c, 'GeneratedUID', 'AuthenticationAuthority']).texto;
    return [
      c,
      (/GeneratedUID: (\S+)/.exec(t) || [])[1],
      ...['ShadowHash', 'SecureToken'].filter((x) => t.includes(x))
    ].join(' ');
  };
  visto(
    'Las cuentas',
    [
      creada.split('\n').slice(-2).join(' ') + ' · ' + puesta,
      'vale: ' + orden('dscl', ['.', '-authonly', CUENTA, CLAVE], 20).bien,
      quien(CUENTA),
      quien(os.userInfo().username)
    ].join('\n')
  );
  pulsa(boton);
  // Lo pregunta otra vez, con «Trasladar a la papelera» destacado: hay que volver a pulsar «Abrir igualmente»
  const CONTRASENA = /(?<!Login )password(?!s)/i; // «Login Password» y «AutoFill & Passwords» están en la lista de la izquierda
  l = await espera(/Move to (Trash|Bin)/i, 40);
  visto('4. Al pulsarlo', texto(l));
  const papelera = l.find((x) => /Move to (Trash|Bin)/i.test(x.t));
  if (papelera) {
    const lejos = (x) => Math.abs(x.y - papelera.y) + Math.abs(x.x - papelera.x);
    const otra = l.filter((x) => /Open Anyway/i.test(x.t)).sort((a, b) => lejos(a) - lejos(b))[0];
    pulsa(otra);
    l = await espera(CONTRASENA, 40);
    visto('5. Al confirmarlo', texto(l));
    foto('pide la contraseña', png);
  }
  if (CONTRASENA.test(texto(l))) {
    // El cursor está en la contraseña y encima sale el nombre de quien usa el Mac: se cambia por el de la cuenta de la prueba
    for (const t of [
      'key code 48 using shift down',
      'keystroke "a" using command down',
      'keystroke "' + CUENTA + '"',
      'key code 48',
      'keystroke "' + CLAVE + '"',
      'key code 36'
    ]) {
      teclea(t);
      await sleep(400);
    }
    for (let i = 0; i < 25 && !abierta(); i++) await sleep(1000);
  }
  if (!abierta()) {
    const registro = orden('log', [
      'show',
      '--last',
      '3m',
      '--info',
      '--debug',
      '--style',
      'compact',
      '--predicate',
      'process IN {"authd", "coreauthd", "coreautha", "opendirectoryd", "SecurityPrivacyExtension", "syspolicyd"}'
    ]).texto.split('\n');
    const lineas = (re, cuantas) =>
      registro
        .filter((x) => re.test(x))
        .slice(-cuantas)
        .map((x) => x.slice(11, 330))
        .join('\n');
    visto('Qué permiso pide', lineas(/authd\[.*(right|rule|evaluat|engine|"(system|com\.apple)\.)/i, 22));
    visto(
      'Qué contesta a la contraseña',
      lineas(/Verified password|Authentication failed|MechanismUI|UI event|username|userName/i, 16)
    );
    visto(
      'Los permisos de macOS',
      orden('sudo', ['sqlite3', '/var/db/auth.db', 'select name from rules'])
        .texto.split('\n')
        .filter((x) => /secur|gatek|assess|polic|preferences$|notari|quaran/i.test(x))
        .join(' ')
    );
  }
  await sleep(8000);
  l = mira();
  visto('6. Después', texto(l));
  if (!ok(abierta(), 'permitida ahí, WHIDER se abre', texto(l).slice(0, 600))) foto('al final', png);
  ok(/WHIDER/.test(texto(l)) && /Continuar|Continue/.test(texto(l)), 'y enseña su bienvenida', texto(l).slice(0, 600));
  return fin(
    'macOS ' +
      version +
      ': la frena con el aviso que se puede permitir; en Privacidad y seguridad → «Open Anyway» se permite, y se abre'
  );
})().catch(roto);
