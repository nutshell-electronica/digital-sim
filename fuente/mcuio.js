/* Entrada serie, interrupciones externas y EEPROM / Preferences para Arduino UNO y ESP32.
   Se engancha a mcu.js mediante M.pre (texto del programa), M.rhook (funciones disponibles) y envolviendo McuCtl.sample.
   - Serial.available/read/peek/parseInt/parseFloat/readString/readStringUntil/setTimeout con el retardo real de los baudios.
   - attachInterrupt/detachInterrupt/noInterrupts/interrupts. En la UNO solo los pines 2 y 3 admiten interrupción.
   - EEPROM (UNO: 1024 B, sin borrar = 0xFF; ESP32: begin/commit) y Preferences (ESP32). Persisten en el proyecto. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.pre || !M.rhook || !M.McuCtl) return;

/* ---------- métodos de String de Arduino que JavaScript no tiene ---------- */
const defS = (n, f) => { if (!String.prototype[n]) Object.defineProperty(String.prototype, n, { value: f, writable: true, configurable: true, enumerable: false }); };
defS('toInt', function () { const m = /^\s*[-+]?\d+/.exec(this); return m ? parseInt(m[0], 10) : 0; });
defS('toFloat', function () { const m = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(this); return m ? parseFloat(m[0]) : 0; });
defS('equals', function (o) { return String(this) === String(o); });
defS('equalsIgnoreCase', function (o) { return String(this).toLowerCase() === String(o).toLowerCase(); });
defS('c_str', function () { return String(this); });

const matchParen = (s, i) => { let d = 0; for (; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')') { d--; if (d === 0) return i; } } return -1; };
const TYS = 'long\\s+long|long|int|short|char|byte|float|double|bool|boolean|uint8_t|uint16_t|uint32_t|uint64_t|int8_t|int16_t|int32_t|size_t|word';
const typeOf = (code, name) => { const m = new RegExp(`\\b((?:unsigned\\s+)?(?:${TYS}))\\s+\\*?${name}\\b`).exec(code); return m ? m[1].replace(/^unsigned\s+/, '').trim() : null; };

