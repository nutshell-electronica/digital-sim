/* struct y clases sencillas de C++ (declaración en la clase, métodos dentro o fuera, objetos globales o locales).
   Sin herencia ni sobrecarga, y sin delay() dentro de los métodos. Se engancha a mcu.js mediante M.pre. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.pre) return;
const TY = '(?:(?:const|static|volatile|unsigned|signed)\\s+)*(?:long\\s+long|long|int|short|char|byte|float|double|bool|boolean|String|void|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|word)';
const close = (s, i) => { const o = s[i], c = o === '{' ? '}' : ')'; let d = 0; for (; i < s.length; i++) { if (s[i] === o) d++; else if (s[i] === c && --d === 0) return i; } return -1; };
const split = (a) => { const r = []; let d = 0, cur = ''; for (const c of a) { if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; if (c === ',' && d === 0) { r.push(cur); cur = ''; } else cur += c; } if (cur.trim()) r.push(cur); return r.map(x => x.trim()); };
const params = (p) => split(p).filter(x => x && x !== 'void').map(x => { const [l, def] = x.split('='); return { n: l.trim().split(/[\s*&]+/).pop(), def: def && def.trim() }; });
const zero = (t) => /String/.test(t) ? '""' : /bool/.test(t) ? 'false' : '0';
const body = (b) => `{ with (this) {${b}} }`;

M.pre.push((code) => {
  /* constexpr y enum */
  code = code.replace(/\bconstexpr\b/g, 'const');
  const enums = [];
  code = code.replace(/\benum\s+(?:class\s+|struct\s+)?(\w+)?\s*(?::\s*\w+\s*)?\{([^}]*)\}\s*;/g, (all, name, list) => { if (name) enums.push(name); let v = 0;
    return split(list).filter(Boolean).map(it => { const [n, x] = it.split('=').map(y => y.trim()); if (x !== undefined) v = Number(x); return `const ${n} = ${v++};`; }).join(' '); });
  enums.forEach(n => { code = code.replace(new RegExp(`\\b${n}::`, 'g'), '').replace(new RegExp(`\\b${n}\\b`, 'g'), 'int'); });
  /* referencias a tipos simples: no se pueden simular, mejor avisar que fallar en silencio */
  const ref = /[(,]\s*(?:unsigned\s+)?(?:int|long|float|double|bool|byte|char|uint8_t|uint16_t|uint32_t)\s*&\s*(\w+)\s*(?=[,)])/.exec(code);
  if (ref) throw new Error(`el simulador no admite el parámetro por referencia «&${ref[1]}»: devuelve el valor con return`);
  if (!/\b(struct|class)\s+\w+\s*\{/.test(code)) return code;
  code = code.replace(/^\s*#(pragma|ifndef|endif|define\s+\w+_H\b)[^\n]*/gm, '');
  const types = {}; let m;
  /* 1) definiciones de struct y class */
  const re = /\b(struct|class)\s+(\w+)\s*\{/;
  while ((m = re.exec(code))) {
    const [, kind, name] = m, a = m.index + m[0].length - 1, z = close(code, a); if (z < 0) throw new Error(`falta una llave en ${kind} ${name}`);
    let end = z + 1; const semi = /^\s*;/.exec(code.slice(end)); if (!semi) throw new Error(`falta ; después de la llave de ${kind} ${name}`); end += semi[0].length;
    const T = types[name] = { kind, fields: [], priv: new Set(), methods: {}, ctor: null };
    let s = code.slice(a + 1, z), priv = kind === 'class';
    while (s.trim()) {
      s = s.replace(/^\s+/, ''); let x;
      if ((x = /^(public|private|protected)\s*:/.exec(s))) { priv = x[1] !== 'public'; s = s.slice(x[0].length); continue; }
      if ((x = new RegExp(`^(?:(${TY})\\s*[*&]?\\s*)?(\\w+)\\s*\\(`).exec(s)) && (x[1] || x[2] === name)) { // método o constructor
        const o = x[0].length - 1, c = close(s, o), mn = x[2] === name && !x[1] ? '__ctor' : x[2];
        const def = T.methods[mn] = { ps: params(s.slice(o + 1, c)), body: null, inits: [] }; let rest = s.slice(c + 1);
        const h = /^\s*(?:const\s*)?(?:override\s*)?/.exec(rest); rest = rest.slice(h[0].length);
        if (rest[0] === ':') { const b = rest.indexOf('{'); def.inits = split(rest.slice(1, b)); rest = rest.slice(b); }
        if (rest[0] === '{') { const e = close(rest, 0); def.body = rest.slice(1, e); s = rest.slice(e + 1); }
        else s = rest.replace(/^\s*;/, '');
        continue;
      }
      if ((x = new RegExp(`^(${TY}|\\w+)\\s+([^;(]+);`).exec(s))) { // atributos
        split(x[2]).forEach(d => { const [n, v] = d.split('=').map(y => y.trim()); T.fields.push({ n, v: v || (types[x[1]] ? null : zero(x[1])), t: x[1] }); if (priv) T.priv.add(n); });
        s = s.slice(x[0].length); continue; }
      if ((x = new RegExp(`^(\\w+)\\s+(\\w+)\\s*\\(([^;]*)\\)\\s*;`).exec(s)) && types[x[1]]) { T.fields.push({ n: x[2], v: `new __C_${x[1]}(${x[3]})`, t: x[1] }); if (priv) T.priv.add(x[2]); s = s.slice(x[0].length); continue; }
      throw new Error(`no entiendo esta línea dentro de ${name}: ${s.split('\n')[0].trim()}`);
    }
    code = code.slice(0, m.index) + ' ' + code.slice(end);
  }
  /* 2) métodos definidos fuera de la clase */
  const out = new RegExp(`(?:(?:${TY})\\s*[*&]?\\s*)?\\b(\\w+)::(\\w+)\\s*\\(`);
  while ((m = out.exec(code))) {
    const [, cn, mn0] = m, T = types[cn]; if (!T) break;
    const mn = mn0 === cn ? '__ctor' : mn0, o = m.index + m[0].length - 1, c = close(code, o), b = code.indexOf('{', c), e = close(code, b);
    const decl = T.methods[mn]; if (!decl) throw new Error(`'${mn0}' no está declarado en la clase ${cn}`);
    const ps = params(code.slice(o + 1, c)); if (ps.length !== decl.ps.length) throw new Error(`${cn}::${mn0} no tiene los mismos parámetros que en la clase`);
    ps.forEach((p, i) => { p.def = p.def || decl.ps[i].def; }); decl.ps = ps;
    const between = code.slice(c + 1, b).replace(/^\s*(const)?\s*/, ''); if (between[0] === ':') decl.inits = split(between.slice(1));
    decl.body = code.slice(b + 1, e); code = code.slice(0, m.index) + ' ' + code.slice(e + 1);
  }
  /* 3) objetos: Tipo a(1), b = {…}, c; */
  const names = Object.keys(types), vars = {};
  names.forEach(tn => {
    code = code.replace(new RegExp(`(^|[;{}\\n])(\\s*)(?:const\\s+|static\\s+)?${tn}\\s+(\\w+\\s*(?:[({=;,])(?:[^;])*?;|\\w+\\s*;)`, 'g'), (all, pre, ws, list) => {
      const decls = split(list.replace(/;\s*$/, '')).map(d => { const x = /^(\w+)\s*(?:\(([\s\S]*)\)|=\s*\{([\s\S]*)\}|\{([\s\S]*)\}|=([\s\S]+))?$/.exec(d); if (!x) throw new Error(`no entiendo la declaración «${tn} ${d}»`);
        vars[x[1]] = tn; return x[5] ? `${x[1]} = ${x[5]}` : `${x[1]} = new __C_${tn}(${x[2] || x[3] || x[4] || ''})`; });
      return `${pre}${ws}let ${decls.join(', ')};`; });
  });
  /* 4) acceso a atributos privados desde fuera */
  Object.keys(vars).forEach(v => { const T = types[vars[v]]; T.priv.forEach(f => { if (new RegExp(`\\b${v}\\s*\\.\\s*${f}\\b`).test(code)) throw new Error(`'${vars[v]}::${f}' is private: solo se puede usar dentro de la clase`); }); });
  /* 5) generar el JavaScript */
  const js = names.map(n => { const T = types[n], ctor = T.methods.__ctor;
    if (T.kind === 'struct' && !ctor) return `function __C_${n}(...a) { ${T.fields.map((f, i) => `this.${f.n} = a.length > ${i} ? a[${i}] : ${f.v};`).join(' ')} }`;
    const ps = ctor ? ctor.ps.map(p => p.def ? `${p.n} = ${p.def}` : p.n).join(', ') : '';
    const init = T.fields.map(f => `this.${f.n} = ${f.v};`).join(' ') + (ctor ? ctor.inits.map(i => { const x = /^(\w+)\s*[({]([\s\S]*)[)}]$/.exec(i); const f = T.fields.find(q => q.n === x[1]); return ` this.${x[1]} = ${f && /^new /.test(f.v || '') ? `new __C_${f.t}(${x[2]})` : x[2] || '0'};`; }).join('') : '');
    let s = `function __C_${n}(${ps}) { ${init} ${ctor && ctor.body && ctor.body.trim() ? body(ctor.body) : ''} }`;
    Object.keys(T.methods).forEach(k => { if (k === '__ctor') return; const d = T.methods[k]; if (d.body === null) throw new Error(`undefined reference to ${n}::${k}()`);
      if (/\bdelay\s*\(/.test(d.body)) throw new Error(`el simulador no admite delay() dentro de un método (${n}::${k})`);
      s += `\n__C_${n}.prototype.${k} = function (${d.ps.map(p => p.def ? `${p.n} = ${p.def}` : p.n).join(', ')}) ${body(d.body)};`; });
    return s; }).join('\n');
  return js + '\n' + code;
});
})(typeof window !== 'undefined' ? window : globalThis);
