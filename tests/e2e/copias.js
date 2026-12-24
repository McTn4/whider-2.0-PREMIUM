// 1.1 · Copias de seguridad sin cuenta
//  - Android (puente simulado): una copia al día, sola, con todo (tareas y Cuaderno), y se puede apagar.
//  - Android 9 o anterior: no se puede guardar en Descargas sin preguntar, así que ni la ofrece ni la promete; y «Guardar
//    una copia», que allí pregunta dónde, cuenta como hecha solo si al final se guarda.
//  - Navegador sin cuenta: si pasa una semana sin copia, aviso en Hoy; «Guardar una copia» descarga el archivo
//    y el aviso se va; con ✕ vuelve a la semana.
//  - iPhone, abierta desde su icono: en vez de descargar (taparía la app sin nada con que volver), se comparte el archivo.
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x) : '')); if (!c) fails++; };
const DIA = 86400000;

async function abrir(b, opts, android) {
  const ctx = await b.newContext(Object.assign({ acceptDownloads: true }, opts));
  await ctx.addInitScript((a) => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() - 10 * 86400000, firstSteps: { hidden: true } }));
    if (a) {
      window.__copias = [];
      window.WhiderAndroid = { fontScale: () => 1, installer: () => 'com.android.vending', canBackup: () => a !== 'Android 9', saveFile: (n) => { window.__pregunta = n; }, backupWrite: (n, j) => { const d = JSON.parse(j); window.__copias.push({ n, tareas: d.tasks.length, paginas: (d.pages || []).length }); return true; } };
    }
  }, android || '');
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP);
  await sleep(1600);
  await p.evaluate(() => { Whider.Notify.check = function () {}; });
  return { ctx, p };
}

