// Archivos que cambian o desaparecen después de elegirlos, antes de que la app los lea: una foto recién hecha, o uno
// de Google Drive en Android. El navegador se niega a leerlos como siempre; la app los lee igual, tal como están ahora, y si
// ya no están lo dice en vez de quedarse callada o guardar un adjunto vacío.
const { chromium } = require('playwright');
const { APP } = require('./_util');
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path'), zlib = require('zlib');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x) : '')); if (!c) fails++; };
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'whider-cambia-'));

/** Una foto de un solo color, del tamaño que se pida */
function foto(an, al) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const trozo = (t, d) => {
    const c = Buffer.concat([Buffer.from(t), d]), b = Buffer.alloc(c.length + 8);
    b.writeUInt32BE(d.length, 0); c.copy(b, 4); b.writeUInt32BE(crc(c), c.length + 4);
    return b;
  };
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(an, 0); cab.writeUInt32BE(al, 4); cab[8] = 8; cab[9] = 2;
  const filas = Buffer.alloc((an * 3 + 1) * al, 120);
  for (let y = 0; y < al; y++) filas[y * (an * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cab), trozo('IDAT', zlib.deflateSync(filas)), trozo('IEND', Buffer.alloc(0))]);
}
let n = 0;
function archivo(nombre, datos) {
  const f = path.join(D, String(++n), nombre);
  fs.mkdirSync(path.dirname(f));
  fs.writeFileSync(f, datos);
  return f;
}
const luego = (f) => fs.utimesSync(f, new Date(), new Date(Date.now() + 5000));
const otraFecha = (f) => luego(f);
const otroContenido = (datos) => (f) => { fs.writeFileSync(f, datos); luego(f); };
const borrado = (f) => fs.unlinkSync(f);

