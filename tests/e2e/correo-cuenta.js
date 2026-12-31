// 2.3.10 · Los correos de la cuenta y la página a la que llevan sus enlaces, /cuenta/ (emuladores)
//  - En la app, pedir otra contraseña dice que se mire también en la carpeta de spam.
//  - Contraseña nueva: dice de qué cuenta es, avisa si es corta, se puede ver lo escrito y, al guardarla, se entra con ella.
//    Abrir el enlace no lo gasta (algunos correos los abren antes que tú para revisarlos).
//  - Usado o caducado: se dice y se puede pedir otro. Si no hay ninguna cuenta con ese correo, no se dice.
//  - Confirmar el correo, recuperar el de antes (y cambiar la contraseña) y cambiarlo por otro.
//  - Sin conexión se puede volver a intentar; sin enlace, se explica para qué es la página. En español y en inglés.
//  - El código del enlace solo va a Firebase, y al usarlo desaparece de la dirección.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { APP, BASE, OUT } = require('./_util');

const EMU = 'http://127.0.0.1:9099', PROJECT = 'demo-whider', ID = EMU + '/identitytoolkit.googleapis.com/v1/accounts:';
const cfg = {
  firebase: { apiKey: 'demo-key', authDomain: 'demo-whider.firebaseapp.com', projectId: PROJECT, appId: '1:1:web:1' },
  requireAccount: true,
  emulator: { auth: EMU, firestoreHost: '127.0.0.1', firestorePort: 8085 },
  links: { base: 'https://whider.com' }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, extra) => {
  console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 500) : ''));
  if (!c) fails++;
};
const pide = async (op, body) => (await fetch(ID + op + '?key=demo-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const alta = (email, password) => pide('signUp', { email, password, returnSecureToken: true });
const entra = async (email, password) => !!(await pide('signInWithPassword', { email, password, returnSecureToken: true })).idToken;
/** Los correos que habría mandado Firebase: el último de ese tipo */
const correo = async (tipo, email) => ((await (await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/oobCodes`)).json()).oobCodes || []).filter((c) => c.requestType === tipo && (!email || c.email === email)).pop() || {};
const cuentaDe = async (email) =>
  ((await (await fetch(`${EMU}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: '{}' })).json()).userInfo || []).find((u) => u.email === email);
/** La dirección que lleva el correo, con «Personalizar URL de acción» */
const enlace = (modo, codigo, lang) => `${BASE}/cuenta/?mode=${modo}&oobCode=${encodeURIComponent(codigo)}&apiKey=otra&lang=${lang || 'es'}`;

