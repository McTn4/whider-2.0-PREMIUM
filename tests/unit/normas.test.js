// @ts-check
// Normas de uso (las que exige Google Play a las apps en las que unas personas escriben a otras): dicen lo mismo en la app
// (W.RULES_HTML) y en la web (/normas/ y /terms/), en los dos idiomas, y nombran los botones como se llaman
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('./_cargar');

const leer = (/** @type {string} */ f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const texto = (/** @type {string} */ html) =>
  html
    .replace(/<(style|script)[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,:;)])/g, '$1');

/** Los párrafos de la app, tal como están escritos (en español) */
const reglas = [
  ...leer('js/screens/settings.js')
    .split('W.RULES_HTML = [')[1]
    .split("].join('')")[0]
    .matchAll(/W\.t\('(.*)'\)/g)
].map((m) => m[1]);
const W = cargar(['js/core/i18n.js', 'js/i18n/en.js', 'js/core/util.js'], { almacen: { 'whider.lang': 'en' } });

test('las normas de uso dicen lo mismo en la app y en la web, en los dos idiomas', () => {
  assert.ok(reglas.length > 12, 'se han leído las de la app: ' + reglas.length);
  for (const [pagina, parrafos] of /** @type {[string, string[]][]} */ ([
    ['normas/index.html', reglas],
    ['terms/index.html', reglas.map((r) => W.t(r))]
  ])) {
    const web = texto(leer(pagina));
    for (const p of parrafos) {
      // En la web, los apartados («Qué hacemos.») son títulos
      const [, titulo, resto] = /^<p>(?:<b>([^<]+)\.<\/b> )?([\s\S]*)<\/p>$/.exec(p) || [];
      if (titulo) assert.ok(web.includes(` ${titulo} `), `${pagina}: falta el apartado «${titulo}»`);
      assert.ok(web.includes(texto(resto)), `${pagina}: falta «${texto(resto).slice(0, 90)}»`);
    }
    const puntos = (leer(pagina).match(/<li>/g) || []).length;
    assert.equal(puntos, parrafos.filter((p) => /^<p><b>[^<]+:<\/b>/.test(p)).length, pagina + ': ni un punto de más');
  }
});

test('las normas nombran la sección y el botón de denunciar como se llaman en la app', () => {
  const es = reglas.join(' ');
  const en = reglas.map((r) => W.t(r)).join(' ');
  for (const n of ['Denunciar el mensaje…', 'Personas', 'Cuaderno']) {
    assert.ok(es.includes(n), n);
    assert.ok(en.includes(W.t(n)) && W.t(n) !== n, W.t(n));
  }
});

test('la portada, la privacidad y el paquete de la web llevan las normas de uso', () => {
  assert.match(leer('sitio/index.html'), /<a href="\/normas\/">Normas de uso<\/a>/);
  assert.match(leer('sitio/en/index.html'), /<a href="\/terms\/">Terms of use<\/a>/);
  assert.match(leer('privacidad/index.html'), /href="\.\.\/normas\/"/);
  assert.match(leer('privacy/index.html'), /href="\.\.\/terms\/"/);
  for (const c of ['normas', 'terms']) {
    assert.match(leer('tools/web-build.js'), new RegExp(`const WEB = \\[[^\\]]*'${c}'`), c + ' se publica');
    assert.match(leer('sw.js'), new RegExp(`'\\./${c}/'`), c + ' se abre sin conexión');
  }
});
