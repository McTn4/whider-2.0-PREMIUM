// La app de Android (puente simulado): lo que la web le pide a la app nativa.
//  - Exportar (tareas, copia, archivo, calendario y páginas) guarda el archivo con la app: la vista web no descarga nada.
//    Con su nombre, su tipo y los acentos bien.
//  - Los avisos de la web y las alarmas de Android llevan la misma etiqueta: no salen dos veces.
//  - Las alarmas: solo las 200 más próximas, y no se vuelven a poner si nada ha cambiado.
//  - En una tableta no se ofrece imprimir (la vista web no puede).
//  - En el navegador, exportar sigue descargando el archivo.
const { chromium } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 600) : '')); if (!c) fails++; };

async function abrir(b, vista, android) {
  const ctx = await b.newContext(Object.assign({ acceptDownloads: true }, vista));
  await ctx.addInitScript((a) => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now(), firstSteps: { hidden: true } }));
    if (!a) return;
    window.__archivos = []; window.__avisos = []; window.__alarmas = [];
    const texto = (b64) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    window.WhiderAndroid = {
      fontScale: () => 1, installer: () => 'com.android.vending', getNotificationPermission: () => 'granted',
      saveFile: (n, m, d) => { window.__archivos.push({ n, m, t: texto(d) }); }, openFile: () => {},
      showNotification: (t, c, e) => { window.__avisos.push({ t, c, e }); },
      syncReminders: (j) => { window.__alarmas.push(JSON.parse(j)); }
    };
  }, !!android);
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP);
  await sleep(1500);
  return { ctx, p };
}
const archivos = (p) => p.evaluate(() => { const a = window.__archivos; window.__archivos = []; return a; });

