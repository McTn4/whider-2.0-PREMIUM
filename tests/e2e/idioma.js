// El idioma de la primera vez (emuladores): con el dispositivo en inglés, WHIDER empieza en inglés (el acceso, la
// presentación y la app, sin restos en español); en español o en otro idioma, en español. Quien ya la usaba sin haberlo
// elegido sigue en español, también después de cerrar sesión, y lo elegido en Ajustes manda.
const { chromium } = require('playwright');
const { APP } = require('./_util');
const { simular, entrar } = require('./_cuentas');

const EMU = 'http://127.0.0.1:9099', PROJECT = 'demo-whider';
const cfg = {
  firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' },
  googleWebClientId: 'x', requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 }
};
const ESPANOL = /[áéíóúñ¿¡«»]|\b(de|del|la|las|el|los|que|y|en|con|sin|para|por|una|un|tu|tus|más|hoy|mañana|tarea|tareas|cuenta|continuar|entrar|ajustes|cuaderno|siguiente|omitir)\b/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 500) : '')); if (!c) fails++; };
async function espera(p, fn, ms) {
  const fin = Date.now() + (ms || 10000);
  while (Date.now() < fin) {
    try { if (await p.evaluate(fn)) return true; } catch (e) { /* recargando */ }
    await sleep(100);
  }
  return false;
}
/** Abre la app con el dispositivo en ese idioma y con lo que ya hubiera guardado en él */
async function abrir(b, locale, guardado) {
  const ctx = await b.newContext({ viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true, locale });
  await ctx.addInitScript((c) => { window.WHIDER_CONFIG = c; }, cfg);
  await ctx.addInitScript((g) => {
    if (sessionStorage.getItem('puesto')) return;
    sessionStorage.setItem('puesto', '1');
    Object.keys(g).forEach((k) => localStorage.setItem(k, g[k]));
  }, guardado || {});
  await ctx.addInitScript(simular);
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => ok(false, 'sin errores de página', e.message));
  await p.goto(APP);
  await espera(p, () => window.Whider && Whider.I18n && Whider.AuthScreen, 15000);
  return { ctx, p };
}
const idioma = (p) => p.evaluate(() => [Whider.I18n.lang, document.documentElement.lang, localStorage.getItem('whider.lang')].join(' '));
/** Las líneas visibles (y las etiquetas) que siguen en español */
const restos = async (p, sel) => (await p.evaluate((s) => {
  const z = s ? document.querySelector(s) : document.body, out = z ? z.innerText.split('\n').map((l) => l.trim()).filter(Boolean) : [];
  if (z) z.querySelectorAll('[aria-label],[title],[placeholder]').forEach((el) => { if (el.offsetParent !== null) ['aria-label', 'title', 'placeholder'].forEach((a) => { const v = el.getAttribute(a); if (v) out.push(v); }); });
  return out;
}, sel || '')).filter((l) => ESPANOL.test(l));

(async () => {
  const b = await chromium.launch();

  const enIngles = async () => {
    const { ctx, p } = await abrir(b, 'en-US');
    await espera(p, () => Whider.AuthScreen.isOpen() && document.querySelector('#authRoot .provider-btn.google'), 15000);
    await sleep(600);
    ok((await idioma(p)) === 'en en en', 'dispositivo en inglés: la app empieza en inglés y lo recuerda', await idioma(p));
    const boton = await p.locator('#authRoot .provider-btn.google').innerText();
    ok(/Continue with Google/.test(boton) && !(await restos(p, '#authRoot')).length, 'el acceso, en inglés («' + boton.trim() + '»)', await restos(p, '#authRoot'));
    await entrar(p, 'emma.english@example.com', 'Emma');
    await espera(p, () => Whider.Onboarding.isOpen(), 15000);
    await sleep(800);
    for (let paso = 1; paso <= 4 && (await p.evaluate(() => Whider.Onboarding.isOpen())); paso++) {
      const r = await restos(p, '#onboardingRoot');
      ok(!r.length, 'la presentación, paso ' + paso + ', en inglés', r);
      await p.evaluate(() => document.querySelector('#onboardingRoot .ob-foot .btn.primary').click());
      await sleep(500);
    }
    await espera(p, () => !Whider.Onboarding.isOpen(), 6000);
    await sleep(800);
    const r = await restos(p, '#screen-home');
    ok(!r.length, 'y la pantalla de inicio', r);
    // Lo elegido en Ajustes manda
    await p.evaluate(() => Whider.I18n.set('es'));
    await sleep(1500);
    await espera(p, () => window.Whider && Whider.State && Whider.State.meta && Whider.State.meta.onboarded, 15000);
    ok((await idioma(p)) === 'es es es', 'al elegir español en Ajustes, en español (también con el dispositivo en inglés)', await idioma(p));
    await ctx.close();
  };

  const otros = async () => {
    for (const locale of ['es-ES', 'es-MX', 'fr-FR']) {
      const { ctx, p } = await abrir(b, locale);
      ok((await idioma(p)) === 'es es es', 'dispositivo en ' + locale + ': en español', await idioma(p));
      await ctx.close();
    }
  };

  const antiguos = async () => {
    // Ya la usaba (sin elegir idioma) en un navegador en inglés: sigue en español
    const { ctx, p } = await abrir(b, 'en-US', { 'whider.meta.v1': JSON.stringify({ onboarded: true, createdAt: Date.now() }) });
    ok((await idioma(p)) === 'es es es', 'quien ya la usaba sin elegir idioma sigue en español', await idioma(p));
    await p.evaluate(() => { localStorage.removeItem('whider.meta.v1'); });
    await p.reload();
    await espera(p, () => window.Whider && Whider.I18n && Whider.AuthScreen, 15000);
    ok((await idioma(p)) === 'es es es', 'también cuando el dispositivo queda vacío (al cerrar sesión)', await idioma(p));
    await ctx.close();
  };

  await Promise.all([enIngles(), otros(), antiguos()]);
  await b.close();
  console.log(fails ? fails + ' FALLOS' : 'TODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
