// El contenido del Cuaderno que llega de fuera (la nube, una página de equipo, una copia de seguridad) no puede ejecutar
// nada: se limpia en cada tipo de bloque y, si algo se escapara, la política de seguridad de la página lo para. Y el
// formato de siempre (negrita, enlaces, código…) sigue igual. Tampoco lo cambia el navegador si traduce la página.
const { chromium } = require('playwright');
const { APP } = require('./_util');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 500) : '')); if (!c) fails++; };

const MALO = [
  '<img src=x onerror=__mal(1)>', '<svg onload=__mal(2)></svg>', '<b onmouseover=__mal(3) onclick=__mal(3)>negrita</b>',
  '<a href="javascript:__mal(4)">enlace</a>', '<iframe srcdoc="<script>parent.__mal(5)</script>"></iframe>',
  '<<b>img src=x onerror=__mal(6)>', '<details open ontoggle=__mal(7)>x</details>', '<input autofocus onfocus=__mal(8)>',
  '<a href="java\nscript:__mal(9)">z</a>', '<span class="mn" data-p="x" onclick=__mal(10)>m</span>', '<style>*{display:none}</style>', '<form action="#x"><button type="button">Enviar</button></form>'
].join(' ');
const TEXTO = ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'todo', 'toggle', 'quote', 'callout', 'code'];
const BUENO = '<b>negrita</b> <i>cursiva</i> <u>subrayado</u> <s>tachado</s> <code>código</code> <a href="https://example.com/a?b=1&amp;c=2">enlace</a> 3 &lt; 5 &amp; 7';

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(() => {
    window.WHIDER_CONFIG = { firebase: null };
    localStorage.setItem('whider.seenVersion', '999.0.0');
    localStorage.setItem('whider.installHint', 'x');
    if (!localStorage.getItem('whider.meta.v1')) localStorage.setItem('whider.meta.v1', JSON.stringify({ onboarded: true, createdAt: Date.now() }));
    window.__malos = [];
    window.__mal = (n) => window.__malos.push(n);
    window.__csp = 0;
    document.addEventListener('securitypolicyviolation', () => { window.__csp++; });
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP);
  await sleep(1200);

  /** Lo que se ha colado en lo que se ve: órdenes ejecutadas, atributos on…, direcciones javascript: y elementos raros */
  const colado = () => p.evaluate(() => {
    const raiz = document.querySelector('#screen-notes'), malos = [];
    raiz.querySelectorAll('*').forEach((e) => [...e.attributes].forEach((a) => { if (/^on/i.test(a.name) || /^\s*j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:/i.test(a.value)) malos.push(e.tagName + ' ' + a.name); }));
    raiz.querySelectorAll('.bk iframe, .bk form, .bk style, .bk script, .bk details').forEach((e) => malos.push(e.tagName));
    return { ejecutado: window.__malos, malos, bloques: raiz.querySelectorAll('.bk').length };
  });
  const bloques = [];
  TEXTO.forEach((t, i) => bloques.push({ id: 'bkmalo' + i, t, x: MALO, at: 1 }));
  bloques.push({ id: 'bkmalotab', t: 'table', at: 1, head: true, rows: [[MALO, MALO], [MALO, 'x']] });
  bloques.push({ id: 'bkmaloweb', t: 'bookmark', at: 1, url: 'javascript:__mal(20)', x: MALO });
  bloques.push({ id: 'bkmaloimg', t: 'img', at: 1, src: 'x" onerror="__mal(21)', x: MALO });
  bloques.push({ id: 'bkmaloico', t: 'callout', at: 1, ic: '"><img src=x onerror=__mal(22)>', x: 'hola' });

  /* 1. Una página que llega de la nube o de un equipo */
  await p.evaluate((l) => {
    const m = Whider.Pages.create({ title: '<img src=x onerror=__mal(30)>' }), c = JSON.parse(JSON.stringify(Whider.Pages.content(m.id)));
    c.blocks = l; Whider.Pages.applyContent(m.id, c); Whider.Notes.openPage(m.id);
  }, bloques);
  await sleep(1500);
  let r = await colado();
  ok(r.bloques >= bloques.length - 1 && !r.ejecutado.length && !r.malos.length, 'lo que llega de la nube, en los ' + bloques.length + ' tipos de bloque, no ejecuta nada', r);
  // Tocar y pasar por encima tampoco
  await p.evaluate(() => document.querySelectorAll('#screen-notes .bk *').forEach((e) => { ['mouseover', 'click', 'focus'].forEach((t) => e.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }))); }));
  await sleep(300);
  r = await colado();
  ok(!r.ejecutado.length, 'ni al pasar por encima o tocarlo', r);

  /* 2. Una copia de seguridad */
  await p.evaluate(() => { while (Whider.Sheet.closeTop()); });
  const copiados = await p.evaluate((l) => {
    const m = Whider.Pages.create({ title: 'De la copia', blocks: [Whider.Pages.block('p', 'Antes')] });
    const d = JSON.parse(JSON.stringify(Whider.Backup.data())), x = d.pages.filter((y) => y.meta.id === m.id)[0];
    x.content.blocks = l.map((y, i) => Object.assign({}, y, { id: 'bkcopia' + i, at: Date.now() }));
    x.meta.title = '<img src=x onerror=__mal(31)>';
    Whider.Pages.destroy(m.id);
    Whider.Backup.restore(JSON.parse(JSON.stringify(d)));
    return Whider.Pages.get(m.id) ? Whider.Pages.content(m.id).blocks.length : 0;
  }, bloques);
  ok(copiados >= bloques.length - 1, 'la copia se recupera con sus bloques', copiados);
  await sleep(600);
  const pags = await p.evaluate(() => Whider.Pages.all().map((m) => m.id));
  for (const id of pags) { await p.evaluate((x) => Whider.Notes.openPage(x), id); await sleep(500); r = await colado(); if (r.ejecutado.length || r.malos.length) break; }
  ok(!r.ejecutado.length && !r.malos.length, 'lo de una copia de seguridad, tampoco', r);

  /* 3. Lo guardado queda limpio */
  const sucio = await p.evaluate(() => Whider.Pages.all().map((m) => JSON.stringify(Whider.Pages.content(m.id).blocks)).filter((t) => /<[^>]*\son\w+\s*=|<(iframe|svg|style|form|input|details)|href=\\?"?\s*java/i.test(t)).map((t) => t.slice(0, 200)));
  ok(!sucio.length, 'y lo que se guarda (y se vuelve a subir) está limpio', sucio);

  /* 4. Si algo se escapara, la página no ejecuta órdenes escritas dentro del HTML */
  await p.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<img src="x:x" onerror="__mal(40)"><a href="#" onclick="__mal(41)">z</a>'; document.body.appendChild(d); d.querySelector('a').click(); setTimeout(() => d.remove(), 400); });
  await sleep(700);
  r = await p.evaluate(() => ({ e: window.__malos, csp: window.__csp }));
  ok(!r.e.length && r.csp >= 1, 'y si algo se escapara, la política de seguridad lo para', r);

  /* 5. El formato de siempre no cambia */
  r = await p.evaluate((x) => {
    const m = Whider.Pages.create({ title: 'Formato', blocks: [Whider.Pages.block('p', x), Whider.Pages.block('table', '', { rows: [[x, 'b'], ['c', 'd']] })] });
    const c = JSON.parse(JSON.stringify(Whider.Pages.content(m.id))); c.cv = (c.cv || 0) + 1; Whider.Pages.applyContent(m.id, c); Whider.Notes.openPage(m.id);
    const l = Whider.Pages.content(m.id).blocks; return { x: l[0].x, celda: l[1].rows[0][0] };
  }, BUENO);
  await sleep(700);
  const visto = await p.evaluate(() => { const t = document.querySelector('#screen-notes .bk .bk-text'); return { b: !!t.querySelector('b,strong'), a: (t.querySelector('a') || {}).href, code: !!t.querySelector('code'), txt: t.innerText }; });
  ok(['negrita', 'cursiva', 'subrayado', 'tachado', 'código', 'enlace'].every((w) => r.x.includes(w) && r.celda.includes(w)) && visto.b && visto.code && visto.a === 'https://example.com/a?b=1&c=2' && /3 < 5 & 7/.test(visto.txt), 'la negrita, los enlaces y el código se conservan', { r, visto });

  /* 6. Si el navegador traduce la página, lo que se escribe no guarda la traducción encima de lo tuyo */
  const mias = await p.evaluate(() => {
    const P = Whider.Pages, db = P.create({ title: 'My books', kind: 'db' });
    const m = P.create({ title: 'My notes', blocks: [P.block('p', 'The cell is alive'), P.block('todo', 'Read it'), P.block('table', '', { rows: [['Term', 'Meaning'], ['cell', 'unit']] }),
      P.block('bookmark', 'A good site', { url: 'https://example.com/a' }), P.block('img', 'A photo', { src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }), P.block('db', '', { ref: db.id })] });
    Whider.Notes.openPage(m.id);
    return { pagina: m.id, base: db.id };
  });
  await sleep(900);
  // Lo mismo que hace el traductor de Chrome: cada texto pasa a <font><font>traducción</font></font>, menos los campos y lo que pide no traducirse
  const traducidos = await p.evaluate(() => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), l = [];
    while (w.nextNode()) l.push(w.currentNode);
    const si = l.filter((t) => t.data.trim() && !t.parentElement.closest('script,style,textarea,input,code,svg,[translate="no"],.notranslate'));
    si.forEach((t) => { const f = document.createElement('font'), g = document.createElement('font'); f.appendChild(g); g.textContent = 'TRADUCIDO ' + t.data; t.replaceWith(f); });
    return si.length;
  });
  const campos = p.locator('#screen-notes [contenteditable="true"]:visible'), cuantos = await campos.count();
  for (let i = 0; i < cuantos; i++) { await campos.nth(i).click(); await p.keyboard.press('End'); await p.keyboard.type('-' + i + '-'); await sleep(60); }
  await p.keyboard.press('Escape');
  await sleep(1200);
  const guardado = await p.evaluate((m) => JSON.stringify([Whider.Pages.get(m.pagina).title, Whider.Pages.get(m.base).title, Whider.Pages.content(m.pagina).blocks]), mias);
  ok(traducidos > 20 && cuantos >= 10 && [...Array(cuantos).keys()].every((i) => guardado.includes('-' + i + '-')), 'con la página traducida se escribe en el título, los párrafos, las tablas, los pies de foto…', { traducidos, cuantos, guardado });
  ok(!guardado.includes('TRADUCIDO'), 'y lo que ya había se guarda como lo escribiste, sin traducir', guardado);
  ok(!errs.length, 'sin errores', errs);

  await b.close();
  console.log(fails ? 'FALLOS: ' + fails : 'TODO BIEN');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message.slice(0, 800)); process.exit(1); });
