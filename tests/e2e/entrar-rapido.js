// 1.0 · Entrar rápido y sin sorpresas (emuladores)
//  - Solo se ofrece lo que Firebase tiene activado: Apple sin configurar del todo («Code flow is not enabled for
//    Apple») no aparece. Se recuerda unas horas (sin volver a preguntar) y vuelve en cuanto Firebase lo acepta. Nunca
//    una pantalla sin botones, y sin respuesta de Firebase no se quita nada.
//  - Si aun así Firebase rechaza un método, el error lo dice claro.
//  - Con el dominio propio (ownAuthDomain), en el móvil se entra en la misma pestaña: ida y vuelta al proveedor, sin
//    ventanas. Volver sin entrar no da error. En el ordenador, la ventana de siempre (la app no se recarga).
//  - Desde el navegador interno de otra app (Instagram, TikTok…), donde Google puede no dejar entrar, se dice y se copia el
//    enlace para seguir en el del móvil, con la invitación si se venía de una.
//  - En el iPhone, desde su icono, se entra en la página /entrar/, encima de la app: es ella la que abre la ventana de Google
//    y le pasa la sesión (la ventana de Firebase no puede). Cerrarla sin entrar deja el botón listo otra vez.
//  - Android con el dominio propio: Microsoft y Apple en una pestaña dentro de la app, preparada al abrir la pantalla
//    de acceso; sin él, en el navegador como siempre. La página /entrar/ va directa al proveedor (sin pulsar nada) y
//    vuelve a la app con la sesión; si se vuelve sin entrar, espera al botón (no vuelve a empezar sola).
//  - Android con Google: si con la lista de cuentas del móvil no se entra (se cierra, no funciona o no hay cuentas), queda
//    «Entrar con Google en el navegador». Cerrarla no es un error; y si falla, el mensaje es para quien usa la app: lo que ha
//    dicho el sistema queda en Ayuda → Errores recientes.
//  - Con mala conexión: a una cuenta nueva se le presenta la app nada más entrar, no segundos después encima de lo que
//    esté escribiendo; a quien ya la usaba no se le presenta otra vez porque la nube tarde; y a quien entra en otro móvil sin
//    haberla hecho no se le pone encima si ya está escribiendo: le sale la próxima vez, o antes de una invitación.
//  - Si el navegador es tan antiguo que no entiende el sistema de cuentas (en Android, la vista web sin actualizar), dice qué
//    hay que actualizar, y no «Comprueba tu conexión».
// La ventana y la redirección de cada proveedor se simulan (ver _cuentas.js); todo lo demás es lo de verdad.
const { chromium, devices } = require('playwright');
const { APP, BASE } = require('./_util');
const { simular, entrar, cuenta, marcoDeFirebase, ventanaDeFirebase, VENTANA } = require('./_cuentas');

const EMU = 'http://127.0.0.1:9099', PROJECT = 'demo-whider';
const cfg = {
  firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' },
  requireAccount: true,
  // providers: la app pregunta qué proveedores hay activados (el emulador no lo sabe responder: aquí se simula)
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085, providers: true },
  links: { base: 'https://whider.com' }
};
// La web publicada con su dominio como dominio de acceso (aquí, el servidor de pruebas)
const propio = Object.assign({}, cfg, { ownAuthDomain: true, links: { base: BASE } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => {
  console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra) : ''));
  if (!c) fails++;
};
async function waitFor(p, fn, arg, ms) {
  const end = Date.now() + (ms || 15000);
  while (Date.now() < end) {
    try {
      if (await p.evaluate(fn, arg)) return true;
    } catch (e) {
      /* recargando */
    }
    await sleep(300);
  }
  return false;
}
/** Lo que responde Firebase a createAuthUri para cada proveedor: 'ok', 'off' (no activado) o 'caido' (sin respuesta) */
function sondeo(resp, hits) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
  return (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const id = JSON.parse(req.postData() || '{}').providerId;
    hits.push(id);
    const r = resp[id] || 'ok';
    if (r === 'caido') return route.abort('internetdisconnected');
    const body = r === 'ok' ? { kind: 'identitytoolkit#CreateAuthUriResponse', authUri: 'https://proveedor.example/auth', providerId: id, sessionId: 'x' } : { error: { code: 400, message: 'OPERATION_NOT_ALLOWED : Code flow is not enabled for Apple.', errors: [] } };
    return route.fulfill({ status: r === 'ok' ? 200 : 400, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  };
}
const SONDA = /accounts:createAuthUri/;
async function device(b, conf, opts, init, label) {
  const ctx = await b.newContext(Object.assign({ viewport: { width: 1280, height: 860 } }, opts || {}));
  await ctx.addInitScript((c) => {
    window.WHIDER_CONFIG = c;
  }, conf);
  await ctx.addInitScript(simular);
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage();
  p.errs = [];
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => p.errs.push(label + ': ' + e.message));
  return p;
}
const visibles = (p) => p.evaluate(() => Array.from(document.querySelectorAll('#authRoot .provider-btn')).filter((x) => !x.hidden && x.getClientRects().length).map((x) => x.textContent.trim()));
const caducar = (p) =>
  p.evaluate(() => {
    const k = JSON.parse(localStorage.getItem('whider.providers') || 'null');
    if (k) localStorage.setItem('whider.providers', JSON.stringify(Object.assign(k, { at: 0 })));
  });

