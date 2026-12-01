/* Lado del programa para el pod eXploraVTOL: puertos serie (Serial1/Serial2, SoftwareSerial), tarjeta SD, I²C directo (SCD4x, MS4525DO, BME280)
   y librerías (Adafruit_BME280, SCD4x, Ms4525do, TinyGPSPlus, PMS, Adafruit_PM25AQI). Se engancha a mcu.js mediante M.pre y M.rhook. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.McuCtl) return;
const CAT = () => root.SensCat.CAT, VT = () => root.VT;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const bytesOf = (s) => Array.from(String(s), c => c.charCodeAt(0) & 255);

/* ---------- reescritura del código C++ antes de transpilar ---------- */
function matchP(s, i) { let d = 0; for (; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')') { d--; if (d === 0) return i; } } return -1; }
function splitArgs(a) { const r = []; let d = 0, cur = ''; for (const c of a) { if (c === '(' || c === '[' || c === '{') d++; else if (c === ')' || c === ']' || c === '}') d--; if (c === ',' && d === 0) { r.push(cur); cur = ''; } else cur += c; } if (cur.trim() || r.length) r.push(cur); return r.map(x => x.trim()); }
const REFS = { readMeasurement: [3, [0, 1, 2]], getDataReadyStatus: [1, [0]], getDataReadyFlag: [1, [0]], getSerialNumber: [3, [0, 1, 2]], errorToString: [3, [1]] };
function refCalls(code) { const re = /\b(\w+)\.(readMeasurement|getDataReadyStatus|getDataReadyFlag|getSerialNumber|errorToString)\s*\(/g; let m, out = '', last = 0;
  while ((m = re.exec(code))) { const o = m.index + m[0].length - 1, c = matchP(code, o); if (c < 0) break; const args = splitArgs(code.slice(o + 1, c)), def = REFS[m[2]]; if (args.length !== def[0]) { continue; }
    const refs = def[1].map(i => args[i].replace(/^&\s*/, '')); if (!refs.every(r => /^\w+$/.test(r))) continue;
    const keep = args.filter((a, i) => def[1].indexOf(i) < 0);
    out += code.slice(last, m.index) + `((__r) => { ${refs.map((r, i) => `${r} = __r[${i + 1}];`).join(' ')} return __r[0]; })(${m[1]}.__r_${m[2]}(${keep.join(', ')}))`; last = c + 1; re.lastIndex = c + 1; }
  return out + code.slice(last); }
M.pre.push((code) => {
  code = code.replace(/\bHardwareSerial\s+(\w+)\s*\(\s*(\d)\s*\)\s*;/g, 'const $1 = Serial$2;');
  code = code.replace(/\bSoftwareSerial\s+(\w+)\s*\(([^)]*)\)\s*;/g, 'const $1 = __sws($2);');
  code = code.replace(/\bFile\s+(\w+)\s*(=|;)/g, 'let $1 $2');
  code = code.replace(/\bAdafruit_BME280\s+(\w+)\s*(?:\([^;]*\))?\s*;/g, 'const $1 = __bme();');
  code = code.replace(/\b(?:SensirionI2[cC]Scd4x|SCD4x|Adafruit_SCD4x)\s+(\w+)\s*(?:\([^;]*\))?\s*;/g, 'const $1 = __scd();');
  code = code.replace(/\bMs4525do\s+(\w+)\s*;/g, 'const $1 = __ms45();');
  code = code.replace(/\bTinyGPSPlus\s+(\w+)\s*;/g, 'const $1 = __tgps();').replace(/\bTinyGPSPlus::distanceBetween/g, '__gpsDist').replace(/\bTinyGPSPlus::courseTo/g, '__gpsCourse').replace(/\bTinyGPSPlus::cardinal/g, '__gpsCard');
  code = code.replace(/\bPMS\s+(\w+)\s*\(([^)]*)\)\s*;/g, 'const $1 = __pms($2);').replace(/\bPMS::DATA\s+(\w+)\s*;/g, 'let $1 = {};');
  code = code.replace(/\bAdafruit_PM25AQI\s+(\w+)\s*(?:=\s*Adafruit_PM25AQI\s*\(\s*\))?\s*;/g, 'const $1 = __pm25aqi();').replace(/\bPM25_AQI_Data\s+(\w+)\s*;/g, 'let $1 = {};');
  code = code.replace(/\bmemcpy\s*\(\s*&?\s*(\w+)\s*,\s*&?\s*(\w+)\s*,\s*(?:4|sizeof\s*\(\s*float\s*\))\s*\)\s*;/g, '$1 = __f2u($2);');
  code = refCalls(code);
  code = code.replace(/\b(\w+)\.(stopPeriodicMeasurement|wakeUp|reinit|performSelfTest)\s*\(/g, 'yield* $1.$2(');
  return code; });

