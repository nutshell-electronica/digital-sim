/* Librerías para las piezas de sensdisp.js: Adafruit_NeoPixel, LiquidCrystal_I2C, RTClib (DS1307 / DS3231, DateTime, TimeSpan)
   y constantes binarias B0101 de Arduino. Cada librería busca su pieza en el circuito: si no está conectada (o no tiene
   alimentación), el programa no ve nada, como en el taller. Ejemplos NeoPixel, LCD I²C, encoder y RTC con su montaje. Se engancha con M.pre y M.rhook. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.pre || !M.rhook) return;
const exprEnd = (s, i) => { let d = 0; for (; i < s.length; i++) { const c = s[i]; if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) { if (!d) return i; d--; } else if ((c === ';' || c === ',') && !d) return i; } return s.length; };

M.pre.push((code) => {
  code = code.replace(/\bB([01]{4,8})\b/g, '0b$1');
  /* millis() / 1000 es una división de enteros (unsigned long): trunca */
  code = code.replace(/\b(millis|micros)\s*\(\s*\)\s*\/\s*(\d+)(?![\d.eEfF])/g, 'Math.trunc($1() / $2)');
  /* NeoPixel */
  code = code.replace(/\bAdafruit_NeoPixel\s+(\w+)\s*(?:=\s*Adafruit_NeoPixel\s*)?\(([^;]*)\)\s*;/g, (m, n, a) => `const ${n} = __neo(${a});`).replace(/\bAdafruit_NeoPixel::/g, '__NeoS.');
  /* LCD I²C */
  code = code.replace(/\bLiquidCrystal_I2C\s+(\w+)\s*\(([^;]*)\)\s*;/g, (m, n, a) => `const ${n} = __lcdi2c(${a});`);
  /* RTClib */
  code = code.replace(/\bRTC_(DS1307|DS3231|PCF8523|PCF8563)\s+(\w+)\s*;/g, (m, k, n) => `const ${n} = __rtc('${k}');`);
  code = code.replace(/(^|[;{}\n]\s*)DateTime(\s+\w+\s*\([^()]*\)\s*\{)/g, '$1void$2');
  code = code.replace(/\b(?:DateTime|TimeSpan)\s+(\w+)\s*\(([^;]*)\)\s*;/g, (m, n, a) => `let ${n} = ${/^\s*DateTime/.test(m) ? 'DateTime' : 'TimeSpan'}(${a});`);
  code = code.replace(/\bDateTime\s+(\w+)\s*;/g, 'let $1 = DateTime();').replace(/\bTimeSpan\s+(\w+)\s*;/g, 'let $1 = TimeSpan(0);');
  const re = /\b(DateTime|TimeSpan)\s+(\w+)\s*=(?!=)/g; let out = '', last = 0, m;
  while ((m = re.exec(code))) { const s = m.index + m[0].length, e = exprEnd(code, s); out += code.slice(last, m.index) + `let ${m[2]} = ${m[1] === 'DateTime' ? '__dt' : 'TimeSpan'}(${code.slice(s, e)})`; last = e; re.lastIndex = e; }
  return out + code.slice(last);
});

