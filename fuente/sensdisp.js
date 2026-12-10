/* Piezas de visualización y de entrada para la placa: tira y anillos NeoPixel (WS2812B), LCD 16×2 y 20×4 con adaptador I²C
   (PCF8574 + HD44780), encoder rotativo KY-040 y relojes de tiempo real DS1307 y DS3231 (I²C).
   Cada pieza modela su parte eléctrica (alimentación, pull-ups, contactos); el lado del programa (librerías) está en mcudisp.js. */
(function (root) {
'use strict';
const SC = root.SensCat; if (!SC || !SC.H) return;
const { V, drv, lnk, pwr, pinsSvg, hole, smd, chip, clamp, statsOf, esc, P } = SC.H;
const reg = (kind, c) => { SC.reg(kind, c); if (SC.KINDS.indexOf(kind) < 0) SC.KINDS.push(kind); return c; };
const SUP = root.DSim && root.DSim.SENSSUP;
const fx = (x, d) => (+x).toFixed(d === undefined ? 1 : d).replace('.', ',');

/* ---------- NeoPixel WS2812B ----------
   Cada LED lleva su propio controlador: recibe 24 bits (verde, rojo, azul) por DIN y pasa el resto por DOUT al siguiente.
   Consumo: ≈1 mA en reposo por LED y hasta 20 mA por color encendido al máximo (60 mA en blanco). */
const neoI = (st, n) => { let i = n * 0.001; (st.px || []).forEach(c => { i += (c[0] + c[1] + c[2]) / 255 * 0.02; }); return i; };
const neoDot = (x, y, c, r = 13) => { const m = c ? Math.max(c[0], c[1], c[2]) : 0, k = m ? 255 / m : 0, col = m ? `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})` : '', a = m ? Math.pow(m / 255, 0.45) : 0;
  return `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx="2" fill="#f4f2ec" stroke="#9c9a92" stroke-width=".8"/><circle cx="${x}" cy="${y}" r="${r * .72}" fill="#e8e4d6" stroke="#c9c3ae"/>`
    + `<rect x="${x - 3}" y="${y - 4}" width="6" height="8" fill="#3a3a3a" opacity=".35"/>` + (m ? `<circle cx="${x}" cy="${y}" r="${r * 1.9}" fill="${col}" opacity="${(a * .45).toFixed(3)}"/><circle cx="${x}" cy="${y}" r="${r * .75}" fill="${col}" opacity="${(.35 + .65 * a).toFixed(3)}"/>` : ''); };
const neo = (kind, n, ring) => {
  const R = ring ? (n === 12 ? 95 : 120) : 0, box = ring ? { x: 27 - R - 26, y: -2 * R - 62, w: 2 * R + 52, h: 2 * R + 66 } : { x: -22, y: -62, w: n * 47 + 8, h: 66 };
  reg(kind, { name: ring ? `Anillo NeoPixel ${n} LED` : `Tira NeoPixel ${n} LED`, group: 'Actuadores', neo: n,
    desc: `${ring ? 'Anillo' : 'Tira'} de ${n} LED RGB direccionables WS2812B («NeoPixel»). Patas: GND, DIN (datos) y 5V. Alimentación 3,5–5,3 V; cada LED gasta hasta 60 mA en blanco a plena potencia (${n * 60} mA en total: más de lo que da un pin de 5 V alimentado por USB si lo pones todo al máximo). Se controla con un solo pin y la librería Adafruit_NeoPixel. Recomendado: una resistencia de 300–500 Ω en serie con DIN y un condensador de 1000 µF entre 5V y GND. GND tiene que ser común con la placa. Con el ESP32 (3,3 V) los datos quedan por debajo del nivel alto que pide el WS2812B a 5 V (0,7·VDD = 3,5 V): suele funcionar, pero lo correcto es un adaptador de nivel.`,
    pins: [{ n: 'GND', dx: 0 }, { n: 'DIN', dx: 1 }, { n: '5V', dx: 2 }], box, stim: [], maxV: 6,
    model(s, p) { const st = p.st; if (!pwr(p, s, 2, 0, 3.5, 5.6, Math.max(0.001, neoI(st, n)))) return; st.mA = neoI(st, n) * 1000; },
    readout: (it, sv) => { const st = statsOf(sv); if (st.ok === false) return 'sin alimentación válida (5V entre 3,5 y 5,3 V, y GND a masa)';
      const on = (st.px || []).filter(c => c[0] + c[1] + c[2] > 0).length; return `${on} de ${n} LED encendidos · ${Math.round(st.mA || n)} mA` + (st.lvl ? '\n⚠ datos a 3,3 V con el WS2812B a 5 V: por debajo del nivel alto mínimo (3,5 V)' : '') + (st.shown ? '' : '\naún no ha recibido datos (strip.show())'); },
    draw(it, sv) { const st = statsOf(sv), px = st.ok === false ? [] : (st.px || []);
      if (!ring) { let h = `<rect x="-20" y="-60" width="${n * 47 + 4}" height="56" rx="4" fill="#1c1d1f" stroke="#000"/>`;
        for (let i = 0; i < n; i++) h += neoDot(4 + i * 47 + 20, -36, px[i]) + `<text x="${4 + i * 47 + 20}" y="-10" font-size="6" fill="#8b8f93" text-anchor="middle">${i}</text>`;
        return h + `<text x="${n * 47 - 14}" y="-50" font-size="6.5" fill="#c9cdd1" text-anchor="end">WS2812B · DIN →</text>${pinsSvg(this, true, '#c9cdd1', -14)}`; }
      const cx = 18, cy = -R - 40; let h = `<circle cx="${cx}" cy="${cy}" r="${R + 22}" fill="#1c1d1f" stroke="#000"/><circle cx="${cx}" cy="${cy}" r="${R - 22}" fill="#f3f1e8" stroke="#000"/><path d="M-4,-6 V${cy + R - 8} M18,-6 V${cy + R - 8} M40,-6 V${cy + R - 8}" stroke="#2d2f31" stroke-width="12"/>`;
      for (let i = 0; i < n; i++) { const a = Math.PI / 2 + i * 2 * Math.PI / n, x = cx + R * Math.cos(a) * -1, y = cy + R * Math.sin(a); h += neoDot(x, y, px[i], 12) + `<text x="${cx + (R - 32) * Math.cos(a) * -1}" y="${cy + (R - 32) * Math.sin(a) + 2}" font-size="7" fill="#6b6f73" text-anchor="middle">${i}</text>`; }
      return h + `<text x="${cx}" y="${cy + 4}" font-size="9" font-weight="700" fill="#4b4f53" text-anchor="middle">WS2812B ×${n}</text>${pinsSvg(this, true, '#c9cdd1', -14)}`; } });
  if (SUP) SUP[kind] = [2, 0, 6, 1];
};
neo('NEO8', 8, false); neo('NEO12', 12, true); neo('NEO16', 16, true);

/* ---------- LCD HD44780 con adaptador I²C PCF8574 ----------
   El adaptador lleva resistencias de pull-up de 4,7 kΩ en SDA y SCL, un trimmer de contraste y un puente para la retroiluminación.
   La memoria de la pantalla (DDRAM, 80 caracteres) vive en la pieza: si el programa escribe y la pantalla no está conectada, no se ve nada. */
const ROM = (b) => b === 92 ? '¥' : b === 126 ? '→' : b === 127 ? '←' : b === 223 ? '°' : b === 228 ? 'μ' : b === 244 ? 'Ω' : b === 255 ? '█' : b === 165 ? '·' : b >= 32 && b < 126 ? String.fromCharCode(b) : '▒';
const lcd = (kind, cols, rows) => {
  const CW = 28, CH = 42, W = cols * CW + (cols > 16 ? 134 : 120), H = rows * CH + (rows > 2 ? 257 : 170);   // tamaño real: 80×36 mm (16×2) y 98×60 mm (20×4)
  reg(kind, { name: `LCD ${cols}×${rows} I²C`, group: 'Actuadores', i2c: { sda: 2, scl: 3 }, lcd: { cols, rows },
    desc: `Pantalla LCD de ${cols}×${rows} caracteres (controlador HD44780) con adaptador I²C PCF8574 soldado detrás. Patas: GND, VCC, SDA y SCL. Alimentación 5 V (a 3,3 V apenas se ve). Dirección 0x27 (0x3F en los adaptadores PCF8574A). Librería LiquidCrystal_I2C: LiquidCrystal_I2C lcd(0x27, ${cols}, ${rows}); lcd.init(); lcd.backlight(); lcd.print(...). Sin lcd.backlight() la luz de fondo queda apagada. Ajusta el contraste en la barra de sensores (el trimmer azul del adaptador): muy bajo no se ve nada y muy alto salen rectángulos. Antes de inicializarla, la primera línea muestra rectángulos. Solo tiene los caracteres ASCII y algunos japoneses: «ñ», «á» o «°» escritos tal cual salen como símbolos raros (el grado es lcd.write(223)); con createChar puedes definir 8 caracteres propios. SDA = A4 y SCL = A5 en el UNO; GPIO8/GPIO9 en el ESP32-S3.`,
    pins: [{ n: 'GND', dx: 0 }, { n: 'VCC', dx: 1 }, { n: 'SDA', dx: 2 }, { n: 'SCL', dx: 3 }], box: { x: -26, y: -H - 8, w: W + 12, h: H + 12 }, maxV: 6,
    stim: [{ k: 'con', label: 'Contraste (trimmer)', unit: '%', min: 0, max: 100, step: 1, def: 55 }],
    props: [{ k: 'addr', label: 'Dirección I²C', opts: ['0x27', '0x3F'], def: '0x27' }],
    model(s, p) { const st = p.st; if (!pwr(p, s, 1, 0, 2.5, 5.6, st.lcd && st.lcd.bl ? 0.025 : 0.003)) return; const vc = st.vcc;
      drv(p, 2, V(s, p, 1), 4700); drv(p, 3, V(s, p, 1), 4700); st.addr = parseInt(p.o.addr, 16) || 0x27; st.weak = vc < 4.2; },
    readout: (it, sv) => { const st = statsOf(sv), L = st.lcd; if (st.ok === false) return 'sin alimentación válida (VCC a 5 V y GND a masa)';
      return `dirección I²C ${it.o.addr}` + (!L || !L.init ? ' · sin inicializar (lcd.init())' : (L.bl ? ' · luz de fondo encendida' : ' · luz de fondo APAGADA (lcd.backlight())')) + (st.weak ? '\n⚠ a ' + fx(st.vcc) + ' V el contraste es muy débil: alimenta la pantalla a 5 V' : ''); },
    draw(it, sv) { const st = statsOf(sv), L = st.ok === false ? null : st.lcd, pw = st.ok !== false && st.vcc > 2.5, bl = !!(L && L.bl) && pw;
      let con = (+it.stim.con || 0) - (st.weak ? 40 : 0); const ink = !pw ? 0 : con < 15 ? 0 : con > 88 ? 1 : clamp((con - 15) / 35, 0, 1), ghost = !pw ? 0 : clamp((con - 70) / 18, 0, 1);
      const x0 = (W - cols * CW) / 2 - 18, y0 = -H - 4 + (H - rows * CH) / 2 - 6, bg = bl ? '#9fd12f' : pw ? '#6f8f25' : '#5d6b45', fg = bl ? '#1d3a0a' : '#22300c';
      let h = `<rect x="-22" y="${-H - 4}" width="${W + 4}" height="${H}" rx="4" fill="#1f6b3a" stroke="#0e3b1f"/>${hole(-10, -H + 8)}${hole(W - 30, -H + 8)}${hole(-10, -18)}${hole(W - 30, -18)}
        <rect x="${x0 - 8}" y="${y0 - 12}" width="${cols * CW + 16}" height="${rows * CH + 22}" rx="2" fill="#111"/><rect x="${x0 - 4}" y="${y0 - 8}" width="${cols * CW + 8}" height="${rows * CH + 14}" fill="${bg}"/>`;
      if (bl) h += `<rect x="${x0 - 4}" y="${y0 - 8}" width="${cols * CW + 8}" height="${rows * CH + 14}" fill="#e9ff8a" opacity=".25"/>`;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = x0 + c * CW, y = y0 + r * CH;
        h += `<rect x="${x + 1}" y="${y}" width="${CW - 4}" height="${CH - 6}" fill="${fg}" opacity="${(0.07 + ghost * 0.75).toFixed(2)}"/>`;
        if (!L || ink <= 0) continue;
        let code; if (!L.init) code = (r === 0 || r === 2) ? 255 : 32; else if (!L.on) code = 32; else { const ln = r === 0 ? 0 : r === 1 ? 1 : r === 2 ? 0 : 1, off = r >= 2 ? cols : 0; code = L.dd[ln * 40 + ((c + off + L.sh) % 40 + 40) % 40]; }
        if (code < 16 && L.init) { const g = L.cg[code & 7] || []; for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 5; xx++) if ((g[yy] >> (4 - xx)) & 1) h += `<rect x="${x + 1 + xx * 4.8}" y="${y + yy * 4.5}" width="4.3" height="4" fill="${fg}" opacity="${ink.toFixed(2)}"/>`; }
        else if (code === 255) h += `<rect x="${x + 1}" y="${y}" width="${CW - 4}" height="${CH - 6}" fill="${fg}" opacity="${ink.toFixed(2)}"/>`;
        else if (code !== 32) h += `<text x="${x + CW / 2 - 1}" y="${y + CH - 12}" font-family="'Courier New',monospace" font-size="33" font-weight="700" text-anchor="middle" fill="${fg}" opacity="${ink.toFixed(2)}">${esc(ROM(code))}</text>`;
        if (L.init && L.on && L.cx === c && L.cy === r) { if (L.cur) h += `<rect x="${x + 1}" y="${y + CH - 10}" width="${CW - 4}" height="3" fill="${fg}" opacity="${ink.toFixed(2)}"/>`; if (L.blink && Math.floor(Date.now() / 500) % 2) h += `<rect x="${x + 1}" y="${y}" width="${CW - 4}" height="${CH - 6}" fill="${fg}" opacity="${(ink * .8).toFixed(2)}"/>`; } }
      return h + `<rect x="2" y="-30" width="64" height="22" rx="2" fill="#20232a"/><text x="34" y="-16" font-size="7" fill="#9aa0a6" text-anchor="middle">PCF8574 · ${esc(it.o.addr)}</text><rect x="${W - 120}" y="-30" width="18" height="18" fill="#2f66b3" stroke="#18407a"/><circle cx="${W - 111}" cy="-21" r="5" fill="#d9dde0" transform="rotate(${it.stim.con * 2.7} ${W - 111} -21)"/>${pinsSvg(this, true, '#e7f3ea', -9)}`; } });
  if (SUP) SUP[kind] = [1, 0, 6, 1];
};
lcd('LCD1602', 16, 2); lcd('LCD2004', 20, 4);

