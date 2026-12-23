#!/usr/bin/env node
// @ts-check
/**
 * WHIDER · Versión única
 *
 * La versión de verdad es la de package.json. Este script la lleva a todo lo demás:
 *   - desktop/package.json y desktop/package-lock.json: la app de escritorio y sus actualizaciones
 *   - android/app/build.gradle: versionName y versionCode (Google Play exige que el código suba siempre)
 *   - js/core/version.js: la versión que enseña la app y las notas de «Novedades» (sacadas de CHANGELOG.md)
 *   - sitio/descargas.js: la versión que anuncia la portada (la última estable del CHANGELOG)
 *
 * Número público: el que ven las personas (la app, la web, Google Play y la publicación de GitHub). Es un solo número:
 * WHIDER 1.0, 2.0, 3.0… (nunca 1.0.1 ni 1.1). WHIDER salió como 1.0 con la versión interna 2.3.3; la interna no puede
 * bajar (las actualizaciones automáticas del ordenador y Google Play la necesitan siempre creciente), así que cada
 * versión interna tiene su número público en package.json («publicVersions»). Si no se dice otro, sale del de la
 * anterior: un parche (2.3.3 → 2.3.4) corrige la misma versión y sigue siendo WHIDER 1.0; una menor o una mayor
 * (→ 2.4.0, → 3.0.0) es la siguiente, WHIDER 2.0. Las versiones anteriores al lanzamiento no tienen número público y la
 * app no las enseña en Novedades.
 *
 *   node tools/version.js               sincroniza todo con package.json
 *   node tools/version.js 1.2.0         cambia la versión (y package-lock.json) y sincroniza
 *   node tools/version.js 1.2.0 --public 2.0   … con ese número público
 *   node tools/version.js --public-name [v]    imprime el número público de una versión (para GitHub)
 *   node tools/version.js --check       solo comprueba (integración continua): falla si algo no coincide o si
 *                                       CHANGELOG.md no tiene una entrada para la versión
 *   node tools/version.js --notes [v]   imprime las notas de una versión para su publicación en GitHub
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const abs = (/** @type {string} */ p) => path.join(ROOT, p);
const read = (/** @type {string} */ p) => fs.readFileSync(abs(p), 'utf8');

/** Versiones admitidas: 1.2.3 y las de prueba 1.2.3-alpha.N, -beta.N y -rc.N */
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc)\.(\d+))?$/;
/** Secciones del CHANGELOG que se ven en la app (el resto, como «Para desarrolladores», solo en GitHub) */
const APP_GROUPS = ['Novedades', 'Mejoras', 'Correcciones', 'Seguridad'];
/** Cuántas versiones caben en la pantalla de Novedades */
const APP_RELEASES = 8;
/** Número público: un solo número, 1.0, 2.0, 3.0… */
const PUBLIC = /^([1-9]\d*)\.0$/;

/**
 * Código de versión de Android: siempre mayor para una versión posterior.
 *   MAYOR·1.000.000 + MENOR·10.000 + PARCHE·100 + (alpha 1-29 · beta 31-59 · rc 61-89 · estable 99)
 *   1.1.0-beta.1 → 1010031 · 1.1.0 → 1010099 · 1.1.1 → 1010199
 * @param {string} v
 */
function versionCode(v) {
  const m = SEMVER.exec(v);
  if (!m) throw new Error('Versión no válida: «' + v + '». Usa 1.2.3 o 1.2.3-beta.1');
  const maj = +m[1],
    min = +m[2],
    pat = +m[3];
  if (min > 99 || pat > 99) throw new Error('La versión menor y el parche llegan hasta 99: ' + v);
  if (maj < 1 || maj > 2099) throw new Error('Versión mayor fuera de rango: ' + v);
  let tail = 99;
  if (m[4]) {
    const n = +m[5];
    if (n < 1 || n > 29) throw new Error('El número de la versión de prueba va de 1 a 29: ' + v);
    tail = { alpha: 0, beta: 30, rc: 60 }[m[4]] + n;
  }
  return maj * 1000000 + min * 10000 + pat * 100 + tail;
}

