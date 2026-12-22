// Lo que llega de fuera cuando todavía no se puede abrir (emuladores): un texto compartido con WHIDER antes de entrar
// (espera a que entres y a que acabe la presentación), una invitación sin sesión (pide entrar y se abre después de la
// presentación) y con la sesión aún abriéndose (no pide entrar otra vez); y los correos de la cuenta, en tu idioma.
const { chromium } = require('playwright');
const { APP } = require('./_util');
const { simular, entrar } = require('./_cuentas');

const EMU = 'http://127.0.0.1:9099', FS = 'http://127.0.0.1:8085', PROJECT = 'demo-whider';
const cfg = {
  firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' },
  googleWebClientId: 'x', requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); if (!c) fails++; };
async function espera(p, fn, arg, ms) {
  const fin = Date.now() + (ms || 10000);
  while (Date.now() < fin) {
    try { if (await p.evaluate(fn, arg)) return true; } catch (e) { /* recargando */ }
    await sleep(100);
  }
  return false;
}
async function contexto(b, idioma) {
  const ctx = await b.newContext({ viewport: { width: 412, height: 820 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript((c) => { window.WHIDER_CONFIG = c; }, cfg);
  await ctx.addInitScript((l) => { if (l) localStorage.setItem('whider.lang', l); }, idioma || '');
  await ctx.addInitScript(simular);
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.idiomas = new Set();
  p.on('request', (r) => { const l = r.headers()['x-firebase-locale']; if (l) p.idiomas.add(l); });
  p.on('pageerror', (e) => ok(false, 'sin errores de página', e.message));
  return { ctx, p };
}
const editor = (p) => p.evaluate(() => { const s = document.querySelector('.sheet-layer.open'); return s ? [...s.querySelectorAll('input,textarea')].map((x) => x.value).filter(Boolean) : []; });
const tapa = (p) => p.evaluate(() => Whider.AuthScreen.isOpen());
const omitir = async (p) => {
  await espera(p, () => Whider.Onboarding.isOpen(), null, 12000);
  await sleep(1500);
  const antes = await editor(p);
  await p.locator('#onboardingRoot .nav-btn').first().click();
  return antes;
};

(async () => {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const b = await chromium.launch();

  const compartir = async () => {
    const { ctx, p } = await contexto(b, 'en');
    await p.goto(APP + '?' + new URLSearchParams({ title: 'Receta de croquetas', text: 'Para el domingo', url: 'https://example.com/croquetas' }));
    await espera(p, () => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen(), null, 15000);
    await sleep(1500);
    ok(!(await editor(p)).length && (await tapa(p)), 'sin haber entrado, lo compartido no se abre encima de la pantalla de acceso', await editor(p));
    await entrar(p, 'ana.comparte@example.com', 'Ana');
    ok(!(await omitir(p)).length, 'tampoco encima de la presentación');
    await espera(p, () => !!document.querySelector('.sheet-layer.open'), null, 6000);
    const r = await editor(p);
    ok(r.includes('Receta de croquetas') && r.some((x) => /Para el domingo\nhttps:\/\/example\.com\/croquetas/.test(x)), 'al acabar, se abre la tarea nueva con el título, el texto y el enlace', r);
    ok([...p.idiomas].join() === 'en', 'los correos de la cuenta se piden en el idioma de la app', [...p.idiomas]);
    // Con la sesión ya abierta, directamente
    await p.goto(APP + '?' + new URLSearchParams({ text: 'Comprar pan' }));
    await espera(p, () => !!document.querySelector('.sheet-layer.open'), null, 10000);
    ok((await editor(p)).includes('Comprar pan') && !(await tapa(p)), 'con la sesión abierta, lo compartido se abre directamente', await editor(p));
    ok(await p.evaluate(() => !location.search && !sessionStorage.getItem('whider.shared')), 'y no vuelve a salir al recargar');
    await ctx.close();
  };

  const invitar = async () => {
    const { ctx, p } = await contexto(b);
    const enlace = APP + '#i=' + encodeURIComponent('c=WH-ABC234&k=clave&t=f&n=Luis');
    // Sin sesión: pide entrar y la invitación espera
    await p.goto(enlace);
    await espera(p, () => window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen(), null, 15000);
    await sleep(1200);
    ok(await tapa(p), 'una invitación sin haber entrado: se pide entrar');
    await entrar(p, 'luis.invitado@example.com', 'Marta');
    ok(!(await omitir(p)).length && !(await p.evaluate(() => !!document.querySelector('.sheet-layer.open'))), 'la invitación no se abre encima de la presentación');
    const abre = (ms) => espera(p, () => /Luis/.test((document.querySelector('.sheet-layer.open .inv-hero') || {}).innerText || ''), null, ms);
    ok(await abre(12000), 'y al acabarla se abre sola');
    await espera(p, () => Whider.Sync.status === 'synced', null, 12000);
    // Con sesión y una red lenta: mientras se abre la sesión no se pide entrar otra vez
    await p.route(/js\/vendor\/firebase\.js/, async (r) => { await sleep(3000); await r.continue(); });
    let pidio = false;
    const mira = setInterval(() => { p.evaluate(() => !!(window.Whider && Whider.AuthScreen && Whider.AuthScreen.isOpen())).then((x) => { if (x) pidio = true; }, () => {}); }, 80);
    await p.goto('about:blank');
    await p.goto(enlace);
    const sale = await abre(15000);
    clearInterval(mira);
    ok(!pidio, 'con la sesión todavía abriéndose, la invitación no pide entrar otra vez');
    ok(sale, 'y se abre en cuanto está la sesión');
    await ctx.close();
  };

  await Promise.all([compartir(), invitar()]);
  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
