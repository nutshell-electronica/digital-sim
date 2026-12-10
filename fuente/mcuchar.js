/* char numérico y String de Arduino: c - 'a', toupper, isDigit, s += c, s.charAt(i), switch con 'a'.
   Se engancha a mcu.js con M.pre (sobre el C++ con los literales sustituidos: __S<n>__ cadenas, __Q<código>__ caracteres)
   y M.rhook (funciones de <ctype.h> y de Arduino). Los char valen un objeto Ch (ver mcu.js). */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.pre || !M.rhook) return;

const close = (s, i) => { const o = s[i], c = o === '(' ? ')' : o === '[' ? ']' : '}'; let d = 0; for (; i < s.length; i++) { if (s[i] === o) d++; else if (s[i] === c && --d === 0) return i; } return -1; };
/* final de una expresión: ; o , a nivel 0, o un cierre que no se abrió */
const exprEnd = (s, i) => { let d = 0; for (; i < s.length; i++) { const c = s[i]; if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) { if (!d) return i; d--; } else if ((c === ';' || c === ',') && !d) return i; } return s.length; };
const W = /[\w$]/;

/* Busca las cadenas de sumas (a + b + c) en las que algún término es un String y las cambia por __scat(a, b, c),
   que concatena como el String de Arduino (la letra de un char, el número de un int) y suma si no hay texto. */
function concat(code, isStr) {
  const SEN = '\u0001'; let guard = 0;
  for (;;) {
    if (guard++ > 4000) break;
    let found = -1;
    for (let i = 0; i < code.length; i++) {
      if (code[i] !== '+') continue;
      if (code[i + 1] === '+' || code[i + 1] === '=' || code[i - 1] === '+') continue;
      let j = i - 1; while (j >= 0 && /\s/.test(code[j])) j--;
      if (j < 0 || !(W.test(code[j]) || code[j] === ')' || code[j] === ']')) continue;   // + unario
      found = i; break;
    }
    if (found < 0) break;
    /* límites de la expresión aditiva */
    let a = found, d = 0;
    for (a = found - 1; a >= 0; a--) { const c = code[a];
      if (')]'.includes(c)) { d++; continue; } if ('(['.includes(c)) { if (!d) break; d--; continue; } if (d) continue;
      if ('{};,?:=<>&|^'.includes(c)) break;
      if (c === '!' && code[a + 1] === '=') break;
      if (W.test(c)) { let k = a; while (k > 0 && W.test(code[k - 1])) k--; const w = code.slice(k, a + 1); if (w === 'return' || w === 'case') break; a = k; } }
    a++;
    let z = found; d = 0;
    for (z = found + 1; z < code.length; z++) { const c = code[z];
      if ('(['.includes(c)) { d++; continue; } if (')]'.includes(c)) { if (!d) break; d--; continue; } if (d) continue;
      if ('{};,?:=<>&|^'.includes(c)) break; if (c === '!' && code[z + 1] === '=') break; }
    const span = code.slice(a, z);
    /* términos a nivel 0 */
    const terms = []; let cur = '', dd = 0, minus = false;
    for (let k = 0; k < span.length; k++) { const c = span[k];
      if ('([{'.includes(c)) dd++; else if (')]}'.includes(c)) dd--;
      if (!dd && (c === '+' || c === '-') && span[k + 1] !== c && span[k - 1] !== c && span[k + 1] !== '=' && /[\w)\]]\s*$/.test(cur) && !/[eE]$/.test(cur.trim()) ) { if (c === '-') minus = true; terms.push(cur); cur = ''; continue; }
      cur += c; }
    terms.push(cur);
    const lead = span.match(/^\s*/)[0], tail = span.match(/\s*$/)[0];
    if (!minus && terms.length > 1 && terms.some(t => isStr(t.trim()))) code = code.slice(0, a) + lead + '__scat(' + terms.map(t => t.trim()).join(', ') + ')' + tail + code.slice(z);
    else code = code.slice(0, found) + SEN + code.slice(found + 1);
  }
  return code.replace(/\u0001/g, '+');
}

