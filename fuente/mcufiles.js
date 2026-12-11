/* Varias pestañas en el programa (como el IDE de Arduino) y prototipos de funciones.
   - Las pestañas .h se copian donde el programa pone #include "nombre.h" (una sola vez, como con #pragma once).
   - Las pestañas .ino y .cpp se añaden al final del programa principal (el IDE junta los .ino; los .cpp se enlazan).
   - M.combine devuelve el código junto y un mapa línea → {pestaña, línea} para el depurador y los mensajes de error.
   - Los prototipos (int suma(int a, int b);) se quitan: en JavaScript las funciones existen desde el principio. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.pre) return;
M.combine = function (main, files) {
  files = (files || []).filter(f => f && f.n); const out = [], map = [], used = new Set();
  const put = (txt, name, depth) => { String(txt).split('\n').forEach((ln, i) => {
    const m = /^\s*#include\s*"([^"]+)"/.exec(ln), f = m && files.find(x => x.n === m[1]);
    if (f && depth < 8) { out.push(''); map.push({ f: name, l: i + 1 }); if (!used.has(f.n)) { used.add(f.n); put(f.c, f.n, depth + 1); } return; }
    out.push(ln); map.push({ f: name, l: i + 1 }); }); };
  put(main, '', 0);
  files.filter(f => /\.(ino|cpp)$/i.test(f.n) && !used.has(f.n)).forEach(f => { used.add(f.n); put(f.c, f.n, 1); });
  return { src: out.join('\n'), map };
};
const TY = '(?:void|long\\s+long|long|int|short|char|byte|float|double|bool|boolean|String|uint8_t|uint16_t|uint32_t|uint64_t|int8_t|int16_t|int32_t|size_t|word|unsigned)';
const PROTO = new RegExp(`(^|[;}\\n])([ \\t]*)(?:(?:static|inline|const|unsigned|signed|extern)\\s+)*${TY}(?:\\s+${TY})*\\s*[*&]?\\s*(\\w+)\\s*\\(([^(){};]*)\\)\\s*;`, 'g');
const isParams = (p) => { p = p.trim(); if (!p || p === 'void') return true; return p.split(',').every(x => /^(?:const\s+|unsigned\s+|signed\s+|volatile\s+)*\w+(?:\s*[*&]+\s*|\s+)\w*\s*(?:\[\s*\w*\s*\])?\s*(?:=\s*[^,]+)?$/.test(x.trim()) && /\s|\*|&/.test(x.trim().replace(/=.*/, '').trim())); };
/* cadenas en bruto de C++11:  R"rawliteral( … )rawliteral"  →  cadena normal (se conservan las líneas para el depurador) */
{ const tr0 = M.transpile; M.raw = (src) => String(src).replace(/\bR"([^()\\\s"]{0,16})\(([\s\S]*?)\)\1"/g, (m, d, body) => JSON.stringify(body) + '\n'.repeat((body.match(/\n/g) || []).length));
  M.transpile = function (src, o) { return tr0.call(this, M.raw(src), o); }; }
/* char texto[] = "…";  y  PROGMEM  →  String (sin PROGMEM: aquí no hay memoria flash aparte) */
M.pre.unshift((code) => code.replace(/\bPROGMEM\b/g, '').replace(/(^|[;{}\n])(\s*)(?:static\s+)?(?:const\s+)?(?:unsigned\s+)?char\s+(\w+)\s*\[\s*\w*\s*\]\s*=\s*(__S\d+__)/g, '$1$2String $3 = $4'));
/* const char* nombre = "…";  →  String (en el simulador las cadenas son texto) */
M.pre.push((code) => code.replace(/(^|[;{}\n(,])(\s*)(?:static\s+)?(?:const\s+)?(?:unsigned\s+)?char\s*\*\s*(?:const\s+)?(\w+)(\s*(?:\[\s*\w*\s*\])?\s*[=;])/g, '$1$2String $3$4'));
M.pre.push((code) => code.replace(PROTO, (all, pre, ind, name, params) => (isParams(params) && !/^(if|while|for|switch|return)$/.test(name)) ? pre + ind : all));
})(typeof window !== 'undefined' ? window : globalThis);
