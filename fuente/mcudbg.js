/* Depurador por líneas para el Arduino / ESP32 simulado (práctica 10.1).
   Solo cuando se pulsa «Depurar»: el transpilador marca el comienzo de cada sentencia con su número de línea
   (__L12__;) y al final cambia cada marca por yield* __ln(12, lector de variables). Así el programa puede pararse
   en un punto de ruptura, avanzar línea a línea y mostrar las variables globales y locales.
   La simulación normal no lleva marcas: el programa transpilado es el mismo de siempre. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.McuCtl) return;

/* ---------- 1) marcas de línea sobre el código sin comentarios (las líneas se conservan) ---------- */
const backCh = (s, i) => { while (i >= 0 && /\s/.test(s[i])) i--; return i; };
const backParen = (s, i) => { let d = 0; for (; i >= 0; i--) { if (s[i] === ')') d++; else if (s[i] === '(' && --d === 0) return i; } return -1; };
/* tipo de un bloque { según lo que lo precede: 'code' = cuerpo de función o de if/for/while…, 'no' = el resto */
function kindOf(s, i, top) {
  const j = backCh(s, i - 1); if (j < 0) return 'no';
  const c = s[j];
  if (c === ')') { const a = backParen(s, j); const head = s.slice(Math.max(0, a - 40), a);
    if (/\b(if|for|while|switch|catch)\s*$/.test(head)) return top === 'code' ? 'code' : 'no';
    if (top === undefined) { const ls = s.lastIndexOf('\n', a) + 1, hd = s.slice(Math.max(0, ls - 200), a); return /::\s*~?\w+\s*$/.test(hd) || /\boperator\b/.test(hd.slice(-30)) ? 'no' : 'code'; }
    return 'no'; }
  if (/\b(else|try)$/.test(s.slice(Math.max(0, j - 5), j + 1))) return top === 'code' ? 'code' : 'no';
  if (/\bdo$/.test(s.slice(Math.max(0, j - 3), j + 1))) return top === 'code' ? 'do' : 'no';
  if (';{}'.includes(c) && top === 'code') return 'code';
  return 'no';
}
M.dbgMark = function (code) {
  let out = '', st = [], par = 0, prev = '', prevCase = false, lastClosed = null, i = 0;
  const top = () => { const k = st[st.length - 1]; return k === 'do' ? 'code' : k; };
  while (i < code.length) {
    if (i === 0 || code[i - 1] === '\n') {   // comienzo de línea
      const e = code.indexOf('\n', i), line = code.slice(i, e < 0 ? code.length : e), t = line.trim(), n = code.slice(0, i).split('\n').length;
      if (t && top() === 'code' && par === 0 && (';{}'.includes(prev) || (prev === ':' && prevCase)) && !/^[}{)#.]|^else\b/.test(t) && !(/^while\b/.test(t) && prev === '}' && lastClosed === 'do')) {
        const ind = line.match(/^\s*/)[0];
        if (/^(case\b|default\b)/.test(t)) { const k = line.search(/:(?!:)/); if (k > 0 && line.slice(k + 1).trim()) { out += line.slice(0, k + 1) + ` __L${n}__;`; i += k + 1; prev = ':'; prevCase = true; continue; } }
        else { out += ind + `__L${n}__; `; i += ind.length; }
      }
      prevCase = /^(case\b|default\b)/.test(t);
    }
    const c = code[i];
    if (c === '(') par++; else if (c === ')') par = Math.max(0, par - 1);
    else if (c === '{') st.push(kindOf(code, i, top()));
    else if (c === '}') lastClosed = st.pop();
    if (!/\s/.test(c)) prev = c;
    out += c; i++;
  }
  return out;
};

