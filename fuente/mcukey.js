/* Arrays de dos dimensiones y librería Keypad (teclado matricial) para Arduino UNO y ESP32.
   La librería barre el teclado de verdad: pone cada columna a 0, espera a que el circuito responda y lee las filas
   (con INPUT_PULLUP). Un cable mal puesto da teclas equivocadas, como en el taller. Se engancha a mcu.js con M.pre y M.rhook. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.pre || !M.rhook) return;
const close = (s, i) => { const o = s[i], c = o === '(' ? ')' : o === '[' ? ']' : '}'; let d = 0; for (; i < s.length; i++) { if (s[i] === o) d++; else if (s[i] === c && --d === 0) return i; } return -1; };
const TY = '(?:long\\s+long|long|int|short|char|byte|float|double|bool|boolean|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|word)';
const QUAL = '(?:(?:const|static|volatile|unsigned|signed)\\s+)*';

M.pre.push((code) => {
  /* T nombre[A][B] = { {…}, {…} };  y  T nombre[A][B]; */
  const re = new RegExp(`${QUAL}(${TY})\\s+(\\w+)\\s*\\[\\s*(\\w*)\\s*\\]\\s*\\[\\s*(\\w+)\\s*\\]\\s*(=\\s*\\{|;)`, 'g'); let out = '', last = 0, m;
  while ((m = re.exec(code))) {
    const [all, ty, name, a, b, op] = m;
    if (op === ';') { out += code.slice(last, m.index) + `let ${name} = Array.from({ length: ${a} }, () => new Array(${b}).fill(${ty === 'String' ? '""' : ty === 'bool' || ty === 'boolean' ? 'false' : '0'}));`; last = m.index + all.length; continue; }
    const b0 = m.index + all.length - 1, b1 = close(code, b0); if (b1 < 0) break;
    const semi = /^\s*;/.exec(code.slice(b1 + 1)); const end = b1 + 1 + (semi ? semi[0].length : 0);
    out += code.slice(last, m.index) + `let ${name} = ${code.slice(b0, b1 + 1).replace(/\{/g, '[').replace(/\}/g, ']')};`; last = end; re.lastIndex = end;
  }
  code = out + code.slice(last);
  /* Keypad teclado = Keypad(makeKeymap(teclas), filas, columnas, F, C);  o  Keypad teclado(…); */
  const kps = [];
  code = code.replace(/\bKeypad\s+(\w+)\s*(?:=\s*Keypad\s*)?\(([^;]*)\)\s*;/g, (x, n, args) => { kps.push(n); return `const ${n} = __keypad(${args});`; });
  if (kps.length) { const r2 = new RegExp(`(?<!yield\\*\\s)\\b(${kps.join('|')})\\s*\\.\\s*(getKey|waitForKey|getKeys|keyStateChanged|isPressed)\\s*\\(`, 'g'); out = ''; last = 0;
    while ((m = r2.exec(code))) { const p0 = m.index + m[0].length - 1, p1 = close(code, p0); if (p1 < 0) break; out += code.slice(last, m.index) + '(yield* ' + code.slice(m.index, p1 + 1) + ')'; last = p1 + 1; r2.lastIndex = p1 + 1; }
    code = out + code.slice(last); }
  return code;
});