/* ---------- utilidades ---------- */
const crc8 = (a, b) => { let c = 0xFF; [a, b].forEach(x => { c ^= x; for (let i = 0; i < 8; i++) c = (c & 0x80) ? ((c << 1) ^ 0x31) & 0xFF : (c << 1) & 0xFF; }); return c; };
const wordc = (w) => [(w >> 8) & 255, w & 255, crc8((w >> 8) & 255, w & 255)];
const f2u = (x) => { const v = new DataView(new ArrayBuffer(4)); v.setFloat32(0, x, true); return v.getUint32(0, true); };
const haversine = (a, b, c, d) => { const R = 6372795, r = Math.PI / 180, p = (c - a) * r, l = (d - b) * r, h = Math.sin(p / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(l / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

/* ---------- SCD4x: máquina de estados compartida por I²C directo y por la librería ---------- */
const scState = (d) => (d.st.sc = d.st.sc || { mode: 'idle', t0: 0, cons: 0 });
const scReady = (d, t) => { const sc = scState(d); if (sc.mode === 'periodic') return Math.floor((t - sc.t0) / 5) > sc.cons; if (sc.mode === 'single') return t - sc.t0 >= 5 && !sc.done; return false; };
const scConsume = (d, t) => { const sc = scState(d); if (sc.mode === 'periodic') sc.cons = Math.floor((t - sc.t0) / 5); else { sc.done = true; sc.mode = 'idle'; } const m = d.st.m, s = { t }; const n = VT().nz(s, 11, 6);
  return { co2: Math.round(clamp(m.co2 + n, 400, d.o.mod === 'SCD40' ? 40000 : 40000)), T: Math.round((m.T + VT().nz(s, 12, 0.05)) * 100) / 100, RH: Math.round((m.RH + VT().nz(s, 13, 0.3)) * 10) / 10 }; };
const scCmd = (d, cmd, t) => { const sc = scState(d), scd41 = d.o.mod !== 'SCD40';
  if (cmd === 0x21B1) { if (sc.mode !== 'periodic') { sc.mode = 'periodic'; sc.t0 = t; sc.cons = 0; } return 0; } if (cmd === 0x3F86) { sc.mode = 'idle'; return 0; }
  if (cmd === 0x219D && scd41) { if (sc.mode === 'periodic') return 1; sc.mode = 'single'; sc.t0 = t; sc.done = false; return 0; } if (cmd === 0x2196 && scd41) { if (sc.mode === 'periodic') return 1; sc.mode = 'single'; sc.t0 = t - 4.95; sc.done = false; return 0; }
  if (cmd === 0x3646) { sc.mode = 'idle'; return 0; } return 0; };

CAT().SCD4X.wr = (d, b, me) => { if (b.length < 2) { d.st.ptr = b[0]; return; } const cmd = (b[0] << 8) | b[1], sc = scState(d); sc.last = cmd; scCmd(d, cmd, me.sim.t); };
CAT().SCD4X.rd = (d, n, me) => { const sc = scState(d), t = me.sim.t; let out = [];
  if (sc.last === 0xE4B8) out = wordc(scReady(d, t) ? 0x8006 : 0x8000); else if (sc.last === 0xEC05) { if (!scReady(d, t)) return []; const r = scConsume(d, t); out = wordc(r.co2).concat(wordc(Math.round((r.T + 45) * 65535 / 175)), wordc(Math.round(r.RH * 65535 / 100))); }
  else if (sc.last === 0x3682) out = wordc(0x4F21).concat(wordc(0xA3B2), wordc(0x1C57)); else if (sc.last === 0x202F) out = wordc(d.o.mod === 'SCD40' ? 0x0440 : 0x1440); else if (sc.last === 0x3639) out = wordc(0); else out = wordc(0);
  return out.slice(0, n); };

/* ---------- MS4525DO: 4 bytes (estado + 14 bits de presión + 11 bits de temperatura) ---------- */
const ms45raw = (d) => { const st = d.st, fs = st.fs, pm = fs > 10000 ? 5 : 1, psi = (st.dpm || 0) / 6894.757; const pc = clamp(Math.round(1638 + (psi + pm) / (2 * pm) * 13107), 0, 16383), tc = clamp(Math.round(((st.T || 20) + 50) / 200 * 2047), 0, 2047); return { pc, tc, pm }; };
CAT().MS4525DO.rd = (d, n) => { const r = ms45raw(d); return [(r.pc >> 8) & 0x3F, r.pc & 255, (r.tc >> 3) & 255, (r.tc & 7) << 5].slice(0, n); };
CAT().BME280.rd = (d, n) => { const out = []; let p = d.st.ptr || 0; for (let i = 0; i < n; i++, p++) out.push(p === 0xD0 ? 0x60 : 0); d.st.ptr = p; return out; };

const P = M.McuCtl.prototype, oRead = P.devRead, oWrite = P.devWrite;
P.devRead = function (d, n) { const c = CAT()[d.kind]; if (c && c.rd) return c.rd(d, n, this); return oRead.call(this, d, n); };
P.devWrite = function (d, b) { const c = CAT()[d.kind]; if (c && c.wr) return c.wr(d, b, this); return oWrite.call(this, d, b); };

/* ---------- puertos serie ---------- */
P.uartPeers = function (port) { const sim = this.sim; if (!sim) return { from: [], to: [] }; if (port.cs === sim) return port.peers; const cat = CAT(), from = [], to = [];
  const nrx = port.rx >= 0 ? this.nodeOf(port.rx) : null, ntx = port.tx >= 0 ? this.nodeOf(port.tx) : null;
  for (const q of sim.parts) { if (q.type !== 'SENS') continue; const u = cat[q.kind] && cat[q.kind].uart; if (!u) continue; const pt = q.pins[u.tx], pr = q.pins[u.rx];
    if (nrx != null && pt != null && pt === nrx) from.push([q, u]); if (ntx != null && pr != null && pr === ntx) to.push([q, u]); if ((nrx != null && pr != null && pr === nrx) || (ntx != null && pt != null && pt === ntx)) q.st.cross = true; }
  port.cs = sim; port.peers = { from, to }; return port.peers; };
P.uartPump = function () { const sim = this.sim; if (!sim) return; for (const pt of this.uarts) { if (!pt.begun) continue; pt.fill(); const pe = this.uartPeers(pt);
  for (const [q, u] of pe.from) { if (!q.st.ok) continue; const pb = u.baudOf ? u.baudOf(q) : u.baud; u.pump && u.pump(q, sim, (bytes) => pt.push(bytes, sim.t, pb)); } } };
const oSample = P.sample;
P.sample = function (levels, t, sim) { const r = oSample.call(this, levels, t, sim); if (this.uarts && this.uarts.length) this.uartPump(); return r; };

/* ---------- ganchos sobre el entorno de ejecución del programa ---------- */
M.rhook.push((R, me) => {
  const ESP = me.board !== 'UNO', sprintf = M.sprintf; me.uarts = [];
  const now = () => me.sim ? me.sim.t : 0;
  const mkPort = (rx0, tx0, soft) => {
    const pt = { rx: rx0, tx: tx0, baud: 0, begun: false, pend: [], ph: 0, buf: [], nf: 0, cap: 256, tmo: 1000, cs: null };
    pt.fill = () => { const t = now(); while (pt.ph < pt.pend.length && pt.pend[pt.ph][0] <= t) { if (pt.buf.length < pt.cap) pt.buf.push(pt.pend[pt.ph][1]); pt.ph++; } if (pt.ph > 512) { pt.pend.splice(0, pt.ph); pt.ph = 0; } };
    pt.push = (bytes, t0, pb) => { const bad = pb !== pt.baud; let t = Math.max(pt.nf, t0); for (const b of bytes) { t += 10 / (pt.baud || 9600); pt.pend.push([t, bad ? ((Math.random() * 256) | 0) : b]); } pt.nf = t; };
    pt.send = (bytes) => { if (!pt.begun || !me.sim) return; const pe = me.uartPeers(pt); for (const [q, u] of pe.to) { if (!u.onrx) continue; for (const b of bytes) u.onrx(q, b & 255, me.sim, pt.baud); } };
    me.uarts.push(pt);
    const str = (x, b) => bytesOf(me.fmt(x, b));
    const o = { begin: (baud, cfg, rx, tx) => { pt.baud = baud || 9600; if (typeof rx === 'number' && rx >= 0) pt.rx = rx; if (typeof tx === 'number' && tx >= 0) pt.tx = tx; pt.begun = true; pt.cs = null; if (pt.tx >= 0) { me.pm[pt.tx] = 1; me.out[pt.tx] = 1; delete me.pwm[pt.tx]; } if (pt.rx >= 0) me.pm[pt.rx] = 0; },
      end: () => { pt.begun = false; }, setPins: (rx, tx) => { pt.rx = rx; pt.tx = tx; pt.cs = null; if (pt.begun && pt.tx >= 0) { me.pm[pt.tx] = 1; me.out[pt.tx] = 1; } }, updateBaudRate: (b) => { pt.baud = b; }, baudRate: () => pt.baud, setTimeout: (ms) => { pt.tmo = ms; },
      setRxBufferSize: (n) => { pt.cap = n; return n; }, setTxBufferSize: () => 0, availableForWrite: () => 128, listen: () => true, stopListening: () => true, isListening: () => true, overflow: () => false, flush: () => { },
      available: () => { pt.fill(); return pt.buf.length; }, read: () => { pt.fill(); return pt.buf.length ? pt.buf.shift() : -1; }, peek: () => { pt.fill(); return pt.buf.length ? pt.buf[0] : -1; },
      write: (x, n) => { const b = typeof x === 'number' ? [x & 255] : Array.isArray(x) ? x.slice(0, n === undefined ? x.length : n).map(v => (typeof v === 'string' ? v.charCodeAt(0) : v) & 255) : bytesOf(x); pt.send(b); return b.length; },
      print: (x, b) => { const q = str(x, b); pt.send(q); return q.length; }, println: (x, b) => { const q = (x === undefined ? [] : str(x, b)).concat([13, 10]); pt.send(q); return q.length; }, printf: (f, ...a) => { const q = bytesOf(sprintf(f, ...a)); pt.send(q); return q.length; },
      readString: () => { pt.fill(); const r = String.fromCharCode(...pt.buf); pt.buf.length = 0; return r; },
      readStringUntil: (c) => { pt.fill(); const t = typeof c === 'number' ? c : String(c).charCodeAt(0); let r = ''; while (pt.buf.length) { const b = pt.buf.shift(); if (b === t) break; r += String.fromCharCode(b); } return r; },
      readBytes: (buf, n) => { pt.fill(); let i = 0; for (; i < n && pt.buf.length; i++) buf[i] = pt.buf.shift(); return i; }, parseInt: () => { pt.fill(); let s = ''; while (pt.buf.length && !/[-\d]/.test(String.fromCharCode(pt.buf[0]))) pt.buf.shift(); while (pt.buf.length && /[-\d]/.test(String.fromCharCode(pt.buf[0]))) s += String.fromCharCode(pt.buf.shift()); return parseInt(s) || 0; } };
    return o; };
  Object.assign(R, { SERIAL_8N1: 0x800001c, SERIAL_8N2: 0x800003c, SERIAL_7N1: 0x8000014, SERIAL_8E1: 0x800001e, SERIAL_8O1: 0x800001f, __f2u: f2u, __gpsDist: haversine, __gpsCourse: (a, b, c, d) => { const r = Math.PI / 180, dl = (d - b) * r, x = Math.sin(dl) * Math.cos(c * r), y = Math.cos(a * r) * Math.sin(c * r) - Math.sin(a * r) * Math.cos(c * r) * Math.cos(dl); return (Math.atan2(x, y) / r + 360) % 360; },
    __gpsCard: (d) => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(d / 22.5) % 16],
    analogReadResolution: () => { }, analogSetAttenuation: () => { }, analogSetPinAttenuation: () => { }, analogReadMilliVolts: (p) => { const k = me.idxOf[p]; return k === undefined || !me.sim ? 0 : Math.round(me.sim.vp[me.part.pins[k]] * 1000); }, ADC_11db: 3, ADC_0db: 0, ADC_2_5db: 1, ADC_6db: 2,
    FILE_READ: 'r', FILE_WRITE: ESP ? 'w' : 'a', FILE_APPEND: 'a', CARD_NONE: 0, CARD_MMC: 1, CARD_SD: 2, CARD_SDHC: 3, CARD_UNKNOWN: 4, SCD41_I2C_ADDR_62: 0x62, SCD4x_SENSOR_SCD40: 0, SCD4x_SENSOR_SCD41: 1, __sws: (rx, tx) => mkPort(rx, tx, true) });
  if (ESP) { R.Serial0 = mkPort(44, 43); R.Serial1 = mkPort(18, 17); R.Serial2 = mkPort(16, 15); }
  const S0 = R.Serial; S0.printf = (f, ...a) => me.sprint(sprintf(f, ...a)); S0.setTimeout = () => { }; S0.setDebugOutput = () => { };

  /* ----- tarjeta SD ----- */
  const sdPart = (cs) => { if (!me.sim) return null; const nk = me.nodeOf(me.spi.sck), nm = me.nodeOf(me.spi.miso), no = me.nodeOf(me.spi.mosi), nc = me.nodeOf(cs); if (nk == null || nc == null) return null;
    for (const q of me.sim.parts) if (q.type === 'SENS' && q.kind === 'SDMOD' && q.st.ok && q.pins[5] === nc && q.pins[4] === nk && q.pins[3] === no && q.pins[2] === nm) return q; return null; };
  let card = null; const fsOf = () => { if (!card.fs) card.fs = {}; return card.fs; }, nm = (p) => String(p).replace(/^\/+/, '');
  const live = () => card && card.st.ok && card.stim.ins ? card : null, ro = () => !!(card && card.stim.wp);
  const total = () => Object.values(fsOf()).reduce((a, s) => a + String(s).length, 0), CAP = 1.5e6;
  const mkFile = (path, mode, dirOnly) => { const name = nm(path), fs = fsOf();
    if (dirOnly || name === '') { let ix = 0; return { isDirectory: () => true, name: () => '/', size: () => 0, close: () => { }, rewindDirectory: () => { ix = 0; }, openNextFile: () => { const ks = Object.keys(fs).sort(); return ix < ks.length ? mkFile(ks[ix++], 'r') : null; } }; }
    if (mode === 'r') { if (fs[name] === undefined) return null; } else if (ro()) return null; else { if (mode === 'w') fs[name] = ''; else if (fs[name] === undefined) fs[name] = ''; }
    let pos = mode === 'a' ? String(fs[name]).length : 0, wb = '', open = true; const cur = () => String(fs[name] === undefined ? '' : fs[name]);
    const commit = () => { if (!wb) return; if (!live() || ro()) { wb = ''; return; } if (total() + wb.length > CAP) { wb = ''; return; } const c = cur(); fs[name] = mode === 'w' || mode === 'a' ? c + wb : c; wb = ''; if (me.sim) { card.st.busy = true; } };
    const wr = (txt) => { if (mode === 'r' || !open || !live()) return 0; wb += txt; if (wb.length >= 512) commit(); return txt.length; };
    const f = { name: () => name, path: () => '/' + name, isDirectory: () => false, size: () => cur().length + wb.length, position: () => pos, seek: (p) => { pos = clamp(p, 0, cur().length); return true; }, available: () => Math.max(0, cur().length - pos),
      read: () => { const c = cur(); return pos < c.length ? c.charCodeAt(pos++) & 255 : -1; }, peek: () => { const c = cur(); return pos < c.length ? c.charCodeAt(pos) & 255 : -1; },
      readString: () => { const r = cur().slice(pos); pos = cur().length; return r; }, readStringUntil: (ch) => { const c = cur(), t = typeof ch === 'number' ? String.fromCharCode(ch) : String(ch), i = c.indexOf(t, pos); const r = i < 0 ? c.slice(pos) : c.slice(pos, i); pos = i < 0 ? c.length : i + 1; return r; },
      readBytes: (buf, n) => { const c = cur(); let i = 0; for (; i < n && pos < c.length; i++) buf[i] = c.charCodeAt(pos++) & 255; return i; },
      write: (x, n) => wr(typeof x === 'number' ? String.fromCharCode(x & 255) : Array.isArray(x) ? x.slice(0, n === undefined ? x.length : n).map(v => String.fromCharCode(v & 255)).join('') : String(x)),
      print: (x, b) => wr(me.fmt(x, b)), println: (x, b) => wr((x === undefined ? '' : me.fmt(x, b)) + '\r\n'), printf: (fm, ...a) => wr(sprintf(fm, ...a)), flush: () => { commit(); }, sync: () => { commit(); }, close: () => { commit(); open = false; }, openNextFile: () => null, rewindDirectory: () => { } };
    return f; };
  R.SD = { begin: (cs, spi) => { if (cs === undefined || typeof cs !== 'number') cs = 10; card = sdPart(cs); if (card) { card.st.mounted = true; return true; } return false; }, end: () => { if (card) card.st.mounted = false; card = null; },
    open: (p, mode) => { if (!live()) return null; return mkFile(p, mode || 'r', nm(p) === ''); }, exists: (p) => !!live() && (nm(p) === '' || fsOf()[nm(p)] !== undefined), remove: (p) => { if (!live() || ro() || fsOf()[nm(p)] === undefined) return false; delete fsOf()[nm(p)]; return true; },
    mkdir: () => !!live(), rmdir: () => !!live(), rename: (a, b) => { if (!live() || ro() || fsOf()[nm(a)] === undefined) return false; fsOf()[nm(b)] = fsOf()[nm(a)]; delete fsOf()[nm(a)]; return true; },
    cardType: () => live() ? (card.o.cap.indexOf('2 GB') === 0 ? 2 : 3) : 0, cardSize: () => live() ? (card.o.cap.indexOf('2 GB') === 0 ? 2e9 : 16e9) : 0, totalBytes: () => live() ? (card.o.cap.indexOf('2 GB') === 0 ? 2e9 : 16e9) : 0, usedBytes: () => live() ? total() : 0 };

  /* ----- BME280 ----- */
  R.__bme = () => { let addr = 0x77, ok = false; const dev = () => { const d = me.devAt(addr); return d && d.kind === 'BME280' ? d : null; }, m = () => { const d = dev(); return d && d.st.m ? d.st.m : null; };
    return { begin: (a) => { if (typeof a === 'number') addr = a; ok = !!dev(); return ok; }, init: () => ok, sensorID: () => ok ? 0x60 : 0, setSampling: () => { }, takeForcedMeasurement: () => ok, setTemperatureCompensation: () => { },
      readTemperature: () => { const v = m(); return ok && v ? Math.round(v.T * 100) / 100 : NaN; }, readHumidity: () => { const v = m(); return ok && v ? Math.round(clamp(v.RH, 0, 100) * 1000) / 1000 : NaN; }, readPressure: () => { const v = m(); return ok && v ? Math.round(v.P * 100 * 4) / 4 : NaN; },
      readAltitude: (sl) => { const v = m(); return ok && v ? 44330 * (1 - Math.pow(v.P / (sl === undefined ? 1013.25 : sl), 1 / 5.255)) : NaN; }, seaLevelForAltitude: (alt, pres) => pres / Math.pow(1 - alt / 44330, 5.255) }; };

  /* ----- SCD4x (Sensirion y Adafruit/SparkFun) ----- */
  R.__scd = () => { const dev = () => { const d = me.devAt(0x62); return d && d.kind === 'SCD4X' ? d : null; }, o = { CO2: 0, temperature: 0, humidity: 0, __last: null };
    const meas = () => { const d = dev(); if (!d) return null; if (!scReady(d, me.sim.t)) return null; const r = scConsume(d, me.sim.t); o.CO2 = r.co2; o.temperature = r.T; o.humidity = r.RH; o.__last = r; return r; }; const cmd = (c) => { const d = dev(); if (!d) return 1; return scCmd(d, c, me.sim.t); };
    return Object.assign(o, { begin: () => !!dev(), startPeriodicMeasurement: () => { const e = cmd(0x21B1); return typeof e === 'number' ? e : 0; }, stopPeriodicMeasurement: function* () { yield 0.5; return cmd(0x3F86); },
      startLowPowerPeriodicMeasurement: () => cmd(0x21B1), wakeUp: function* () { yield 0.03; return 0; }, reinit: function* () { yield 0.02; cmd(0x3646); return 0; }, performSelfTest: function* () { yield 10; return 0; }, powerDown: () => 0, persistSettings: () => 0,
      measureSingleShot: () => cmd(0x219D), measureSingleShotRhtOnly: () => cmd(0x2196), setTemperatureOffset: () => 0, getTemperatureOffset: () => 4, setSensorAltitude: () => 0, setAmbientPressure: () => 0, setAutomaticSelfCalibration: () => 0, performForcedRecalibration: () => 0,
      readMeasurement: () => !!meas(), dataReady: () => { const d = dev(); return !!d && scReady(d, me.sim.t); }, getCO2: () => o.CO2, getTemperature: () => o.temperature, getHumidity: () => o.humidity, isDataReady: () => { const d = dev(); return !!d && scReady(d, me.sim.t); },
      __r_readMeasurement: () => { const r = meas(); return r ? [0, r.co2, r.T, r.RH] : [1, 0, 0, 0]; }, __r_getDataReadyStatus: () => { const d = dev(); return d ? [0, scReady(d, me.sim.t)] : [1, false]; }, __r_getDataReadyFlag: () => { const d = dev(); return d ? [0, scReady(d, me.sim.t)] : [1, false]; },
      __r_getSerialNumber: () => dev() ? [0, 0x4F21, 0xA3B2, 0x1C57] : [1, 0, 0, 0], __r_errorToString: (e) => [0, e ? 'I2C error (the sensor did not answer or the data was not ready)' : 'No error'] }); };

  /* ----- MS4525DO (Bolder Flight) ----- */
  R.__ms45 = () => { let addr = 0x28, pmax = 1, pmin = -1, ok = false, pa = 0, tc = 0; const dev = () => { const d = me.devAt(addr); return d && d.kind === 'MS4525DO' ? d : null; };
    return { Config: (w, a, mx, mn) => { addr = a; pmax = mx; pmin = mn; }, Begin: () => { ok = !!dev(); return ok; }, Read: () => { const d = dev(); if (!d) return false; const r = ms45raw(d); const psi = ((r.pc - 1638) * (pmax - pmin) / 13107) + pmin; pa = psi * 6894.757; tc = r.tc * 200 / 2047 - 50; return true; },
      pres_pa: () => pa, die_temperature_c: () => tc, status: () => 0 }; };

  /* ----- GPS: TinyGPSPlus ----- */
  R.__tgps = () => { const F = () => ({ v: 0, ok: false, upd: false, t: -1 }), loc = { lat: 0, lng: 0, ok: false, upd: false, t: -1 }, alt = F(), spd = F(), crs = F(), sat = F(), hdp = F(), dat = { y: 0, m: 0, d: 0, ok: false, upd: false }, tim = { h: 0, mi: 0, s: 0, cs: 0, ok: false, upd: false };
    let buf = '', chars = 0, good = 0, bad = 0, fixes = 0; const age = (f) => f.t < 0 ? 4294967295 : Math.floor(me.t * 1000 - f.t);
    const dm = (s, h, lonQ) => { if (!s) return 0; const dg = parseInt(s.slice(0, lonQ ? 3 : 2)), mn = parseFloat(s.slice(lonQ ? 3 : 2)); const v = dg + mn / 60; return h === 'S' || h === 'W' ? -v : v; };
    const parse = (line) => { const f = line.split(','), id = f[0].slice(2), tms = me.t * 1000;
      const tm = (s) => { if (s && s.length >= 6) { tim.h = +s.slice(0, 2); tim.mi = +s.slice(2, 4); tim.s = +s.slice(4, 6); tim.cs = Math.round(parseFloat('0' + s.slice(6)) * 100) || 0; tim.ok = true; tim.upd = true; } };
      if (id === 'GGA') { tm(f[1]); const q = +f[6]; if (q > 0) { loc.lat = dm(f[2], f[3]); loc.lng = dm(f[4], f[5], 1); loc.ok = true; loc.upd = true; loc.t = tms; alt.v = parseFloat(f[9]) || 0; alt.ok = true; alt.upd = true; alt.t = tms; fixes++; } else loc.ok = false; sat.v = parseInt(f[7]) || 0; sat.ok = true; sat.upd = true; sat.t = tms; hdp.v = parseFloat(f[8]) || 0; hdp.ok = true; hdp.upd = true; hdp.t = tms; }
      else if (id === 'RMC') { tm(f[1]); if (f[2] === 'A') { loc.lat = dm(f[3], f[4]); loc.lng = dm(f[5], f[6], 1); loc.ok = true; loc.upd = true; loc.t = tms; spd.v = parseFloat(f[7]) || 0; spd.ok = true; spd.upd = true; spd.t = tms; crs.v = parseFloat(f[8]) || 0; crs.ok = true; crs.upd = true; crs.t = tms; } else loc.ok = false;
        if (f[9] && f[9].length === 6) { dat.d = +f[9].slice(0, 2); dat.m = +f[9].slice(2, 4); dat.y = 2000 + +f[9].slice(4, 6); dat.ok = true; dat.upd = true; } } };
    const accessors = { location: { lat: () => { loc.upd = false; return loc.lat; }, lng: () => { loc.upd = false; return loc.lng; }, isValid: () => loc.ok, isUpdated: () => loc.upd, age: () => age(loc) }, altitude: { meters: () => { alt.upd = false; return alt.v; }, kilometers: () => alt.v / 1000, feet: () => alt.v * 3.28084, isValid: () => alt.ok, isUpdated: () => alt.upd, age: () => age(alt) },
      speed: { knots: () => { spd.upd = false; return spd.v; }, mph: () => spd.v * 1.15078, mps: () => spd.v * 0.514444, kmph: () => { spd.upd = false; return spd.v * 1.852; }, isValid: () => spd.ok, isUpdated: () => spd.upd, age: () => age(spd) }, course: { deg: () => { crs.upd = false; return crs.v; }, isValid: () => crs.ok, isUpdated: () => crs.upd, age: () => age(crs) },
      satellites: { value: () => { sat.upd = false; return sat.v; }, isValid: () => sat.ok, isUpdated: () => sat.upd, age: () => age(sat) }, hdop: { hdop: () => hdp.v, value: () => Math.round(hdp.v * 100), isValid: () => hdp.ok, isUpdated: () => hdp.upd, age: () => age(hdp) },
      date: { year: () => dat.y, month: () => dat.m, day: () => dat.d, value: () => dat.d * 10000 + dat.m * 100 + dat.y % 100, isValid: () => dat.ok, isUpdated: () => dat.upd }, time: { hour: () => tim.h, minute: () => tim.mi, second: () => tim.s, centisecond: () => tim.cs, value: () => ((tim.h * 100 + tim.mi) * 100 + tim.s) * 100 + tim.cs, isValid: () => tim.ok, isUpdated: () => tim.upd } };
    return Object.assign({ encode: (c) => { if (typeof c === 'string') c = c.charCodeAt(0); chars++; const ch = String.fromCharCode(c); if (ch === '$') { buf = '$'; return false; } if (!buf) return false; if (ch === '\n' || ch === '\r') { const l = buf; buf = ''; const m = l.match(/^\$([^*]+)\*([0-9A-Fa-f]{2})$/); if (!m) return false; let x = 0; for (const q of m[1]) x ^= q.charCodeAt(0); if (x !== parseInt(m[2], 16)) { bad++; return false; } good++; parse(m[1]); return true; } buf += ch; if (buf.length > 120) buf = ''; return false; },
      charsProcessed: () => chars, sentencesWithFix: () => fixes, failedChecksum: () => bad, passedChecksum: () => good }, accessors); };

  /* ----- partículas: PMS y Adafruit_PM25AQI ----- */
  const pmsReader = (ser) => { let st = 0, fr = []; return (take) => { let got = null; while (ser.available() > 0) { const b = ser.read(); if (st === 0) { if (b === 0x42) { st = 1; fr = [b]; } continue; } if (st === 1) { if (b === 0x4D) { st = 2; fr.push(b); } else st = 0; continue; } fr.push(b); if (fr.length === 32) { st = 0; let s = 0; for (let i = 0; i < 30; i++) s += fr[i]; if (s === ((fr[30] << 8) | fr[31])) got = fr.slice(); } } return got; }; };
  const w16 = (f, i) => (f[4 + i * 2] << 8) | f[5 + i * 2];
  R.__pms = (ser) => { const rd = pmsReader(ser); const cmd = (c, d) => { const b = [0x42, 0x4D, c, 0, d]; let s = 0; b.forEach(x => { s += x; }); b.push((s >> 8) & 255, s & 255); ser.write(b); };
    return { read: (data) => { const f = rd(); if (!f) return false; data.PM_SP_UG_1_0 = w16(f, 0); data.PM_SP_UG_2_5 = w16(f, 1); data.PM_SP_UG_10_0 = w16(f, 2); data.PM_AE_UG_1_0 = w16(f, 3); data.PM_AE_UG_2_5 = w16(f, 4); data.PM_AE_UG_10_0 = w16(f, 5); return true; },
      readUntil: (data) => { const f = rd(); if (!f) return false; data.PM_SP_UG_1_0 = w16(f, 0); data.PM_SP_UG_2_5 = w16(f, 1); data.PM_SP_UG_10_0 = w16(f, 2); data.PM_AE_UG_1_0 = w16(f, 3); data.PM_AE_UG_2_5 = w16(f, 4); data.PM_AE_UG_10_0 = w16(f, 5); return true; },
      passiveMode: () => cmd(0xE1, 0), activeMode: () => cmd(0xE1, 1), requestRead: () => cmd(0xE2, 0), sleep: () => cmd(0xE4, 0), wakeUp: function* () { cmd(0xE4, 1); yield 0.001; } }; };
  R.__pm25aqi = () => { let rd = null; return { begin_UART: (ser) => { rd = pmsReader(ser); return true; }, read: (d) => { if (!rd) return false; const f = rd(); if (!f) return false; d.pm10_standard = w16(f, 0); d.pm25_standard = w16(f, 1); d.pm100_standard = w16(f, 2); d.pm10_env = w16(f, 3); d.pm25_env = w16(f, 4); d.pm100_env = w16(f, 5);
      d.particles_03um = w16(f, 6); d.particles_05um = w16(f, 7); d.particles_10um = w16(f, 8); d.particles_25um = w16(f, 9); d.particles_50um = w16(f, 10); d.particles_100um = w16(f, 11); return true; } }; };
});
})(typeof window !== 'undefined' ? window : globalThis);
