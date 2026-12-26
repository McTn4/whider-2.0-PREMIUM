// Lo que comparten las pruebas que solo se pueden hacer en un Mac (.github/workflows/mac.yml): dar el resultado en la
// página de la ejecución de GitHub y, para lo que está fuera de la web, mirar la pantalla y pulsar en ella.
'use strict';
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'whider-mac-'));
if (process.platform !== 'darwin' || !process.env.GITHUB_ACTIONS) {
  console.error('Solo en un Mac de GitHub: cambia ajustes del sistema');
  process.exit(2);
}

/** Una orden del sistema: si ha ido bien y lo que ha escrito */
function orden(c, args, segundos) {
  const r = spawnSync(c, args, { encoding: 'utf8', timeout: (segundos || 90) * 1000, maxBuffer: 64 * 1024 * 1024 });
  return { bien: r.status === 0, texto: ((r.stdout || '') + (r.stderr || '')).trim() };
}
/** Termina cuando ya se ha escrito todo lo pendiente: en un Mac, process.exit lo corta y el resultado no llegaría a verse */
const acaba = (codigo) => process.stdout.write('\n', () => process.exit(codigo));
const limpio = (t) => String(t).replace(/%/g, '%25').replace(/\r?\n/g, '%0A');

/** @param {string} titulo  de qué es el resultado, en la página de la ejecución de GitHub */
function preparar(titulo) {
  const fallos = [];
  // Con VER=1, o en cuanto algo falla: la prueba que se lanza sola al publicar no lleva VER, y sin esto no se sabría por qué
  let enLaPagina = !!process.env.VER;
  const ok = (c, m, x) => {
    const l = m + (!c && x !== undefined ? '  → ' + JSON.stringify(x) : '');
    console.log((c ? 'OK   ' : 'FAIL ') + l);
    if (!c) {
      fallos.push(l);
      enLaPagina = true;
    }
    return !!c;
  };
  /** Lo que se ha visto, para poder leerlo después. Con VER=1, o si algo ha fallado, también en la página de la ejecución */
  const visto = (que, t, tipo = 'notice', enseguida = enLaPagina) =>
    console.log(
      enseguida
        ? '::' + tipo + ' title=' + que + '::' + limpio(t).slice(0, 4000)
        : '     ' + que + ': ' + String(t).replace(/\n/g, ' | ')
    );
  /** Una captura en trozos de texto (6 como mucho), que es lo que se puede leer desde fuera de GitHub. Solo con VER=1 */
  const foto = (que, png) => {
    if (!process.env.VER) return;
    const jpg = path.join(TMP, 'foto.jpg');
    let b = '';
    for (let lado = 1000; !b || b.length > 24000; lado -= 50) {
      orden('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '40', '-Z', String(lado), png, '--out', jpg]);
      b = fs.readFileSync(jpg).toString('base64');
    }
    for (let i = 0; i * 4000 < b.length; i++)
      console.log('::warning title=foto ' + que + ' ' + (i + 1) + '::' + b.slice(i * 4000, (i + 1) * 4000));
  };
  const fin = (resumen) => {
    const bien = !fallos.length;
    console.log(
      (bien ? '::notice' : '::error') +
        ' title=' +
        titulo +
        '::' +
        limpio(bien ? resumen : fallos.join(' · ')).slice(0, 4000)
    );
    console.log(bien ? 'TODO OK' : fallos.length + ' FALLOS');
    acaba(bien ? 0 : 1);
  };
  /** Si la prueba no puede seguir, se ve por qué */
  const roto = (e) => {
    console.log('::error title=' + titulo + '::' + limpio((e && e.stack) || e).slice(0, 3000));
    acaba(1);
  };
  return { ok, visto, foto, fin, roto };
}

/* ---------- Mirar la pantalla y pulsar en ella, como una persona ---------- */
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
  q.recognitionLanguages = ["es-ES", "en-US"]
  try VNImageRequestHandler(cgImage: cg).perform([q])
  for o in q.results ?? [] { print("\\(Int(o.boundingBox.midX * s.width))\\t\\(Int((1 - o.boundingBox.midY) * s.height))\\t\\(o.topCandidates(1).first?.string ?? "")") }
} else if a[1] == "seguidos" {
  // Como una persona: cada clic en un punto algo distinto, con el botón pulsado un momento y una pausa hasta el siguiente
  func manda(_ t: CGEventType, _ p: CGPoint, _ ms: ClosedRange<UInt32>) { CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap); usleep(UInt32.random(in: ms) * 1000) }
  for _ in 0..<Int(a[4])! {
    let p = CGPoint(x: Double(a[2])! + Double.random(in: -20...20), y: Double(a[3])! + Double.random(in: -8...8))
    manda(.mouseMoved, p, 15...60)
    manda(.leftMouseDown, p, 40...120)
    manda(.leftMouseUp, p, 60...350)
  }
} else {
  let p = CGPoint(x: Double(a[2])!, y: Double(a[3])!)
  raton(.mouseMoved, p)
  if a[1] == "pulsa" { raton(.leftMouseDown, p); raton(.leftMouseUp, p) }
  else { for _ in 0..<Int(a[4])! { CGEvent(scrollWheelEvent2Source: nil, units: .line, wheelCount: 1, wheel1: -20, wheel2: 0, wheel3: 0)?.post(tap: .cghidEventTap); usleep(60000) } }
}
`;
/** @typedef {{ x: number, y: number, t: string }} Texto  un texto de la pantalla y dónde está su centro */
function pantalla() {
  fs.writeFileSync(OJOS + '.swift', SWIFT);
  const c = orden('swiftc', [OJOS + '.swift', '-o', OJOS], 600);
  if (!c.bien) throw new Error('swiftc: ' + (c.texto.slice(0, 800) || 'no acaba'));
  const png = path.join(TMP, 'pantalla.png');
  /** Los textos que se leen en una imagen
   * @param {string} imagen
   * @returns {Texto[]} */
  const lee = (imagen) =>
    orden(OJOS, ['lee', imagen])
      .texto.split('\n')
      .filter((l) => /\t/.test(l))
      .map((l) => {
        const [x, y, t] = l.split('\t');
        return { x: +x, y: +y, t };
      });
  const mira = () => {
    // Algún Mac de GitHub no da imagen de su pantalla al empezar («could not create image from display»): se enciende, como
    // al mover el ratón, y se intenta otra vez
    for (let i = 0; ; i++) {
      const f = orden('screencapture', ['-x', png]);
      if (f.bien) return lee(png);
      if (i === 5) throw new Error('este Mac no da imagen de su pantalla: ' + f.texto);
      orden('caffeinate', ['-u', '-t', '3']);
    }
  };
  const texto = (l) => l.map((x) => x.t).join(' | ');
  return {
    png,
    lee,
    mira,
    texto,
    /** Mira hasta que sale ese texto (o se acaba el tiempo) y devuelve todo lo que se lee */
    async espera(re, segundos) {
      for (const hasta = Date.now() + segundos * 1000; ;) {
        const l = mira();
        if (re.test(texto(l)) || Date.now() > hasta) return l;
        await sleep(1000);
      }
    },
    pulsa: (p) => orden(OJOS, ['pulsa', String(p.x), String(p.y)]),
    /** Muchos clics seguidos ahí, a ritmo de persona (unos tres por segundo) */
    seguidos: (p, veces) => orden(OJOS, ['seguidos', String(p.x), String(p.y), String(veces)], 30 + veces),
    /** Rueda del ratón hacia abajo, ahí */
    baja: (p, vueltas) => orden(OJOS, ['baja', String(p.x), String(p.y), String(vueltas || 12)]),
    /** Escribe en lo que tenga el foco («keystroke "hola"», «key code 36» es Intro) */
    teclea: (que) => orden('osascript', ['-e', 'tell application "System Events" to ' + que])
  };
}

module.exports = { preparar, orden, pantalla, sleep, acaba, TMP };
// node tests/mac/_mac.js <captura.png>: enseñarla, si la prueba llegó a hacerla
if (require.main === module && fs.existsSync(process.argv[2]))
  preparar('').foto(path.basename(process.argv[2]), process.argv[2]);
