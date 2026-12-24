/**
 * ¿Se puede activar ownAuthDomain (js/config.js) para entrar en la misma pestaña, sin ventanas?
 *
 *   node tools/comprobar-acceso.js [https://la-web-publicada]
 *
 * Hace falta que Google, Microsoft y Apple acepten como dirección de vuelta https://<la web>/__/auth/handler
 * (docs/CONFIGURAR-CUENTAS.md → «Entrar en la misma pestaña»). Abre la web publicada como en un móvil, con esa opción puesta
 * solo aquí, pulsa cada botón y mira qué enseña el proveedor. No entra con ninguna cuenta ni cambia nada.
 * En GitHub: Actions → «Comprobar el acceso».
 */
'use strict';
const { chromium, devices } = require('playwright');

const WEB = (process.argv[2] || 'https://whider-red.vercel.app').replace(/\/+$/, '');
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

(async () => {
  const navegador = await chromium.launch();
  const resultados = [];
  for (const p of PROVEEDORES) {
    const contexto = await navegador.newContext({ ...devices['Pixel 7'], locale: 'es-ES', serviceWorkers: 'block' });
    // La configuración de la web, con la opción puesta
    await contexto.route('**/js/config.js', async (ruta) => {
      const r = await ruta.fetch();
      await ruta.fulfill({ response: r, body: (await r.text()) + '\nwindow.WHIDER_CONFIG.ownAuthDomain = true;' });
    });
    const pagina = await contexto.newPage();
    let dice = '';
    try {
      await pagina.goto(WEB + '/app');
      const boton = pagina.locator('#authRoot .provider-btn.' + p.boton);
      await boton.waitFor({ state: 'attached', timeout: 30000 });
      await pagina.waitForTimeout(4000); // lo que tarda en saber qué proveedores tiene activados Firebase
      if (!(await boton.isVisible())) dice = 'no está activado en Firebase';
      else {
        await boton.click();
        await pagina.waitForURL((u) => p.web.test(u.hostname), { timeout: 45000 });
        for (let i = 0; i < 20 && !dice; i++) {
          await pagina.waitForTimeout(1000);
          const texto = await pagina.innerText('body').catch(() => '');
          const queja = texto.split('\n').find((l) => p.no.test(l));
          if (queja) dice = 'NO acepta la dirección: «' + queja.trim().slice(0, 160) + '»';
          else if (p.si.test(texto)) dice = 'la acepta' + (p.despues || '');
        }
        if (!dice)
          dice = 'no se sabe: ' + (await pagina.innerText('body').catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
      }
    } catch (e) {
      const donde = pagina.url().split('?')[0];
      const texto = (await pagina.innerText('body').catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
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
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