M.pre.push((code) => {
  const strV = new Set(), chV = new Set(), chA = new Set(), strF = new Set();
  let m;
  for (const x of code.matchAll(/\bString\s+(\w+)\s*\(/g)) strF.add(x[1]);                     // funciones que devuelven String
  for (const x of code.matchAll(/\bString\s+(\w+)\s*(?=[=;,)\[])/g)) strV.add(x[1]);
  for (const x of code.matchAll(/\bString\s+\w+\s*(?:=[^;,]*)?((?:,\s*\w+\s*(?:=[^;,]*)?)+);/g)) x[1].split(',').forEach(y => { const n = y.split('=')[0].trim(); if (/^\w+$/.test(n)) strV.add(n); });
  for (const x of code.matchAll(/\b(?:unsigned\s+)?char\s+(\w+)\s*\[/g)) chA.add(x[1]);
  for (const x of code.matchAll(/\b(?:const\s+|volatile\s+|static\s+)*(?:unsigned\s+|signed\s+)?char\s+(\w+)\s*(?=[=;,)])/g)) chV.add(x[1]);
  const isStr = (t) => /^__S\d+__$/.test(t) || /^(?:String|F)\s*\(/.test(t) || (/^(\w+)/.test(t) && (strV.has(t.match(/^(\w+)/)[1]) && !/^\w+\s*\.\s*(?:length|indexOf|lastIndexOf|toInt|toFloat|compareTo|equals\w*|startsWith|endsWith)\s*\(/.test(t))) || (/^(\w+)\s*\(/.test(t) && strF.has(t.match(/^(\w+)/)[1]));
  /* una función char devuelve un char aunque la expresión del return sea un número */
  { const re = /\bchar\s+(\w+)\s*\([^)]*\)\s*\{/g; let out = '', last = 0;
    while ((m = re.exec(code))) { const b0 = m.index + m[0].length - 1, b1 = close(code, b0); if (b1 < 0) break;
      out += code.slice(last, b0) + code.slice(b0, b1 + 1).replace(/\breturn\s+([^;]+);/g, 'return __chr($1);'); last = b1 + 1; re.lastIndex = b1 + 1; }
    code = out + code.slice(last); }
  /* s.charAt(i) y s[i] (lectura) devuelven un char */
  code = code.replace(/\b(\w+)\s*\.\s*charAt\s*\(/g, '__ca($1, ');
  const idx = [...strV, ...chA];
  if (idx.length) { const re = new RegExp(`(?<![\\w.])(${idx.join('|')})\\s*\\[`, 'g'); let out = '', last = 0;
    while ((m = re.exec(code))) { const b0 = m.index + m[0].length - 1, b1 = close(code, b0); if (b1 < 0) break;
      const pre = code.slice(Math.max(0, m.index - 30), m.index);
      if (/\b(?:char|String|byte)\s+$/.test(pre) || /^\s*(?:=(?!=)|\[|\+\+|--|[-+*/%&|^]=)/.test(code.slice(b1 + 1))) { re.lastIndex = b1 + 1; continue; }
      out += code.slice(last, m.index) + `__ca(${m[1]}, ${code.slice(b0 + 1, b1)})`; last = b1 + 1; re.lastIndex = b1 + 1; }
    code = out + code.slice(last); }
  /* String s += x  →  s = __scat(s, x) */
  if (strV.size) { const re = new RegExp(`(?<![\\w.])(${[...strV].join('|')})\\s*\\+=`, 'g'); let out = '', last = 0;
    while ((m = re.exec(code))) { const e = exprEnd(code, m.index + m[0].length); out += code.slice(last, m.index) + `${m[1]} = __scat(${m[1]}, ${code.slice(m.index + m[0].length, e).trim()})`; last = e; re.lastIndex = e; }
    code = out + code.slice(last); }
  /* char c: c++, ++c, c--, c += n siguen siendo char */
  if (chV.size) { const L = [...chV].join('|');
    code = code.replace(new RegExp(`(?<![\\w.+-])(${L})\\s*(\\+\\+|--)`, 'g'), (x, v, op) => `(${v} = __chr(+${v} ${op[0]} 1), __chr(+${v} ${op[0] === '+' ? '-' : '+'} 1))`);
    code = code.replace(new RegExp(`(\\+\\+|--)\\s*(${L})(?![\\w.])`, 'g'), (x, op, v) => `(${v} = __chr(+${v} ${op[0]} 1))`);
    { let out = '', last = 0; const re = new RegExp(`(?<![\\w.=!<>+\\-*/%&|^])(${L})\\s*=(?!=)`, 'g');   // c = expr, también tras if (...) o en un for
      while ((m = re.exec(code))) { const e = exprEnd(code, m.index + m[0].length); out += code.slice(last, m.index) + `${m[1]} = __chr(${code.slice(m.index + m[0].length, e).trim()})`; last = e; re.lastIndex = e; }
      code = out + code.slice(last); }
    let out = '', last = 0; const re = new RegExp(`(?<![\\w.])(${L})\\s*([-+])=`, 'g');
    while ((m = re.exec(code))) { const e = exprEnd(code, m.index + m[0].length); out += code.slice(last, m.index) + `${m[1]} = __chr(+${m[1]} ${m[2]} (${code.slice(m.index + m[0].length, e).trim()}))`; last = e; re.lastIndex = e; }
    code = out + code.slice(last); }
  /* switch con case 'a': se compara por número */
  code = code.replace(/\bcase\s+__Q(\d+)__/g, 'case $1');
  { const re = /\bswitch\s*\(/g; let out = '', last = 0;
    while ((m = re.exec(code))) { const p0 = m.index + m[0].length - 1, p1 = close(code, p0); if (p1 < 0) break; out += code.slice(last, p0) + '(__sw(' + code.slice(p0 + 1, p1) + '))'; last = p1 + 1; re.lastIndex = p1 + 1; }
    code = out + code.slice(last); }
  /* shiftIn necesita que pase el tiempo entre el flanco de reloj y la lectura */
  { const re = /(?<!yield\*\s)\bshiftIn\s*\(/g; let out = '', last = 0;
    while ((m = re.exec(code))) { const p0 = m.index + m[0].length - 1, p1 = close(code, p0); if (p1 < 0) break; out += code.slice(last, m.index) + '(yield* ' + code.slice(m.index, p1 + 1) + ')'; last = p1 + 1; re.lastIndex = p1 + 1; }
    code = out + code.slice(last); }
  /* sumas con texto */
  code = concat(code, isStr);
  return code;
});

const CIF = `const byte CIFRA[10] = {         // bit 0 = a … bit 6 = g (1 = segmento encendido)
  0b0111111, 0b0000110, 0b1011011, 0b1001111, 0b1100110,   // 0 1 2 3 4
  0b1101101, 0b1111101, 0b0000111, 0b1111111, 0b1101111    // 5 6 7 8 9
};`;
M.SEG7 = { UNO: [2, 3, 4, 5, 6, 7, 13], ESP32: [4, 5, 6, 7, 15, 16, 17] };
M.SEG4 = { UNO: { s: [2, 3, 4, 5, 6, 7, 8, 9], d: [10, 11, 12, 13] }, ESP32: { s: [4, 5, 6, 7, 15, 16, 17, 18], d: [8, 9, 10, 11] } };
M.SR595 = { UNO: { ds: 11, sh: 12, st: 8 }, ESP32: { ds: 11, sh: 12, st: 10 } };
const bdOf = (p) => p.AN === 'A0' ? 'UNO' : 'ESP32';
M.EXAMPLE_LIST.push(
  { id: 'seg7', title: '34 · Display de 7 segmentos: cuenta de 0 a 9', code: (p) => { const S = M.SEG7[bdOf(p)]; return `// Display de 7 segmentos de cátodo común conectado directamente a la placa: cuenta de 0 a 9.
// Circuito: cada pin → resistencia de 330 Ω → su segmento (a, b, c, d, e, f, g). Común (pata central) → GND.
const int SEG[7] = {${S.join(', ')}};     // pines de a, b, c, d, e, f, g
${CIF}

void mostrar(int n) {
  for (int s = 0; s < 7; s++) {
    digitalWrite(SEG[s], bitRead(CIFRA[n], s));   // bit s de la cifra → segmento s
  }
}

void setup() {
  for (int s = 0; s < 7; s++) pinMode(SEG[s], OUTPUT);
}

void loop() {
  for (int n = 0; n < 10; n++) {
    mostrar(n);
    delay(700);
  }
}`; } },
  { id: 'hc595', title: '35 · 74HC595: display de 7 segmentos con shiftOut', code: (p) => { const K = M.SR595[bdOf(p)]; return `// Contador de 0 a 9 en un display de 7 segmentos a través de un registro 74HC595: solo 3 pines de la placa.
// 74HC595: DS (pata 14) ← pin ${K.ds} · SHCP (11) ← pin ${K.sh} · STCP (12) ← pin ${K.st} · MR̅ (10) a VCC · OE̅ (13) a GND.
// Q0…Q6 → resistencias de 330 Ω → segmentos a…g; Q7 → punto decimal. Común del display a GND.
const int DATOS = ${K.ds};     // DS: el bit que entra
const int RELOJ = ${K.sh};     // SHCP: cada flanco de subida desplaza un bit
const int CERROJO = ${K.st};   // STCP: el flanco de subida pasa el byte a las salidas
${CIF}

void setup() {
  pinMode(DATOS, OUTPUT);
  pinMode(RELOJ, OUTPUT);
  pinMode(CERROJO, OUTPUT);
}

void loop() {
  for (int n = 0; n < 10; n++) {
    byte patron = CIFRA[n];
    if (n % 2 == 1) patron = patron | 0b10000000;   // punto decimal (Q7) en los impares
    digitalWrite(CERROJO, LOW);                     // mientras se desplaza, las salidas no cambian
    shiftOut(DATOS, RELOJ, MSBFIRST, patron);       // el bit 7 entra el primero y acaba en Q7
    digitalWrite(CERROJO, HIGH);                    // ahora se ve el número nuevo
    delay(700);
  }
}`; } },
  { id: 'seg4', title: '38 · Display de 4 dígitos multiplexado: contador', code: (p) => { const K = M.SEG4[bdOf(p)]; return `// Contador de 0 a 9999 en un display de 4 dígitos de cátodo común (5641AS), multiplexado.
// Segmentos a, b, c, d, e, f, g, dp → pines ${K.s.join(', ')}, cada uno con su resistencia de 1 kΩ.
// Dígitos D1, D2, D3, D4 → pines ${K.d.join(', ')} (un dígito se enciende poniendo su pata a LOW).
// Solo hay un dígito encendido cada vez. Al cambiar cada 4 ms, el ojo ve los cuatro a la vez.
// Con 1 kΩ, la pata de un dígito lleva como mucho 8 × 3 mA: por debajo de los 40 mA del pin.
const int SEG[8] = {${K.s.join(', ')}};
const int DIG[4] = {${K.d.join(', ')}};
${CIF}

int cuenta = 0;
unsigned long t0 = 0;

void mostrarDigito(int d, int cifra) {
  for (int k = 0; k < 4; k++) digitalWrite(DIG[k], HIGH);        // apaga todos antes de cambiar los segmentos
  for (int s = 0; s < 7; s++) digitalWrite(SEG[s], bitRead(CIFRA[cifra], s));
  digitalWrite(DIG[d], LOW);                                      // enciende solo este dígito
}

void setup() {
  for (int s = 0; s < 8; s++) pinMode(SEG[s], OUTPUT);
  for (int d = 0; d < 4; d++) {
    pinMode(DIG[d], OUTPUT);
    digitalWrite(DIG[d], HIGH);                                   // empiezan apagados
  }
}

void loop() {
  int n = cuenta;
  for (int d = 3; d >= 0; d--) {                                  // D4 muestra las unidades
    mostrarDigito(d, n % 10);
    n = n / 10;
    delay(4);
  }
  if (millis() - t0 >= 100) {                                     // la cuenta sube 10 veces por segundo
    t0 = millis();
    cuenta = (cuenta + 1) % 10000;
  }
}`; } },
  { id: 'cesar', title: '36 · char: cifrado César por el monitor serie', code: () => `// Escribe un texto en el cuadro de debajo del monitor serie, elige «Nueva línea» y pulsa Enviar: sale cifrado.
// Cada letra avanza 3 posiciones (a → d, z → c). Un char es un número: c - 'a' es la posición de la letra (0 a 25).
const int DESPLAZAMIENTO = 3;

char cifrar(char c) {
  if (c >= 'a' && c <= 'z') return (c - 'a' + DESPLAZAMIENTO) % 26 + 'a';
  if (c >= 'A' && c <= 'Z') return (c - 'A' + DESPLAZAMIENTO) % 26 + 'A';
  return c;                         // espacios, cifras y signos no cambian
}

void setup() {
  Serial.begin(9600);
  Serial.println("Escribe un texto y pulsa Enviar");
}

void loop() {
  if (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\\n') {                   // fin del texto (elige «Nueva línea» en el selector de fin de línea)
      Serial.println();
      return;
    }
    if (c == '\\r') return;
    Serial.print(cifrar(c));
  }
}` }
);

M.rhook.push((R, me) => {
  /* shiftOut / shiftIn como los de Arduino: 8 pulsos de reloj con digitalWrite. Cada flanco dura al menos un paso de simulación. */
  R.shiftOut = (dp, cp, order, val) => { val = Math.trunc(+val) & 255; for (let i = 0; i < 8; i++) { const b = order === 0 ? (val >> i) & 1 : (val >> (7 - i)) & 1; R.digitalWrite(dp, b); R.digitalWrite(cp, 1); R.digitalWrite(cp, 0); } };
  R.shiftIn = function* (dp, cp, order) { let v = 0; const st = () => (me.sim && me.sim.dt) || 5e-5;
    for (let i = 0; i < 8; i++) { R.digitalWrite(cp, 1); while (me.evq.length) yield st(); yield st(); yield st();
      const b = R.digitalRead(dp) ? 1 : 0; v |= order === 0 ? b << i : b << (7 - i); R.digitalWrite(cp, 0); }
    return v; };

  const C = M.ch, n = (x) => typeof x === 'string' ? (x.length ? x.charCodeAt(0) : 0) : Math.trunc(+x || 0);
  const txt = (x) => M.isCh(x) ? String(x) : x === null || x === undefined ? '' : String(x);
  R.__scat = (...a) => a.reduce((acc, b) => (typeof acc === 'string' || typeof b === 'string') ? txt(acc) + txt(b) : (+acc) + (+b));
  R.__ca = (s, i) => { if (typeof s === 'string') { i = Math.trunc(+i); return i >= 0 && i < s.length ? C(s.charCodeAt(i)) : 0; } return s ? s[Math.trunc(+i)] : 0; };
  R.__sw = (x) => typeof x === 'string' && x.length === 1 ? x.charCodeAt(0) : typeof x === 'boolean' ? +x : M.isCh(x) ? +x : x;
  const t = (f) => (x) => f(n(x)) ? 1 : 0;
  const dig = (c) => c >= 48 && c <= 57, up = (c) => c >= 65 && c <= 90, lo = (c) => c >= 97 && c <= 122, al = (c) => up(c) || lo(c), sp = (c) => c === 32 || (c >= 9 && c <= 13);
  const hex = (c) => dig(c) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102), pr = (c) => c >= 32 && c < 127, pu = (c) => pr(c) && !al(c) && !dig(c) && c !== 32;
  /* <ctype.h>: devuelven int, como en C */
  R.isdigit = t(dig); R.isalpha = t(al); R.isalnum = t(c => al(c) || dig(c)); R.isupper = t(up); R.islower = t(lo); R.isspace = t(sp); R.isxdigit = t(hex); R.ispunct = t(pu); R.isprint = t(pr); R.iscntrl = t(c => c < 32 || c === 127); R.isgraph = t(c => pr(c) && c !== 32);
  R.toupper = (x) => { const c = n(x); return lo(c) ? c - 32 : c; }; R.tolower = (x) => { const c = n(x); return up(c) ? c + 32 : c; };
  /* Arduino: devuelven bool */
  const b = (f) => (x) => !!f(n(x));
  R.isDigit = b(dig); R.isAlpha = b(al); R.isAlphaNumeric = b(c => al(c) || dig(c)); R.isUpperCase = b(up); R.isLowerCase = b(lo); R.isSpace = b(sp); R.isWhitespace = b(c => c === 32 || c === 9); R.isHexadecimalDigit = b(hex); R.isPunct = b(pu); R.isPrintable = b(pr); R.isControl = b(c => c < 32 || c === 127); R.isGraph = b(c => pr(c) && c !== 32); R.isAscii = b(c => c >= 0 && c < 128);
});
})(window);
