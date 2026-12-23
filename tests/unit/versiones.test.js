// Versiones (tools/version.js), Novedades (js/ui/whatsnew.js) y actualizaciones del ordenador (desktop/lib/updates.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { cargar } = require('./_cargar');
const V = require('../../tools/version.js');
const UPD = require('../../desktop/lib/updates.js');

const RAIZ = path.join(__dirname, '..', '..');
const CHANGELOG = fs.readFileSync(path.join(RAIZ, 'CHANGELOG.md'), 'utf8');
const PKG = require('../../package.json');

test('el código de versión de Android siempre sube', () => {
  const orden = [
    '1.0.0',
    '1.1.0-alpha.1',
    '1.1.0-beta.1',
    '1.1.0-beta.2',
    '1.1.0-rc.1',
    '1.1.0',
    '1.1.1',
    '1.2.0-beta.1',
    '1.2.0',
    '2.0.0'
  ];
  const codigos = orden.map(V.versionCode);
  for (let i = 1; i < codigos.length; i++) assert.ok(codigos[i] > codigos[i - 1], orden[i] + ' > ' + orden[i - 1]);
  assert.equal(V.versionCode('1.1.0'), 1010099);
  assert.equal(V.versionCode('1.1.0-beta.1'), 1010031);
  // Por encima del de la 1.0 ya instalada (1000) y de Google Play (máximo 2.100.000.000)
  assert.ok(V.versionCode('1.0.0') > 1000);
  assert.ok(V.versionCode('2099.99.99') < 2100000000);
  assert.throws(() => V.versionCode('1.1'), /no válida/);
  assert.throws(() => V.versionCode('1.100.0'), /hasta 99/);
  assert.throws(() => V.versionCode('1.1.0-beta.30'), /de 1 a 29/);
});

test('comparar versiones: las de prueba van antes que la estable', () => {
  for (const cmp of [V.compare, UPD.compare]) {
    assert.equal(cmp('1.1.0-beta.1', '1.1.0'), -1);
    assert.equal(cmp('1.1.0', '1.1.0-rc.2'), 1);
    assert.equal(cmp('1.1.0-beta.2', '1.1.0-beta.10'), -1);
    assert.equal(cmp('1.10.0', '1.9.9'), 1);
    assert.equal(cmp('2.0.0', '2.0.0'), 0);
  }
  assert.equal(UPD.compare('v1.2.0', '1.1.9'), 1);
});

test('el CHANGELOG del repositorio: la versión actual, en orden y con fecha', () => {
  // Arriba puede haber una sección «Sin publicar» (lo hecho desde la última versión)
  const todas = V.parseChangelog(CHANGELOG);
  assert.ok(
    todas.every((r, i) => V.SEMVER.test(r.v) || (i === 0 && r.v === 'Sin publicar')),
    'solo versiones (y «Sin publicar» arriba)'
  );
  const all = todas.filter((r) => V.SEMVER.test(r.v));
  assert.ok(all.length >= 2);
  assert.equal(all[0].v, PKG.version, 'la primera versión es la de package.json');
  for (const r of all) assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/, r.v);
  for (let i = 1; i < all.length; i++) assert.equal(V.compare(all[i - 1].v, all[i].v), 1);
  const beta1 = all.find((r) => r.v === '1.1.0-beta.1');
  assert.ok(beta1.summary.length > 20);
  assert.ok(beta1.groups.find((g) => g.t === 'Novedades').items.length >= 3);
  // Los puntos que ocupan dos líneas se unen
  assert.ok(beta1.groups[0].items.some((t) => /Importar.*deshacer durante un día/.test(t)));
});