(async () => {
  await fetch(`${EMU}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  const OUTD = path.join(OUT, 'correo-cuenta');
  fs.mkdirSync(OUTD, { recursive: true });
  const b = await chromium.launch();
  const errs = [];
  async function movil(opts) {
    const ctx = await b.newContext(Object.assign({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, locale: 'es-ES' }, opts || {}));
    await ctx.addInitScript((c) => { Object.defineProperty(window, 'WHIDER_CONFIG', { get: () => c, set() { /* la de js/config.js no */ } }); }, cfg);
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push(e.message));
    p.pedidas = [];
    p.on('request', (r) => p.pedidas.push({ tipo: r.resourceType(), url: r.url(), cuerpo: r.postData() || '', de: r.headers().referer || '' }));
    return p;
  }
  /** Lo que se ve en la página */
  const ve = (p) => p.evaluate(() => {
    const se = (id) => !!document.getElementById(id).getClientRects().length;
    return {
      titulo: document.getElementById('title').textContent, texto: document.getElementById('msg').textContent, error: se('error') ? document.getElementById('error').textContent : '',
      nueva: se('nueva'), otro: se('otro'), abrir: se('open'), otra: se('again'), url: location.pathname + location.search, pestaña: document.title,
      cabe: document.documentElement.scrollWidth <= innerWidth
    };
  });
  const espera = async (p, titulo) => { await p.waitForFunction((t) => document.getElementById('title').textContent === t, titulo, { timeout: 8000 }).catch(() => {}); return ve(p); };
  const foto = (p, n) => p.screenshot({ path: path.join(OUTD, n + '.png') });

  /* 1. En la app: pedir otra contraseña */
  await alta('ana@ejemplo.com', 'de-antes-1');
  const A = await movil();
  await A.goto(APP);
  await A.waitForSelector('#authRoot .provider-btn', { state: 'visible' });
  await A.tap('#authRoot .link-btn:text-is("¿Tu cuenta es de correo y contraseña?")');
  await A.tap('#authRoot .auth-forgot');
  await A.waitForSelector('.sheet-root input', { state: 'visible' });
  await A.fill('.sheet-root input', 'ana@ejemplo.com');
  await A.keyboard.press('Enter');
  await A.waitForSelector('.toast', { state: 'visible' }).catch(() => {});
  const aviso = await A.evaluate(() => (document.querySelector('.toast') || {}).textContent || '');
  ok(/recibirás el enlace en unos minutos\. Si no lo ves, mira en la carpeta de spam/.test(aviso), 'la app dice que llegará un enlace y que se mire en la carpeta de spam', aviso);
  await sleep(600);
  await foto(A, 'app-aviso');
  const reset = await correo('PASSWORD_RESET', 'ana@ejemplo.com');
  ok(!!reset.oobCode, 'y Firebase manda el correo');

  /* 2. Contraseña nueva */
  const P = await movil();
  await P.goto(enlace('resetPassword', reset.oobCode));
  let v = await espera(P, 'Elige una contraseña nueva');
  ok(v.titulo === 'Elige una contraseña nueva' && /ana@ejemplo\.com/.test(v.texto) && v.nueva && !v.otro && !v.abrir && v.cabe, 'el enlace pide una contraseña nueva y dice de qué cuenta es', v);
  await foto(P, 'contrasena');
  await P.reload();
  v = await espera(P, 'Elige una contraseña nueva');
  ok(v.nueva, 'abrirlo no lo gasta');
  await P.fill('#pass', 'corta');
  await P.tap('#save');
  v = await ve(P);
  ok(/demasiado corta: usa 8 caracteres o más/.test(v.error) && v.nueva && !P.pedidas.some((r) => /newPassword/.test(r.cuerpo)), 'si es corta, lo dice antes de enviarla', v);
  await P.fill('#pass', 'la-nueva-de-ana');
  await P.tap('#eye');
  ok(await P.evaluate(() => document.getElementById('pass').type === 'text' && document.getElementById('eye').textContent === 'Ocultar' && document.getElementById('user').value === 'ana@ejemplo.com'), 'se puede ver lo escrito, y el gestor de contraseñas sabe de qué cuenta es');
  await foto(P, 'contrasena-visible');
  await P.tap('#save');
  v = await espera(P, 'Contraseña cambiada');
  ok(/«¿Tu cuenta es de correo y contraseña\?» y entra con ana@ejemplo\.com/.test(v.texto) && v.abrir && !v.nueva && v.pestaña === v.titulo, 'al guardarla dice cómo entrar con ella', v);
  ok(v.url === '/cuenta/', 'y el código del enlace ya no está en la dirección', v.url);
  await foto(P, 'cambiada');
  ok((await entra('ana@ejemplo.com', 'la-nueva-de-ana')) && !(await entra('ana@ejemplo.com', 'de-antes-1')), 'se entra con la nueva, y la de antes ya no vale');
  const conCodigo = P.pedidas.filter((r) => r.url.includes(reset.oobCode) || r.cuerpo.includes(reset.oobCode));
  ok(conCodigo.length > 2 && conCodigo.every((r) => r.url.startsWith(ID) || r.url.startsWith(BASE + '/cuenta/')), 'el código solo ha ido a Firebase', conCodigo.map((r) => r.url.slice(0, 60)));
  // La propia web ya recibe la dirección entera al abrir la página. Y Chromium 153 pide así la fuente de un <style>, diga lo que diga
  // la página (el 158 ya no)
  const delatan = P.pedidas.filter((r) => r.de.includes('oobCode') && !r.url.startsWith(BASE + '/'));
  ok(!delatan.length, 'y ninguna petición a otro sitio lo lleva en la dirección de la que viene', delatan.map((r) => [r.tipo, r.url.slice(0, 90), r.de.slice(0, 60)]));
  ok((await P.getAttribute('#open', 'href')) === '../app', '«Abrir WHIDER» lleva a la app');

  /* 3. El mismo enlace, ya usado: pedir otro */
  await P.goto(enlace('resetPassword', reset.oobCode));
  v = await espera(P, 'Este enlace ya no sirve');
  ok(v.otro && !v.nueva && /solo valen una vez/.test(v.texto) && v.url === '/cuenta/', 'un enlace usado lo dice y ofrece pedir otro', v);
  await foto(P, 'usado');
  await P.fill('#mail', 'ana');
  await P.tap('#send');
  ok(/Escribe un correo válido/.test((await ve(P)).error), 'un correo mal escrito no se envía');
  await P.fill('#mail', 'Ana@ejemplo.com ');
  await P.tap('#send');
  v = await espera(P, 'Mira tu correo');
  const otro = await correo('PASSWORD_RESET', 'ana@ejemplo.com');
  ok(/carpeta de spam/.test(v.texto) && !v.otro && otro.oobCode && otro.oobCode !== reset.oobCode, 'llega otro enlace', v);
  await P.goto(enlace('resetPassword', 'inventado'));
  await espera(P, 'Este enlace ya no sirve');
  await P.fill('#mail', 'nadie@ejemplo.com');
  await P.tap('#send');
  const nadie = await espera(P, 'Mira tu correo');
  ok(nadie.titulo === v.titulo && nadie.texto === v.texto && !nadie.error, 'si no hay ninguna cuenta con ese correo, se responde lo mismo', nadie);

  /* 4. Confirmar el correo */
  const bea = await alta('bea@ejemplo.com', 'de-bea-123');
  await pide('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: bea.idToken });
  const verif = await correo('VERIFY_EMAIL', 'bea@ejemplo.com');
  await P.goto(enlace('verifyEmail', verif.oobCode));
  v = await espera(P, 'Correo confirmado');
  ok(/bea@ejemplo\.com/.test(v.texto) && v.abrir && v.url === '/cuenta/' && (await cuentaDe('bea@ejemplo.com')).emailVerified === true, 'confirmar el correo', v);
  await foto(P, 'confirmado');
  await P.goto(enlace('verifyEmail', verif.oobCode));
  v = await espera(P, 'Este enlace ya no sirve');
  ok(/Puede que ya hayas confirmado tu correo/.test(v.texto) && v.abrir && !v.otro, 'si se abre otra vez, lo explica', v);

  /* 5. Cambiar el correo y recuperar el de antes */
  await pide('sendOobCode', { requestType: 'VERIFY_AND_CHANGE_EMAIL', idToken: bea.idToken, newEmail: 'bea-nueva@ejemplo.com' });
  const cambio = await correo('VERIFY_AND_CHANGE_EMAIL');
  await P.goto(enlace('verifyAndChangeEmail', cambio.oobCode));
  v = await espera(P, 'Correo cambiado');
  ok(/usa ahora bea-nueva@ejemplo\.com/.test(v.texto) && v.abrir && !!(await cuentaDe('bea-nueva@ejemplo.com')), 'cambiar el correo', v);
  const caco = await alta('caco@ejemplo.com', 'de-caco-123');
  await pide('update', { idToken: caco.idToken, email: 'otro@ejemplo.com', returnSecureToken: true });
  const vuelta = await correo('RECOVER_EMAIL');
  await P.goto(enlace('recoverEmail', vuelta.oobCode));
  v = await espera(P, 'Correo recuperado');
  ok(/vuelve a usar caco@ejemplo\.com/.test(v.texto) && v.otro && !!(await cuentaDe('caco@ejemplo.com')) && !(await cuentaDe('otro@ejemplo.com')), 'recuperar el correo de antes', v);
  await foto(P, 'recuperado');
  ok((await P.inputValue('#mail')) === 'caco@ejemplo.com' && (await P.innerText('#send')) === 'Cambiar la contraseña', 'y se ofrece cambiar la contraseña');
  await P.tap('#send');
  await espera(P, 'Mira tu correo');
  ok(!!(await correo('PASSWORD_RESET', 'caco@ejemplo.com')).oobCode, 'el correo para cambiarla sale');

  /* 6. Sin conexión, y una dirección sin enlace */
  await P.route(ID + '**', (r) => r.abort());
  await P.goto(enlace('resetPassword', otro.oobCode));
  await P.waitForSelector('#again', { state: 'visible' });
  v = await ve(P);
  ok(/Sin conexión/.test(v.error) && v.otra && !v.nueva && !v.otro && v.url.includes('oobCode'), 'sin conexión lo dice y el enlace no se pierde', v);
  await P.unroute(ID + '**');
  await P.tap('#again');
  ok((await espera(P, 'Elige una contraseña nueva')).nueva, 'al volver, se puede seguir');
  for (const [cual, url] of [['sin nada', '/cuenta/'], ['con algo que no existe', '/cuenta/?mode=loquesea&oobCode=x']]) {
    await P.goto(BASE + url);
    v = await ve(P);
    ok(/se abre desde los correos de tu cuenta/.test(v.texto) && v.abrir && !v.error, 'la dirección ' + cual + ': para qué es la página', v);
  }

  /* 7. En inglés, y en un móvil estrecho */
  const E = await movil({ viewport: { width: 320, height: 640 }, locale: 'en-US' });
  await E.goto(enlace('resetPassword', otro.oobCode, 'en'));
  v = await espera(E, 'Choose a new password');
  ok(v.nueva && v.cabe && /ana@ejemplo\.com/.test(v.texto) && (await E.evaluate(() => document.documentElement.lang)) === 'en', 'en inglés, y en 320 px no se sale nada', v);
  await foto(E, 'ingles-320');
  await E.fill('#pass', 'another-password');
  await E.tap('#save');
  v = await espera(E, 'Password changed');
  const boton = (/'¿Tu cuenta es de correo y contraseña\?': '([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'i18n', 'en.js'), 'utf8')) || [])[1];
  ok(!!boton && v.texto.includes('“' + boton + '”') && v.cabe, 'y nombra el botón como está en la app', [boton, v.texto]);
  // Con WHIDER en inglés en ese navegador, en inglés aunque el correo diga otra cosa
  await E.evaluate(() => localStorage.setItem('whider.lang', 'en'));
  await E.goto(enlace('resetPassword', 'inventado', 'es'));
  ok((await espera(E, 'This link no longer works')).otro, 'el idioma de la app manda sobre el del correo');

  ok(!errs.length, 'sin errores', errs);
  await b.close();
  console.log(fails ? fails + ' FALLOS' : 'TODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