(async () => {
  const b = await chromium.launch();
  const movil = { viewport: { width: 412, height: 820 }, isMobile: true, hasTouch: true };

  /* 1. Exportar en Android (en una tableta está también «Exportar las tareas») */
  {
    const { ctx, p } = await abrir(b, { viewport: { width: 1280, height: 800 } }, true);
    const bajadas = [];
    p.on('download', (d) => bajadas.push(d.suggestedFilename()));
    await p.evaluate(() => {
      const S = Whider.State, hoy = Whider.U.today();
      S.addTask({ text: 'Reunión; con «acentos» y ñ', notes: 'Línea 1\nLínea 2', date: hoy, time: '23:59' });
      const vieja = S.addTask({ text: 'Tarea archivada' }); S.setDone(vieja.id, true);
      S.find(vieja.id).doneAt = Date.now() - 400 * 86400000; S.save(); S.archiveDone(Date.now() - 300 * 86400000);
      Whider.Pages.create({ title: 'Página con ñ', blocks: [Whider.Pages.block('p', 'Texto con acentuación')] });
      Whider.Settings.open('data');
    });
    await sleep(700);
    const pulsar = async (texto) => { await p.locator('.sheet-layer.open .cell', { hasText: texto }).first().click(); await sleep(500); };
    await pulsar('Exportar las tareas');
    let a = await archivos(p);
    ok(a.length === 1 && /^whider-tareas-\d{4}-\d{2}-\d{2}\.csv$/.test(a[0].n) && a[0].m === 'text/csv', 'exportar las tareas guarda un CSV con la app', a);
    ok(a.length === 1 && a[0].t.charCodeAt(0) === 0xfeff && a[0].t.includes('"Reunión; con «acentos» y ñ"') && a[0].t.includes('"Línea 1\nLínea 2"'), 'con los acentos y los saltos de línea bien', a);
    await p.evaluate(() => Whider.Backup.download()); await sleep(400);
    a = await archivos(p);
    ok(a.length === 1 && /^whider-copia-.*\.json$/.test(a[0].n) && a[0].m === 'application/json' && JSON.parse(a[0].t).tasks.length === 1, 'guardar una copia', a.map((x) => x.n));
    await p.evaluate(() => { for (let i = 0; i < 6 && Whider.Sheet.closeTop(); i++); }); await sleep(600);
    await p.evaluate(() => Whider.Settings.open('data')); await sleep(700);
    await pulsar(/^Archivo/);
    await p.locator('.sheet-layer.open .sheet-foot .btn', { hasText: 'Exportar' }).last().click(); await sleep(400);
    a = await archivos(p);
    ok(a.length === 1 && /^whider-archivo-\d{4}-\d{2}-\d{2}\.csv$/.test(a[0].n) && a[0].m === 'text/csv', 'el archivo de completadas, también en CSV', a);
    ok(a.length === 1 && a[0].t.split('\r\n')[0].split(';').length === 5 && a[0].t.includes('Tarea archivada') && a[0].t.lastIndexOf('\ufeff') === 0, 'con sus cinco columnas', a);
    ok(bajadas.length === 0, 'y no intenta descargas que Android no hace', bajadas);
    ok(!p.errs.length, 'sin errores', p.errs);
    await ctx.close();
  }

  /* 2. Avisos y alarmas */
  {
    const { ctx, p } = await abrir(b, movil, true);
    const id = await p.evaluate(() => {
      const U = Whider.U, S = Whider.State, d = new Date(Date.now() - 120000);
      S.settings.quietHours.enabled = false;
      window.__avisos = [];
      return S.addTask({ text: 'Vencida hace un momento', date: U.today(d), time: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), warn: true }).id;
    });
    await p.evaluate(() => Whider.Notify.check());
    const av = await p.evaluate(() => window.__avisos);
    ok(av.length === 1 && av[0].e === 'whider-' + id + ':due', 'el aviso de la web lleva la misma etiqueta que la alarma de Android', av);
    await p.evaluate(() => {
      const U = Whider.U, S = Whider.State, items = [];
      window.__alarmas = [];
      for (let i = 0; i < 150; i++) items.push({ text: 'Tarea ' + i, date: U.addDays(U.today(), 30 - (i % 30)), time: '10:00', warn: true, remindBefore: 30 });
      S.importTasks(items);
    });
    await sleep(900);
    let al = await p.evaluate(() => window.__alarmas);
    const ult = al[al.length - 1] || [];
    ok(ult.length === 200, 'con muchas tareas se programan 200 alarmas', al.map((x) => x.length));
    ok(ult.every((x, i) => !i || ult[i - 1].at <= x.at), 'las más próximas primero');
    ok(/:(pre|due)$/.test((ult[0] || {}).key || ''), 'con su etiqueta', ult[0]);
    await p.evaluate(() => { window.__alarmas = []; Whider.State.saveSettings('settings'); Whider.State.save(); }); await sleep(900);
    al = await p.evaluate(() => window.__alarmas);
    ok(al.length === 0, 'si nada cambia, no se vuelven a poner', al.length);
    await p.evaluate(() => { const t = Whider.State.tasks.filter((x) => x.text === 'Tarea 29')[0]; Whider.State.setDone(t.id, true); }); await sleep(900);
    al = await p.evaluate(() => window.__alarmas);
    ok(al.length === 1, 'y al completar una, sí', al.length);
    ok(!p.errs.length, 'sin errores', p.errs);
    await ctx.close();
  }

  /* 3. Tableta: sin «Imprimir»; en el navegador, sí, y exportar descarga */
  for (const android of [true, false]) {
    const { ctx, p } = await abrir(b, { viewport: { width: 1280, height: 800 } }, android);
    await p.evaluate(() => { const m = Whider.Pages.create({ title: 'Página con ñ', blocks: [Whider.Pages.block('p', 'Texto con acentuación')] }); Whider.Notes.openPage(m.id); });
    await sleep(1500);
    await p.locator('#screen-notes .nav-icon[aria-label="Más opciones"]').first().click();
    await sleep(400);
    const menu = await p.evaluate(() => { const m = document.querySelector('.menu, .menu-layer, [role="menu"]'); return m ? m.innerText : ''; });
    ok(/Exportar a Markdown/.test(menu) && /Imprimir/.test(menu) !== android, (android ? 'tableta Android' : 'navegador') + ': imprimir ' + (android ? 'no se ofrece' : 'se ofrece'), menu.slice(0, 400));
    if (android) {
      await p.getByText('Exportar a Markdown').click(); await sleep(400);
      const a = await archivos(p);
      ok(a.length === 1 && a[0].n === 'pagina-con-n.md' && a[0].t.includes('Texto con acentuación'), 'exportar una página guarda su Markdown', a);
    } else {
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.getByText('Exportar a Markdown').click()]);
      ok(!!d && d.suggestedFilename() === 'pagina-con-n.md', 'en el navegador se descarga', d && d.suggestedFilename());
    }
    ok(!p.errs.length, 'sin errores', p.errs);
    await ctx.close();
  }

  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