(async () => {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  const b = await chromium.launch();

  /* 1. Solo lo que Firebase tiene activado */
  const hits = [];
  const A = await device(b, cfg, null, null, 'A');
  await A.context().route(SONDA, sondeo({ 'apple.com': 'off' }, hits));
  await A.goto(APP);
  ok(await waitFor(A, () => Whider.AuthScreen.isOpen() && document.querySelector('#authRoot .provider-btn.apple').hidden), 'Apple sin configurar en Firebase: su botón desaparece');
  let vis = await visibles(A);
  ok(vis.join(' | ') === 'Continuar con Google | Continuar con Microsoft', 'quedan Google y Microsoft', vis);
  ok(hits.slice().sort().join() === 'apple.com,google.com,microsoft.com', 'se pregunta a Firebase por los tres (sin abrir nada)', hits);
  // Se recuerda: al volver, Apple ya no está desde el principio y no se pregunta otra vez
  await A.reload();
  await waitFor(A, () => Whider.AuthScreen.isOpen());
  ok((await A.evaluate(() => document.querySelector('#authRoot .provider-btn.apple').hidden)) && hits.length === 3, 'se recuerda: al volver no aparece y no se pregunta otra vez', hits.length);
  // En cuanto Firebase acepta Apple (pasadas unas horas), vuelve
  await A.context().unroute(SONDA);
  await A.context().route(SONDA, sondeo({}, hits));
  await caducar(A);
  await A.reload();
  ok(await waitFor(A, () => Whider.AuthScreen.isOpen() && !document.querySelector('#authRoot .provider-btn.apple').hidden), 'cuando Firebase acepta Apple, el botón vuelve');
  vis = await visibles(A);
  ok(vis.length === 3, 'otra vez los tres', vis);
  // Nunca una pantalla sin botones
  await A.context().unroute(SONDA);
  await A.context().route(SONDA, sondeo({ 'google.com': 'off', 'microsoft.com': 'off', 'apple.com': 'off' }, hits));
  await caducar(A);
  const antes = hits.length;
  await A.reload();
  await waitFor(A, (n) => Whider.AuthScreen.isOpen() && JSON.parse(localStorage.getItem('whider.providers')).at > 0, antes);
  await sleep(400);
  vis = await visibles(A);
  ok(vis.length === 3, 'si Firebase rechazara los tres, se enseñan igual (nunca una pantalla vacía)', vis);
  // Sin respuesta de Firebase (sin conexión, caído): no se quita nada ni se recuerda nada
  await A.context().unroute(SONDA);
  await A.context().route(SONDA, sondeo({ 'google.com': 'caido', 'microsoft.com': 'caido', 'apple.com': 'caido' }, hits));
  await A.evaluate(() => localStorage.removeItem('whider.providers'));
  const n0 = hits.length;
  await A.reload();
  await waitFor(A, (n) => Whider.AuthScreen.isOpen(), n0);
  await sleep(1200);
  vis = await visibles(A);
  ok(vis.length === 3 && hits.length > n0 && (await A.evaluate(() => localStorage.getItem('whider.providers'))) === null, 'sin respuesta de Firebase: los tres y nada recordado', vis);
  // Si Firebase rechaza un método al entrar, el error lo dice claro
  await A.context().unroute(SONDA);
  await waitFor(A, () => !!window.WFB);
  await A.evaluate(() => {
    window.WFB.signInWithPopup = () => Promise.reject(Object.assign(new Error('auth/operation-not-allowed'), { code: 'auth/operation-not-allowed' }));
  });
  await A.click('#authRoot .provider-btn.apple');
  await sleep(500);
  const err = await A.evaluate(() => ({ text: (document.querySelector('#authRoot .auth-error.show') || {}).textContent || '', loading: !!document.querySelector('#authRoot .provider-btn.loading') }));
  ok(/aún no está disponible\. Entra con otro/.test(err.text) && !err.loading, 'un método rechazado: «aún no está disponible. Entra con otro» (y se puede elegir otro)', err);

  /* 1 b. En el navegador interno de otra app */
  const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ', AND = 'Mozilla/5.0 (Linux; Android 10; K';
  const INSTAGRAM = IOS + 'Mobile/15E148 Instagram 408.0.0.51.78 (iPhone15,3; iOS 18_5; es_ES; es; scale=3.00; IABMV/1) Safari/604.1';
  const dentro = { Instagram: INSTAGRAM, TikTok: IOS + 'Version/18.5 Mobile/15E148 Safari/604.1 musical_ly_46.4.0 JsSdk/2.0 BytedanceWebview/d8a21c6',
    'Facebook en Android': AND + ') AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/540.0.0.0;]',
    'otra, en el iPhone': IOS + 'Mobile/15E148', 'otra, en Android': AND + '; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36' };
  const fuera = { Safari: IOS + 'Version/18.5 Mobile/15E148 Safari/604.1', 'Chrome en el iPhone': IOS + 'CriOS/143.0.0.0 Mobile/15E148 Safari/604.1', 'Firefox en el iPhone': IOS + 'FxiOS/146.0 Mobile/15E148 Safari/605.1.15',
    'Chrome en Android': AND + ') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', 'Samsung Internet': AND + ') AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36' };
  const mal = await A.evaluate(([d, f]) => {
    const es = (ua) => { Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true }); return Whider.U.embedded(); };
    return Object.keys(d).filter((k) => !es(d[k])).concat(Object.keys(f).filter((k) => es(f[k])));
  }, [dentro, fuera]);
  ok(!mal.length, 'se reconocen los navegadores internos de otras apps, y no los de verdad', mal);
  const N = await device(b, cfg, { ...devices['iPhone 15'], userAgent: INSTAGRAM, permissions: ['clipboard-read', 'clipboard-write'] }, null, 'Instagram');
  await N.goto(APP + '#i=' + encodeURIComponent('c=WH-ABC123&k=clave&t=f&n=Ana'));
  await waitFor(N, () => Whider.AuthScreen.isOpen());
  await sleep(1500); // al arrancar, la app recoge la invitación y la vuelve a dejar esperando
  const copiado = async () => {
    await N.getByRole('button', { name: 'Copiar el enlace' }).click().catch(() => {});
    await sleep(300);
    return N.evaluate(() => navigator.clipboard.readText());
  };
  ok(/dentro de otra app.* Safari/.test(await N.innerText('#authRoot')) && (await copiado()) === cfg.links.base + '/i/?c=WH-ABC123&k=clave&t=f&n=Ana', 'desde Instagram: se dice cómo seguir en Safari, y el enlace que se copia lleva la invitación', await copiado());
  await N.evaluate(() => localStorage.removeItem('whider.pendingInvite'));
  ok((await copiado()) === cfg.links.base + '/app', 'sin invitación, el de WHIDER', await copiado());
  ok((await visibles(N)).length > 1 && !(await N.evaluate(() => Whider.Install.canInstall())), 'los botones para entrar siguen ahí, y no se ofrece instalarla');
  ok(!(await A.evaluate(() => { delete navigator.userAgent; Whider.AuthScreen.close(); Whider.AuthScreen.open(); return !!document.querySelector('.auth-out'); })), 'en un navegador de verdad no sale nada');

  /* 2. Web en el móvil con el dominio propio: en la misma pestaña */
  const M = await device(b, propio, { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true }, null, 'Móvil');
  const ventanas = [];
  M.context().on('page', (x) => ventanas.push(x.url()));
  await M.goto(APP);
  await waitFor(M, () => Whider.AuthScreen.isOpen());
  ok(await M.evaluate(() => matchMedia('(hover: none) and (pointer: coarse)').matches), 'móvil (táctil, sin ratón)');
  // Volver del proveedor sin entrar: sin error y se puede volver a intentar
  // (__marca se pierde al recargar: así se sabe que hubo ida y vuelta en la misma pestaña)
  await M.evaluate(() => {
    window.__cuentaPrueba = null;
    window.__marca = 1;
  });
  await M.click('#authRoot .provider-btn.google');
  await sleep(1500);
  ok(
    await waitFor(M, () => Whider.AuthScreen.isOpen() && window.__marca === undefined && !document.querySelector('#authRoot .provider-btn.loading') && !document.querySelector('#authRoot .auth-error.show') && !sessionStorage.getItem('whider.googleRedirect')),
    'volver del proveedor sin entrar: sin error, se puede volver a intentar'
  );
  // Volver atrás y que el navegador la enseñe como estaba, sin cargarla otra vez (lo normal en el iPhone)
  const atras = await M.evaluate(async () => {
    const b = document.querySelector('#authRoot .provider-btn.google'),
      se = () => ({ parado: b.disabled, marca: sessionStorage.getItem('whider.googleRedirect'), error: !!document.querySelector('#authRoot .auth-error.show') }),
      va = window.WFB.signInWithRedirect,
      espera = (ms) => new Promise((r) => setTimeout(r, ms));
    window.WFB.signInWithRedirect = () => new Promise(() => {});
    b.click();
    await espera(400);
    // Con la página todavía cargando al pulsar, el aviso de que ha cargado llega después
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    await espera(100);
    const yendo = se();
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await espera(100);
    window.WFB.signInWithRedirect = va;
    return { yendo, vuelta: se() };
  });
  ok(atras.yendo.parado && atras.yendo.marca === 'google.com', 'al irse al proveedor, el botón espera', atras.yendo);
  ok(!atras.vuelta.parado && !atras.vuelta.marca && !atras.vuelta.error, 'al volver atrás con la página como estaba, los botones vuelven a servir', atras.vuelta);
  // Entrar: ida y vuelta en la misma pestaña
  await M.evaluate(() => {
    window.__marca = 1;
  });
  await entrar(M, 'eva@example.com', 'Eva', 'microsoft');
  ok(await waitFor(M, () => !!(Whider.Auth.user && !Whider.AuthScreen.isOpen() && Whider.Auth.providerName() === 'Microsoft' && window.__marca === undefined)), 'móvil: entra con Microsoft en la misma pestaña (ida y vuelta, la página se recarga)');
  ok(ventanas.length === 0, 'sin abrir ninguna ventana', ventanas);

  // Al volver, Firebase tarda (o no contesta): el botón espera en vez de quedarse como si nada, y al final se dice
  const Muda = await device(
    b,
    propio,
    { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true },
    () => {
      if (!sessionStorage.getItem('otraVez')) sessionStorage.setItem('whider.googleRedirect', 'google.com');
      sessionStorage.setItem('otraVez', '1');
      const { set, get } = Object.getOwnPropertyDescriptor(window, 'WFB');
      Object.defineProperty(window, 'WFB', {
        configurable: true,
        get,
        set(v) {
          set(v);
          get().getRedirectResult = () => new Promise(() => {});
        }
      });
    },
    'Móvil sin respuesta'
  );
  await Muda.clock.install();
  await Muda.goto(APP);
  const suBoton = () =>
    Muda.evaluate(() => ({
      espera: !!document.querySelector('#authRoot .provider-btn.google.loading'),
      error: (document.querySelector('#authRoot .auth-error.show') || {}).textContent || ''
    }));
  for (let i = 0; i < 30 && !(await Muda.evaluate(() => window.Whider && Whider.Auth.loaded())); i++) await Muda.clock.runFor(200);
  await Muda.clock.runFor(12000);
  const tarda = await suBoton();
  await Muda.clock.runFor(20000);
  const nada = await suBoton();
  ok(tarda.espera && !tarda.error, 'al volver, si Firebase tarda, el botón sigue esperando', tarda);
  ok(!nada.espera && /internet/.test(nada.error), 'y si no contesta, se dice y se puede volver a intentar', nada);

  /* 3. Web en el ordenador con el dominio propio: la ventana de siempre (la app no se recarga) */
  const O = await device(b, propio, null, null, 'Ordenador');
  await O.goto(APP);
  await waitFor(O, () => Whider.AuthScreen.isOpen());
  await O.evaluate(() => {
    window.__marca = 1;
  });
  await entrar(O, 'gael@example.com', 'Gael');
  ok(await waitFor(O, () => !!(Whider.Auth.user && !Whider.AuthScreen.isOpen() && window.__marca === 1)), 'ordenador: entra con la ventana de Google, sin recargar la app');

  // En el iPhone, desde su icono, con la ventana de Firebase de verdad (aquí no se simula signInWithPopup)
  const iphone = await b.newContext({ ...devices['iPhone 15'] });
  await iphone.addInitScript((c) => { window.WHIDER_CONFIG = c; Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }); }, cfg);
  await iphone.addInitScript(marcoDeFirebase);
  await iphone.route(VENTANA, ventanaDeFirebase(cuenta('noa@example.com', 'Noa')));
  const I = await iphone.newPage();
  I.errs = [];
  I.setDefaultTimeout(10000);
  iphone.on('weberror', (e) => I.errs.push('iPhone: ' + e.error().message));
  await I.goto(APP);
  await waitFor(I, () => Whider.AuthScreen.isOpen() && !!window.WFB);
  const nueva = async (p, boton) => {
    const w = iphone.waitForEvent('page', { timeout: 8000 }).catch(() => null);
    await p.click(boton);
    return w;
  };
  let v = await nueva(I, '#authRoot .provider-btn.microsoft');
  ok(v && /\/entrar\/\?p=microsoft\.com&s=[0-9a-f]{48}&to=icono$/.test(v.url()), 'iPhone, desde su icono: se entra en una página de WHIDER, encima de la app', v && v.url());
  // Sin entrar, con su botón: en el iPhone la página ocupa toda la pantalla y no hay otra forma de cerrarla
  const cancelar = v && (await v.waitForSelector('#cancel:not([hidden])', { timeout: 5000 }).catch(() => null));
  ok(cancelar && (await cancelar.textContent()) === 'Cancelar', 'la página tiene su botón para cerrarla');
  if (cancelar) await cancelar.click().catch(() => {});
  const libre = await waitFor(I, () => !document.querySelector('#authRoot .provider-btn.loading, #authRoot .provider-btn:disabled'), null, 5000);
  ok(libre && iphone.pages().length === 1 && !(await I.evaluate(() => document.querySelector('#authRoot .auth-error.show'))), 'con «Cancelar» se cierra y el botón de la app vuelve a servir, sin dar error');
  v = await nueva(I, '#authRoot .provider-btn.google');
  await v.waitForSelector('#go:not([hidden])');
  ok(/se cierra sola/.test(await v.textContent('#msg')), 'la página dice que se cierra sola al terminar', await v.textContent('#msg'));
  // Un mensaje sin su código no vale como sesión
  await I.evaluate(() => window.postMessage({ s: 'a'.repeat(48), u: 'e30' }, '*'));
  const google = await nueva(v, '#go');
  ok(google && (await google.textContent('p')) === 'encuentra a la app', 'la ventana de Google encuentra a la página que la abre');
  ok((await v.evaluate(() => navigator.standalone === true)) && (await I.evaluate(() => navigator.standalone === true && !Whider.Auth.user)), 'y WHIDER sigue esperando, y sabe que está abierta desde su icono');
  if (google) await google.click('button').catch(() => {});
  ok(await waitFor(I, () => !!Whider.Auth.user && !Whider.AuthScreen.isOpen(), null, 12000), 'al entrar, la sesión vuelve a WHIDER');
  await sleep(1200);
  ok(iphone.pages().length === 1, 'y las ventanas se cierran solas', iphone.pages().map((x) => x.url()));
  const copias = await I.evaluate(() => Object.keys(localStorage).filter((k) => /firebase.*whider-entrar/.test(k)));
  ok(!copias.length, 'y la página no deja guardada otra copia de la sesión', copias);
  await iphone.close();

  /* 4. Android con el dominio propio: pestaña dentro de la app, preparada de antemano */
  const android = () => {
    window.WhiderAndroid = { openUrl: (u) => (window.__navegador = u), openAuth: (u) => (window.__pestana = u), prepareAuth: (u) => (window.__preparada = u) };
  };
  const And = await device(b, Object.assign({}, cfg, { ownAuthDomain: true }), null, android, 'Android');
  await And.goto(APP);
  await waitFor(And, () => Whider.AuthScreen.isOpen());
  ok((await And.evaluate(() => window.__preparada)) === 'https://whider.com/entrar/', 'Android: la pestaña queda preparada al abrir la pantalla de acceso');
  await And.click('#authRoot .provider-btn.microsoft');
  await sleep(600);
  const tab = await And.evaluate(() => ({ tab: window.__pestana || '', nav: window.__navegador || '', aviso: (document.querySelector('.toast') || {}).textContent || '' }));
  ok(/^https:\/\/whider\.com\/entrar\/\?p=microsoft\.com&s=[0-9a-f]{48}&to=android$/.test(tab.tab) && !tab.nav && /pestaña/.test(tab.aviso), 'Android: Microsoft se abre en la pestaña dentro de la app y lo explica', tab);
  await And.click('.toast >> text=Cancelar');
  await sleep(400);
  // Sin el dominio propio, en el navegador (la página necesitaría una ventana, que esas pestañas no devuelven bien)
  const And2 = await device(b, cfg, null, android, 'Android 2');
  await And2.goto(APP);
  await waitFor(And2, () => Whider.AuthScreen.isOpen());
  await And2.click('#authRoot .provider-btn.apple');
  await sleep(600);
  const nav = await And2.evaluate(() => ({ tab: window.__pestana || '', nav: window.__navegador || '', prep: window.__preparada || '' }));
  ok(/\/entrar\/\?p=apple\.com&s=[0-9a-f]{48}&to=android$/.test(nav.nav) && !nav.tab && !nav.prep, 'Android sin el dominio propio: en el navegador, como siempre', nav);

  /* 4 b. Android: con la lista de cuentas del móvil no se ha entrado en Google */
  const conGoogle = () => { window.WhiderAndroid = { googleSignIn: () => (window.__lista = (window.__lista || 0) + 1), openUrl: (u) => (window.__navegador = u) }; };
  const G = await device(b, Object.assign({}, cfg, { googleWebClientId: 'x.apps.googleusercontent.com' }), { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true }, conGoogle, 'Android, Google');
  await G.goto(APP);
  await waitFor(G, () => Whider.AuthScreen.isOpen());
  const pantalla = () => G.evaluate(() => ({
    error: (document.querySelector('#authRoot .auth-error.show') || {}).textContent || '', otro: !!document.querySelector('#authRoot .auth-other').getClientRects().length,
    cargando: !!document.querySelector('#authRoot .provider-btn.loading'), todo: document.querySelector('#authRoot').innerText, apuntado: Whider.Errors.list().map((e) => e.msg)
  }));
  /** Pulsa «Continuar con Google» y responde lo que diría Android */
  const responde = async (tipo, detalle) => {
    const n = await G.evaluate(() => window.__lista || 0);
    await G.tap('#authRoot .provider-btn.google');
    await waitFor(G, (x) => window.__lista > x, n, 5000);
    await G.evaluate(([t, d]) => Whider.Auth.onNativeGoogle(null, t, d), [tipo, detalle]);
    await sleep(300);
    return pantalla();
  };
  let g = await pantalla();
  ok(!g.otro && !g.error, 'Android: al principio, solo los botones de siempre', g);
  // Así lo decía la app hasta la 2.3.9: «config», aunque solo se había cerrado la lista de cuentas
  g = await responde('config', 'GetCredentialCancellationException: [16] Cancelled by user.');
  ok(!g.error && !g.cargando && g.otro && !g.apuntado.length, 'Android: cerrar la lista de cuentas no es un error; se ofrece entrar en el navegador', g);
  g = await responde('config', 'GetCredentialException: [10] Developer console is not set up correctly.');
  ok(/^No se ha podido entrar con Google desde la app\. Hazlo en el navegador/.test(g.error) && g.otro, 'Android: si la lista de cuentas falla, se dice qué hacer', g);
  ok(!/Firebase|SHA|Exception|Developer/.test(g.todo) && g.apuntado.some((t) => /google-config.*Developer console/.test(t)), 'y lo técnico no se enseña: queda en Errores recientes', g);
  g = await responde('no-account', 'NoCredentialException: No credentials available');
  ok(/No hay ninguna cuenta de Google en este móvil/.test(g.error) && g.otro && !/Exception/.test(g.todo), 'Android: sin cuentas en el móvil, se dice y queda el navegador', g);
  await G.tap('#authRoot .auth-other');
  await sleep(500);
  // (La vuelta a la app con la sesión es la misma que con Microsoft y Apple: está en entrar.js)
  const conNavegador = await G.evaluate(() => ({ url: window.__navegador || '', aviso: (document.querySelector('.toast') || {}).textContent || '', error: !!document.querySelector('#authRoot .auth-error.show') }));
  ok(/^https:\/\/whider\.com\/entrar\/\?p=google\.com&s=[0-9a-f]{48}&to=android$/.test(conNavegador.url) && /navegador/.test(conNavegador.aviso) && !conNavegador.error, '«Entrar con Google en el navegador» abre la página para entrar', conNavegador);

  /* 5. La página /entrar/ con el dominio propio: directa al proveedor y de vuelta a la app */
  const S = 'b'.repeat(48);
  const E = await device(
    b,
    propio,
    { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true },
    () => {
      window.__cuentaPrueba = { sub: 'apple-florexamplecom', email: 'flor@example.com', name: 'Flor', proveedor: 'apple', verified: true };
    },
    '/entrar/'
  );
  await E.goto(BASE + '/entrar/?p=apple.com&s=' + S + '&to=android');
  await E.waitForSelector('#back:not([hidden])', { timeout: 15000 }).catch(() => {});
  const back = (await E.getAttribute('#back', 'href')) || '';
  ok(new RegExp('^intent://auth\\?s=' + S + '&u=[A-Za-z0-9_-]+#Intent;scheme=whider;package=com\\.whider\\.app;end$').test(back), '/entrar/: va sola al proveedor (sin pulsar nada) y vuelve a la app con la sesión', back.slice(0, 80));
  ok(await E.evaluate(() => !Object.keys(localStorage).some((k) => k.indexOf('firebase:authUser') === 0)), '/entrar/: cierra su sesión al terminar');
  // Volver del proveedor sin entrar: espera al botón (no vuelve a empezar sola)
  const E2 = await device(b, propio, { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true }, null, '/entrar/ 2');
  await E2.goto(BASE + '/entrar/?p=microsoft.com&s=' + S + '&to=android');
  await waitFor(E2, () => document.getElementById('go') && !document.getElementById('go').disabled && /Pulsa el botón/.test(document.getElementById('msg').textContent));
  await E2.evaluate(() => {
    window.__estable = 1;
  });
  await sleep(1500);
  const st = await E2.evaluate(() => ({ estable: window.__estable, go: !document.getElementById('go').disabled, back: document.getElementById('back').hidden, cancel: document.getElementById('cancel').hidden }));
  ok(st.estable === 1 && st.go && st.back, '/entrar/: si se vuelve sin entrar, espera al botón (sin bucles)', st);
  ok(st.cancel, '/entrar/: en Android, que ya tiene la barra del navegador para cerrarla, no sale «Cancelar»', st);

  /* 6. Con mala conexión (cada petición a la nube tarda), la presentación sale a su hora o no sale */
  const lenta = async (p, quien = 'Nieves', tarda = 2500) => {
    if (tarda) await p.route(/:8085\//, async (r) => { await sleep(tarda); await r.continue().catch(() => {}); });
    await p.goto(APP);
    await waitFor(p, () => Whider.AuthScreen.isOpen());
    await entrar(p, quien.toLowerCase() + '@example.com', quien);
    await p.waitForFunction(() => !Whider.AuthScreen.isOpen(), null, { timeout: 15000 });
  };
  const movil = { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true };
  const L = await device(b, cfg, movil, null, 'cuenta nueva');
  await lenta(L);
  await sleep(400);
  const pres = await L.evaluate(() => ({ abierta: Whider.Onboarding.isOpen(), nombre: (document.querySelector('.ob-input') || {}).value }));
  ok(pres.abierta && pres.nombre === 'Nieves', 'con mala conexión, a una cuenta nueva se le presenta la app nada más entrar, con su nombre', pres);
  await L.unroute(/:8085\//);
  await L.evaluate(() => { const o = document.querySelector('#onboardingRoot .nav-btn'); if (o) o.click(); Whider.State.addTask({ text: 'De antes' }); });
  ok(await waitFor(L, () => Whider.Sync.status === 'synced' && !Whider.Sync.pendingSince, null, 20000), 'y sus tareas llegan a la nube');
  await sleep(3500);   // ya no es una cuenta recién creada
  const L2 = await device(b, cfg, movil, null, 'cuenta de antes');
  await lenta(L2);
  await L2.locator('.screen.active input[aria-label="Nueva tarea para hoy"]').tap();
  await L2.keyboard.type('Regar las plantas');
  await sleep(5500);
  const sigue = await L2.evaluate(() => ({ presentacion: Whider.Onboarding.isOpen(), escrito: document.activeElement.value }));
  ok(!sigue.presentacion && sigue.escrito === 'Regar las plantas', 'a quien ya la usaba no se le presenta otra vez porque la nube tarde: sigue escribiendo', sigue);
  ok(await waitFor(L2, () => Whider.State.tasks.some((t) => t.text === 'De antes') && Whider.State.meta.onboarded && !Whider.Onboarding.isOpen(), null, 20000), 'y al contestar la nube, están sus tareas');
  // Quien se fue sin hacerla y entra en otro móvil: si ya está escribiendo cuando contesta la nube, tampoco se le pone encima
  const L3 = await device(b, cfg, movil, null, 'cuenta sin presentación');
  await lenta(L3, 'Olga', 0);
  ok(await waitFor(L3, () => Whider.Onboarding.isOpen() && Whider.Sync.status === 'synced', null, 20000), 'una cuenta nueva se va sin hacer la presentación');
  await sleep(3500);
  await L3.context().close();
  const L4 = await device(b, cfg, movil, null, 'cuenta sin presentación, otro móvil');
  await lenta(L4, 'Olga', 1200);
  await L4.locator('.screen.active input[aria-label="Nueva tarea para hoy"]').tap();
  await L4.keyboard.type('Regar las plantas');
  const contesta = await waitFor(L4, () => Whider.Sync.status === 'synced', null, 30000);
  await sleep(700);
  const escribe = await L4.evaluate(() => ({ presentacion: Whider.Onboarding.isOpen(), escrito: document.activeElement.value }));
  ok(contesta && !escribe.presentacion && escribe.escrito === 'Regar las plantas', 'y si en otro móvil ya está escribiendo cuando contesta la nube, no se le pone encima', { contesta, ...escribe });
  await L4.unroute(/:8085\//);
  const otra = await L4.context().newPage();
  await otra.goto(APP);
  ok(await waitFor(otra, () => Whider.Onboarding.isOpen(), null, 20000), 'le sale la próxima vez que abre la app');
  await otra.close();
  // Una invitación necesita antes su nombre, que se pone en la presentación: no puede quedarse esperando a la próxima vez
  await L4.evaluate(() => window.WhiderOpenLink('whider://i/?c=WH-ABC234&k=clave&t=f&n=Marta'));
  const primero = await waitFor(L4, () => Whider.Onboarding.isOpen(), null, 5000);
  await L4.evaluate(() => { const o = document.querySelector('#onboardingRoot .nav-btn'); if (o) o.click(); });
  const invita = await waitFor(L4, () => /Marta te invita/.test((document.querySelector('.invite-sheet') || {}).innerText || ''), null, 8000);
  ok(primero && invita, 'o al abrir una invitación: primero la presentación y después la invitación', { primero, invita });

  /* 7. Un navegador tan antiguo que no entiende la biblioteca de Firebase */
  const antiguo = () => { delete window.AbortController; };
  const movilAndroid = () => { window.WhiderAndroid = { googleSignIn() {} }; };
  const mensaje = async (init, roto, que) => {
    // Sin el service worker, que la tendría guardada: aquí tiene que faltar
    const p = await device(b, Object.assign({ googleWebClientId: 'x' }, cfg), { ...movil, serviceWorkers: 'block' }, init, que);
    await p.route('**/js/vendor/firebase.js', (r) => (roto ? r.fulfill({ contentType: 'text/javascript', body: 'var WFB = ;' }) : r.abort('internetdisconnected')));
    await p.goto(APP);
    await waitFor(p, () => Whider.AuthScreen.isOpen());
    const dice = () => p.evaluate(() => document.querySelector('#authRoot').innerText);
    if (roto) await waitFor(p, () => /actualiza/i.test(document.querySelector('#authRoot').innerText), null, 5000);
    else await sleep(1500);
    const antes = await dice();
    await p.click('#authRoot .provider-btn.google');
    await waitFor(p, () => /actualiza|conexión/i.test(document.querySelector('#authRoot').innerText));
    return [antes, await dice()];
  };
  const [enWeb, enAndroid, sinRed] = await Promise.all([
    mensaje(antiguo, true, 'navegador antiguo'),
    mensaje(`(${antiguo})(); (${movilAndroid})();`, true, 'vista web antigua'),
    mensaje(null, false, 'sin conexión')
  ]);
  ok(enWeb.every((t) => /Este navegador es demasiado antiguo/.test(t) && !/Comprueba tu conexión/.test(t)), 'en un navegador demasiado antiguo dice que hay que actualizarlo, sin tener que pulsar nada', enWeb);
  ok(enAndroid.every((t) => /actualiza Chrome y «Android System WebView» en Google Play/.test(t)), 'y en la app de Android, qué hay que actualizar y dónde', enAndroid);
  ok(!/conexión|antiguo|actualiza/i.test(sinRed[0]) && /Comprueba tu conexión/.test(sinRed[1]) && !/antiguo|actualiza/i.test(sinRed[1]), 'sin conexión, al pulsar, sigue diciendo que compruebes la conexión', sinRed);

  const errs = [].concat(A.errs, N.errs, G.errs, M.errs, O.errs, I.errs, And.errs, And2.errs, E.errs, E2.errs, L.errs, L2.errs, L3.errs, L4.errs);
  ok(errs.length === 0, 'sin errores', errs);
  await b.close();
  console.log(fails ? fails + ' FALLOS' : 'TODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