(async () => {
  // La página avisa aquí en cuanto se elige un archivo (o cuando va a leerlo), y no sigue hasta que ha cambiado
  let toca = () => {};
  const servidor = http.createServer((q, r) => { toca(); r.writeHead(200, { 'Access-Control-Allow-Origin': '*' }); r.end('ya'); });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  // Con el perfil en el disco, como en un teléfono: en una ventana de incógnito el almacén no copia los archivos
  const ctx = await chromium.launchPersistentContext(path.join(D, 'perfil'), { locale: 'es-ES', viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript((puerto) => {
    window.WHIDER_CONFIG = { firebase: null };
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now(), firstSteps: { hidden: true } }));
    localStorage.setItem('whider.seenVersion', '999.0.0');
    window.__cambia = () => {
      const x = new XMLHttpRequest();
      x.open('GET', 'http://127.0.0.1:' + puerto + '/', false);
      x.send();
    };
    window.addEventListener('change', (e) => { if (e.target.type === 'file' && !window.__luego) window.__cambia(); }, true);
  }, servidor.address().port);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const abre = async () => {
    await p.goto(APP);
    await p.waitForFunction(() => document.documentElement.classList.contains('ready'));
    await p.evaluate(() => { Whider.Notify.check = function () {}; });
    await sleep(500);
  };
  await abre();

  /** Elige un archivo con el botón y le pasa algo antes de que la app lo lea */
  const elige = async (boton, f, que) => {
    toca = () => que(f);
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), boton()]);
    await fc.setFiles(f);
  };
  const aviso = (f) => p.waitForFunction((t) => [...document.querySelectorAll('.toast')].some((x) => x.innerText.includes(t)), 'No se pudo leer «' + path.basename(f) + '». Vuelve a elegirlo.', { timeout: 4000 }).then(() => true, () => false);
  const avisos = () => p.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.innerText));
  const cierra = async () => { await p.evaluate(() => { for (let i = 0; i < 6 && Whider.Sheet.closeTop(); i++); }); await sleep(600); };

  /* 1. Fotos y archivos en una página */
  const id = await p.evaluate(() => { const P = Whider.Pages; return P.create({ title: 'Con adjuntos', blocks: [P.block('p', 'Antes')] }).id; });
  const pagina = async () => { await p.evaluate((id) => { Whider.Router.go('notes'); Whider.Notes.openPage(id); }, id); await sleep(700); };
  const bloques = () => p.evaluate((id) => Whider.Pages.content(id).blocks.filter((b) => b.t !== 'p').map((b) => ({ t: b.t, n: b.n, s: b.s, f: b.f })), id);
  const vistas = () => p.evaluate(() => [...document.querySelectorAll('.bk-img-box.ready img')].filter((i) => i.complete && i.naturalWidth).map((i) => i.naturalWidth));
  const adjuntar = () => p.click('.pg-addons button:has-text("Adjuntar")');
  const espera = async (f) => { for (let i = 0; i < 40; i++) { if (await f()) return true; await sleep(100); } return false; };
  await pagina();
  await elige(adjuntar, archivo('fecha.png', foto(40, 30)), otraFecha);
  ok(await espera(async () => (await vistas()).join() === '40'), 'una foto a la que le cambian la fecha al elegirla sale en la página', { bloques: await bloques(), avisos: await avisos() });
  await elige(adjuntar, archivo('retocada.png', foto(40, 30)), otroContenido(foto(80, 60)));
  ok(await espera(async () => (await vistas()).slice().sort().join() === '40,80'), 'y una que el teléfono retoca en ese momento, ya retocada', { bloques: await bloques(), vistas: await vistas() });
  const largo = 'Primera línea\nY la que se añade después\n';
  await elige(adjuntar, archivo('informe.txt', 'Primera línea\n'), otroContenido(largo));
  ok(await espera(async () => (await bloques()).some((b) => b.n === 'informe.txt')), 'un documento que cambia se añade igual', await avisos());
  const doc = (await bloques()).find((b) => b.n === 'informe.txt') || {};
  const dentro = doc.f ? await p.evaluate((f) => Whider.Files.get(f).then((b) => b.text(), (e) => 'error ' + (e.code || e.message)), doc.f) : '';
  ok(doc.t === 'file' && dentro === largo && doc.s === Buffer.byteLength(largo), 'con lo que tiene ahora', { doc, dentro });
  // Cuando la app ya ha mirado cuánto ocupa y va a leerlo: el navegador recuerda en el archivo cómo estaba entonces
  const alLeer = (si) => p.evaluate((si) => {
    window.__luego = si;
    const U = Whider.U, lee = U.readFile;
    if (si && lee) U.readFile = (f) => { U.readFile = lee; window.__cambia(); return lee(f); };
  }, si);
  await alLeer(true);
  await elige(adjuntar, archivo('despacio.png', foto(40, 30)), otroContenido(foto(120, 90)));
  ok(await espera(async () => (await vistas()).slice().sort((a, b) => a - b).join() === '40,80,120'), 'también si cambia un poco después, cuando la app va a leerla', { bloques: await bloques(), vistas: await vistas(), avisos: await avisos() });
  await alLeer(false);
  // La foto se ve un instante antes de quedar anotada en la página
  await espera(async () => (await bloques()).some((b) => b.n === 'despacio.png'));
  const resumen = async () => (await bloques()).map((b) => b.n + ' ' + b.s).join(' · ');
  const antes = await resumen();
  for (const [nombre, datos] of [['borrada.png', foto(40, 30)], ['borrado.txt', 'Hola']]) {
    const f = archivo(nombre, datos);
    await elige(adjuntar, f, borrado);
    ok(await aviso(f), '«' + nombre + '», que ya no está, se avisa', await avisos());
  }
  ok((await resumen()) === antes, 'y no se queda un adjunto vacío', { antes, ahora: await resumen() });
  await sleep(600);
  await abre();
  await pagina();
  ok(await espera(async () => (await vistas()).slice().sort((a, b) => a - b).join() === '40,80,120'), 'al volver a abrir la app, las fotos siguen ahí', await vistas());

  /* 2. La foto de perfil */
  await p.evaluate(() => Whider.Profile.edit());
  await sleep(500);
  const perfil = () => p.evaluate(() => (document.querySelector('.sheet-layer.open .avatar.xl img') || {}).src || '');
  await elige(() => p.click('.sheet-layer.open .photo-pick'), archivo('yo.png', foto(40, 30)), otraFecha);
  ok(await espera(async () => /^data:image/.test(await perfil())), 'la foto de perfil también se puede poner', await avisos());
  await cierra();

  /* 3. Recuperar una copia */
  await p.evaluate(() => Whider.State.addTask({ text: 'De la copia' }));
  const copia = JSON.stringify(await p.evaluate(() => Whider.Backup.data()));
  await p.evaluate(() => Whider.Settings.open('data'));
  await sleep(600);
  const recuperar = () => p.click('.sheet-layer.open .cell:has-text("Recuperar una copia")');
  await elige(recuperar, archivo('whider-copia.json', copia), otraFecha);
  ok(await espera(() => p.evaluate(() => /¿Recuperar la copia\?/.test((document.querySelector('.alert-layer.open') || {}).innerText || ''))), 'una copia que cambia de fecha al elegirla se puede recuperar', await avisos());
  await p.click('.alert-layer.open .btn:has-text("Recuperar")');
  await sleep(700);
  const perdida = archivo('whider-copia-vieja.json', copia);
  await elige(recuperar, perdida, borrado);
  ok(await aviso(perdida), 'y si ya no está, se avisa', await avisos());
  await cierra();

  /* 4. Importar tareas */
  const importar = async () => { await p.evaluate(() => Whider.ImportWizard.open()); await sleep(500); await p.click('.sheet .cell:has-text("Hoja de cálculo")'); await sleep(300); };
  const elegir = () => p.click('.sheet .imp-actions .btn.primary');
  const hoja = 'Tarea;Fecha\nComprar regalo;24/12/2030\n';
  await importar();
  await elige(elegir, archivo('tareas.csv', hoja), otroContenido(hoja + 'Renovar el seguro;01/12/2030\n'));
  await p.click('.sheet .imp-actions .btn.primary:has-text("Ver la vista previa")');
  ok(await espera(() => p.evaluate(() => /2 tareas para importar/.test((document.querySelector('.sheet .imp-facts') || {}).textContent || ''))), 'una hoja de cálculo que cambia se importa con lo que tiene ahora', await avisos());
  await cierra();
  await importar();
  const sinHoja = archivo('sin-tareas.csv', hoja);
  await elige(elegir, sinHoja, borrado);
  ok(await aviso(sinHoja), 'y si ya no está, se avisa', await avisos());
  await cierra();

  /* 5. Importar una página */
  const paginas = () => p.evaluate(() => Whider.Pages.all().map((m) => m.title));
  const importarPagina = async () => { await p.click('#screen-notes [aria-label="Nueva página"]'); await sleep(400); await p.click('.menu-item:has-text("Importar un archivo")'); };
  await p.evaluate(() => Whider.Router.go('notes'));
  await sleep(500);
  await elige(importarPagina, archivo('receta.md', '# Receta\n\nHarina\n'), otroContenido('# Receta de pan\n\nHarina y agua\n'));
  ok(await espera(async () => (await paginas()).includes('Receta de pan')), 'una página en Markdown que cambia se importa como está ahora', { paginas: await paginas(), avisos: await avisos() });
  await sleep(500);
  const sinPagina = archivo('nota.md', '# Nota\n');
  await elige(importarPagina, sinPagina, borrado);
  ok(await aviso(sinPagina), 'y si ya no está, se avisa', await avisos());

  ok(!errs.length, 'sin errores', errs);
  await ctx.close();
  servidor.close();
  fs.rmSync(D, { recursive: true, force: true });
  console.log(fails ? '\nFALLOS: ' + fails : '\nTODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