M.rhook.push((R, me) => {
  Object.assign(R, { NO_KEY: 0, IDLE: 0, PRESSED: 1, HOLD: 2, RELEASED: 3, makeKeymap: (x) => x, KeypadEvent: 0 });
  R.__keypad = (map, rows, cols, nr, nc) => {
    nr = nr || rows.length; nc = nc || cols.length;
    const flat = Array.isArray(map[0]) ? map : Array.from({ length: nr }, (_, r) => map.slice(r * nc, r * nc + nc));
    const keyAt = (r, c) => (flat[r] && flat[r][c] !== undefined) ? flat[r][c] : 0;
    const dt = () => (me.sim && me.sim.dt) || 5e-5;
    const st = { deb: 10, hold: 500, last: -1e9, cur: null, state: 0, since: 0, changed: false, listener: null, began: false, down: new Set() };
    const begin = () => { if (st.began) return; st.began = true; rows.forEach(p => R.pinMode(p, R.INPUT_PULLUP)); cols.forEach(p => R.pinMode(p, R.INPUT)); };
    /* un barrido real: columna a 0, esperar a que el circuito lo refleje, leer filas, soltar columna */
    const scan = function* () { begin(); const down = new Set();
      for (let c = 0; c < nc; c++) { R.pinMode(cols[c], R.OUTPUT); R.digitalWrite(cols[c], 0);
        while (me.evq.length) yield dt(); yield dt(); yield dt();
        for (let r = 0; r < nr; r++) if (!R.digitalRead(rows[r])) down.add(r * nc + c);
        R.pinMode(cols[c], R.INPUT); }
      yield dt(); return down; };
    const fire = function* (k) { st.changed = true; if (st.listener) yield* st.listener(k); };
    /* avanza la máquina de estados de la tecla activa (la librería sigue hasta 10; aquí, la primera) */
    const update = function* () {
      if (R.millis() - st.last < st.deb) return false;
      st.last = R.millis(); const down = yield* scan(); st.down = down; st.changed = false;
      const first = down.size ? [...down].sort((a, b) => a - b)[0] : -1, now = R.millis();
      if (st.cur === null) { if (first >= 0) { st.cur = first; st.state = 1; st.since = now; yield* fire(keyAt(Math.floor(first / nc), first % nc)); return true; } return false; }
      const k = keyAt(Math.floor(st.cur / nc), st.cur % nc);
      if (!down.has(st.cur)) { if (st.state === 3) { st.state = 0; st.cur = null; yield* fire(k); } else { st.state = 3; yield* fire(k); } return false; }
      if (st.state === 1 && now - st.since >= st.hold) { st.state = 2; yield* fire(k); }
      return false; };
    const K = {
      getKey: function* () { const isNew = yield* update(); return isNew ? keyAt(Math.floor(st.cur / nc), st.cur % nc) : 0; },
      waitForKey: function* () { for (;;) { const k = yield* K.getKey(); if (k) return k; yield 1e-3; } },
      getKeys: function* () { yield* update(); return st.down.size > 0; },
      keyStateChanged: function* () { yield* update(); return st.changed; },
      isPressed: function* (ch) { yield* update(); for (const i of st.down) if (+keyAt(Math.floor(i / nc), i % nc) === +ch) return true; return false; },
      getState: () => st.state, setDebounceTime: (ms) => { st.deb = Math.max(1, +ms || 1); }, setHoldTime: (ms) => { st.hold = +ms || 500; },
      addEventListener: (f) => { st.listener = f; }, numKeys: () => st.down.size, begin: () => begin()
    };
    return K;
  };
});

/* ---------- ejemplo ---------- */
M.KEYPINS = { UNO: { f: [9, 8, 7, 6], c: [5, 4, 3, 2], ok: 12, ko: 13 }, ESP32: { f: [4, 5, 6, 7], c: [15, 16, 17, 18], ok: 10, ko: 11 } };
M.EXAMPLE_LIST.push(
  { id: 'teclado', title: '37 · Teclado 4×4: clave de acceso', code: (p) => { const K = M.KEYPINS[p.AN === 'A0' ? 'UNO' : 'ESP32']; return `// Cerradura con teclado 4×4: escribe la clave y pulsa # para comprobarla; * borra lo escrito.
// Clave: 1234. LED verde (pin ${K.ok}) si es correcta, LED rojo (pin ${K.ko}) si no. Cada LED con su resistencia de 330 Ω.
// Teclado: F1 F2 F3 F4 → pines ${K.f.join(', ')} · C1 C2 C3 C4 → pines ${K.c.join(', ')}
// Mientras simulas, haz clic en las teclas del dibujo (Mayús + clic la deja pulsada).
#include <Keypad.h>

const byte FILAS = 4, COLUMNAS = 4;
char teclas[FILAS][COLUMNAS] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'}
};
byte pinesFilas[FILAS] = {${K.f.join(', ')}};
byte pinesColumnas[COLUMNAS] = {${K.c.join(', ')}};
Keypad teclado = Keypad(makeKeymap(teclas), pinesFilas, pinesColumnas, FILAS, COLUMNAS);

const int VERDE = ${K.ok}, ROJO = ${K.ko};
String clave = "1234";
String escrito = "";

void setup() {
  Serial.begin(9600);
  pinMode(VERDE, OUTPUT);
  pinMode(ROJO, OUTPUT);
  Serial.println("Escribe la clave y pulsa #");
}

void loop() {
  char tecla = teclado.getKey();     // NO_KEY (0) si no se ha pulsado nada nuevo
  if (tecla) {
    if (tecla == '#') {
      if (escrito == clave) {
        Serial.println(" -> correcta");
        digitalWrite(VERDE, HIGH);
      } else {
        Serial.println(" -> incorrecta");
        digitalWrite(ROJO, HIGH);
      }
      delay(1500);
      digitalWrite(VERDE, LOW);
      digitalWrite(ROJO, LOW);
      escrito = "";
    } else if (tecla == '*') {
      escrito = "";
      Serial.println(" (borrado)");
    } else {
      escrito += tecla;
      Serial.print('*');              // no se enseña la clave
    }
  }
}`; } }
);
})(window);