(async () => {
  const b = await chromium.launch();

  /* 1. Android: copia del día, sola */
  {
    const { ctx, p } = await abrir(b, { ...devices['Pixel 7'] }, 'Android 10');
    await p.evaluate(() => { Whider.State.addTask({ text: 'Pagar el alquiler', date: Whider.U.today() }); Whider.Pages.create({ title: 'Ideas' }); });
    const r = await p.evaluate(() => Whider.Backup.run(false));
    const copias = await p.evaluate(() => window.__copias);
    ok(r.ok && r.where === 'android' && copias.length === 1, 'Android: hace la copia del día sin preguntar', { r, copias });
    ok(/^whider-copia-auto-\d{4}-\d{2}-\d{2}\.json$/.test(copias[0].n) && copias[0].tareas === 1 && copias[0].paginas >= 1, 'con las tareas y el Cuaderno', copias[0]);
    ok((await p.evaluate(() => Whider.Backup.run(false))).reason === 'not-due', 'una al día');
    await p.evaluate(() => Whider.Settings.open('data'));
    await sleep(700);
    const t = await p.evaluate(() => document.querySelector('#sheetRoot').innerText);
    ok(/Copia automática cada día/.test(t) && /Descargas › WHIDER › Copias/.test(t), 'Ajustes → Datos dice dónde está', t.slice(0, 300));
    await p.evaluate(() => { for (let i = 0; i < 6 && Whider.Sheet.closeTop(); i++); Whider.Backup.setEnabled(false); localStorage.setItem('whider.backup.v1', JSON.stringify({ on: false })); });
    ok((await p.evaluate(() => Whider.Backup.run(false))).reason === 'not-due', 'apagada, no hace copias');
    ok(!p.errs.length, 'sin errores (Android)', p.errs);
    await ctx.close();
  }

  /* 1 bis. Android 9 o anterior: no promete la copia automática, y la hecha a mano cuenta si se guarda */
  {
    const { ctx, p } = await abrir(b, { ...devices['Pixel 7'] }, 'Android 9');
    await p.evaluate(() => { Whider.State.addTask({ text: 'Pagar el alquiler', date: Whider.U.today() }); });
    ok((await p.evaluate(() => Whider.Backup.where())) === '' && (await p.evaluate(() => Whider.Backup.run(true))).ok === false, 'Android 9: la copia automática no se puede hacer');
    await p.evaluate(() => Whider.Settings.open('data'));
    await sleep(700);
    const lee = () => p.evaluate(() => document.querySelector('#sheetRoot').innerText);
    const t = await lee();
    ok(!/automática|Descargas/.test(t) && /Todavía no has guardado ninguna copia/.test(t), 'y Ajustes → Datos ni la ofrece ni dice que esté en Descargas', t.slice(0, 700));
    const guarda = async (seGuarda) => {
      await p.evaluate(() => { window.__pregunta = ''; });
      await p.click('.sheet-layer.open .cell:has-text("Guardar una copia")');
      await p.waitForFunction(() => window.__pregunta);
      await sleep(200);
      const mientras = await lee();
      await p.evaluate((v) => Whider.U.onSaved(v), seGuarda);
      await sleep(400);
      return [mientras, await lee()].map((x) => /Última copia guardada/.test(x));
    };
    ok((await guarda(false)).every((x) => !x), 'al elegir dónde guardarla y cancelar, no cuenta como hecha');
    ok((await guarda(true)).join() === 'false,true', 'y si se guarda, sí');
    ok(!p.errs.length, 'sin errores (Android 9)', p.errs);
    await ctx.close();
  }

  /* 2. Navegador sin cuenta: aviso semanal */
  {
    const { ctx, p } = await abrir(b, { viewport: { width: 390, height: 844 } });
    ok((await p.evaluate(() => Whider.Backup.where())) === '', 'en el navegador no puede guardarla sola');
    ok(!(await p.evaluate(() => Whider.Backup.reminderDue())), 'sin datos, no hay aviso');
    await p.evaluate(() => { Whider.State.addTask({ text: 'Pagar el alquiler', date: Whider.U.today() }); Whider.Router.refresh(); });
    await sleep(400);
    const card = await p.evaluate(() => { const c = document.querySelector('#screen-home .bk-card'); return c ? c.innerText : null; });
    ok(card && /Guarda una copia de tus datos/.test(card) && /solo están en este navegador/.test(card), 'con datos y una semana sin copia: aviso en Hoy', card);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#screen-home .bk-card button:has-text("Guardar una copia")')]);
    const nombre = dl.suggestedFilename();
    const fs = require('fs');
    const datos = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    ok(/^whider-copia-\d{4}-\d{2}-\d{2}\.json$/.test(nombre) && datos.tasks.length === 1 && datos.backup.app === 'WHIDER', '«Guardar una copia» descarga todo', { nombre, tareas: datos.tasks.length });
    await sleep(400);
    ok(await p.evaluate(() => !document.querySelector('#screen-home .bk-card')), 'y el aviso se va');
    // Una semana después vuelve; con ✕ se aplaza otra semana
    await p.evaluate((d) => { const o = JSON.parse(localStorage.getItem('whider.backup.v1')); o.manual = Date.now() - 8 * d; localStorage.setItem('whider.backup.v1', JSON.stringify(o)); Whider.Router.refresh(); }, DIA);
    await sleep(400);
    ok(await p.evaluate(() => !!document.querySelector('#screen-home .bk-card')), 'a la semana vuelve el aviso');
    await p.click('#screen-home .bk-card button[aria-label="Recordármelo dentro de una semana"]');
    await sleep(400);
    ok(await p.evaluate(() => !document.querySelector('#screen-home .bk-card') && !Whider.Backup.reminderDue()), '✕ lo aplaza una semana');
    await p.evaluate(() => Whider.Settings.open('data'));
    await sleep(700);
    ok(/Última copia guardada|te lo recordaremos cada semana/.test(await p.evaluate(() => document.querySelector('#sheetRoot').innerText)), 'Ajustes → Datos dice cuándo fue la última copia');
    ok(!p.errs.length, 'sin errores (navegador)', p.errs);
    await ctx.close();
  }

  /* 3. iPhone, abierta desde su icono: el menú de compartir */
  {
    const { ctx, p } = await abrir(b, { ...devices['iPhone 15'] });
    const bajadas = [];
    p.on('download', (d) => bajadas.push(d.suggestedFilename()));
    // Lo que se hace con el menú: guardar el archivo, o el error con el que se cierra
    await p.evaluate(() => {
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
      window.__guardados = [];
      navigator.canShare = (d) => !!(d.files && d.files.length);
      navigator.share = (d) => window.__menu !== 'guarda' ? Promise.reject(new DOMException('no', window.__menu)) : d.files[0].text().then((t) => { window.__guardados.push({ n: d.files[0].name, t }); });
      Whider.State.addTask({ text: 'Pagar el alquiler', date: Whider.U.today() });
      Whider.Router.refresh();
    });
    const menu = (x) => p.evaluate((m) => { window.__menu = m; }, x);
    const guardados = () => p.evaluate(() => window.__guardados);
    const copia = async () => { await p.click('#screen-home .bk-card button:has-text("Guardar una copia")'); await sleep(400); };
    const aviso = () => p.evaluate(() => !!document.querySelector('#screen-home .bk-card'));
    await menu('AbortError');
    await copia();
    ok(await aviso() && !(await guardados()).length, 'iPhone, desde el icono: si se cierra el menú sin guardar, la copia sigue pendiente');
    await menu('guarda');
    await copia();
    const g = await guardados();
    ok(g.length === 1 && /^whider-copia-\d{4}-\d{2}-\d{2}\.json$/.test(g[0].n) && JSON.parse(g[0].t).tasks.length === 1, '«Guardar una copia» abre el menú de compartir con la copia entera', g.map((x) => x.n));
    ok(!(await aviso()) && !bajadas.length, 'y el aviso se va, sin una descarga que tape la app', bajadas);
    // Un adjunto que ha tardado en venir de la nube: el toque ya no vale para abrir el menú
    await menu('NotAllowedError');
    await p.evaluate(() => Whider.U.download('Factura marzo.pdf', new Blob(['pdf'], { type: 'application/pdf' })));
    const oferta = await p.waitForSelector('.toast-action', { timeout: 3000 }).catch(() => null);
    ok(oferta && /Factura marzo\.pdf.*ya se puede guardar/.test(await p.innerText('.toast')), 'lo que ha tardado en llegar se ofrece con otro botón', oferta && (await p.innerText('.toast')));
    await menu('guarda');
    if (oferta) await oferta.click();
    await sleep(300);
    ok((await guardados()).some((x) => x.n === 'Factura marzo.pdf'), 'y con él se guarda');
    ok(!p.errs.length, 'sin errores (iPhone)', p.errs);
    await ctx.close();
  }

  await b.close();
  console.log(fails ? fails + ' FALLOS' : 'TODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
