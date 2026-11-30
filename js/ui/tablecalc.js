/**
 * WHIDER · Cuentas en las tablas del Cuaderno
 *
 *  - Números como se escriben a mano: «1.234,56 €», «-20», «15 %», «$1,200.50» o «(30)» (negativo, como en contabilidad).
 *  - Fórmulas que empiezan por «=»: + − × ÷ (también * y /), ^, %, paréntesis, celdas (A1, B3), rangos (B2:B9) y las
 *    funciones SUMA, PROMEDIO, MIN, MAX, CONTAR, REDONDEAR y ABS (también con su nombre en inglés). Las columnas son
 *    letras (A, B, C…) y las filas, números (la fila 1 es la primera, también si es el encabezado).
 *  - La fila de totales: suma (o promedio, mínimo, máximo o cuántas hay) de cada columna, sin contar el encabezado.
 *  - Al insertar, borrar, mover u ordenar filas y columnas, las fórmulas siguen apuntando a las mismas celdas.
 * Sin DOM ni datos de la app: se prueba en tests/unit/tablas.test.js.
 */
window.Whider = window.Whider || {};

(function (W) {
  'use strict';
  var LETTERS = 'ABCDEFGHIJKL';
  var FNS = {
    SUMA: 'sum', SUM: 'sum', PROMEDIO: 'avg', MEDIA: 'avg', AVERAGE: 'avg', AVG: 'avg', MIN: 'min', MAX: 'max',
    CONTAR: 'count', COUNT: 'count', REDONDEAR: 'round', ROUND: 'round', ABS: 'abs'
  };
  /** Funciones de la fila de totales */
  var TOTALS = ['sum', 'avg', 'min', 'max', 'count', 'none'];

  /** Texto de una celda (guardada como HTML sencillo y seguro) */
  function text(html) {
    return String(html == null ? '' : html)
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
      .replace(/\u00a0/g, ' ')
      .trim();
  }
  function isFormula(html) { return /^=/.test(text(html)); }

  /**
   * Número escrito a mano → { n, cur, pre, dec, pct } (o null si no es un número). `lang` decide los casos dudosos:
   * «1.234» es mil doscientos treinta y cuatro en español y uno coma dos tres cuatro en inglés.
   */
  function parseNumber(s, lang) {
    s = text(s);
    if (!s || s.length > 40) return null;
    var neg = false, cur = '', pre = false, pct = false, m;
    if ((m = /^\((.*)\)$/.exec(s))) { neg = true; s = m[1].trim(); }
    if (/^[-−–]/.test(s)) { neg = !neg; s = s.slice(1).trim(); } else if (/^\+/.test(s)) s = s.slice(1).trim();
    if ((m = /^([€$£¥])\s*/.exec(s))) { cur = m[1]; pre = true; s = s.slice(m[0].length); }
    if (/^[-−–]/.test(s)) { neg = !neg; s = s.slice(1).trim(); }
    if (!cur && (m = /\s*([€$£¥]|EUR|USD|GBP)$/i.exec(s))) { cur = { EUR: '€', USD: '$', GBP: '£' }[m[1].toUpperCase()] || m[1]; s = s.slice(0, s.length - m[0].length); }
    if ((m = /\s*%$/.exec(s))) { pct = true; s = s.slice(0, s.length - m[0].length); }
    s = s.replace(/[\s'’]/g, '');
    if (!/^(\d[\d.,]*|[.,]\d+)$/.test(s) || /[.,]$/.test(s)) return null;
    var dot = s.indexOf('.') >= 0, comma = s.indexOf(',') >= 0, dec = '';
    if (dot && comma) dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    else if (comma) dec = /^[1-9]\d{0,2}(,\d{3}){2,}$/.test(s) || (lang === 'en' && /^[1-9]\d{0,2}(,\d{3})+$/.test(s)) ? '' : ',';
    else if (dot) dec = /^[1-9]\d{0,2}(\.\d{3}){2,}$/.test(s) || (lang !== 'en' && /^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) ? '' : '.';
    var whole = s, frac = '';
    if (dec) { var k = s.lastIndexOf(dec); whole = s.slice(0, k); frac = s.slice(k + 1); }
    whole = whole.replace(/[.,]/g, '');
    if (!/^\d*$/.test(whole) || !/^\d*$/.test(frac) || (!whole && !frac)) return null;
    var n = Number((whole || '0') + (frac ? '.' + frac : ''));
    if (!isFinite(n)) return null;
    if (neg) n = -n;
    return { n: pct ? n / 100 : n, cur: cur, pre: pre, dec: frac.length, pct: pct };
  }

  /** Número → texto en el idioma de la app, con la moneda, los decimales y el % de los números de los que sale */
  function formatNumber(n, f, lang) {
    f = f || {};
    if (typeof n !== 'number' || !isFinite(n)) return '';
    var v = f.pct ? n * 100 : n;
    var dec = f.dec == null ? null : Math.max(0, Math.min(6, f.dec));
    // Separador de miles siempre (también en «1.500»: en las cuentas se lee mejor)
    var opts = dec == null ? { maximumFractionDigits: Math.abs(v) < 1 && v !== 0 ? 4 : 2, useGrouping: 'always' } : { minimumFractionDigits: dec, maximumFractionDigits: Math.max(dec, 2), useGrouping: 'always' };
    var s;
    try { s = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'es-ES', opts).format(Math.abs(v)); } catch (e) { s = String(Math.abs(v)); }
    if (/^[0.,]+$/.test(s)) v = 0; // «-0,00» no
    var sign = v < 0 ? '-' : '';
    if (f.pct) return sign + s + (lang === 'en' ? '%' : ' %');
    if (f.cur) return f.pre ? sign + f.cur + s : sign + s + ' ' + f.cur;
    return sign + s;
  }
  /** Formato de un resultado a partir de los números de los que sale: la primera moneda y el máximo de decimales */
  function joinFmt(list) {
    var out = { cur: '', pre: false, dec: null, pct: false }, any = false;
    list.forEach(function (f) {
      if (!f) return;
      if (f.cur && !out.cur) { out.cur = f.cur; out.pre = f.pre; }
      if (f.dec != null) { out.dec = Math.max(out.dec || 0, f.dec); any = true; }
    });
    if (!any) out.dec = null;
    return out;
  }

  /* ---------- Referencias ---------- */
  function colOf(letters) {
    var L = String(letters).toUpperCase(), c = 0;
    for (var i = 0; i < L.length; i++) c = c * 26 + (L.charCodeAt(i) - 64);
    return c - 1;
  }
  function refName(r, c) { return (LETTERS.charAt(c) || '?') + (r + 1); }

  /* ---------- Fórmulas ---------- */
  function Err(code) { this.code = code; }
  /** Piezas de una fórmula: números, celdas, rangos, funciones, operadores y paréntesis */
  function tokens(src) {
    var out = [], i = 0, s = String(src);
    while (i < s.length) {
      var ch = s.charAt(i), rest = s.slice(i), m;
      if (/\s/.test(ch)) { i++; continue; }
      // Número: «1,21» y «1.21» (la coma solo entre cifras; si no, separa argumentos)
      if ((m = /^\d+(?:[.,]\d+)?/.exec(rest))) { out.push({ t: 'n', v: Number(m[0].replace(',', '.')), dec: (m[0].split(/[.,]/)[1] || '').length }); i += m[0].length; continue; }
      if ((m = /^\$?([A-Za-z]{1,2})\$?(\d{1,4})(?:\s*:\s*\$?([A-Za-z]{1,2})\$?(\d{1,4}))?(?![A-Za-z0-9_(])/.exec(rest))) {
        if (m[3]) out.push({ t: 'rg', a: [Number(m[2]) - 1, colOf(m[1])], b: [Number(m[4]) - 1, colOf(m[3])] });
        else out.push({ t: 'ref', r: Number(m[2]) - 1, c: colOf(m[1]) });
        i += m[0].length; continue;
      }
      if ((m = /^([A-Za-zÁÉÍÓÚáéíóúÑñ]+)\s*\(/.exec(rest))) { out.push({ t: 'fn', v: m[1].toUpperCase().replace(/[ÁÉÍÓÚ]/g, function (x) { return 'AEIOU'['ÁÉÍÓÚ'.indexOf(x)]; }) }); i += m[0].length; continue; }
      if (/^#REF!?/i.test(rest)) throw new Err('ref');
      if ('+-−–*×/÷^%(),;'.indexOf(ch) >= 0) {
        var op = ch === '−' || ch === '–' ? '-' : ch === '×' ? '*' : ch === '÷' ? '/' : ch === ',' ? ';' : ch;
        out.push({ t: 'op', v: op }); i++; continue;
      }
      throw new Err('syntax');
    }
    return out;
  }
  /**
   * Calcula una fórmula (sin el «=»). cell(r, c) → { n, f } (un número), { e } (un error) o { s } (texto o vacía).
   * → { n, f } o lanza Err
   */
  function evaluate(src, cell) {
    var tk = tokens(src), p = 0;
    var peek = function () { return tk[p]; };
    var isOp = function (v) { var x = tk[p]; return x && x.t === 'op' && x.v === v; };
    var need = function (v) { if (!isOp(v)) throw new Err('syntax'); p++; };
    var num = function (r, c) {
      if (r < 0 || c < 0 || c >= LETTERS.length) throw new Err('ref');
      var v = cell(r, c);
      if (!v) throw new Err('ref');
      if (v.e) throw new Err(v.e);
      if (typeof v.n === 'number') return { n: v.n, f: v.f };
      if (!v.s) return { n: 0, f: null };
      throw new Err('value');
    };
    var range = function (a, b) {
      var out = [];
      if (a[0] < 0 || b[0] < 0 || a[1] < 0 || b[1] < 0 || a[1] >= LETTERS.length || b[1] >= LETTERS.length) throw new Err('ref');
      for (var r = Math.min(a[0], b[0]); r <= Math.max(a[0], b[0]); r++) {
        for (var c = Math.min(a[1], b[1]); c <= Math.max(a[1], b[1]); c++) {
          var v = cell(r, c);
          if (!v) continue;
          if (v.e) throw new Err(v.e);
          if (typeof v.n === 'number') out.push({ n: v.n, f: v.f });
        }
      }
      return out;
    };
    function expr() {
      var a = term();
      while (isOp('+') || isOp('-')) {
        var op = tk[p++].v, b = term();
        a = { n: op === '+' ? a.n + b.n : a.n - b.n, f: joinFmt([a.f, b.f]) };
      }
      return a;
    }
    function term() {
      var a = power();
      while (isOp('*') || isOp('/')) {
        var op = tk[p++].v, b = power();
        if (op === '/' && b.n === 0) throw new Err('div0');
        var f = joinFmt([a.f, b.f]);
        // Al multiplicar o dividir, la moneda se queda si solo uno de los dos la lleva (precio × unidades)
        if (op === '/' && a.f && b.f && a.f.cur && b.f.cur) f.cur = '';
        if (op === '/' && f.dec != null) f.dec = Math.max(2, f.dec);
        a = { n: op === '*' ? a.n * b.n : a.n / b.n, f: f };
      }
      return a;
    }
    function power() {
      var a = unary();
      if (isOp('^')) { p++; var b = power(); a = { n: Math.pow(a.n, b.n), f: { dec: null } }; if (!isFinite(a.n)) throw new Err('value'); }
      return a;
    }
    function unary() {
      if (isOp('-')) { p++; var a = unary(); return { n: -a.n, f: a.f }; }
      if (isOp('+')) { p++; return unary(); }
      var v = primary();
      while (isOp('%')) { p++; v = { n: v.n / 100, f: Object.assign({}, v.f || {}, { pct: true, dec: null }) }; }
      return v;
    }
    function args() {
      var list = [];
      if (isOp(')')) { p++; return list; }
      for (;;) {
        var x = peek();
        if (x && x.t === 'rg' && tk[p + 1] && tk[p + 1].t === 'op' && (tk[p + 1].v === ';' || tk[p + 1].v === ')')) { p++; list.push({ many: range(x.a, x.b) }); }
        else list.push({ one: expr() });
        if (isOp(';')) { p++; continue; }
        need(')');
        return list;
      }
    }
    function call(name) {
      var fn = FNS[name];
      if (!fn) throw new Err('name');
      var list = args(), vals = [];
      list.forEach(function (a) { if (a.many) vals = vals.concat(a.many); else vals.push(a.one); });
      var fmt = joinFmt(vals.map(function (v) { return v.f; }));
      if (fn === 'count') return { n: vals.length, f: { dec: 0 } };
      if (fn === 'round') {
        if (!list[0] || !list[0].one) throw new Err('value');
        var d = list[1] && list[1].one ? Math.max(-6, Math.min(6, Math.round(list[1].one.n))) : 0, k = Math.pow(10, d);
        return { n: Math.round(list[0].one.n * k + (list[0].one.n >= 0 ? 1e-9 : -1e-9)) / k, f: Object.assign({}, list[0].one.f || {}, { dec: Math.max(0, d) }) };
      }
      if (fn === 'abs') { if (vals.length !== 1) throw new Err('value'); return { n: Math.abs(vals[0].n), f: vals[0].f }; }
      if (!vals.length) return { n: 0, f: fmt };
      var ns = vals.map(function (v) { return v.n; });
      if (fn === 'sum') return { n: ns.reduce(function (s, x) { return s + x; }, 0), f: fmt };
      if (fn === 'avg') return { n: ns.reduce(function (s, x) { return s + x; }, 0) / ns.length, f: Object.assign(fmt, { dec: fmt.dec == null ? null : Math.max(fmt.dec, 2) }) };
      if (fn === 'min') return { n: Math.min.apply(null, ns), f: fmt };
      return { n: Math.max.apply(null, ns), f: fmt };
    }
    function primary() {
      var x = tk[p];
      if (!x) throw new Err('syntax');
      if (x.t === 'n') { p++; return { n: x.v, f: { dec: x.dec || null } }; }
      if (x.t === 'ref') { p++; return num(x.r, x.c); }
      if (x.t === 'rg') throw new Err('syntax');
      if (x.t === 'fn') { p++; return call(x.v); }
      if (isOp('(')) { p++; var v = expr(); need(')'); return v; }
      throw new Err('syntax');
    }
    var res = expr();
    if (p < tk.length) throw new Err('syntax');
    if (!isFinite(res.n)) throw new Err('value');
    return res;
  }

  /**
   * Calcula toda la tabla → grid[r][c] = { n, f } (número), { e } (error), { s } (texto) y, en las fórmulas, formula: true.
   * Una fórmula que se usa a sí misma (directa o indirectamente) da el error «ciclo».
   */
  function compute(rows, lang) {
    rows = rows || [];
    var memo = {}, busy = {};
    function cell(r, c) {
      if (r < 0 || r >= rows.length || c < 0 || c >= LETTERS.length) return null;
      var key = r + ':' + c;
      if (memo[key]) return memo[key];
      var raw = (rows[r] || [])[c];
      var out;
      if (raw == null) out = { s: '' };
      else if (isFormula(raw)) {
        if (busy[key]) return { e: 'cycle' };
        busy[key] = true;
        try { var v = evaluate(text(raw).slice(1), cell); out = { n: v.n, f: v.f, formula: true }; }
        catch (e) { out = { e: e instanceof Err ? e.code : 'syntax', formula: true }; }
        delete busy[key];
      } else {
        var pn = parseNumber(raw, lang);
        out = pn ? { n: pn.n, f: pn, lit: true } : { s: text(raw) };
      }
      memo[key] = out;
      return out;
    }
    var grid = rows.map(function (row, r) { return (row || []).map(function (x, c) { return cell(r, c); }); });
    // Una fórmula sin moneda toma la de su columna (en una tabla de cuentas, el saldo va en € como lo demás)
    var cols = rows.reduce(function (m, r) { return Math.max(m, (r || []).length); }, 0);
    for (var c = 0; c < cols; c++) {
      var cur = null, r;
      for (r = 0; r < grid.length && !cur; r++) { var v = grid[r][c]; if (v && v.f && v.f.cur) cur = v.f; }
      if (!cur) continue;
      for (r = 0; r < grid.length; r++) {
        var w = grid[r][c];
        if (w && w.formula && typeof w.n === 'number' && !(w.f && (w.f.cur || w.f.pct))) w.f = Object.assign({}, w.f || {}, { cur: cur.cur, pre: cur.pre });
      }
    }
    return grid;
  }

  /** ¿La columna tiene números (sin contar el encabezado)? */
  function numericCol(grid, c, from) {
    var nums = 0, texts = 0;
    for (var r = from; r < grid.length; r++) {
      var v = (grid[r] || [])[c];
      if (!v) continue;
      if (typeof v.n === 'number' || (v.formula && v.e)) nums++;
      else if (v.s) texts++;
    }
    return nums > 0 && nums >= texts;
  }
  /**
   * Fila de totales → por columna { kind: 'label' | 'value' | 'empty', fn, n, f, count }. `fns[c]`: la función elegida
   * ('' = suma si la columna tiene números). `head`: la primera fila es el encabezado y no cuenta.
   */
  function totals(rows, opts) {
    opts = opts || {};
    var grid = compute(rows, opts.lang), from = opts.head ? 1 : 0, cols = rows.reduce(function (m, r) { return Math.max(m, (r || []).length); }, 0);
    var out = [];
    for (var c = 0; c < cols; c++) {
      var fn = (opts.fns || [])[c] || '', numeric = numericCol(grid, c, from);
      if (!fn) fn = numeric ? 'sum' : '';
      if (!fn || fn === 'none') { out.push({ kind: c === 0 && !numeric ? 'label' : 'empty', fn: fn || '' }); continue; }
      var vals = [], filled = 0, err = null;
      for (var r = from; r < grid.length; r++) {
        var v = (grid[r] || [])[c];
        if (!v) continue;
        if (v.e) { err = err || v.e; continue; }
        if (typeof v.n === 'number') { vals.push(v); filled++; } else if (v.s) filled++;
      }
      var f = joinFmt(vals.map(function (v) { return v.f; })), n = 0, ns = vals.map(function (v) { return v.n; });
      if (fn === 'count') { out.push({ kind: 'value', fn: fn, n: filled, f: { dec: 0 } }); continue; }
      if (err) { out.push({ kind: 'value', fn: fn, e: err }); continue; }
      if (!ns.length) { out.push({ kind: 'value', fn: fn, n: null, f: f }); continue; }
      if (fn === 'sum') n = ns.reduce(function (s, x) { return s + x; }, 0);
      else if (fn === 'avg') { n = ns.reduce(function (s, x) { return s + x; }, 0) / ns.length; if (f.dec != null) f.dec = Math.max(f.dec, 2); }
      else if (fn === 'min') n = Math.min.apply(null, ns);
      else if (fn === 'max') n = Math.max.apply(null, ns);
      out.push({ kind: 'value', fn: fn, n: n, f: f });
    }
    return out;
  }

  /**
   * Cambia las celdas a las que apuntan las fórmulas. mapRow(r) / mapCol(c) → la nueva posición o -1 si ya no existe.
   * En un rango, cada extremo que desaparece se mueve hacia dentro (como en las hojas de cálculo); si no queda nada, #REF!.
   * Con `keepRanges`, los rangos no se tocan (al ordenar: el rango de una columna sigue siendo el mismo).
   */
  function rewrite(formula, mapRow, mapCol, keepRanges) {
    var mr = mapRow || function (r) { return r; }, mc = mapCol || function (c) { return c; };
    var one = function (r, c) { var nr = mr(r), nc = mc(c); return nr < 0 || nc < 0 || nc >= LETTERS.length ? null : refName(nr, nc); };
    var span = function (lo, hi, map) { var a = -1, b = -1, k; for (k = lo; k <= hi; k++) if (map(k) >= 0) { a = map(k); break; } for (k = hi; k >= lo; k--) if (map(k) >= 0) { b = map(k); break; } return a < 0 || b < 0 ? null : [Math.min(a, b), Math.max(a, b)]; };
    // Los «$» (A$1, $B$2) se conservan; aquí no cambian nada: las fórmulas siempre siguen a sus celdas
    var keep$ = function (name, dc, dr) { var m = /^([A-Z]+)(\d+)$/.exec(name); return (dc || '') + m[1] + (dr || '') + m[2]; };
    return String(formula).replace(/(^|[^A-Za-z0-9_$])(\$?)([A-Za-z]{1,2})(\$?)(\d{1,4})(?:(\s*:\s*)(\$?)([A-Za-z]{1,2})(\$?)(\d{1,4}))?(?![A-Za-z0-9_(])/g, function (all, lead, d1, l1, d2, n1, sep, d3, l2, d4, n2) {
      var r1 = Number(n1) - 1, c1 = colOf(l1);
      if (!sep) { var x = one(r1, c1); return lead + (x ? keep$(x, d1, d2) : '#REF!'); }
      if (keepRanges) return all;
      var r2 = Number(n2) - 1, c2 = colOf(l2);
      var rs = span(Math.min(r1, r2), Math.max(r1, r2), mr), cs = span(Math.min(c1, c2), Math.max(c1, c2), mc);
      if (!rs || !cs || cs[1] >= LETTERS.length) return lead + '#REF!';
      return lead + keep$(refName(rs[0], cs[0]), d1, d2) + ':' + keep$(refName(rs[1], cs[1]), d3, d4);
    });
  }
  /** Aplica `rewrite` a todas las fórmulas de la tabla (las celdas se guardan como HTML: «&lt;» y compañía no salen) */
  function rewriteAll(rows, mapRow, mapCol, keepRanges) {
    return rows.map(function (row) {
      return row.map(function (cell) {
        if (!isFormula(cell)) return cell;
        return escape('=' + rewrite(text(cell).slice(1), mapRow, mapCol, keepRanges));
      });
    });
  }
  function escape(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  W.TableCalc = {
    LETTERS: LETTERS,
    TOTALS: TOTALS,
    text: text,
    isFormula: isFormula,
    parseNumber: parseNumber,
    formatNumber: formatNumber,
    refName: refName,
    compute: compute,
    totals: totals,
    rewrite: rewrite,
    rewriteAll: rewriteAll,
    escape: escape
  };
})(window.Whider);