M.pre.push((code) => {
  code = code.replace(/\b(?:IRAM_ATTR|ICACHE_RAM_ATTR)\b/g, '');
  const re = /(?<!yield\*\s)\bSerial\d?\.(parseInt|parseFloat|readString|readStringUntil)\s*\(/g;
  let out = '', last = 0, m;
  while ((m = re.exec(code))) {
    const p0 = m.index + m[0].length - 1, p1 = matchParen(code, p0); if (p1 < 0) break;
    out += code.slice(last, m.index) + '(yield* ' + code.slice(m.index, p1 + 1) + ')'; last = p1 + 1; re.lastIndex = p1 + 1;
  }
  code = out + code.slice(last);
  /* Serial.print(Serial.read()) imprime el número, no la letra */
  code = code.replace(/\b(Serial\d?\.print(?:ln)?\s*\(\s*)(Serial\d?\.(?:read|peek)\s*\(\s*\))(\s*[,)])/g, '$1__ord($2)$3');
  /* EEPROM.get(dir, var) / EEPROM.put(dir, valor): hace falta el tipo para saber cuántos bytes son */
  code = code.replace(/\bEEPROM\.get\s*\(\s*([^,()]+(?:\([^()]*\))?[^,()]*)\s*,\s*(\w+)\s*\)/g, (mm, a, v) => `${v} = EEPROM.__get(${a}, "${typeOf(code, v) || 'int'}")`);
  code = code.replace(/\bEEPROM\.put\s*\(\s*([^,()]+(?:\([^()]*\))?[^,()]*)\s*,\s*([^;]+?)\s*\)\s*;/g, (mm, a, v) => `EEPROM.__put(${a}, ${v}, "${/^\w+$/.test(v) && typeOf(code, v) || (/\d\.\d|\d[eE]-?\d/.test(v) ? 'float' : 'int')}");`);
  /* Preferences prefs;  ->  const prefs = __prefs(); */
  code = code.replace(/\bPreferences\s+(\w+)\s*;/g, (mm, n) => `const ${n} = __prefs();`);
  return code;
});

/* ---------- tipos para EEPROM.get/put ---------- */
const SZ = (ty, uno) => ({ char: 1, byte: 1, bool: 1, boolean: 1, int8_t: 1, uint8_t: 1, short: 2, int16_t: 2, uint16_t: 2, word: 2, int: uno ? 2 : 4, long: 4, 'long long': 8, int32_t: 4, uint32_t: 4, uint64_t: 8, size_t: uno ? 2 : 4, float: 4, double: uno ? 4 : 8 }[ty] || 4);
const enc = (v, ty, uno) => { const n = SZ(ty, uno), b = new DataView(new ArrayBuffer(n)); v = typeof v === 'string' && v.length === 1 ? v.charCodeAt(0) : Number(v);
  if (ty === 'float') b.setFloat32(0, v, true); else if (ty === 'double' && n === 8) b.setFloat64(0, v, true); else if (ty === 'double') b.setFloat32(0, v, true);
  else { v = Math.trunc(v) || 0; if (n === 1) b.setUint8(0, v & 255); else if (n === 2) b.setUint16(0, v & 65535, true); else if (n === 4) b.setUint32(0, v >>> 0, true); else b.setBigUint64(0, BigInt.asUintN(64, BigInt(v)), true); }
  return [...new Uint8Array(b.buffer)]; };
const dec = (bytes, ty, uno) => { const n = SZ(ty, uno), b = new DataView(new ArrayBuffer(n)); bytes.forEach((x, i) => b.setUint8(i, x));
  if (ty === 'float' || (ty === 'double' && n === 4)) return b.getFloat32(0, true); if (ty === 'double') return b.getFloat64(0, true);
  const sg = !/^(u|byte|word|size_t)/.test(ty) && ty !== 'char' ? 1 : 0;
  if (n === 1) return sg ? b.getInt8(0) : b.getUint8(0); if (n === 2) return sg ? b.getInt16(0, true) : b.getUint16(0, true); if (n === 4) return sg ? b.getInt32(0, true) : b.getUint32(0, true); return Number(sg ? b.getBigInt64(0, true) : b.getBigUint64(0, true)); };

/* ---------- funciones que ve el programa ---------- */
M.rhook.push((R, me) => {
  const UNO = me.board === 'UNO';
  /* --- Serial de entrada --- */
  me.rx = []; me.rxLast = 0; me.baud = 9600; me.rxTimeout = 1.0; me.rxCap = UNO ? 64 : 256;
  const S = R.Serial, ready = () => me.rx.length && me.rx[0].at <= me.t;
  S.begin = (b) => { me.baud = +b > 0 ? +b : 9600; };
  S.end = () => { };
  S.available = () => { let n = 0; for (const x of me.rx) { if (x.at <= me.t) n++; else break; } return n; };
  S.read = () => { if (!ready()) return -1; return me.rx.shift().c; };
  S.peek = () => ready() ? me.rx[0].c : -1;
  S.setTimeout = (ms) => { me.rxTimeout = Math.max(0, ms) / 1000; };
  S.flush = () => { };
  /* espera a que haya un carácter hasta agotar el tiempo; devuelve el carácter o null */
  const wait = function* () { const t0 = me.t; while (!ready()) { if (me.t - t0 >= me.rxTimeout) return null; yield 2e-4; } return me.rx[0].c; };
  const isD = (c) => c >= '0' && c <= '9';
  /* como en Arduino: descarta lo que no sea cifra y deja sin consumir el primer carácter que no lo es */
  S.parseInt = function* () { let c;
    for (;;) { c = yield* wait(); if (c === null) return 0; if (c === '-' || isD(c)) break; me.rx.shift(); }
    let s = ''; for (;;) { c = yield* wait(); if (c === null || !(isD(c) || (c === '-' && s === ''))) break; s += c; me.rx.shift(); }
    return s === '-' || s === '' ? 0 : parseInt(s, 10); };
  S.parseFloat = function* () { let c;
    for (;;) { c = yield* wait(); if (c === null) return 0; if (c === '-' || c === '.' || isD(c)) break; me.rx.shift(); }
    let s = '', dot = false; for (;;) { c = yield* wait(); if (c === null) break; if (isD(c) || (c === '-' && s === '') || (c === '.' && !dot)) { if (c === '.') dot = true; s += c; me.rx.shift(); } else break; }
    const v = parseFloat(s); return isNaN(v) ? 0 : v; };
  S.readString = function* () { let s = ''; for (;;) { const c = yield* wait(); if (c === null) return s; s += c; me.rx.shift(); } };
  S.readStringUntil = function* (t) { let s = ''; t = typeof t === 'number' || (M.isCh && M.isCh(t)) ? String.fromCharCode(+t) : String(t); for (;;) { const c = yield* wait(); if (c === null) return s; me.rx.shift(); if (c === t) return s; s += c; } };
  R.__ord = (x) => typeof x === 'string' ? x.charCodeAt(0) : (M.isCh && M.isCh(x)) ? +x : x;
  /* texto que llega desde el monitor: cada carácter tarda 10 bits / baudios en llegar */
  me.rxSend = (txt) => { let at = Math.max(me.rxLast, me.t); let drop = 0;
    for (const ch of String(txt)) { if (me.rx.length >= me.rxCap) { drop++; continue; } at += 10 / me.baud; me.rx.push({ c: ch, at }); }
    me.rxLast = at; return drop; };

  /* --- interrupciones --- */
  me.isr = {}; me.noint = false; me.pend = {};
  const MODE = UNO ? { LOW: 0, CHANGE: 1, FALLING: 2, RISING: 3 } : { RISING: 1, FALLING: 2, CHANGE: 3, ONLOW: 4, ONHIGH: 5 };
  Object.assign(R, UNO ? { CHANGE: 1, FALLING: 2, RISING: 3 } : { RISING: 1, FALLING: 2, CHANGE: 3, ONLOW: 4, ONHIGH: 5 });
  const pinOf = (x) => UNO && (x === 0 || x === 1) ? x + 2 : x;      // estilo antiguo: interrupción 0 = pin 2, 1 = pin 3
  R.digitalPinToInterrupt = (p) => p;
  R.attachInterrupt = (p, fn, mode) => { p = pinOf(p);
    if (typeof fn !== 'function') return;
    if (UNO && p !== 2 && p !== 3) { me.note('attachInterrupt: en la UNO solo los pines 2 y 3 admiten interrupción (el pin ' + p + ' no).'); return; }
    if (me.idxOf[p] === undefined) { me.note('attachInterrupt: el pin ' + p + ' no existe en esta placa.'); return; }
    me.isr[p] = { fn, mode, last: (me.pm[p] === 2 || me.inl[p]) ? 1 : 0, since: me.ns }; };
  R.detachInterrupt = (p) => { delete me.isr[pinOf(p)]; };
  R.noInterrupts = () => { me.noint = true; }; R.interrupts = () => { me.noint = false; };
  R.cli = R.noInterrupts; R.sei = R.interrupts;
  void MODE;

  /* --- EEPROM --- */
  const st = () => { const b = me.store; if (!b) return null; return b.eeprom || (b.eeprom = {}); };
  const N = UNO ? 1024 : 4096;
  me.eepBegun = UNO; me.eepSize = UNO ? 1024 : 0; me.eepRam = null;
  const eRd = (a) => { a = Math.trunc(a); if (a < 0 || a >= (UNO ? 1024 : me.eepSize)) return UNO ? 255 : 0; if (UNO) { const s = st(); return s && s[a] !== undefined ? s[a] : 255; } return me.eepRam[a]; };
  const eWr = (a, v) => { a = Math.trunc(a); v = (typeof v === 'string' ? v.charCodeAt(0) : Math.trunc(v)) & 255; if (a < 0 || a >= (UNO ? 1024 : me.eepSize)) return;
    if (UNO) { const s = st(); if (!s) return; if (v === 255) delete s[a]; else s[a] = v; } else me.eepRam[a] = v; };
  const need = () => { if (UNO || me.eepBegun) return true; if (!me.eepWarned) { me.eepWarned = 1; me.note('EEPROM: llama a EEPROM.begin(tamaño) antes de leer o escribir (en el ESP32 es obligatorio).'); } return false; };
  const E = {
    begin: (n) => { if (UNO) return true; me.eepSize = Math.max(1, Math.min(N, Math.trunc(n) || 0)); me.eepBegun = true; const s = st() || {}; me.eepRam = new Array(me.eepSize).fill(0).map((_, i) => s[i] !== undefined ? s[i] : 255); return true; },
    read: (a) => need() ? eRd(a) : 0, write: (a, v) => { if (need()) eWr(a, v); }, update: (a, v) => { if (need() && eRd(a) !== ((typeof v === 'string' ? v.charCodeAt(0) : Math.trunc(v)) & 255)) eWr(a, v); },
    length: () => UNO ? 1024 : me.eepSize, commit: () => { if (UNO || !need()) return true; const s = st(); if (!s) return false; for (let i = 0; i < me.eepSize; i++) { if (me.eepRam[i] === 255) delete s[i]; else s[i] = me.eepRam[i]; } return true; },
    end: () => { E.commit(); }, isValid: () => true,
    readByte: (a) => E.read(a), writeByte: (a, v) => E.write(a, v),
    __get: (a, ty) => { if (!need()) return 0; const n = SZ(ty, UNO), b = []; for (let i = 0; i < n; i++) b.push(eRd(a + i)); return dec(b, ty, UNO); },
    __put: (a, v, ty) => { if (!need()) return; enc(v, ty, UNO).forEach((x, i) => { const p = Math.trunc(a) + i; if (!UNO || eRd(p) !== x) eWr(p, x); }); }
  };
  Object.defineProperty(E, 'length', { get: () => UNO ? 1024 : me.eepSize, configurable: true });
  /* EEPROM[i] como lectura y escritura */
  R.EEPROM = new Proxy(E, { get: (t, k) => (typeof k === 'string' && /^\d+$/.test(k)) ? E.read(+k) : t[k], set: (t, k, v) => { if (typeof k === 'string' && /^\d+$/.test(k)) { E.write(+k, v); return true; } t[k] = v; return true; } });

  /* --- Preferences (ESP32) --- */
  R.__prefs = () => { let ns = null, ro = false; const s = () => { const b = me.store; if (!b) return null; const n = b.nvs || (b.nvs = {}); return ns === null ? null : (n[ns] || (n[ns] = {})); };
    const ok = () => { if (ns === null) { if (!me.prefWarned) { me.prefWarned = 1; me.note('Preferences: llama a prefs.begin("espacio", false) antes de usarlas.'); } return false; } return true; };
    const put = (k, v) => { if (!ok() || ro) return 0; const o = s(); if (!o) return 0; o[k] = v; return typeof v === 'string' ? v.length : 4; };
    const get = (k, d) => { if (!ok()) return d; const o = s(); return o && o[k] !== undefined ? o[k] : d; };
    const P = { begin: (n, r) => { ns = String(n).slice(0, 15); ro = !!r; return true; }, end: () => { ns = null; },
      clear: () => { if (ok() && !ro) { const o = s(); if (o) for (const k in o) delete o[k]; } return true; }, remove: (k) => { if (ok() && !ro) { const o = s(); if (o) delete o[k]; } return true; },
      isKey: (k) => { if (!ok()) return false; const o = s(); return !!o && o[k] !== undefined; },
      getString: (k, d) => get(k, d === undefined ? '' : d), putString: put };
    ['Int', 'UInt', 'Long', 'ULong', 'Short', 'UShort', 'Char', 'UChar', 'Bool', 'Float', 'Double', 'Bytes'].forEach(t => { P['put' + t] = put; P['get' + t] = (k, d) => get(k, d === undefined ? 0 : d); });
    return P; };
});

/* ---------- ejemplos ---------- */
const plat = (p) => p.AN === 'A0';
M.EXAMPLE_LIST.push(
  { id: 'serie_led', title: '29 · Serie: encender el LED desde el monitor (Serial.read)', code: (p) => `// Escribe 1 (encender) o 0 (apagar) en el cuadro de debajo del monitor serie y pulsa Enviar.
// Circuito: pin ${p.L} → resistencia 330 Ω → LED → GND
const int LED = ${p.L};

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("Escribe 1 (encender) o 0 (apagar)");
}

void loop() {
  if (Serial.available() > 0) {        // ¿ha llegado algún carácter?
    char c = Serial.read();            // lo lee (y lo saca del búfer)
    if (c == '1') {
      digitalWrite(LED, HIGH);
      Serial.println("LED encendido");
    } else if (c == '0') {
      digitalWrite(LED, LOW);
      Serial.println("LED apagado");
    }
  }
}` },
  { id: 'serie_num', title: '30 · Serie: brillo del LED con un número (parseInt)', code: (p) => `// Escribe un número de 0 a 255 en el monitor serie y el LED tomará ese brillo (PWM).
// Circuito: pin ${p.PWM} → resistencia 330 Ω → LED → GND
// Ojo: parseInt() espera hasta 1 s a que termine el número. Si envías con «Nueva línea»,
// el salto de línea queda en el búfer y hay que vaciarlo, o la vuelta siguiente leerá un 0.
const int LED = ${p.PWM};

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("Brillo (0-255):");
}

void loop() {
  if (Serial.available() > 0) {
    int valor = Serial.parseInt();
    while (Serial.available() > 0) Serial.read();   // vacía lo que sobre (el salto de línea)
    valor = constrain(valor, 0, 255);
    analogWrite(LED, valor);
    Serial.print("Brillo = ");
    Serial.println(valor);
  }
}` },
  { id: 'irq', title: '31 · Interrupción: contador con pulsador (attachInterrupt)', code: (p) => `// Cuenta pulsaciones con una interrupción externa: el programa principal no pregunta por el botón.
// Circuito: pin ${p.B} → pulsador → GND${plat(p) ? ' (en la UNO solo valen los pines 2 y 3)' : ''}
//           pin ${p.L} → resistencia 330 Ω → LED → GND
const int BOTON = ${p.B};
const int LED = ${p.L};
volatile int cuenta = 0;                 // volatile: la modifica la interrupción
volatile unsigned long ultima = 0;

${plat(p) ? '' : 'IRAM_ATTR '}void contar() {                    // rutina de servicio: corta y sin delay()
  if (millis() - ultima > 50) {          // antirrebote
    ultima = millis();
    cuenta++;
    digitalWrite(LED, !digitalRead(LED));
  }
}

void setup() {
  pinMode(BOTON, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  attachInterrupt(digitalPinToInterrupt(BOTON), contar, FALLING);
}

void loop() {
  Serial.print("Pulsaciones: ");
  Serial.println(cuenta);
  delay(1000);                           // aunque el programa esté dormido, el botón se atiende
}` },
  { id: 'eeprom', title: '32 · EEPROM: el LED recuerda su estado', code: (p) => `// Cada pulsación cambia el LED y guarda su estado en la EEPROM. Al volver a compilar
// (como si se reiniciara la placa) el LED recupera el estado que tenía.
// Circuito: pin ${p.B} → pulsador → GND;  pin ${p.L} → resistencia 330 Ω → LED → GND
#include <EEPROM.h>
const int BOTON = ${p.B};
const int LED = ${p.L};
const int DIR = 0;                       // dirección de la EEPROM donde se guarda el estado
int estado = 0;
int anterior = HIGH;

void setup() {
  Serial.begin(9600);
  pinMode(BOTON, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
${plat(p) ? '' : '  EEPROM.begin(16);                      // en el ESP32 hay que reservar la memoria\n'}  estado = EEPROM.read(DIR);             // una posición sin escribir devuelve 255
  if (estado > 1) estado = 0;
  digitalWrite(LED, estado);
  Serial.print("Estado recuperado: ");
  Serial.println(estado);
}

void loop() {
  int lectura = digitalRead(BOTON);
  if (lectura == LOW && anterior == HIGH) {
    estado = 1 - estado;
    digitalWrite(LED, estado);
    EEPROM.update(DIR, estado);          // update() solo escribe si el valor cambia
${plat(p) ? '' : '    EEPROM.commit();                     // en el ESP32 no se guarda hasta hacer commit()\n'}    Serial.print("Estado guardado: ");
    Serial.println(estado);
  }
  anterior = lectura;
  delay(30);
}` },
  { id: 'prefs', title: '33 · Preferences: contador de arranques (ESP32)', esp: true, code: () => `// Preferences guarda pares clave-valor en la memoria no volátil del ESP32.
// Cada vez que pulsas «Compilar y simular» el programa arranca de nuevo y el contador sube.
#include <Preferences.h>
Preferences prefs;

void setup() {
  Serial.begin(115200);
  prefs.begin("emi", false);             // espacio de nombres «emi», lectura y escritura
  int arranques = prefs.getInt("arranques", 0);
  arranques++;
  prefs.putInt("arranques", arranques);
  Serial.print("Arranques: ");
  Serial.println(arranques);
  prefs.end();
}

void loop() {
}` }
);

/* ---------- McuCtl: avisos del simulador, almacén persistente e interrupciones ---------- */
const P = M.McuCtl.prototype;
P.note = function (msg) { this.notes = this.notes || []; if (!this.notes.includes(msg)) { this.notes.push(msg); this.sprint('\n⚠ ' + msg + '\n'); } };
const sample0 = P.sample;
P.sample = function (levels, t, sim) {
  if (this.running && this.isr && Object.keys(this.isr).length) {
    this.t = t - this.t0; this.sim = sim;
    for (const k in this.idxOf) this.inl[k] = (this.dead && this.dead.has(k)) ? 0 : levels[this.idxOf[k]];
    for (const k in this.isr) {
      const q = this.isr[k], L = this.inl[k] ? 1 : 0, md = q.mode, up = this.board === 'UNO';
      if (this.ns - q.since < 4) { q.last = L; continue; }          // el solver tarda unos pasos en reflejar las resistencias de pull-up
      const rise = L === 1 && q.last === 0, fall = L === 0 && q.last === 1; q.last = L;
      const edge = up ? (md === 3 ? rise : md === 2 ? fall : md === 1 ? (rise || fall) : false) : (md === 1 ? rise : md === 2 ? fall : md === 3 ? (rise || fall) : false);
      const lvl = up ? (md === 0 && L === 0) : (md === 4 ? L === 0 : md === 5 ? L === 1 : false);
      if (edge || lvl) this.pend[k] = true;
    }
    if (!this.noint) for (const k in this.pend) { delete this.pend[k]; const q = this.isr[k]; if (q) this.runIsr(q.fn); if (!this.running) break; }
  }
  return sample0.call(this, levels, t, sim);
};
/* una rutina de interrupción se ejecuta de principio a fin, sin ceder el control (como en el micro real) */
P.runIsr = function (fn) { try { const g = fn(); if (g && typeof g.next === 'function') { let n = 0; for (;;) { const r = g.next(); if (r.done) break; if (++n > 200000) throw new Error('la rutina de interrupción no termina'); } } }
  catch (e) { this.err = 'Error en la interrupción: ' + e.message; this.running = false; } };
})(typeof window !== 'undefined' ? window : globalThis);
