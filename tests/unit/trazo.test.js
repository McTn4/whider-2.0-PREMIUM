// El lenguaje propio de la 1.0 (css/trazo.css): cada color tiene su valor en los dos temas y se lee bien sobre cada fondo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(RAIZ, 'css', 'trazo.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Las variables de una regla: Map(nombre → valor) */
function vars(selector) {
  const i = CSS.indexOf('\n' + selector + ' {');
  assert.ok(i >= 0, 'falta la regla ' + selector);
  const cuerpo = CSS.slice(CSS.indexOf('{', i) + 1, CSS.indexOf('}', i));
  return new Map([...cuerpo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const OSCURO = vars('html[data-next]');
const CLARO = new Map([...OSCURO, ...vars("html[data-next][data-theme='light']")]);

const esColor = (v) =>
  /^#[0-9a-f]{3,8}$/i.test(v) ||
  /^rgba?\(/.test(v) ||
  /^\d+,\s*\d+,\s*\d+$/.test(v) ||
  (/rgba?\(/.test(v) && /^0 /.test(v));

/** Luminancia relativa (WCAG) de un color #RRGGBB */
function luz(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

test('cada color del tema oscuro tiene su valor en el claro', () => {
  const claro = vars("html[data-next][data-theme='light']");
  const faltan = [...OSCURO].filter(([k, v]) => esColor(v) && !claro.has(k)).map(([k]) => k);
  assert.deepEqual(faltan, [], 'Variables de color sin valor en el tema claro: ' + faltan.join(', '));
});

test('el texto se lee sobre todos los fondos, en los dos temas', () => {
  const mal = [];
  for (const [tema, v] of [
    ['oscuro', OSCURO],
    ['claro', CLARO]
  ]) {
    const mira = (texto, fondo, minimo) => {
      const r = contraste(v.get(texto), v.get(fondo));
      if (r < minimo) mal.push(`${tema}: ${texto} sobre ${fondo}, ${r.toFixed(2)} (mínimo ${minimo})`);
    };
    for (const fondo of [
      '--bg',
      '--s1',
      '--s2',
      '--cell-hl',
      '--hover-bg',
      '--pop-bg',
      '--block-bg',
      '--chip-bg',
      '--sheet-cell-hl',
      '--code-bg',
      '--kb-bar'
    ]) {
      for (const texto of ['--t1', '--t2', '--t3']) mira(texto, fondo, 4.5);
      // La importancia se dice con su palabra, en su color
      for (const texto of ['--imp-1', '--imp-2', '--imp-3']) mira(texto, fondo, 4.5);
      mira('--ok', fondo, 3);
      // Los aros de las casillas
      mira('--imp-0', fondo, 3);
    }
    for (const fondo of ['--s3', '--active-bg', '--tile', '--sheet-s3']) {
      mira('--t1', fondo, 4.5);
      mira('--t2', fondo, 4.5);
    }
    // Los títulos que no están abiertos son grandes (24 px o más)
    mira('--dim', '--bg', 3);
    mira('--chart-bar', '--bg', 3);
    mira('--on-accent', '--accent', 4.5);
    mira('--on-accent', '--accent-hover', 4.5);
    mira('--on-accent', '--accent-press', 4.5);
    mira('--inv-t1', '--inv-bg', 4.5);
    mira('--inv-t2', '--inv-bg', 4.5);
    mira('--inv-t3', '--inv-bg', 4.5);
    for (const imp of ['--imp-1', '--imp-2']) mira('--on-imp', imp, 4.5);
    mira('--on-imp-3', '--imp-3', 4.5);
    mira('--on-color', '--swipe-strong', 4.5);
    mira('--on-color', '--swipe-soft', 4.5);
  }
  assert.deepEqual(mal, [], mal.join('\n'));
});

test('en alto contraste se lee mejor, no peor', () => {
  for (const [sel, base] of [
    ["html[data-next][data-contrast='high']", OSCURO],
    ["html[data-next][data-theme='light'][data-contrast='high']", CLARO]
  ]) {
    const alto = vars(sel);
    for (const k of ['--t2', '--t3', '--dim', '--line-2'])
      assert.ok(contraste(alto.get(k), base.get('--bg')) > contraste(base.get(k), base.get('--bg')), sel + ' ' + k);
  }
});

test('las letras van en la app (sin pedirlas fuera), con su licencia y guardadas para abrir sin conexión', () => {
  const sw = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');
  const archivos = [...CSS.matchAll(/url\('\.\.\/(fonts\/[^']+)'\)/g)].map((m) => m[1]);
  assert.equal(archivos.length, 2);
  for (const f of archivos) {
    assert.ok(fs.existsSync(path.join(RAIZ, f)), f);
    assert.ok(sw.includes("'./" + f + "'"), 'sw.js: ' + f);
  }
  assert.match(fs.readFileSync(path.join(RAIZ, 'fonts', 'LICENSE-Funnel.txt'), 'utf8'), /SIL OPEN FONT LICENSE/i);
  assert.doesNotMatch(CSS, /https?:/);
});