test('al cambiar de versión, «Sin publicar» pasa a ser esa versión con su fecha (y nunca se ve en la app)', () => {
  const md =
    '# Novedades\n\n## [Sin publicar]\n\nAlgo.\n\n### Mejoras\n\n- Uno\n\n## [1.1.0-beta.1] · 2026-11-18\n\n### Novedades\n\n- Dos\n';
  assert.deepEqual(
    V.appReleases(V.parseChangelog(md)).map((r) => r.v),
    ['1.1.0-beta.1']
  );
  const nueva = V.publicar(md, '1.1.0-beta.2', '2026-11-19');
  assert.match(nueva, /^## \[1\.1\.0-beta\.2\] · 2026-11-19$/m);
  assert.deepEqual(
    V.parseChangelog(nueva).map((r) => r.v),
    ['1.1.0-beta.2', '1.1.0-beta.1']
  );
  assert.equal(V.publicar(nueva, '1.2.0', '2026-12-01'), nueva, 'sin «Sin publicar», no cambia nada');
  // Una corrección con su propia sección: «Sin publicar» sigue guardando lo de la versión siguiente
  const conDos = md.replace('## [1.1.0-beta.1]', '## [1.1.0-beta.2] · 2026-11-19\n\n### Correcciones\n\n- Tres\n\n$&');
  assert.equal(V.publicar(conDos, '1.1.0-beta.2', '2026-11-19'), conDos, 'con su sección escrita, no cambia nada');
});

test('notas de la app: sin «Para desarrolladores» y sin las betas de una versión ya estable', () => {
  const md = [
    '## [1.2.0] · 2026-12-01',
    'Estable.',
    '### Novedades',
    '- Uno',
    '### Para desarrolladores',
    '- Interno',
    '## [1.2.0-beta.1] · 2026-11-25',
    '### Novedades',
    '- Prueba',
    '## [1.1.0] · 2026-11-20',
    '### Correcciones',
    '- Dos'
  ].join('\n');
  const app = V.appReleases(V.parseChangelog(md));
  assert.deepEqual(
    app.map((r) => r.v),
    ['1.2.0', '1.1.0']
  );
  assert.deepEqual(
    app[0].groups.map((g) => g.t),
    ['Novedades']
  );
  assert.equal(app[0].summary, 'Estable.');
});

test('notas de la publicación en GitHub: CHANGELOG y cómo instalar cada archivo', () => {
  const notas = V.releaseNotes(PKG.version, V.parseChangelog(CHANGELOG));
  for (const f of [
    'WHIDER-Setup.exe',
    'WHIDER-mac-arm64.dmg',
    'WHIDER-mac-x64.dmg',
    'WHIDER-linux.AppImage',
    'WHIDER-linux.deb',
    'WHIDER-android.apk'
  ]) {
    assert.ok(notas.includes(f), f);
  }
  // Lo que dice el CHANGELOG de esa versión (un parche puede traer solo «Correcciones»)
  assert.ok(/### (Novedades|Mejoras|Correcciones|Seguridad)/.test(notas), 'las notas del CHANGELOG');
  assert.ok(notas.includes('libfuse2'));
  if (/-/.test(PKG.version)) assert.ok(notas.startsWith('> **Versión de prueba.**'));
  assert.throws(() => V.releaseNotes('0.0.1', V.parseChangelog(CHANGELOG)), /no tiene la versión/);
});

test('todo el repositorio lleva la misma versión (lo que comprueba la integración continua)', () => {
  const vjs = fs.readFileSync(path.join(RAIZ, 'js/core/version.js'), 'utf8');
  assert.ok(vjs.includes('window.Whider.VERSION = ' + JSON.stringify(PKG.version)));
  assert.equal(require('../../desktop/package.json').version, PKG.version);
  const gradle = fs.readFileSync(path.join(RAIZ, 'android/app/build.gradle'), 'utf8');
  assert.ok(gradle.includes('versionCode ' + V.versionCode(PKG.version)));
  // Google Play enseña versionName: el número público («1.0»)
  const pub = V.publicOf(PKG.version, PKG.publicVersions);
  assert.ok(gradle.includes('versionName "' + (pub || PKG.version) + '"'));
  if (pub) {
    assert.ok(vjs.includes('window.Whider.PUBLIC_VERSION = ' + JSON.stringify(pub)));
    assert.equal(require('../../desktop/package.json').publicVersion, pub);
  }
  // La portada anuncia la última estable, no una de prueba
  const web = fs.readFileSync(path.join(RAIZ, 'sitio/descargas.js'), 'utf8');
  const estable = V.parseChangelog(CHANGELOG).find((r) => V.SEMVER.test(r.v) && !/-/.test(r.v)).v;
  assert.ok(web.includes("version: '" + estable + "'"), 'portada: ' + estable);
  assert.ok(
    web.includes("publico: '" + (V.publicOf(estable, PKG.publicVersions) || estable) + "'"),
    'portada: el número público'
  );
});

/* ---------- Número público ---------- */
test('número público: un solo número (1.0, 2.0, 3.0…); una corrección no lo cambia', () => {
  const map = { '2.3.3': '1.0' };
  assert.equal(V.publicOf('2.3.2', map), null, 'antes del lanzamiento no tiene');
  assert.equal(V.publicOf('2.3.3', map), '1.0');
  assert.equal(V.publicOf('2.3.4', map), '1.0', 'un parche corrige la 1.0');
  assert.equal(V.publicOf('2.3.12', map), '1.0');
  assert.equal(V.publicOf('2.4.0', map), '2.0', 'lo nuevo es la siguiente');
  assert.equal(V.publicOf('2.4.0-beta.2', map), '2.0 beta 2');
  assert.equal(V.publicOf('3.0.0', map), '2.0');
  assert.equal(V.publicOf('2.4.1', { '2.3.3': '1.0', '2.4.0': '2.0' }), '2.0');
  assert.equal(V.publicOf('2.5.0', { '2.3.3': '1.0', '2.4.0': '2.0' }), '3.0', 'sigue al último');
  assert.equal(V.publicOf('2.4.0', { '2.3.3': '1.0', '2.4.0-beta.1': '2.0 beta 1' }), '2.0', 'de prueba a estable');
  assert.equal(V.publicOf('2.3.3', {}), null, 'sin números públicos, ninguno');
  // Los que hay puestos cumplen la regla
  for (const [v, p] of Object.entries(PKG.publicVersions)) assert.match(p, /^[1-9]\d*\.0( (alpha|beta|rc) \d+)?$/, v);
});

test('número público: el nombre de la publicación de GitHub manda («WHIDER 1.0» tras la 1.1.2)', () => {
  assert.equal(UPD.releaseName('WHIDER 1.0'), '1.0');
  assert.equal(UPD.releaseName(' WHIDER 1.0.1 '), '1.0.1');
  assert.equal(UPD.releaseName('WHIDER 1.1 beta 2'), '1.1 beta 2');
  assert.equal(UPD.releaseName('v2.3.3'), '', 'sin nombre de WHIDER, nada (se calcula)');
  assert.equal(UPD.releaseName('WHIDER 1.0 <b>'), '', 'solo un número');
  assert.equal(UPD.releaseName(null), '');
  // Lo que pone la publicación es lo que tools/version.js da a GitHub («--public-name»)
  assert.equal(UPD.releaseName('WHIDER ' + V.publicOf('2.3.3', { '2.3.3': '1.0' })), '1.0');
});

test('número público: el aviso nativo del ordenador usa la misma regla que la app', () => {
  assert.equal(UPD.shownVersion('2.3.3', '2.3.3', '1.0'), '1.0');
  assert.equal(UPD.shownVersion('v2.3.4', '2.3.3', '1.0'), '1.0');
  assert.equal(UPD.shownVersion('2.4.0', '2.3.3', '1.0'), '2.0');
  assert.equal(UPD.shownVersion('3.0.0', '2.3.3', '1.0'), '2.0');
  assert.equal(UPD.shownVersion('2.4.0-beta.1', '2.3.3', '1.0'), '2.0 beta 1');
  assert.equal(UPD.shownVersion('2.4.0', '2.4.0-beta.1', '2.0 beta 1'), '2.0', 'de la de prueba a la estable');
  assert.equal(UPD.shownVersion('2.3.4', '2.3.3', ''), '2.3.4', 'sin número público, tal cual');
  // Y coincide con tools/version.js para las siguientes versiones
  for (const v of ['2.3.4', '2.3.9', '2.4.0', '2.5.0', '3.0.0', '2.4.0-rc.2'])
    assert.equal(UPD.shownVersion(v, '2.3.3', '1.0'), V.publicOf(v, { '2.3.3': '1.0' }), v);
});

test('número público: la actualización automática del ordenador lleva el nombre con el que se publica', () => {
  // latest.yml (electron-builder) lo saca de build.releaseInfo; la app instalada lo enseña en vez de calcularlo
  const pub = V.publicOf(PKG.version, PKG.publicVersions);
  const info = require('../../desktop/package.json').build.releaseInfo;
  assert.equal(info && info.releaseName, 'WHIDER ' + pub);
  assert.equal(UPD.releaseName(info.releaseName), pub);
});

test('número público: la app enseña «1.0», no la versión interna, y solo las versiones desde el lanzamiento', () => {
  const W = app({
    onboarded: true,
    seen: '2.2.1',
    version: '2.2.2',
    releases: [Object.assign(R('2.2.2'), { p: '1.0' })]
  });
  W.PUBLIC_VERSION = '1.0';
  assert.equal(W.WhatsNew.label('2.2.2'), '1.0');
  // Una actualización que aún no tiene notas aquí: con la misma regla que tools/version.js
  assert.equal(W.WhatsNew.label('2.2.3'), '1.0');
  assert.equal(W.WhatsNew.label('2.3.0'), '2.0');
  assert.equal(W.WhatsNew.label('3.0.0'), '2.0');
  assert.equal(W.WhatsNew.label('2.3.0-beta.1'), '2.0 beta 1');
  assert.deepEqual([...W.WhatsNew.pending().map((r) => r.v)], ['2.2.2']);
  // Las notas de la app solo llevan las versiones con número público
  const md =
    '# Cambios\n\n## [2.2.2] - 2026-11-29\n\n### Mejoras\n\n- Una.\n\n## [2.2.1] - 2026-11-28\n\n### Correcciones\n\n- Otra.\n';
  const rel = V.appReleases(V.parseChangelog(md), { '2.2.2': '1.0' });
  assert.deepEqual(
    rel.map((r) => [r.v, r.p]),
    [['2.2.2', '1.0']]
  );
  assert.deepEqual(
    V.appReleases(V.parseChangelog(md)).map((r) => r.v),
    ['2.2.2', '2.2.1'],
    'sin números públicos, todas'
  );
});

/* ---------- Novedades en la app ---------- */
function app(opts) {
  const W = cargar(['js/core/i18n.js', 'js/core/util.js', 'js/core/version.js', 'js/ui/whatsnew.js'], {
    ahora: '2026-11-18T09:00:00'
  });
  W.State = { meta: { onboarded: !!opts.onboarded } };
  if (opts.seen) W.__win.localStorage.setItem('whider.seenVersion', opts.seen);
  if (opts.version) W.VERSION = opts.version;
  if (opts.releases) W.RELEASES = opts.releases;
  return W;
}
const R = (v) => ({ v, date: '2026-11-18', summary: 'Notas de ' + v, groups: [{ t: 'Novedades', items: ['algo'] }] });

test('Novedades: con la app en inglés, ninguna nota sale en español', () => {
  const W = cargar(['js/core/i18n.js', 'js/i18n/en.js', 'js/core/version.js'], {
    almacen: { 'whider.lang': 'en' }
  });
  const nuestra = W.RELEASES.find((r) => r.v === PKG.version);
  const textos = [nuestra.summary, ...nuestra.groups.flatMap((g) => [g.t, ...g.items])];
  assert.deepEqual(
    textos.filter((t) => !W.I18n.has(t)),
    [],
    'faltan en js/i18n/en.js'
  );
});

test('Novedades: instalación nueva → nada que contar (y queda vista)', () => {
  const W = app({ onboarded: false });
  assert.equal(W.WhatsNew.pending().length, 0);
  assert.equal(W.WhatsNew.due(), false);
  assert.equal(W.__win.localStorage.getItem('whider.seenVersion'), W.VERSION);
});

test('Novedades: quien venía de la 1.0 ve las de esta versión mayor, una sola vez', () => {
  const W = app({ onboarded: true });
  // Todas las publicadas de la misma versión mayor que la actual, de la más reciente a la más antigua
  const mayor = W.VERSION.split('.')[0];
  const esperadas = [...W.RELEASES.map((r) => r.v).filter((v) => v.split('.')[0] === mayor && !/-/.test(v))];
  assert.equal(esperadas[0], W.VERSION);
  assert.deepEqual([...W.WhatsNew.pending().map((r) => r.v)], esperadas);
  assert.equal(W.WhatsNew.due(), true);
  W.WhatsNew.markSeen();
  assert.equal(W.WhatsNew.due(), false);
  assert.equal(W.WhatsNew.pending().length, 0);
});

test('Novedades: al pasar a una estable no se repiten las notas de sus betas', () => {
  const W = app({
    onboarded: true,
    seen: '1.0.0',
    version: '1.1.0',
    releases: [R('1.1.0'), R('1.1.0-beta.2'), R('1.1.0-beta.1'), R('1.0.0')]
  });
  assert.deepEqual([...W.WhatsNew.pending().map((r) => r.v)], ['1.1.0']);
  // …pero quien prueba las betas ve la nueva beta
  const B = app({
    onboarded: true,
    seen: '1.1.0-beta.1',
    version: '1.1.0-beta.2',
    releases: [R('1.1.0-beta.2'), R('1.1.0-beta.1'), R('1.0.0')]
  });
  assert.deepEqual([...B.WhatsNew.pending().map((r) => r.v)], ['1.1.0-beta.2']);
});

test('Novedades: al pasar a una versión mayor no se cuentan como nuevas las de la anterior', () => {
  const todas = [R('2.1.0'), R('2.0.0'), R('1.1.0'), R('1.0.0')];
  const pend = (seen, version) => [
    ...app({ onboarded: true, seen, version, releases: todas })
      .WhatsNew.pending()
      .map((r) => r.v)
  ];
  // De la 1.0 o la 1.1 a la 2.0: solo las de la 2.0 (las de la 1.1 hablan de cosas que ya no están)
  assert.deepEqual(pend('1.0.0', '2.0.0'), ['2.0.0']);
  assert.deepEqual(pend('1.1.0', '2.0.0'), ['2.0.0']);
  // Dentro de la misma versión mayor, todas las que faltan
  assert.deepEqual(pend('1.1.0', '2.1.0'), ['2.1.0', '2.0.0']);
  assert.deepEqual(pend('2.0.0', '2.1.0'), ['2.1.0']);
});

test('Novedades: el aviso en Hoy caduca a las dos semanas', () => {
  const W = app({ onboarded: true });
  assert.equal(W.WhatsNew.due(), true);
  W.__win.localStorage.setItem('whider.updatedAt', String(Date.parse('2026-11-01T09:00:00')));
  assert.equal(W.WhatsNew.due(), false);
  assert.equal(W.__win.localStorage.getItem('whider.seenVersion'), W.VERSION);
});

test('Novedades: etiquetas y texto seguro', () => {
  const W = app({ onboarded: false });
  assert.equal(W.WhatsNew.label('1.1.0-beta.2'), '1.1.0 beta 2');
  assert.equal(W.WhatsNew.label('1.1.0'), '1.1.0');
  assert.equal(
    W.WhatsNew.inline('**Importar** `CSV` <img src=x onerror=alert(1)> [web](https://x)'),
    '<b>Importar</b> <code>CSV</code> &lt;img src=x onerror=alert(1)&gt; web'
  );
});

/* ---------- Actualizaciones del ordenador ---------- */
test('cómo se actualiza cada instalación', () => {
  assert.equal(UPD.mode('win32', {}, true), 'auto');
  assert.equal(UPD.mode('linux', { APPIMAGE: '/home/a/WHIDER.AppImage' }, true), 'auto');
  assert.equal(UPD.mode('linux', {}, true), 'notify', '.deb');
  assert.equal(UPD.mode('darwin', {}, true), 'notify', 'macOS sin firma de Apple');
  assert.equal(UPD.mode('win32', {}, false), 'off', 'sin empaquetar');
  assert.equal(UPD.mode('darwin', { WHIDER_UPDATE_TEST: '1' }, false), 'notify', 'pruebas');
});

test('el instalador de cada ordenador, solo de las publicaciones de WHIDER', () => {
  const base = 'https://github.com/McTn4/whider-2.0-PREMIUM/releases/download/v1.2.0/';
  const assets = [
    'WHIDER-Setup.exe',
    'WHIDER-mac-arm64.dmg',
    'WHIDER-mac-x64.dmg',
    'WHIDER-linux.AppImage',
    'WHIDER-linux.deb'
  ].map((name) => ({ name, browser_download_url: base + name }));
  assert.equal(UPD.pickAsset(assets, 'darwin', 'arm64'), base + 'WHIDER-mac-arm64.dmg');
  assert.equal(UPD.pickAsset(assets, 'darwin', 'x64'), base + 'WHIDER-mac-x64.dmg');
  assert.equal(UPD.pickAsset(assets, 'linux', 'x64'), base + 'WHIDER-linux.deb');
  assert.equal(UPD.pickAsset(assets, 'win32', 'x64'), base + 'WHIDER-Setup.exe');
  assert.equal(
    UPD.pickAsset(
      [{ name: 'WHIDER-linux.deb', browser_download_url: 'https://malo.example/WHIDER-linux.deb' }],
      'linux',
      'x64'
    ),
    null
  );
  assert.equal(UPD.pickAsset([], 'darwin', 'arm64'), null);
});

test('los errores se explican sin tecnicismos', () => {
  assert.match(UPD.errorText(new Error('net::ERR_INTERNET_DISCONNECTED')), /Sin conexión/);
  assert.match(UPD.errorText(new Error('HTTP 404')), /Todavía no hay/);
  assert.match(UPD.errorText(new Error('Cannot find latest.yml in the latest release artifacts')), /Todavía no hay/);
  assert.match(UPD.errorText(new Error('HTTP 403: API rate limit exceeded')), /GitHub no responde/);
  assert.match(UPD.errorText(new Error('sha512 checksum mismatch')), /comprobación de seguridad/);
});

test('portada: la versión menor y las novedades sacadas del CHANGELOG', () => {
  assert.equal(V.minor('1.1.3'), '1.1');
  assert.equal(V.minor('1.2.0-beta.1'), '1.2');
  assert.equal(V.mdInline('**Tema** `x` [y](https://z) <b>&'), '<b>Tema</b> <code>x</code> y &lt;b&gt;&amp;');
  const r = {
    groups: [
      { t: 'Novedades', items: ['**Uno**: primera frase. Segunda frase.', 'Dos sin punto'] },
      { t: 'Mejoras', items: ['M1.', 'M2.', 'M3.'] },
      { t: 'Para desarrolladores', items: ['Nunca en la portada.'] }
    ]
  };
  const html = V.newsHtml(/** @type {any} */ (r));
  const items = html.split('\n');
  // Con menos de 4 novedades se completa con mejoras; cada una, en su primera frase
  assert.deepEqual(items, [
    '        <li class="rv"><b>Uno</b>: primera frase.</li>',
    '        <li class="rv">Dos sin punto</li>',
    '        <li class="rv">M1.</li>',
    '        <li class="rv">M2.</li>'
  ]);
  // Con 6 o más novedades, solo las 6 primeras
  const many = {
    groups: [
      { t: 'Novedades', items: ['a.', 'b.', 'c.', 'd.', 'e.', 'f.', 'g.'] },
      { t: 'Mejoras', items: ['m.'] }
    ]
  };
  assert.equal(V.newsHtml(/** @type {any} */ (many)).split('\n').length, 6);
});

test('portada: un parche solo con correcciones enseña las novedades de su versión menor', () => {
  const all = /** @type {any} */ ([
    { v: '2.2.1', groups: [{ t: 'Correcciones', items: ['Arreglado.'] }] },
    { v: '2.2.0', groups: [{ t: 'Novedades', items: ['Lo de la 2.2.'] }] },
    { v: '2.1.0', groups: [{ t: 'Novedades', items: ['Lo de la 2.1.'] }] }
  ]);
  assert.equal(V.newsRelease(all, all[0]).v, '2.2.0');
  assert.equal(V.newsRelease(all, all[1]).v, '2.2.0');
  // Sin ninguna de su versión menor con novedades, la misma (no las de otra versión)
  const sola = /** @type {any} */ ([{ v: '3.0.1', groups: [{ t: 'Correcciones', items: ['x.'] }] }, all[1]]);
  assert.equal(V.newsRelease(sola, sola[0]).v, '3.0.1');
  // Y la portada en español nunca se queda sin novedades
  const es = fs.readFileSync(path.join(RAIZ, 'sitio/index.html'), 'utf8');
  const lista = /<ul class="news">([\s\S]*?)<\/ul>/.exec(es);
  assert.ok(lista && (lista[1].match(/<li class="rv">/g) || []).length >= 1, 'novedades en sitio/index.html');
});

test('portada: las dos páginas anuncian la misma versión que sitio/descargas.js', () => {
  // La que se enseña: el número público («WHIDER 1.0»)
  const v = /publico: '([^']+)'/.exec(fs.readFileSync(path.join(RAIZ, 'sitio/descargas.js'), 'utf8'))[1];
  for (const f of ['sitio/index.html', 'sitio/en/index.html']) {
    const html = fs.readFileSync(path.join(RAIZ, f), 'utf8');
    const shown = [...html.matchAll(/<span data-version>([^<]*)<\/span>/g)].map((m) => m[1]);
    assert.ok(shown.length >= 3, f);
    for (const s of shown) assert.equal(s, 'WHIDER ' + V.minor(v), f);
  }
  assert.match(
    fs.readFileSync(path.join(RAIZ, 'sitio/en/index.html'), 'utf8'),
    new RegExp('data-news-version="' + V.minor(v).replace('.', '\\.') + '"')
  );
});