/* ---------- 2) al final: marcas → yield* __ln(n, variables), solo dentro de las funciones generadoras ---------- */
const matchBrace = (s, i) => { let d = 0; for (; i < s.length; i++) { if (s[i] === '{') d++; else if (s[i] === '}' && --d === 0) return i; } return -1; };
/* nombres declarados con let en un trozo de código (también los de let a = 0, b = 0;) */
function letNames(s, onlyTop) {
  const names = [], re = /(?<![\w.$])let\s+(\w+)/g; let m;
  while ((m = re.exec(s))) {
    if (onlyTop) { let d = 0; for (let k = 0; k < m.index; k++) { if (s[k] === '{') d++; else if (s[k] === '}') d--; } if (d) continue; }
    names.push(m[1]); let k = m.index + m[0].length, d = 0;
    for (; k < s.length; k++) { const c = s[k]; if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) { if (!d) break; d--; } else if (c === ';' && !d) break;
      else if (c === ',' && !d) { const x = /^\s*(\w+)\s*(?:=|,|;)/.exec(s.slice(k + 1)); if (x && !/^\d/.test(x[1])) names.push(x[1]); } }
  }
  return [...new Set(names)].filter(n => !/^__/.test(n));
}
const getter = (names) => `()=>{const __o={};${names.map(n => `try{__o[${JSON.stringify(n)}]=${n}}catch(__e){}`).join('')}return __o}`;
M.dbgFin = function (code) {
  /* cuerpos de función* : variables locales y envoltura de profundidad para «paso por encima» y «salir» */
  const re = /function\*\s*(\w+)\s*\(([^)]*)\)\s*\{/g, fns = []; let m;
  while ((m = re.exec(code))) { const a = m.index + m[0].length - 1, z = matchBrace(code, a); if (z < 0) continue;
    const ps = m[2].split(',').map(x => x.trim()).filter(Boolean), body = code.slice(a + 1, z);
    fns.push({ name: m[1], a, z, vars: [...new Set(ps.concat(letNames(body)))] }); re.lastIndex = a + 1; }
  const globs = letNames(code, true);
  /* qué llaves están dentro de código generador */
  const gen = [], st = []; let out = '', last = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '{') { const j = backCh(code, i - 1); let g = false; const tp = st.length ? st[st.length - 1] : false;
      if (fns.some(f => f.a === i)) g = true;
      else if (code[j] === ')') { const a = backParen(code, j); g = tp && /\b(if|for|while|switch|catch)\s*$/.test(code.slice(Math.max(0, a - 12), a)); }
      else if (/\b(else|do|try|finally)$/.test(code.slice(Math.max(0, j - 7), j + 1))) g = tp;
      else if (';{}'.includes(code[j])) g = tp;
      st.push(g); }
    else if (c === '}') st.pop();
    else if (c === '_' && code.startsWith('__L', i)) { const x = /^__L(\d+)__;/.exec(code.slice(i, i + 16)); if (!x) continue;
      const f = fns.find(q => q.a < i && i < q.z);
      out += code.slice(last, i) + (st.length && st[st.length - 1] && f ? `yield* __ln(${x[1]},${getter(f.vars)});` : ''); last = i + x[0].length; i = last - 1; }
  }
  code = out + code.slice(last);
  /* __in/__out alrededor de cada función (pila de llamadas) */
  const re2 = /function\*\s*(\w+)\s*\(([^)]*)\)\s*\{/g; let o2 = '', l2 = 0;
  while ((m = re2.exec(code))) { const a = m.index + m[0].length - 1, z = matchBrace(code, a); if (z < 0) continue;
    o2 += code.slice(l2, a + 1) + `__in(${JSON.stringify(m[1])});try{` + code.slice(a + 1, z) + '}finally{__out()}'; l2 = z; re2.lastIndex = z; }
  code = o2 + code.slice(l2);
  return code + `\n__dbgG(${getter(globs)});`;
};

/* ---------- 3) en ejecución ---------- */
M.rhook.push((R, me) => {
  if (!me.dbg) return;
  const d = me.dbg; d.stack = []; d.paused = false; d.line = 0; d.vars = null; d.globs = null;
  R.__dbgG = (g) => { d.globs = g; };
  R.__in = (n) => { d.stack.push(n); };
  R.__out = () => { d.stack.pop(); if (d.mode && d.stack.length < d.d0) d.ret = true; };
  R.__ln = function* (n, get) {
    d.line = n; me.line = n;
    if (me.inIsr || d.done) return;
    const dp = d.stack.length, mode = d.mode;
    const stop = d.bp.has(n) || mode === 'in' || (mode === 'over' && dp <= d.d0) || (mode === 'out' && d.ret);
    if (!stop) return;
    d.mode = null; d.paused = true; d.vars = get; d.at = me.t;
    if (d.onPause) d.onPause(n, me);
    while (d.paused) yield 0;
  };
});
const P = M.McuCtl.prototype;
const runIsr0 = P.runIsr;
P.runIsr = function (fn) { this.inIsr = true; try { return runIsr0.call(this, fn); } finally { this.inIsr = false; } };
/* órdenes del depurador */
P.dbgGo = function (mode) { const d = this.dbg; if (!d) return; d.mode = mode || null; d.d0 = d.stack.length; d.ret = false; d.paused = false; };
/* valor legible de una variable */
M.dbgFmt = function fmtV(v, deep) {
  if (v instanceof M.Ch) return `'${String(v).replace(/[\x00-\x1f]/g, '·')}' (${v.c})`;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(4));
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'function') return null;
  if (v === null || v === undefined) return String(v);
  if (Array.isArray(v)) { if (deep > 1) return '[…]'; const s = v.slice(0, 24).map(x => fmtV(x, (deep || 0) + 1)); return '{' + s.join(', ') + (v.length > 24 ? ', …' : '') + '}'; }
  if (typeof v === 'object') { if (deep > 1) return '{…}'; const ks = Object.keys(v).filter(k => !k.startsWith('_') && typeof v[k] !== 'function');
    if (!ks.length) return null; return '{' + ks.slice(0, 12).map(k => k + ': ' + fmtV(v[k], (deep || 0) + 1)).join(', ') + '}'; }
  return String(v);
};
})(typeof window !== 'undefined' ? window : globalThis);
