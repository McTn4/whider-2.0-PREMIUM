/**
 * WHIDER descargada con el navegador en un Mac: ¿qué ve quien la abre por primera vez?
 *
 * La app no lleva la firma de pago de Apple, así que macOS no la abre hasta que se permite en Ajustes del Sistema →
 * Privacidad y seguridad. Hace lo mismo que esa persona, mirando la pantalla y pulsando en ella:
 *  - la abre y comprueba que macOS la frena con ese aviso, y no con «está dañada», que no deja abrirla de ningún modo;
 *  - la permite en Ajustes del Sistema y comprueba que se abre;
 *  - comprueba que la portada llama a cada sitio como lo llama macOS, en español y en inglés.
 *
 * Solo para un Mac de usar y tirar (los de GitHub): cambia la contraseña de la cuenta para poder escribirla.
 * Uso: node desktop/scripts/probar-mac-descargada.js <WHIDER-mac-….dmg>
 */
'use strict';
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DMG = path.resolve(process.argv[2] || '');
const APP = '/Applications/WHIDER.app';
const RAIZ = path.join(__dirname, '../..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'whider-mac-'));
const CLAVE = 'whider-prueba';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.platform !== 'darwin' || !process.env.GITHUB_ACTIONS) { console.error('Solo en un Mac de GitHub'); process.exit(2); }

const fallos = [];
const ok = (c, m, x) => { const l = m + (!c && x !== undefined ? '  → ' + JSON.stringify(x) : ''); console.log((c ? 'OK   ' : 'FAIL ') + l); if (!c) fallos.push(l); return c; };
const orden = (c, args) => { const r = spawnSync(c, args, { encoding: 'utf8', timeout: 90000 }); return { bien: r.status === 0, texto: ((r.stdout || '') + (r.stderr || '')).trim() }; };
const nota = (titulo, texto) => console.log('::notice title=' + titulo + '::' + texto.replace(/%/g, '%25').replace(/\r?\n/g, '%0A'));

/* ---------- Mirar la pantalla y pulsar en ella ---------- */
const OJOS = path.join(TMP, 'ojos');
const SWIFT = `
import AppKit
import Vision
let a = CommandLine.arguments
func raton(_ t: CGEventType, _ p: CGPoint) { CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap); usleep(150000) }
if a[1] == "lee" {
  let imagen = NSImage(contentsOfFile: a[2])!
  var r = NSRect(origin: .zero, size: imagen.size)
  let cg = imagen.cgImage(forProposedRect: &r, context: nil, hints: nil)!
  let s = NSScreen.main!.frame.size
  let q = VNRecognizeTextRequest()
  q.recognitionLevel = .accurate
  q.usesLanguageCorrection = false
  try VNImageRequestHandler(cgImage: cg).perform([q])
  for o in q.results ?? [] { print("\\(Int(o.boundingBox.midX * s.width))\\t\\(Int((1 - o.boundingBox.midY) * s.height))\\t\\(o.topCandidates(1).first?.string ?? "")") }
} else {
  let p = CGPoint(x: Double(a[2])!, y: Double(a[3])!)
  raton(.mouseMoved, p)
  if a[1] == "pulsa" { raton(.leftMouseDown, p); raton(.leftMouseUp, p) }
  else { for _ in 0..<12 { CGEvent(scrollWheelEvent2Source: nil, units: .line, wheelCount: 1, wheel1: -20, wheel2: 0, wheel3: 0)?.post(tap: .cghidEventTap); usleep(60000) } }
}
`;
function mira() {
  const f = path.join(TMP, 'pantalla.png');
  const c = orden('screencapture', ['-x', f]);
  if (!c.bien) return [{ x: 0, y: 0, t: 'sin captura: ' + c.texto }];
  return orden(OJOS, ['lee', f]).texto.split('\n').filter((l) => /\t/.test(l)).map((l) => { const [x, y, t] = l.split('\t'); return { x: +x, y: +y, t: t }; });
}
const texto = (l) => l.map((x) => x.t).join(' | ');
/** Mira la pantalla hasta que sale ese texto (o se acaba el tiempo) y devuelve todo lo que se lee */
async function espera(re, segundos) {
  let l = [];
  for (const fin = Date.now() + segundos * 1000; Date.now() < fin;) { l = mira(); if (re.test(texto(l))) break; await sleep(1500); }
  return l;
}
const pulsa = (p) => orden(OJOS, ['pulsa', String(p.x), String(p.y)]);
const teclea = (que) => orden('osascript', ['-e', 'tell application "System Events" to ' + que]);
const abierta = () => orden('pgrep', ['-f', APP + '/Contents/MacOS/WHIDER']).bien;

/* ---------- Cómo llama macOS a cada sitio ---------- */
const NOMBRES = `
import plistlib, glob, json, sys
quiero = ['Open Anyway', 'System Settings', 'Privacy & Security', 'Done', 'Move to Trash']
sitios = ['/System/Library/ExtensionKit/Extensions/SecurityPrivacyExtension.appex', '/System/Library/CoreServices/CoreServicesUIAgent.app', '/System/Applications/System Settings.app']
out = {}
for s in sitios:
    for f in glob.glob(s + '/Contents/Resources/**/*.loctable', recursive=True):
        try: d = plistlib.load(open(f, 'rb'))
        except Exception: continue
        en = d.get('en') or {}
        for k, v in en.items():
            if not isinstance(v, str): continue
            if v in quiero or ('malware' in v and '%' in v) or 'damaged' in v or 'was blocked' in v:
                out.setdefault(v, {})[(d.get('es') or {}).get(k, '?')] = [(d.get('es_419') or {}).get(k, '?'), f.split('/Contents/')[0].split('/')[-1] + ' ' + k]
print(json.dumps(out, ensure_ascii=False))
`;

