/**
 * ¿Se puede entrar en la web publicada desde un móvil?
 *
 *   node tools/comprobar-acceso.js [https://la-web-publicada]
 *
 * 1. Tal como está: pulsa cada botón y mira si se llega a la página de Google, de Microsoft o de Apple. Si no, dice lo que
 *    enseña WHIDER (por ejemplo, que a la dirección le falta estar en los dominios autorizados de Firebase) y acaba en error.
 * 2. ¿Se puede activar ownAuthDomain (js/config.js) para entrar en la misma pestaña, sin ventanas? Hace falta que los tres
 *    acepten como dirección de vuelta https://<la web>/__/auth/handler (docs/CONFIGURAR-CUENTAS.md → «Entrar en la misma
 *    pestaña»). Pone la opción solo aquí y mira qué enseña cada uno.
 *
 * No entra con ninguna cuenta ni cambia nada. En GitHub: Actions → «Comprobar el acceso».
 */
'use strict';
const { chromium, devices } = require('playwright');

const WEB = (process.argv[2] || 'https://whider.com').replace(/\/+$/, '');
/** Cada proveedor: la web donde se entra, cómo dice que no acepta la dirección y cómo pide la cuenta */
const PROVEEDORES = [
  {
    nombre: 'Google',
    boton: 'google',
    web: /(^|\.)google\.com$/,
    no: /redirect_uri_mismatch|error 400/i,
    si: /correo electrónico o teléfono|email or phone|elige una cuenta|choose an account/i
  },
  {
    nombre: 'Microsoft',
    boton: 'microsoft',
    web: /(^|\.)(microsoftonline|live|microsoft)\.com$/,
    no: /AADSTS50011|AADSTS700016|redirect[_ ]ur[il]/i,
    // Puede no quejarse hasta que se escribe el correo
    despues: ' o, si no, lo dirá al escribir el correo',
    si: /iniciar sesión|sign in|elija una cuenta|pick an account/i
  },
  {
    nombre: 'Apple',
    boton: 'apple',
    web: /(^|\.)apple\.com$/,
    no: /invalid_client|invalid_request|invalid web redirect|redirect_uri/i,
    si: /cuenta de apple|apple account|apple id|iniciar sesión|sign in/i
  }
];

/** Abre la web como en un móvil, en la pantalla para entrar. Devuelve el botón de ese proveedor (null si no está activado) */
async function abre(contexto, p) {
  const pagina = await contexto.newPage();
  await pagina.goto(WEB + '/app');
  const boton = pagina.locator('#authRoot .provider-btn.' + p.boton);
  await boton.waitFor({ state: 'attached', timeout: 30000 });
  await pagina.waitForTimeout(4000); // lo que tarda en saber qué proveedores tiene activados Firebase
  return { pagina, boton: (await boton.isVisible()) ? boton : null };
}

/** Lo que enseña la página del proveedor: que pide la cuenta, su queja o, si no se sabe, el texto */
async function contesta(pagina, p) {
  let texto = '';
  for (let i = 0; i < 20; i++) {
    await pagina.waitForTimeout(1000);
    texto = await pagina.innerText('body').catch(() => '');
    const queja = texto.split('\n').find((l) => p.no.test(l));
    if (queja) return { queja: queja.trim().slice(0, 160) };
    if (p.si.test(texto)) return { pide: true };
  }
  return { texto: texto.replace(/\s+/g, ' ').slice(0, 300) };
}

/** 1. Tal como está la web: ¿se llega a la página del proveedor? */
async function ahora(navegador, p) {
  const contexto = await navegador.newContext({ ...devices['Pixel 7'], locale: 'es-ES', serviceWorkers: 'block' });
  try {
    const { pagina, boton } = await abre(contexto, p);
    if (!boton) return 'no está activado en Firebase';
    await boton.click();
    let aviso = '';
    for (let i = 0; i < 45; i++) {
      await pagina.waitForTimeout(1000);
      const suya = contexto.pages().find((x) => p.web.test(new URL(x.url()).hostname));
      if (suya) {
        const donde = new URL(suya.url()).hostname;
        const r = await contesta(suya, p);
        if (r.pide) return 'pide la cuenta (' + donde + ')';
        return 'NO se puede entrar: ' + donde + ' dice «' + (r.queja || r.texto) + '»';
      }
      aviso = (await pagina.locator('#authRoot .auth-error').allTextContents()).join(' ').trim();
      if (aviso) break;
    }
    return 'NO se puede entrar: ' + (aviso ? '«' + aviso.slice(0, 200) + '»' : 'no se llega a su página');
  } catch (e) {
    return 'NO se puede entrar: ' + String(e).split('\n')[0].slice(0, 160);
  } finally {
    await contexto.close();
  }
}

(async () => {
  const navegador = await chromium.launch();
  const entradas = await Promise.all(PROVEEDORES.map(async (p) => p.nombre + ': ' + (await ahora(navegador, p))));
  const falla = entradas.some((r) => /: NO se puede/.test(r)) || !entradas.some((r) => /: pide la cuenta/.test(r));
  console.log('Entrar en ' + WEB + ' desde un móvil\n' + entradas.join('\n') + '\n');
  if (process.env.GITHUB_ACTIONS)
    console.log(
      '::' +
        (falla ? 'error' : 'notice') +
        ' title=Entrar en ' +
        WEB.replace(/^https:\/\//, '') +
        ' desde un móvil::' +
        entradas.join('%0A')
    );

  const resultados = [];
  for (const p of PROVEEDORES) {
    const contexto = await navegador.newContext({ ...devices['Pixel 7'], locale: 'es-ES', serviceWorkers: 'block' });
    // La configuración de la web, con la opción puesta
    await contexto.route('**/js/config.js', async (ruta) => {
      const r = await ruta.fetch();
      await ruta.fulfill({ response: r, body: (await r.text()) + '\nwindow.WHIDER_CONFIG.ownAuthDomain = true;' });
    });
    let dice;
    let pagina = null;
    try {
      const abierta = await abre(contexto, p);
      pagina = abierta.pagina;
      if (!abierta.boton) dice = 'no está activado en Firebase';
      else {
        await abierta.boton.click();
        await pagina.waitForURL((u) => p.web.test(u.hostname), { timeout: 45000 });
        const r = await contesta(pagina, p);
        if (r.queja) dice = 'NO acepta la dirección: «' + r.queja + '»';
        else dice = r.pide ? 'la acepta' + (p.despues || '') : 'no se sabe: ' + r.texto;
      }
    } catch (e) {
      const donde = pagina ? pagina.url().split('?')[0] : WEB;
      const texto = pagina ? (await pagina.innerText('body').catch(() => '')).replace(/\s+/g, ' ').slice(0, 300) : '';
      dice = 'no se llega a su página (' + String(e).split('\n')[0].slice(0, 120) + ') · en ' + donde + ' · ' + texto;
    }
    resultados.push(p.nombre + ': ' + dice);
    console.log(p.nombre + ': ' + dice);
    await contexto.close();
  }
  await navegador.close();
  const listo =
    resultados.every((r) => /: la acepta|no está activado/.test(r)) && resultados.some((r) => /: la acepta/.test(r));
  const fin = listo
    ? 'Se puede activar ownAuthDomain.'
    : 'Todavía no se puede activar ownAuthDomain: falta añadir ' + WEB + '/__/auth/handler donde no la aceptan.';
  console.log(fin);
  if (process.env.GITHUB_ACTIONS)
    console.log('::notice title=Entrar en la misma pestaña::' + [fin, ...resultados].join('%0A').replace(/\n/g, ' '));
  if (falla) process.exit(1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