/**
 * Las versiones de CHANGELOG.md, de la más reciente a la más antigua.
 * @param {string} text
 * @returns {{ v: string, date: string, summary: string, groups: { t: string, items: string[] }[] }[]}
 */
function parseChangelog(text) {
  /** @type {{ v: string, date: string, summary: string, groups: { t: string, items: string[] }[] }[]} */
  const out = [];
  /** @type {any} */ let cur = null;
  /** @type {any} */ let group = null;
  let inItem = false;
  for (const line of text.split(/\r?\n/)) {
    let m;
    if ((m = /^## \[([^\]]+)\](?:\s*[·-]\s*(\d{4}-\d{2}-\d{2}))?/.exec(line))) {
      cur = { v: m[1].trim(), date: m[2] || '', summary: '', groups: [] };
      out.push(cur);
      group = null;
      inItem = false;
      continue;
    }
    if (!cur) continue;
    if ((m = /^### (.+)$/.exec(line))) {
      group = { t: m[1].trim(), items: [] };
      cur.groups.push(group);
      inItem = false;
      continue;
    }
    if (group && (m = /^[-*] (.+)$/.exec(line))) {
      group.items.push(m[1].trim());
      inItem = true;
      continue;
    }
    if (group && inItem && /^\s{2,}\S/.test(line)) {
      group.items[group.items.length - 1] += ' ' + line.trim();
      continue;
    }
    if (!line.trim()) {
      inItem = false;
      continue;
    }
    if (!group) cur.summary = (cur.summary ? cur.summary + ' ' : '') + line.trim();
  }
  return out;
}

/** -1, 0 o 1 según el orden de dos versiones (las de prueba van antes que la estable) */
function compare(/** @type {string} */ a, /** @type {string} */ b) {
  const pa = SEMVER.exec(a),
    pb = SEMVER.exec(b);
  if (!pa || !pb) return String(a).localeCompare(String(b));
  for (let i = 1; i <= 3; i++) if (+pa[i] !== +pb[i]) return +pa[i] < +pb[i] ? -1 : 1;
  const ta = pa[4] ? versionCode(a) % 100 : 99,
    tb = pb[4] ? versionCode(b) % 100 : 99;
  return ta === tb ? 0 : ta < tb ? -1 : 1;
}

/**
 * Número público de una versión interna (ver arriba): el de package.json o, si no está, el que le toca después de la
 * última anterior que lo tiene: el mismo si es un parche suyo y el siguiente si no. null si es anterior al lanzamiento
 * (o si aún no hay números públicos).
 * @param {string} v
 * @param {Record<string, string>} [map]
 * @returns {string|null}
 */
function publicOf(v, map) {
  const m = map || {};
  if (m[v]) return m[v];
  const pv = SEMVER.exec(v);
  if (!pv) return null;
  const base = Object.keys(m)
    .filter((k) => SEMVER.test(k) && PUBLIC.test(m[k]) && compare(k, v) <= 0)
    .sort(compare)
    .pop();
  if (!base) return null;
  const pb = /** @type {RegExpExecArray} */ (SEMVER.exec(base)),
    pp = /** @type {RegExpExecArray} */ (PUBLIC.exec(m[base]));
  const parche = pv[1] === pb[1] && pv[2] === pb[2];
  return +pp[1] + (parche ? 0 : 1) + '.0' + (pv[4] ? ' ' + pv[4] + ' ' + pv[5] : '');
}

/** Las notas para la app: solo lo que interesa a quien la usa, y las betas ya publicadas como estable, fuera; con
 *  números públicos, solo desde el lanzamiento y con su número público («p») */
function appReleases(/** @type {ReturnType<typeof parseChangelog>} */ all, /** @type {Record<string, string>} */ map) {
  const stable = all.filter((r) => !/-/.test(r.v)).map((r) => r.v.replace(/-.*/, ''));
  const pub = map && Object.keys(map).length > 0;
  return all
    .filter((r) => SEMVER.test(r.v))
    .filter((r) => !/-/.test(r.v) || stable.indexOf(r.v.replace(/-.*/, '')) < 0)
    .filter((r) => !pub || publicOf(r.v, map) !== null)
    .slice(0, APP_RELEASES)
    .map((r) =>
      Object.assign({ v: r.v }, pub ? { p: publicOf(r.v, map) } : {}, {
        date: r.date,
        summary: r.summary,
        groups: r.groups
          .filter((g) => APP_GROUPS.indexOf(g.t) >= 0 && g.items.length)
          .map((g) => ({ t: g.t, items: g.items }))
      })
    );
}

/** js/core/version.js tal y como debe quedar (VERSION, la interna; PUBLIC_VERSION, la que se enseña) */
function versionJs(/** @type {string} */ v, /** @type {any[]} */ releases, /** @type {string|null} */ pub) {
  return (
    '// Generado por tools/version.js desde package.json y CHANGELOG.md: no lo edites a mano.\n' +
    '// Para cambiar la versión: node tools/version.js 1.2.3 (y su entrada en CHANGELOG.md).\n' +
    'window.Whider = window.Whider || {};\n' +
    'window.Whider.VERSION = ' +
    JSON.stringify(v) +
    ';\n' +
    (pub ? 'window.Whider.PUBLIC_VERSION = ' + JSON.stringify(pub) + ';\n' : '') +
    'window.Whider.RELEASES = ' +
    JSON.stringify(releases, null, 1) +
    ';\n'
  );
}

/**
 * «## [Sin publicar]» → «## [1.2.0] · 2026-12-01» (si existe esa sección). Si la versión ya tiene su entrada (unas
 * correcciones, mientras en «Sin publicar» se junta lo de la versión siguiente), no se toca nada.
 */
function publicar(/** @type {string} */ text, /** @type {string} */ v, /** @type {string} */ fecha) {
  if (parseChangelog(text).some((r) => r.v === v)) return text;
  return text.replace(/^## \[Sin publicar\][^\n]*$/m, '## [' + v + '] · ' + fecha);
}

/** Notas de una publicación en GitHub (Markdown): el CHANGELOG de esa versión y cómo instalarla */
function releaseNotes(/** @type {string} */ v, /** @type {ReturnType<typeof parseChangelog>} */ all) {
  const r = all.find((x) => x.v === v);
  if (!r) throw new Error('CHANGELOG.md no tiene la versión ' + v);
  const beta = /-/.test(v);
  const lines = [];
  if (beta) lines.push('> **Versión de prueba.** Puede tener fallos; la versión estable está en «Latest».', '');
  if (r.summary) lines.push(r.summary, '');
  for (const g of r.groups) {
    if (!g.items.length) continue;
    lines.push('### ' + g.t, '');
    for (const it of g.items) lines.push('- ' + it);
    lines.push('');
  }
  lines.push(
    '### Descargas',
    '',
    '| Sistema | Archivo | Cómo |',
    '| --- | --- | --- |',
    '| Windows 10 y 11 | **WHIDER-Setup.exe** | Ábrelo y se instala solo. Si aparece «Windows protegió su PC»: **Más información → Ejecutar de todas formas** (la app no está firmada con un certificado de pago). Después se actualiza sola. |',
    '| macOS con Apple Silicon (M1 o posterior) | **WHIDER-mac-arm64.dmg** | Arrastra WHIDER a Aplicaciones y ábrela. Si macOS no te deja: **Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente**, y otra vez cuando lo pregunte (la app no está firmada con un certificado de pago). Te avisa cuando hay una versión nueva. |',
    '| macOS con Intel | **WHIDER-mac-x64.dmg** | Igual que la anterior. |',
    '| Linux (cualquiera) | **WHIDER-linux.AppImage** | Dale permiso de ejecución y ábrelo. Se actualiza sola. En Ubuntu 22.04 o posterior necesita `libfuse2` (`sudo apt install libfuse2`); si no, usa el .deb. |',
    '| Debian, Ubuntu, Mint | **WHIDER-linux.deb** | Ábrelo con el instalador de programas o `sudo apt install ./WHIDER-linux.deb`. Te avisa cuando hay una versión nueva. |',
    '| Android | **WHIDER-android.apk** | De pruebas mientras llega a Google Play: permite «Instalar apps de orígenes desconocidos» si te lo pide. Te avisa cuando hay una versión nueva. |',
    '',
    'En el navegador no hace falta instalar nada: https://whider-red.vercel.app/app',
    '',
    'Historial completo: [CHANGELOG.md](https://github.com/McTn4/whider-2.0-PREMIUM/blob/main/CHANGELOG.md)'
  );
  return lines.join('\n') + '\n';
}

/** Cada archivo que depende de la versión: { file, actual, esperado } */
function targets(/** @type {string} */ v, /** @type {Record<string, string>} */ map) {
  const all = parseChangelog(read('CHANGELOG.md'));
  const pub = publicOf(v, map);
  /** @type {{ file: string, actual: string, expected: string }[]} */
  const list = [];
  const json = (/** @type {string} */ file, /** @type {(o: any) => void} */ fix) => {
    const actual = read(file);
    const o = JSON.parse(actual);
    fix(o);
    list.push({ file, actual, expected: JSON.stringify(o, null, 2) + '\n' });
  };
  json('package-lock.json', (o) => {
    o.version = v;
    if (o.packages && o.packages['']) o.packages[''].version = v;
  });
  json('desktop/package.json', (o) => {
    o.version = v;
    // El número público, para «Acerca de WHIDER» (la versión de verdad sigue siendo la de arriba)
    if (pub) o.publicVersion = pub;
    else delete o.publicVersion;
    // Y el nombre con el que se publica, en los datos de la actualización automática (latest.yml): la app instalada
    // enseña ese y no el número que calcularía ella
    if (pub) o.build.releaseInfo = { releaseName: 'WHIDER ' + pub };
    else delete o.build.releaseInfo;
  });
  json('desktop/package-lock.json', (o) => {
    o.version = v;
    if (o.packages && o.packages['']) o.packages[''].version = v;
  });
  const gradle = read('android/app/build.gradle');
  list.push({
    file: 'android/app/build.gradle',
    actual: gradle,
    expected: gradle
      .replace(/versionCode \d+/, 'versionCode ' + versionCode(v))
      // Google Play enseña versionName: el número público (versionCode sigue a la versión de verdad)
      .replace(/versionName "[^"]*"/, 'versionName "' + (pub || v) + '"')
  });
  const vjs = abs('js/core/version.js');
  list.push({
    file: 'js/core/version.js',
    actual: fs.existsSync(vjs) ? read('js/core/version.js') : '',
    expected: versionJs(v, appReleases(all, map), pub)
  });
  // La portada ofrece la última versión estable (las de prueba no se anuncian)
  const stable = all.find((r) => SEMVER.test(r.v) && !/-/.test(r.v));
  const shown = stable || all.find((r) => r.v === v);
  // El número que se enseña: el público si lo hay
  const shownName = shown ? publicOf(shown.v, map) || shown.v : pub || v;
  const web = read('sitio/descargas.js');
  list.push({
    file: 'sitio/descargas.js',
    actual: web,
    expected: web
      .replace(/version: '[^']*'/, "version: '" + (stable ? stable.v : v) + "'")
      .replace(/publico: '[^']*'/, "publico: '" + shownName + "'")
  });
  // Y en sus páginas, esa versión («WHIDER 1.1») y, en la de español, sus novedades sacadas de este CHANGELOG
  for (const file of SITE_PAGES) {
    if (!fs.existsSync(abs(file))) continue;
    const html = read(file);
    let out = html.replace(/(<span data-version>)[^<]*(<\/span>)/g, (_m, a, b) => a + 'WHIDER ' + minor(shownName) + b);
    if (file === 'sitio/index.html' && shown)
      out = out.replace(
        /(<ul class="news">)[\s\S]*?(<\/ul>)/,
        (_m, a, b) => a + '\n' + newsHtml(newsRelease(all, shown)) + '\n      ' + b
      );
    list.push({ file, actual: html, expected: out });
  }
  return { list, all, shown, shownName };
}

/** Páginas de la portada que dicen qué versión se descarga */
const SITE_PAGES = ['sitio/index.html', 'sitio/en/index.html'];
/** «1.1» de «1.1.3» (la portada habla de la versión menor; el número exacto sale en la descarga) */
const minor = (/** @type {string} */ v) => v.split(/[.-]/).slice(0, 2).join('.');

/** Markdown en línea del CHANGELOG → HTML (negrita y código; los enlaces se quedan en su texto) */
function mdInline(/** @type {string} */ s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

/**
 * De qué versión salen las novedades de la portada («Lo nuevo en WHIDER 2.2»): de la que se anuncia y, si es un parche
 * sin «Novedades» ni «Mejoras» (2.2.1, solo correcciones), de la última estable de esa misma versión menor que las tenga.
 */
function newsRelease(
  /** @type {ReturnType<typeof parseChangelog>} */ all,
  /** @type {ReturnType<typeof parseChangelog>[number]} */ shown
) {
  const has = (/** @type {ReturnType<typeof parseChangelog>[number]} */ r) =>
    r.groups.some((g) => (g.t === 'Novedades' || g.t === 'Mejoras') && g.items.length > 0);
  if (has(shown)) return shown;
  return all.find((r) => SEMVER.test(r.v) && !/-/.test(r.v) && minor(r.v) === minor(shown.v) && has(r)) || shown;
}

/** Las novedades de una versión para la portada: hasta 6 «Novedades» (si son menos de 4, con «Mejoras»), cada una
 *  en su primera frase */
function newsHtml(/** @type {ReturnType<typeof parseChangelog>[number]} */ r) {
  /** @type {string[]} */
  const pick = [];
  for (const t of ['Novedades', 'Mejoras']) {
    const g = r.groups.find((x) => x.t === t);
    if (g) for (const it of g.items) if (pick.length < (t === 'Novedades' ? 6 : 4)) pick.push(it);
  }
  return pick
    .map((it) => {
      const m = /^(.+?[.!?])(\s|$)/.exec(it);
      return '        <li class="rv">' + mdInline(m ? m[1] : it) + '</li>';
    })
    .join('\n');
}

function main(/** @type {string[]} */ argv) {
  const pkgFile = abs('package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));

  /** @type {Record<string, string>} */
  const map = pkg.publicVersions || {};
  if (argv[0] === '--public-name') {
    const q = argv[1] || pkg.version;
    process.stdout.write((publicOf(q, map) || q) + '\n');
    return 0;
  }

  if (argv[0] === '--notes') {
    process.stdout.write(releaseNotes(argv[1] || pkg.version, parseChangelog(read('CHANGELOG.md'))));
    return 0;
  }

  if (argv[0] && argv[0] !== '--check') {
    const nueva = argv[0].replace(/^v/, '');
    versionCode(nueva); // valida el formato
    if (compare(nueva, pkg.version) < 0)
      throw new Error('La versión nueva (' + nueva + ') es anterior a la actual (' + pkg.version + ')');
    const ip = argv.indexOf('--public');
    const quiero = ip > 0 ? String(argv[ip + 1] || '') : '';
    if (ip > 0 && !PUBLIC.test(quiero))
      throw new Error('Número público no válido: «' + quiero + '». Es un solo número: 1.0, 2.0, 3.0…');
    pkg.version = nueva;
    // Su número público: el que se pide o el que le toca después del de la anterior
    const pub = quiero || publicOf(nueva, map);
    if (pub) {
      map[nueva] = pub;
      pkg.publicVersions = map;
    }
    fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
    // Lo apuntado en «## [Sin publicar]» pasa a ser la versión nueva, con la fecha de hoy
    const cl = read('CHANGELOG.md');
    const fechada = publicar(cl, nueva, new Date().toISOString().slice(0, 10));
    if (fechada !== cl) {
      fs.writeFileSync(abs('CHANGELOG.md'), fechada);
      console.log('· CHANGELOG.md: «Sin publicar» → ' + nueva);
    }
  }
  const v = pkg.version;
  versionCode(v);
  const { list, all, shown, shownName } = targets(v, map);
  // Las novedades de la portada en inglés se traducen a mano: avisa si son de otra versión (de las que se enseñan en
  // la portada: con número público, las de su número público)
  /** @type {string[]} */
  const english = [];
  if (shown && fs.existsSync(abs('sitio/en/index.html'))) {
    const want = minor(shownName);
    const m = /data-news-version="([^"]+)"/.exec(read('sitio/en/index.html'));
    if (!m || m[1] !== want)
      english.push(
        'sitio/en/index.html: las novedades en inglés («What’s new») son de la ' +
          (m ? m[1] : '¿?') +
          ' y la portada anuncia la ' +
          want +
          ': tradúcelas a mano y pon data-news-version="' +
          want +
          '"'
      );
  }
  if (Object.keys(map).length && !map[v])
    english.push(
      'package.json: la versión ' + v + ' no tiene número público en «publicVersions» (node tools/version.js ' + v + ')'
    );

  if (argv[0] === '--check') {
    const problems = list
      .filter((t) => t.actual !== t.expected)
      .map((t) => t.file + ' no está al día')
      .concat(english);
    if (!all.some((r) => r.v === v)) problems.push('CHANGELOG.md no tiene una entrada «## [' + v + '] · AAAA-MM-DD»');
    for (const k of Object.keys(map)) {
      if (!PUBLIC.test(map[k].replace(/ (alpha|beta|rc) \d+$/, '')))
        problems.push('package.json: el número público de la ' + k + ' («' + map[k] + '») no es 1.0, 2.0, 3.0…');
    }
    const sorted = all.filter((r) => SEMVER.test(r.v));
    for (let i = 1; i < sorted.length; i++) {
      if (compare(sorted[i - 1].v, sorted[i].v) <= 0)
        problems.push('CHANGELOG.md: ' + sorted[i - 1].v + ' debería ir después de ' + sorted[i].v);
    }
    if (problems.length) {
      console.error('Versión ' + v + ':\n  - ' + problems.join('\n  - ') + '\nArréglalo con: node tools/version.js');
      return 1;
    }
    console.log(
      'Versión ' +
        v +
        (publicOf(v, map) ? ' («' + publicOf(v, map) + '» para quien la usa)' : '') +
        ' (Android ' +
        versionCode(v) +
        '): todo al día'
    );
    return 0;
  }

  let changed = 0;
  for (const t of list) {
    if (t.actual === t.expected) continue;
    fs.writeFileSync(abs(t.file), t.expected);
    console.log('· ' + t.file);
    changed++;
  }
  if (!all.some((r) => r.v === v)) console.warn('Aviso: añade a CHANGELOG.md la entrada «## [' + v + '] · AAAA-MM-DD»');
  for (const e of english) console.warn('Aviso: ' + e);
  console.log(
    'Versión ' +
      v +
      ' (Android ' +
      versionCode(v) +
      '): ' +
      (changed ? changed + ' archivos actualizados' : 'ya estaba todo al día')
  );
  return 0;
}

if (require.main === module) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (e) {
    console.error(String(e && /** @type {any} */ (e).message ? /** @type {any} */ (e).message : e));
    process.exit(1);
  }
}

module.exports = {
  versionCode,
  parseChangelog,
  compare,
  appReleases,
  releaseNotes,
  versionJs,
  publicar,
  newsHtml,
  newsRelease,
  publicOf,
  mdInline,
  minor,
  SEMVER
};
