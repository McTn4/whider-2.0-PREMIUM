// Cuentas en las pruebas con los emuladores de Firebase.
// Desde la 2.1, WHIDER solo se usa con una cuenta de Google, Microsoft o Apple. La ventana de cada proveedor no se
// puede abrir en una prueba (y el emulador necesita apis.google.com para la suya), así que «simular» cambia
// signInWithPopup (y la redirección: signInWithRedirect y getRedirectResult) por la credencial de prueba que acepta el
// emulador de Auth: un token sin firmar con sub, email y email_verified. Todo lo demás (Firebase, la app, las reglas de
// la nube) es lo de verdad.

/**
 * Para addInitScript: en cuanto se carga js/vendor/firebase.js (var WFB = …), window.WFB pasa a ser una copia cuyo
 * signInWithPopup entra con la cuenta de window.__cuentaPrueba. Sin cuenta elegida, como si se cerrara la ventana.
 * La redirección se simula recargando la página (ida y vuelta del proveedor): getRedirectResult entra entonces con la
 * cuenta que estaba elegida al irse, o devuelve null si no había ninguna (se volvió sin entrar).
 */
function simular() {
  let real;
  const KEY = '__redireccionPrueba';
  Object.defineProperty(window, 'WFB', {
    configurable: true,
    get() {
      return real;
    },
    set(v) {
      const o = {};
      for (const k of Object.keys(v)) o[k] = v[k];
      const credencial = (auth, id, c) => {
        const token = JSON.stringify({ sub: c.sub, email: c.email, email_verified: c.verified !== false, name: c.name || undefined });
        const cred = id === 'google.com' ? v.GoogleAuthProvider.credential(token) : new v.OAuthProvider(id).credential({ idToken: token });
        return v.signInWithCredential(auth, cred);
      };
      o.signInWithPopup = (auth, provider) => {
        const c = window.__cuentaPrueba;
        if (!c) return Promise.reject(Object.assign(new Error('auth/popup-closed-by-user'), { code: 'auth/popup-closed-by-user' }));
        return credencial(auth, provider.providerId, c);
      };
      o.signInWithRedirect = (auth, provider) => {
        sessionStorage.setItem(KEY, JSON.stringify({ id: provider.providerId, c: window.__cuentaPrueba || null }));
        setTimeout(() => location.reload(), 300);
        return new Promise(() => {});
      };
      o.getRedirectResult = (auth) => {
        const s = sessionStorage.getItem(KEY);
        if (!s) return v.getRedirectResult(auth);
        sessionStorage.removeItem(KEY);
        const r = JSON.parse(s);
        return r.c ? credencial(auth, r.id, r.c) : Promise.resolve(null);
      };
      real = o;
    }
  });
}

/**
 * La ventana de Firebase de verdad, sin «simular»: el SDK la abre y recibe de ella la sesión. Aquí no llega el marco de
 * Google por el que viaja (apis.google.com), así que se imita: la ventana (ventanaDeFirebase) le da el recado a la app que
 * la ha abierto, si la encuentra, y la app se lo pasa al SDK como haría ese marco. Para addInitScript.
 */
function marcoDeFirebase() {
  let alEntrar = null;
  const marco = {
    restyle: () => Promise.resolve(),
    ping: (fn) => Promise.resolve(fn()),
    register: (que, fn) => { if (que === 'authEvent') alEntrar = fn; },
    // Después de contestar, el SDK siempre lanza un error que el marco de verdad se calla
    send: (que, msg, fn) => setTimeout(() => { try { fn([{ webStorageSupport: true }]); } catch (e) { /* nada */ } })
  };
  window.gapi = { iframes: { Iframe: function () {}, CROSS_ORIGIN_IFRAMES_FILTER: {}, getContext: () => ({ open: (o, fn) => fn(marco) }) } };
  window.addEventListener('message', (e) => { if (e.data && e.data.recado && alEntrar) alEntrar({ authEvent: e.data.recado }); });
}
/** Lo que enseña esa ventana (context.route sobre VENTANA): un botón para entrar con esa cuenta, y busca a la app como la de verdad */
const VENTANA = '**/emulator/auth/handler?**';
const ventanaDeFirebase = (c) => (route) => route.fulfill({
  contentType: 'text/html',
  body: `<!doctype html><title>Google</title><button>Entrar</button><p></p><script>
    const q = new URLSearchParams(location.search), app = window.opener;
    document.querySelector('p').textContent = app ? 'encuentra a la app' : 'no encuentra a la app';
    document.querySelector('button').onclick = () => app && app.postMessage({ recado: { type: q.get('authType'), eventId: q.get('eventId'), sessionId: 'x', postBody: null, error: null,
      urlResponse: 'http://localhost/?providerId=' + q.get('providerId') + '&id_token=' + encodeURIComponent(${JSON.stringify(JSON.stringify({ sub: c.sub, email: c.email, name: c.name, email_verified: true }))}) } }, '*');
  </script>`
});

/**
 * Una cuenta de prueba: el mismo correo y proveedor son siempre la misma cuenta. Las de Microsoft llegan sin el correo
 * verificado (como pasa a veces de verdad), para comprobar que se pueden usar igual.
 */
function cuenta(email, name, proveedor) {
  const p = proveedor || 'google';
  return { sub: p + '-' + String(email).replace(/[^a-z0-9]/gi, ''), email, name: name || '', proveedor: p, verified: p !== 'microsoft' };
}

/** Pulsa «Continuar con Google» (o Microsoft, o Apple) en la pantalla de acceso, con esa cuenta */
async function entrar(p, email, name, proveedor) {
  const c = cuenta(email, name, proveedor);
  await p.evaluate((x) => {
    window.__cuentaPrueba = x;
  }, c);
  await p.click('#authRoot .provider-btn.' + c.proveedor);
}

module.exports = { simular, cuenta, entrar, marcoDeFirebase, ventanaDeFirebase, VENTANA };