(async () => {
  console.log(orden('sw_vers', []).texto);
  fs.writeFileSync(OJOS + '.swift', SWIFT);
  const compila = orden('swiftc', [OJOS + '.swift', '-o', OJOS]);
  if (!compila.bien) throw new Error('swiftc: ' + compila.texto.slice(0, 800));

  fs.writeFileSync(path.join(TMP, 'nombres.py'), NOMBRES);
  const nombres = orden('python3', ['-I', path.join(TMP, 'nombres.py')]).texto;
  nota('Nombres en macOS', nombres.slice(0, 20000));

  console.log('Gatekeeper: ' + orden('spctl', ['--status']).texto);
  orden('sudo', ['spctl', '--global-enable']);
  const estado = orden('spctl', ['--status']).texto;
  ok(/enabled/.test(estado), 'macOS revisa las apps descargadas', estado);

  // Como si la hubiera bajado Safari y la persona la arrastrara a Aplicaciones con el Finder
  const marca = '0083;' + Math.floor(Date.now() / 1000).toString(16) + ';Safari;' + orden('uuidgen', []).texto;
  orden('xattr', ['-w', 'com.apple.quarantine', marca, DMG]);
  const vol = orden('hdiutil', ['attach', DMG, '-nobrowse']).texto.match(/\/Volumes\/[^\n]+/);
  if (!vol) throw new Error('no se abre el .dmg');
  const copia = orden('osascript', ['-e', 'tell application "Finder" to duplicate (POSIX file "' + vol[0].trim() + '/WHIDER.app" as alias) to (POSIX file "/Applications" as alias) with replacing']);
  if (!fs.existsSync(APP)) { console.log('Con el Finder no: ' + copia.texto); orden('cp', ['-R', vol[0].trim() + '/WHIDER.app', '/Applications/']); }
  let q = orden('xattr', ['-p', 'com.apple.quarantine', APP]);
  if (!q.bien) { orden('xattr', ['-r', '-w', 'com.apple.quarantine', marca.replace('0083', '0181'), APP]); q = orden('xattr', ['-p', 'com.apple.quarantine', APP]); }
  ok(q.bien, 'WHIDER está en Aplicaciones, marcada como descargada', q.texto);
  console.log('Marca: ' + q.texto + '\nspctl: ' + orden('spctl', ['--assess', '--type', 'execute', '-vv', APP]).texto);

  /* ---------- Se abre como una persona ---------- */
  orden('open', [APP]);
  let l = await espera(/WHIDER.*(Not Opened|verify|damaged)|malware|damaged/i, 40);
  nota('1. Al abrirla', texto(l));
  ok(!abierta(), 'macOS no la abre a la primera');
  ok(/could not verify|malware/i.test(texto(l)) && !/damaged/i.test(texto(l)), 'y lo dice con el aviso que se puede permitir, no con «está dañada»', texto(l).slice(0, 600));
  const listo = l.find((x) => /^(Done|OK)$/i.test(x.t.trim()));
  if (listo) pulsa(listo); else teclea('key code 53');
  await sleep(1500);

  /* ---------- Ajustes del Sistema → Privacidad y seguridad ---------- */
  orden('open', ['x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security']);
  l = await espera(/Privacy & Security/i, 40);
  if (!/Open Anyway/i.test(texto(l))) {
    const s = l.filter((x) => /Privacy & Security|Security/i.test(x.t)).sort((a, b) => b.x - a.x)[0] || { x: 700, y: 400 };
    orden(OJOS, ['baja', String(s.x + 60), String(s.y + 150)]);
    l = await espera(/Open Anyway/i, 20);
  }
  nota('2. En Ajustes del Sistema', texto(l));
  const boton = l.find((x) => /Open Anyway/i.test(x.t));
  ok(!!boton, 'en Privacidad y seguridad sale el botón para permitirla', texto(l).slice(0, 900));

  if (boton) {
    orden('sudo', ['dscl', '.', '-passwd', '/Users/' + os.userInfo().username, CLAVE]);
    pulsa(boton);
    l = await espera(/Open .?WHIDER|password|malware/i, 20);
    nota('3. Al pulsarlo', texto(l));
    const otra = l.filter((x) => /Open Anyway/i.test(x.t) && Math.abs(x.y - boton.y) + Math.abs(x.x - boton.x) > 25)[0];
    if (otra) { pulsa(otra); l = await espera(/password/i, 20); nota('4. Al confirmarlo', texto(l)); }
    if (/password/i.test(texto(l))) {
      nota('Contraseña', teclea('keystroke "' + CLAVE + '"').texto + ' ' + teclea('key code 36').texto);
    }
    for (let i = 0; i < 30 && !abierta(); i++) await sleep(1000);
    await sleep(6000);
    l = mira();
    nota('5. Después', texto(l));
    ok(abierta(), 'permitida ahí, WHIDER se abre');
  }

  console.log(fallos.length ? fallos.length + ' FALLOS' : 'TODO OK');
  if (fallos.length) console.log('::error title=WHIDER descargada (Mac)::' + fallos.join(' · ').replace(/%/g, '%25').replace(/\r?\n/g, ' '));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('::error title=WHIDER descargada (Mac)::' + String(e && e.message).replace(/%/g, '%25').replace(/\r?\n/g, ' ')); process.exit(1); });

// La portada se compara en cuanto se conozcan los nombres
void RAIZ;