/* ---------- encoder rotativo KY-040 ----------
   Dos contactos (A = CLK, B = DT) que se cierran contra GND desfasados un cuarto de ciclo: en el sentido horario A cambia antes que B.
   En cada punto de enclavamiento (detent) los dos quedan abiertos (a nivel alto por las resistencias de 10 kΩ del módulo).
   El pulsador SW une SW con GND y no tiene resistencia de pull-up en el módulo: usa INPUT_PULLUP. */
const SEQ = [[1, 0], [1, 1], [0, 1], [0, 0]];   // contactos cerrados (A, B) al girar a la derecha desde el reposo
reg('ENC', { name: 'Encoder rotativo KY-040', group: 'Sensores',
  desc: 'Encoder rotativo incremental con pulsador (KY-040, 20 pasos por vuelta). Patas: CLK (A), DT (B), SW (pulsador), + y GND. CLK y DT tienen resistencias de pull-up de 10 kΩ en el módulo (conecta + a 5 V o 3,3 V); SW no: usa INPUT_PULLUP. Al girar a la derecha, CLK baja antes que DT; a la izquierda, DT antes que CLK. Lectura típica: cuando CLK cambia, si DT es distinto de CLK has girado a la derecha. Mientras simulas, usa los botones de la barra de sensores (cada clic es un paso).',
  pins: [{ n: 'CLK', dx: 0 }, { n: 'DT', dx: 1 }, { n: 'SW', dx: 2 }, { n: '+', dx: 3 }, { n: 'GND', dx: 4 }], box: { x: -26, y: -150, w: 124, h: 154 },
  stim: [{ k: 'ccw', label: '↺ Izquierda', type: 'btn' }, { k: 'cw', label: '↻ Derecha', type: 'btn' }, { k: 'cw5', label: '↻ ×5', type: 'btn' }, { k: 'sw', label: 'Pulsar el eje', type: 'bool', def: 0 }],
  model(s, p) { const st = p.st, t = s.t; st.q = st.q || []; st.pos = st.pos || 0;
    if (p.stim.cw) { p.stim.cw = 0; st.q.push(1); } if (p.stim.ccw) { p.stim.ccw = 0; st.q.push(-1); } if (p.stim.cw5) { p.stim.cw5 = 0; for (let i = 0; i < 5; i++) st.q.push(1); }
    if (!st.dir && st.q.length) { st.dir = st.q.shift(); st.ph = 0; st.tn = t + 0.002; }
    if (st.dir && t >= st.tn) { st.ph++; st.tn = t + 0.002; if (st.ph >= 4) { st.pos += st.dir; st.dir = 0; } }
    let a = 0, b = 0; if (st.dir) { const q = SEQ[st.ph]; a = st.dir > 0 ? q[0] : q[1]; b = st.dir > 0 ? q[1] : q[0]; }
    st.a = a; st.b = b; lnk(p, 0, 3, 1e-4); lnk(p, 1, 3, 1e-4);
    if (a) lnk(p, 0, 4, 1); if (b) lnk(p, 1, 4, 1); if (p.stim.sw) lnk(p, 2, 4, 1); },
  readout: (it, sv) => { const st = statsOf(sv); return `posición ${st.pos || 0} pasos` + (it.stim.sw ? ' · pulsado' : ''); },
  draw(it, sv) { const st = statsOf(sv), ang = ((st.pos || 0) * 18 + (st.dir ? st.dir * st.ph * 4.5 : 0));
    return `<rect x="-22" y="-146" width="116" height="140" rx="4" fill="#1b2a3a" stroke="#0b141d"/>${hole(-10, -134)}${hole(82, -134)}
      <rect x="6" y="-120" width="60" height="60" rx="3" fill="#bfc3c7" stroke="#6d7276"/><circle cx="36" cy="-90" r="26" fill="#2b2e31" stroke="#000"/>
      <g transform="rotate(${ang} 36 -90)"><circle cx="36" cy="-90" r="20" fill="#3a3e42" stroke="#111"/>${Array.from({ length: 20 }, (_, i) => `<line x1="36" y1="-110" x2="36" y2="-106" stroke="#777" transform="rotate(${i * 18} 36 -90)"/>`).join('')}<path d="M36,-90 m-9,-4 h18 v8 h-18 z" fill="#c8ccd0"/><rect x="34.5" y="-106" width="3" height="10" fill="#f2efe4"/></g>
      ${it.stim.sw ? '<circle cx="36" cy="-90" r="7" fill="#e0432f" opacity=".7"/>' : ''}<text x="36" y="-26" font-size="10" font-weight="700" fill="#dbe7f2" text-anchor="middle">KY-040</text>${pinsSvg(this, true, '#dbe7f2', -14)}`; } });
