// Móviles Android cuya vista web (la que enseña la app) no se ha actualizado desde que salieron: Android 9 salió con la de
// Chromium 66, Android 10 con la 74 y Android 11 con la 83. Lo que esas versiones no entienden, lo saltan sin avisar: una
// pantalla puesta con «inset» sale descolocada, y un margen con env() y sin otro valor la deja en blanco. La sintaxis de
// js/ la vigila ESLint (ecmaVersion en eslint.config.mjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..', '..');
const lee = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const hojas = fs.readdirSync(path.join(RAIZ, 'css')).map((f) => 'css/' + f);
const sinComentarios = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

test('ninguna hoja de estilo usa «inset» (no existe antes de Chromium 87): top, right, bottom y left', () => {
  const mal = hojas.filter((f) => /[\s;{]inset(-block|-inline)?\s*:/.test(sinComentarios(lee(f))));
  assert.deepEqual(mal, []);
});

test('los márgenes de la muesca tienen un valor aunque el navegador no conozca env()', () => {
  const css = sinComentarios(lee('css/tokens.css'));
  const fuera = css.replace(/@supports[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  for (const lado of ['t', 'r', 'b', 'l']) assert.match(fuera, new RegExp('--safe-' + lado + ':\\s*0px'));
  assert.doesNotMatch(
    fuera,
    /--[\w-]+:[^;]*env\(/,
    'una variable con env() va dentro de @supports, y fuera, su valor de siempre'
  );
});

test('las bibliotecas arrancan en esos navegadores: sin «catch» sin paréntesis (Chromium 66) ni BigInt (67)', () => {
  for (const f of ['js/vendor/firebase.js', 'js/vendor/firebase-auth.js', 'js/vendor/jsqr.js']) {
    assert.doesNotMatch(lee(f), /[};\s]catch\s*\{/, f);
  }
  // Firestore usa BigInt nada más cargar: tools/firebase-bundle/bigint.js pone otro si no lo hay
  const mundo = { TextEncoder, TextDecoder, URL, URLSearchParams, setTimeout, clearTimeout, crypto, console };
  const contexto = vm.createContext(mundo);
  vm.runInContext('delete globalThis.BigInt; var self = globalThis, window = globalThis;', contexto);
  vm.runInContext(lee('js/vendor/firebase.js'), contexto);
  assert.equal(vm.runInContext('typeof BigInt + " " + typeof WFB.onSnapshot', contexto), 'undefined function');
});