test('Ajustes → Claude: solo desde WHIDER 2.0 (o si la configuración lo pide)', () => {
  const W = cargar(['js/core/claude.js']);
  const win = /** @type {any} */ (W).__win;
  /** ¿Se enseña con este número público (y WHIDER_CONFIG.claude, si se da)? */
  const con = (/** @type {string|undefined} */ v, /** @type {boolean|undefined} */ claude) => {
    W.PUBLIC_VERSION = v;
    win.WHIDER_CONFIG = claude === undefined ? {} : { claude };
    return W.Claude.available();
  };
  // WHIDER 1.0, con todas sus correcciones, o sin número público: no
  for (const v of ['1.0', '1.0 beta 2', '', undefined]) assert.equal(con(v), false, String(v));
  // Desde la 2.0, también sus versiones de prueba: sí
  for (const v of ['2.0 beta 1', '2.0', '3.0', '10.0']) assert.equal(con(v), true, v);
  // La configuración manda en cualquier versión
  assert.equal(con('1.0', true), true);
  assert.equal(con('2.0', false), false);
});

test('Ajustes → Claude: la privacidad y la página de permiso la nombran solo cuando la app la enseña', () => {
  // Con la versión de ahora (package.json): en la 1.0 no está; al publicar la 2.0, estos textos vuelven a nombrarla
  // (en un comentario junto a cada uno está cómo quedan)
  const W = cargar(['js/core/claude.js']);
  W.PUBLIC_VERSION = V.publicOf(PKG.version, PKG.publicVersions);
  const sale = W.Claude.available();
  const leer = (/** @type {string} */ f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
  const punto = (/** @type {string} */ f, /** @type {RegExp} */ re) => [f, (re.exec(leer(f)) || [''])[0]];
  const textos = [
    punto('privacidad/index.html', /<li><b>Conexión con Claude<\/b>[\s\S]*?<\/li>/),
    punto('privacy/index.html', /<li><b>Connection with Claude<\/b>[\s\S]*?<\/li>/),
    ...[...leer('conectar/index.html').matchAll(/revoke: '([^']*)'/g)].map((m) => ['conectar/index.html', m[1]])
  ];
  assert.equal(textos.length, 4);
  for (const [f, t] of textos) {
    assert.ok(t, f);
    const quiere = sale ? 'tiene que nombrar' : 'todavía no puede nombrar';
    assert.equal(/(Ajustes|Settings) → Claude/.test(t), sale, `${f}: ${quiere} Ajustes → Claude (${PKG.version})`);
  }
});