/* ---------- RTClib: DateTime y TimeSpan ---------- */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const p2 = (x) => String(x).padStart(2, '0');
class DT {
  constructor(y, mo, d, h, mi, s) { if (y >= 100) y -= 2000; this.y = y; this.m = mo; this.d = d; this.hh = h; this.mm = mi; this.ss = s; }
  static fromUnix(t) { const x = new Date(Math.floor(t) * 1000); return new DT(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate(), x.getUTCHours(), x.getUTCMinutes(), x.getUTCSeconds()); }
  year() { return this.y + 2000; } month() { return this.m; } day() { return this.d; } hour() { return this.hh; } minute() { return this.mm; } second() { return this.ss; }
  twelveHour() { return this.hh === 0 ? 12 : this.hh > 12 ? this.hh - 12 : this.hh; } isPM() { return this.hh >= 12 ? 1 : 0; }
  unixtime() { return Math.floor(Date.UTC(this.y + 2000, this.m - 1, this.d, this.hh, this.mm, this.ss) / 1000); }
  secondstime() { return this.unixtime() - 946684800; }
  dayOfTheWeek() { return new Date(this.unixtime() * 1000).getUTCDay(); }
  isValid() { return this.m >= 1 && this.m <= 12 && this.d >= 1 && this.d <= 31 && this.hh < 24 && this.mm < 60 && this.ss < 60 && this.y < 100; }
  timestamp(o) { const D = `${this.year()}-${p2(this.m)}-${p2(this.d)}`, T = `${p2(this.hh)}:${p2(this.mm)}:${p2(this.ss)}`; return o === 2 ? D : o === 1 ? T : D + 'T' + T; }
  toString(f) { return String(f).replace(/YYYY/g, this.year()).replace(/YY/g, p2(this.y)).replace(/MMM/g, MON[this.m - 1] || '???').replace(/MM/g, p2(this.m)).replace(/DDD/g, DAYS[this.dayOfTheWeek()]).replace(/DD/g, p2(this.d))
    .replace(/hh/g, p2(this.hh)).replace(/mm/g, p2(this.mm)).replace(/ss/g, p2(this.ss)).replace(/AP/g, this.isPM() ? 'PM' : 'AM').replace(/ap/g, this.isPM() ? 'pm' : 'am'); }
  valueOf() { return this.unixtime(); }
}
class TS { constructor(s) { this.s = Math.trunc(s); } days() { return Math.trunc(this.s / 86400); } hours() { return Math.trunc(this.s / 3600) % 24; } minutes() { return Math.trunc(this.s / 60) % 60; } seconds() { return this.s % 60; } totalseconds() { return this.s; } valueOf() { return this.s; } }
const DateTime = (a, b, c, d, e, f) => {
  if (a instanceof DT) return new DT(a.y + 2000, a.m, a.d, a.hh, a.mm, a.ss);
  if (a === undefined) return new DT(2000, 1, 1, 0, 0, 0);
  if (typeof a === 'string') { const m = /(\w{3})\s+(\d+)\s+(\d{4})/.exec(a) || [], t = /(\d+):(\d+):(\d+)/.exec(b || '') || [0, 0, 0, 0];
    if (m[0]) return new DT(+m[3], MON.indexOf(m[1]) + 1, +m[2], +t[1], +t[2], +t[3]);
    const iso = /(\d{4})-(\d+)-(\d+)[T ](\d+):(\d+):(\d+)/.exec(a); if (iso) return new DT(+iso[1], +iso[2], +iso[3], +iso[4], +iso[5], +iso[6]); return new DT(2000, 1, 1, 0, 0, 0); }
  if (b === undefined) return DT.fromUnix(Number(a));
  return new DT(Number(a), Number(b), Number(c), Number(d) || 0, Number(e) || 0, Number(f) || 0);
};
const TimeSpan = (a, b, c, d) => a instanceof TS ? new TS(a.s) : b === undefined ? new TS(Number(a) || 0) : new TS(a * 86400 + b * 3600 + c * 60 + d);
M.DateTime = DateTime;

/* ---------- colores NeoPixel ---------- */
const pack = (r, g, b, w) => ((((w || 0) & 255) << 24) | ((r & 255) << 16) | ((g & 255) << 8) | (b & 255)) >>> 0;
const unpack = (c) => [(c >>> 16) & 255, (c >>> 8) & 255, c & 255];
const gamma8 = (x) => Math.round(Math.pow((x & 255) / 255, 2.6) * 255);
const ColorHSV = (h, s, v) => { h = ((Number(h) || 0) % 65536 + 65536) % 65536; s = (s === undefined ? 255 : s) / 255; v = (v === undefined ? 255 : v) / 255;
  const x = h / 65536 * 6, i = Math.floor(x), f = x - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6]; return pack(Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)); };
const NeoS = { Color: (r, g, b, w) => pack(r, g, b, w), ColorHSV, gamma8, gamma32: (c) => { const [r, g, b] = unpack(c); return pack(gamma8(r), gamma8(g), gamma8(b), gamma8(c >>> 24)); }, sine8: (x) => Math.round((Math.sin(((x & 255) / 256) * 2 * Math.PI - Math.PI / 2) * -1 + 1) * 127.5) };