if (SUP) SUP.ENC = [3, 4, 6, 0];

/* ---------- relojes de tiempo real DS1307 y DS3231 (I²C, 0x68) ----------
   La hora se guarda en la pieza como segundos desde 1970 (hora local, igual que RTClib). «Con pila y en hora» arranca con la hora del
   ordenador; «Sin pila» arranca el 1/1/2000 a las 0:00 y, en el DS1307, parado hasta que el programa haga rtc.adjust(). */
const rtc = (kind, o) => {
  reg(kind, { name: o.name, group: 'Sensores', i2c: { sda: o.sda, scl: o.scl }, rtc: kind === 'RTC3231' ? 3231 : 1307,
    desc: o.desc, pins: o.pins.map((n, dx) => ({ n, dx })), box: { x: -26, y: -150, w: o.pins.length * P + 34, h: 154 }, maxV: 6,
    stim: kind === 'RTC3231' ? [{ k: 'temp', label: 'Temperatura', unit: '°C', min: -20, max: 70, step: 0.25, def: 22 }] : [],
    props: [{ k: 'pila', label: 'Pila CR2032', opts: ['Con pila y en hora', 'Sin pila (sin poner en hora)'], def: 'Con pila y en hora' }],
    model(s, p) { const st = p.st; if (!pwr(p, s, o.vcc, o.gnd, o.lo, 5.6, 0.0015)) return; drv(p, o.sda, V(s, p, o.vcc), 4700); drv(p, o.scl, V(s, p, o.vcc), 4700); st.addr = 0x68;
      if (st.epoch === undefined) { const on = !/^Sin/.test(p.o.pila || ''), now = new Date(); st.epoch = on ? Math.floor(now.getTime() / 1000 - now.getTimezoneOffset() * 60) - s.t : 946684800 - s.t; st.halt = !on && kind === 'RTC1307'; st.osf = !on; }
      st.t = s.t; st.temp = p.stim.temp; },
    readout: (it, sv) => { const st = statsOf(sv); if (st.ok === false) return `sin alimentación válida (VCC ${kind === 'RTC1307' ? 'a 5 V: el DS1307 no funciona a 3,3 V' : 'entre 2,3 y 5,5 V'}, y GND a masa)`;
      if (st.epoch === undefined) return ''; const sec = st.halt ? (st.hs === undefined ? 946684800 : st.hs) : st.epoch + st.t + 1e-6, d = new Date(sec * 1000);
      const p2 = (x) => String(x).padStart(2, '0'); return `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}` + (st.halt ? ' · PARADO (rtc.adjust() lo pone en marcha)' : '') + ' · I²C 0x68'; },
    draw(it, sv) { return `<rect x="-22" y="-146" width="${o.pins.length * P + 26}" height="140" rx="4" fill="${o.col}" stroke="#0b141d"/>${hole(-10, -134)}${hole(o.pins.length * P - 8, -134)}
      ${chip(o.pins.length * P / 2 - 30, -118, 34, 22, kind === 'RTC3231' ? 'DS3231' : 'DS1307')}<circle cx="${o.pins.length * P / 2 + 30}" cy="-90" r="24" fill="#c9ccd0" stroke="#7b8085"/><text x="${o.pins.length * P / 2 + 30}" y="-87" font-size="7" text-anchor="middle" fill="#555">${/^Sin/.test(it.o.pila || '') ? 'sin pila' : 'CR2032'}</text>
      ${smd(-4, -70, 11, 6)}${smd(14, -70, 11, 6)}<text x="${o.pins.length * P / 2 - 6}" y="-34" font-size="10" font-weight="700" fill="#e7f0fc" text-anchor="middle">${esc(o.label)}</text>${pinsSvg(this, true, '#e7f0fc', -14)}`; } });
  if (SUP) SUP[kind] = [o.vcc, o.gnd, 6, 1];
};
rtc('RTC1307', { name: 'Reloj RTC DS1307 (I²C)', label: 'Tiny RTC', col: '#1f4f8f', pins: ['SQ', 'DS', 'SCL', 'SDA', 'VCC', 'GND', 'BAT'], sda: 3, scl: 2, vcc: 4, gnd: 5, lo: 4.4,
  desc: 'Módulo Tiny RTC con el reloj DS1307 (I²C, dirección 0x68; lleva además una EEPROM 24C32 en 0x50). Patas: SQ, DS, SCL, SDA, VCC, GND, BAT. Necesita 5 V (de 4,5 a 5,5 V): a 3,3 V no responde. Con pila CR2032 conserva la hora sin alimentación. Sin poner en hora está PARADO: rtc.isrunning() devuelve false hasta que haces rtc.adjust(DateTime(F(__DATE__), F(__TIME__))). Deriva típica: ±20 ppm (≈1 min al mes). Librería RTClib: RTC_DS1307 rtc; rtc.begin(); DateTime ahora = rtc.now(); ahora.hour()…' });
rtc('RTC3231', { name: 'Reloj RTC DS3231 (I²C)', label: 'DS3231 ZS-042', col: '#0d6b8a', pins: ['32K', 'SQW', 'SCL', 'SDA', 'VCC', 'GND'], sda: 3, scl: 2, vcc: 4, gnd: 5, lo: 2.2,
  desc: 'Módulo ZS-042 con el reloj DS3231 (I²C, dirección 0x68, la misma que el MPU6050: no pueden ir en el mismo bus). Patas: 32K, SQW, SCL, SDA, VCC, GND. Funciona de 2,3 a 5,5 V. Oscilador compensado en temperatura (±2 ppm, ≈1 min al año) y termómetro interno: rtc.getTemperature() en pasos de 0,25 °C. Si se quedó sin alimentación y sin pila, rtc.lostPower() devuelve true: ponlo en hora con rtc.adjust(...). Librería RTClib: RTC_DS3231 rtc;' });
})(typeof window !== 'undefined' ? window : globalThis);
