// Copiar en WHIDER, en el móvil: cada botón deja en el portapapeles lo que dice, y se puede pegar.
//  - Como en un navegador, y también donde navigator.clipboard se niega (la vista web de la app de Android puede hacerlo).
//  - Si no hay manera de copiar, lo dice en vez de callarse (o de decir que sí).
const { chromium, devices } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x) : '')); if (!c) fails++; };

async function abrir(b, modo) {
  const ctx = await b.newContext({ ...devices['Pixel 7'], permissions: modo === 'deja' ? ['clipboard-read', 'clipboard-write'] : [] });
  await ctx.addInitScript((modo) => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now(), firstSteps: { hidden: true } }));
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (modo === 'deja') return;
    const no = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
    ['write', 'writeText', 'read', 'readText'].forEach((k) => { Object.defineProperty(window.Clipboard.prototype, k, { value: no }); });
    if (modo === 'nada') { const de = document.execCommand; document.execCommand = function (c) { return c === 'copy' ? false : de.apply(document, arguments); }; }
  }, modo);
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => window.Whider && window.Whider.Pages && document.querySelector('.screen.active'));
  await sleep(900);
  p.pagina = await p.evaluate(() => {
    const W = window.Whider, B = W.Pages.block;
    W.State.addTask({ text: 'Comprar pan de pueblo', notes: 'En la plaza' });
    window.__avisos = [];
    new MutationObserver((l) => l.forEach((x) => x.addedNodes.forEach((n) => window.__avisos.push(n.textContent.trim()))))
      .observe(document.getElementById('toastRoot'), { childList: true });
    return W.Pages.create({ title: 'Para copiar', blocks: [B('p', 'Una línea suelta'), B('code', 'let total = 1'), B('table', '', { rows: [['Leche', '2'], ['Huevos', '12']] }), B('p', 'La última')] }).id;
  });
  return p;
}

(async () => {
  const b = await chromium.launch();
  for (const [modo, donde] of [['deja', 'como en un navegador'], ['niega', 'donde navigator.clipboard se niega'], ['nada', 'sin manera de copiar']]) {
    const p = await abrir(b, modo);
    const toca = async (sel, texto) => { await (texto ? p.locator(sel).filter({ hasText: texto }) : p.locator(sel)).last().tap({ timeout: 6000 }); await sleep(320); };
    const cierra = async () => { await p.evaluate(() => { document.querySelectorAll('.sheet-layer.open .circle-btn').forEach((x) => { /** @type {HTMLElement} */ (x).click(); }); }); await sleep(400); };
    /** Lo que sale al pegarlo con el teclado en una tarea nueva */
    const pega = async () => {
      await p.evaluate(() => { window.Whider.Router.go('home'); });
      await toca('#fab');
      await p.waitForFunction(() => document.activeElement.matches('.sheet-layer.open .qa-input'));
      await p.keyboard.press('Control+V');
      await sleep(300);
      const v = await p.evaluate(() => { const c = /** @type {HTMLTextAreaElement} */ (document.querySelector('.sheet-layer.open .qa-input')), v = c.value; c.value = ''; c.dispatchEvent(new Event('input', { bubbles: true })); return v; });
      await cierra();
      return v;
    };
    const copia = async (que, debe, dice, f) => {
      await p.evaluate(() => { window.__avisos = []; });
      await f();
      await sleep(300);
      const avisos = await p.evaluate(() => window.__avisos.join(' · '));
      await cierra();
      if (modo === 'nada') { ok(avisos === 'No se ha podido copiar', donde + ': ' + que + ' lo dice', avisos); return; }
      const sale = await pega();
      ok(avisos === dice && debe.test(sale), donde + ': ' + que + ' copia lo que dice', { avisos, sale });
    };
    const pagina = async () => { await p.evaluate((id) => { window.Whider.Router.go('notes'); window.Whider.Notes.openPage(id); }, p.pagina); await sleep(450); };

    await copia('«Copiar el texto» de una tarea', /^Comprar pan de pueblo\n\nEn la plaza$/, 'Copiada', async () => {
      await toca('.dock [data-go]', 'Tareas');
      await toca('#screen-tasks .smart', 'Todas');
      await toca('.screen.active li.task', 'Comprar pan de pueblo');
      await toca('.sheet-layer.open [aria-label="Más opciones de la tarea"]');
      await toca('.menu .menu-item', 'Copiar el texto');
    });
    await copia('«Copiar el código»', /^let total = 1$/, 'Copiado', async () => { await pagina(); await toca('#screen-notes .bk-copy'); });
    await copia('«Copiar la tabla»', /^Leche\t2\nHuevos\t12$/, 'Tabla copiada', async () => {
      await pagina();
      await toca('#screen-notes .bk-cell', 'Leche');
      await toca('#screen-notes [title="Opciones de la tabla"]');
      await toca('.menu .menu-item', 'Copiar la tabla');
    });
    await copia('«Copiar» de un bloque', /^Una línea suelta$/, 'Bloque copiado', async () => {
      await pagina();
      await toca('#screen-notes .bk-text', 'Una línea suelta');
      await toca('.kb-bar.show .kb-btn[aria-label^="Opciones del bloque"]');
      await toca('.menu .menu-item', 'Copiar');
    });
    await copia('«Copiar el contenido» de una página', /^Una línea suelta\n[^]*let total = 1[^]*La última$/, 'Contenido copiado', async () => {
      await pagina();
      await toca('#screen-notes .pg-acts [aria-label="Más opciones"]');
      await toca('.menu .menu-item', 'Copiar el contenido');
    });
    await copia('«Copiar el texto» de un comentario', /^Me gustaría un modo claro\n\n---\nWHIDER 1\.0/, 'Copiado', async () => {
      await p.evaluate(() => { window.Whider.Help.feedback('idea'); });
      await sleep(500);
      await p.locator('.sheet-layer.open .hp-text').fill('Me gustaría un modo claro');
      await toca('.sheet-layer.open .btn', 'Copiar el texto');
      await p.locator('.sheet-layer.open .hp-text').fill('');
    });
    await copia('«Copiar» de los errores recientes', /Fallo de ejemplo/, 'Copiado', async () => {
      await p.evaluate(() => { window.Whider.Errors.record(new Error('Fallo de ejemplo')); window.Whider.Settings.open('help'); });
      await sleep(600);
      await toca('.sheet-layer.open .cell', 'Errores recientes');
      await toca('.sheet-layer.open .btn', 'Copiar');
    });
    ok(!p.errs.length, donde + ': sin errores de JavaScript', p.errs);
    await p.context().close();
  }
  await b.close();
  console.log(fails ? fails + ' FALLOS' : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