M.rhook.push((R, me) => {
  const CAT = () => root.SensCat.CAT;
  const parts = () => (me.sim ? me.sim.parts : []).filter(q => q.type === 'SENS' && CAT()[q.kind]);
  /* ¿está el pin unido a ese nodo, directamente o con una resistencia en serie de hasta 1 kΩ? */
  const linked = (a, b) => a != null && b != null && (a === b || me.sim.parts.some(q => q.type === 'R' && q.r <= 1000 && ((q.pins[0] === a && q.pins[1] === b) || (q.pins[1] === a && q.pins[0] === b))));
  Object.assign(R, { NEO_GRB: 0x52, NEO_RGB: 0x06, NEO_RBG: 0x09, NEO_GRBW: 0xD2, NEO_RGBW: 0x1B, NEO_KHZ800: 0, NEO_KHZ400: 0x100, __NeoS: NeoS, DateTime, TimeSpan,
    __dt: (x) => x instanceof DT ? x : typeof x === 'number' ? DT.fromUnix(x) : DateTime(x) });
  { const d = new Date(); R.__DATE__ = `${MON[d.getMonth()]} ${String(d.getDate()).padStart(2, ' ')} ${d.getFullYear()}`; R.__TIME__ = `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; }

  /* Adafruit_NeoPixel tira(N, PIN, NEO_GRB + NEO_KHZ800) */
  R.__neo = (n, pin, type) => { let N = Math.max(0, n | 0), px = Array.from({ length: N }, () => [0, 0, 0]), br = 0, began = false;
    const set = (i, c) => { i = Math.trunc(i); if (i >= 0 && i < N) px[i] = c; };
    return Object.assign({
      begin: () => { began = true; R.pinMode(pin, 1); }, updateLength: (k) => { N = k | 0; px = Array.from({ length: N }, () => [0, 0, 0]); }, setPin: (p) => { pin = p; if (began) R.pinMode(pin, 1); },
      show: () => { if (!began || me.pm[pin] !== 1 || !me.sim) return; const pn = me.nodeOf(pin), k = br ? br / 256 : 1;
        if (!me.neoWarn && !parts().some(q => CAT()[q.kind].neo)) { me.neoWarn = 1; me.note('No hay ninguna tira ni anillo NeoPixel en la protoboard: show() no tiene a quién mandar los datos.'); }
        parts().forEach(q => { const c = CAT()[q.kind]; if (!c.neo || !q.st.ok || !linked(pn, q.pins[1])) return; const old = q.st.px || [];
          q.st.px = Array.from({ length: c.neo }, (_, i) => i < N ? px[i].map(v => Math.round(v * k)) : (old[i] || [0, 0, 0])); q.st.shown = true; q.st.lvl = me.vdd < 0.7 * q.st.vcc - 0.05; }); },
      clear: () => { px = px.map(() => [0, 0, 0]); },
      setPixelColor: (i, r, g, b) => { if (g === undefined) set(i, unpack(Number(r) >>> 0)); else set(i, [r & 255, g & 255, b & 255]); },
      getPixelColor: (i) => { const c = px[Math.trunc(i)]; return c ? pack(c[0], c[1], c[2]) : 0; },
      fill: (c, first, count) => { const a = unpack(Number(c || 0) >>> 0); first = first | 0; const e = count ? Math.min(N, first + (count | 0)) : N; for (let i = first; i < e; i++) px[i] = a.slice(); },
      setBrightness: (b) => { br = ((b | 0) + 1) & 255; }, getBrightness: () => (br - 1) & 255, numPixels: () => N, canShow: () => true, getPin: () => pin,
      rainbow: (h0, reps, sat, bri, gam) => { h0 = h0 || 0; reps = reps === undefined ? 1 : reps; for (let i = 0; i < N; i++) { let c = ColorHSV(h0 + (i * reps * 65536) / N, sat, bri); if (gam !== false) c = NeoS.gamma32(c); set(i, unpack(c)); } }
    }, NeoS); };

  /* LiquidCrystal_I2C lcd(0x27, 16, 2): la memoria del HD44780 (DDRAM de 80 bytes, CGRAM de 8 caracteres) está en la pieza */
  R.__lcdi2c = (addr, cols, rows) => { addr = addr || 0x27; cols = cols || 16; rows = rows || 2; let virt = null;
    const tgt = () => { const d = me.devAt(addr); if (d && CAT()[d.kind].lcd) return d.st; if (!parts().some(q => CAT()[q.kind].lcd)) { if (!virt) { virt = me.mkLcd(); virt.begin(cols, rows); me.note('No hay ninguna LCD I²C en la protoboard: el texto sale en la LCD virtual del panel. Arrastra una «LCD 16×2 I²C» desde Actuadores para montarla de verdad.'); } return 'v'; } return null; };
    const fresh = () => ({ init: true, dd: new Array(80).fill(32), ac: 0, sh: 0, bl: false, on: true, cur: false, blink: false, cg: Array.from({ length: 8 }, () => [0, 0, 0, 0, 0, 0, 0, 0]), cx: 0, cy: 0 });
    const pos = (L, st) => { const pc = (st && root.SensCat.CAT) ? cols : cols, ln = L.ac < 40 ? 0 : 1; let p = ((L.ac % 40) - L.sh + 40) % 40; L.cx = -1; L.cy = -1; const pr = L.prow || 2;
      if (pr <= 2) { if (p < pc) { L.cx = p; L.cy = ln; } } else { if (p < pc) { L.cx = p; L.cy = ln; } else if (p < 2 * pc) { L.cx = p - pc; L.cy = ln + 2; } } };
    const op = (f, vf) => (...a) => { const t = tgt(); if (t === 'v') return vf ? vf(...a) : undefined; if (!t) return; if (!t.lcd) { if (f !== 'init') return; }
      const d = me.devAt(addr); if (f === 'init') { t.lcd = fresh(); t.lcd.prow = CAT()[d.kind].lcd.rows; }
      const L = t.lcd; if (!L) return; return OPS[f](L, ...a); };
    const bytes = (x, b) => { if (x instanceof M.Ch) return [x.c]; const s = typeof x === 'string' ? x : me.fmt(x, b); return Array.from(new TextEncoder().encode(s)); };
    const put = (L, arr) => { arr.forEach(c => { L.dd[L.ac] = c & 255; L.ac = (L.ac + 1) % 80; }); pos(L); return arr.length; };
    const OFF = [0x00, 0x40, 0x14, 0x54];
    const OPS = {
      init: (L) => { pos(L); }, clear: (L) => { L.dd.fill(32); L.ac = 0; L.sh = 0; pos(L); }, home: (L) => { L.ac = 0; L.sh = 0; pos(L); },
      setCursor: (L, c, r) => { r = Math.max(0, Math.min(rows - 1, Math.trunc(r))); const a = Math.trunc(c) + OFF[r]; L.ac = a >= 0x40 ? 40 + ((a - 0x40) % 40) : a % 40; pos(L); },
      print: (L, x, b) => put(L, bytes(x, b)), println: (L, x, b) => put(L, (x === undefined ? [] : bytes(x, b)).concat([13, 10])),
      write: (L, x) => put(L, typeof x === 'number' ? [x & 255] : bytes(x)),
      backlight: (L) => { L.bl = true; }, noBacklight: (L) => { L.bl = false; }, setBacklight: (L, v) => { L.bl = !!v; },
      display: (L) => { L.on = true; }, noDisplay: (L) => { L.on = false; }, cursor: (L) => { L.cur = true; }, noCursor: (L) => { L.cur = false; }, blink: (L) => { L.blink = true; }, noBlink: (L) => { L.blink = false; },
      scrollDisplayLeft: (L) => { L.sh = (L.sh + 1) % 40; pos(L); }, scrollDisplayRight: (L) => { L.sh = (L.sh + 39) % 40; pos(L); },
      createChar: (L, n, a) => { L.cg[n & 7] = Array.from({ length: 8 }, (_, i) => Number(a && a[i]) & 31); }
    };
    const v = (k) => (...a) => virt && virt[k] && virt[k](...a);
    const obj = {}; Object.keys(OPS).forEach(k => { obj[k] = op(k, v(k === 'init' ? 'begin' : k)); });
    obj.begin = (...a) => obj.init(); obj.init = (() => { const f = obj.init; return () => f(cols, rows); })();
    ['leftToRight', 'rightToLeft', 'autoscroll', 'noAutoscroll', 'printstr'].forEach(k => { obj[k] = () => { }; });
    return obj; };

  /* RTClib: RTC_DS1307 / RTC_DS3231 rtc; */
  R.__rtc = (kind) => { const dev = () => { const d = me.devAt(0x68); return d && CAT()[d.kind].rtc ? d : null; };
    const sec = (st) => st.halt ? (st.hs === undefined ? 946684800 : st.hs) : st.epoch + me.sim.t + 1e-6;
    return { begin: () => !!me.devAt(0x68),
      now: () => { const d = dev(); if (!d) return new DT(2165, 165, 165, 165, 165, 85); return DT.fromUnix(sec(d.st)); },   // sin respuesta, el bus lee 0xFF en todos los registros
      adjust: (t) => { const d = dev(); if (!d) return; const u = (t instanceof DT ? t : R.__dt(t)).unixtime(); d.st.epoch = u - me.sim.t; d.st.halt = false; d.st.osf = false; d.st.hs = undefined; },
      isrunning: () => { const d = dev(); return d ? !d.st.halt : false; }, lostPower: () => { const d = dev(); return d ? !!d.st.osf : true; },
      getTemperature: () => { const d = dev(); return d && CAT()[d.kind].rtc === 3231 ? Math.round((d.st.temp || 0) * 4) / 4 : 0; },
      writeSqwPinMode: () => { }, readSqwPinMode: () => 0, disable32K: () => { }, enable32K: () => { }, initialized: () => { const d = dev(); return d ? !d.st.osf : false; }, start: () => { const d = dev(); if (d) d.st.halt = false; } }; };
});

/* ---------- ejemplos con su montaje ---------- */
const PINS = { UNO: { neo: 6, clk: 2, dt: 3, sw: 4 }, ESP32: { neo: 5, clk: 15, dt: 16, sw: 17 } };
const bd = (p) => p.AN === 'A0' ? 'UNO' : 'ESP32';
M.EXAMPLE_LIST.push(
  { id: 'neopixel', title: '39 · Tira NeoPixel: arcoíris y barrido', code: (p) => { const K = PINS[bd(p)]; return `// Tira de 8 LED WS2812B («NeoPixel»): un solo pin de datos para todos los LED.
// DIN al pin ${K.neo} con una resistencia de 330 Ω en serie, 5V a 5 V y GND a GND (común con la placa).
#include <Adafruit_NeoPixel.h>

const int PIN_DATOS = ${K.neo};
const int NUM_LED = 8;
Adafruit_NeoPixel tira(NUM_LED, PIN_DATOS, NEO_GRB + NEO_KHZ800);

void setup() {
  tira.begin();
  tira.setBrightness(80);      // 0–255: menos brillo, menos consumo
  tira.show();                 // todos apagados
}

void loop() {
  // barrido de un LED rojo
  for (int i = 0; i < NUM_LED; i++) {
    tira.clear();
    tira.setPixelColor(i, tira.Color(255, 0, 0));
    tira.show();
    delay(80);
  }
  // arcoíris que gira
  for (long tono = 0; tono < 65536; tono += 4096) {
    tira.rainbow(tono);
    tira.show();
    delay(60);
  }
}
`; } },
  { id: 'lcdi2c', title: '40 · LCD 16×2 I²C: texto y caracteres propios', code: (p) => `// LCD 16×2 con adaptador I²C (PCF8574) en la dirección 0x27.
// GND a GND, VCC a ${bd(p) === 'UNO' ? '5 V' : '3,3 V (a 3,3 V el contraste es débil: sube el trimmer en la barra de sensores)'}, SDA a ${bd(p) === 'UNO' ? 'A4' : 'GPIO8'} y SCL a ${bd(p) === 'UNO' ? 'A5' : 'GPIO9'}.
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

byte corazon[8] = {
  B00000,
  B01010,
  B11111,
  B11111,
  B01110,
  B00100,
  B00000,
  B00000
};

void setup() {
  lcd.init();
  lcd.backlight();             // sin esto, la luz de fondo queda apagada
  lcd.createChar(0, corazon);
  lcd.setCursor(0, 0);
  lcd.print("Hola, EMI ");
  lcd.write(0);                // el carácter propio número 0
}

void loop() {
  lcd.setCursor(0, 1);
  lcd.print("t = ");
  lcd.print(millis() / 1000);
  lcd.print(" s");
  lcd.write(223);              // el símbolo de grado está en la posición 223
  delay(250);
}
` },
  { id: 'encoder', title: '41 · Encoder rotativo KY-040: contador', code: (p) => { const K = PINS[bd(p)]; return `// Encoder KY-040: CLK al pin ${K.clk}, DT al pin ${K.dt}, SW al pin ${K.sw}, + a ${bd(p) === 'UNO' ? '5 V' : '3,3 V'} y GND a GND.
// Gíralo con los botones de la barra de sensores; al pulsar el eje, la cuenta vuelve a 0.
const int CLK = ${K.clk}, DT = ${K.dt}, SW = ${K.sw};
int posicion = 0;
int clkAnterior;

void setup() {
  Serial.begin(9600);
  pinMode(CLK, INPUT);          // el módulo ya lleva pull-up en CLK y DT
  pinMode(DT, INPUT);
  pinMode(SW, INPUT_PULLUP);    // en SW no
  clkAnterior = digitalRead(CLK);
}

void loop() {
  int clk = digitalRead(CLK);
  if (clk != clkAnterior && clk == LOW) {     // flanco de bajada en CLK: un paso
    if (digitalRead(DT) != clk) posicion++;   // DT todavía alto: a la derecha
    else posicion--;
    Serial.print("Posicion: ");
    Serial.println(posicion);
  }
  clkAnterior = clk;
  if (digitalRead(SW) == LOW) {
    posicion = 0;
    Serial.println("Puesta a cero");
    delay(300);
  }
}
`; } },
  { id: 'rtc', title: '42 · Reloj RTC DS3231 con LCD I²C', code: (p) => `// Reloj con el DS3231 y una LCD 16×2 I²C: los dos en el mismo bus (SDA ${bd(p) === 'UNO' ? 'A4' : 'GPIO8'}, SCL ${bd(p) === 'UNO' ? 'A5' : 'GPIO9'}).
// El DS3231 está en 0x68 y la LCD en 0x27: cada uno responde a su dirección.
#include <Wire.h>
#include <RTClib.h>
#include <LiquidCrystal_I2C.h>

RTC_DS3231 rtc;
LiquidCrystal_I2C lcd(0x27, 16, 2);
char dias[7][4] = {"Dom", "Lun", "Mar", "Mie", "Jue", "Vie", "Sab"};

void dosCifras(int n) {
  if (n < 10) lcd.print('0');
  lcd.print(n);
}

void setup() {
  Serial.begin(9600);
  lcd.init();
  lcd.backlight();
  if (!rtc.begin()) {
    Serial.println("No encuentro el RTC");
    lcd.print("Sin RTC");
    while (true) delay(10);
  }
  if (rtc.lostPower()) {
    Serial.println("El RTC perdio la hora: lo pongo en hora");
    rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));   // la hora en la que se compila
  }
}

void loop() {
  DateTime ahora = rtc.now();
  lcd.setCursor(0, 0);
  lcd.print(dias[ahora.dayOfTheWeek()]);
  lcd.print(' ');
  dosCifras(ahora.day()); lcd.print('/');
  dosCifras(ahora.month()); lcd.print('/');
  lcd.print(ahora.year());
  lcd.setCursor(0, 1);
  dosCifras(ahora.hour()); lcd.print(':');
  dosCifras(ahora.minute()); lcd.print(':');
  dosCifras(ahora.second());
  lcd.print("  ");
  lcd.print(rtc.getTemperature(), 1);
  lcd.write(223);
  lcd.print('C');
  Serial.println(ahora.timestamp());
  delay(1000);
}
` }
);
/* montajes: se añaden al switch de mcu.js envolviendo exampleCircuit */
const ec0 = M.exampleCircuit;
M.exampleCircuit = function (id, board) {
  if (['neopixel', 'lcdi2c', 'encoder', 'rtc'].indexOf(id) < 0) return ec0(id, board);
  const uno = board === 'UNO', K = PINS[uno ? 'UNO' : 'ESP32'], SC = root.SensCat, items = [], wires = [];
  const sk = (n) => typeof n === 'number' ? (uno ? 's:D' + n : 's:GPIO' + n) : 's:' + n;
  const G = 's:GND', V5 = 's:5V', VA = uno ? 's:5V' : 's:3V3', w = (a, b) => wires.push({ type: 'WIRE', a, b }), hl = (c, row) => `h:${c}${row || 'a'}`;
  const sens = (kind, col, extra) => { const d = SC.defaults(kind); items.push(Object.assign({ type: 'SENS', kind, col, r: 5, stim: d.stim, o: d.o }, extra || {})); return (dx) => hl(col + dx); };
  const sda = uno ? 'A4' : 8, scl = uno ? 'A5' : 9;
  const lcd = (col) => { const l = sens('LCD1602', col, uno ? null : { stim: { con: 85 } }); w(l(0), G); w(l(1), VA); w(l(2), sk(sda)); w(l(3), sk(scl)); };
  switch (id) {
    case 'neopixel': { const n = sens('NEO8', 20); w(n(0), G); w(n(2), V5); w(sk(K.neo), hl(12)); items.push({ type: 'R', a: hl(12, 'c'), b: hl(21, 'c'), v: '330' }); break; }
    case 'lcdi2c': lcd(5); break;
    case 'encoder': { const e = sens('ENC', 5); w(e(0), sk(K.clk)); w(e(1), sk(K.dt)); w(e(2), sk(K.sw)); w(e(3), VA); w(e(4), G); break; }
    case 'rtc': { lcd(5); const r = sens('RTC3231', 42); w(r(2), sk(scl)); w(r(3), sk(sda)); w(r(4), VA); w(r(5), G); break; }
  }
  return { items: items.concat(wires) };
};
})(typeof window !== 'undefined' ? window : globalThis);
