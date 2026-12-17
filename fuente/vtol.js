/* Pod ambiental y de velocidad aerodinámica eXploraVTOL: sensores, tarjeta SD, controladora de vuelo y «entorno de vuelo».
   Cada pieza modela su parte eléctrica (alimentación, pull-ups, niveles) y su protocolo (I²C, UART, analógico); el lado del programa
   (Serial1/Serial2, librerías, SD) está en mcuvtol.js. */
(function (root) {
'use strict';
const SC = root.SensCat; if (!SC || !SC.H) return;
const { V, drv, lnk, pwr, bus, pinsSvg, hole, smd, chip, led, clamp, statsOf, esc, P } = SC.H, CAT = SC.CAT;
const VT = root.VT = {};
const GRP = 'Pod dron eXploraVTOL';
const reg = (kind, c) => { c.group = GRP; SC.reg(kind, c); if (SC.KINDS.indexOf(kind) < 0) SC.KINDS.push(kind); return c; };
const fx = (x, d) => (+x).toFixed(d === undefined ? 1 : d).replace('.', ',');
const hex2 = (v) => (v < 16 ? '0' : '') + v.toString(16).toUpperCase();
/* ruido pseudoaleatorio reproducible, constante durante 10 ms */
const nz = (s, seed, amp) => { const r = Math.sin(Math.floor(s.t * 100) * 12.9898 + seed * 78.233) * 43758.5453; return (r - Math.floor(r) - 0.5) * 2 * amp; };
const rnd = (seed) => { const r = Math.sin(seed * 12.9898 + 4.1414) * 43758.5453; return r - Math.floor(r); };
const isaP = (h, qnh) => qnh * 100 * Math.pow(1 - 2.25577e-5 * h, 5.25588); /* Pa */
VT.isaP = isaP; VT.nz = nz; VT.hex2 = hex2; VT.fx = fx;

/* ---------- perfil de vuelo de ejemplo (VTOL de ala fija con rotores): 92 s ---------- */
const sm = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
VT.FLIGHT = 92;
VT.prof = (t) => { let h = 0, v = 0, hdg = 90, plume = 0, ph = 'En tierra';
  if (t < 6) { ph = 'Motores en marcha, en tierra'; }
  else if (t < 16) { h = 40 * sm((t - 6) / 10); ph = 'Despegue vertical'; }
  else if (t < 30) { const k = sm((t - 16) / 14); v = 72 * k; h = 40 + 50 * k; ph = 'Transición a vuelo horizontal'; }
  else if (t < 70) { v = 72; h = 90 + 10 * Math.sin((t - 30) / 40 * Math.PI); hdg = 90 + 90 * sm((t - 30) / 40); plume = Math.exp(-Math.pow((t - 47) / 6, 2)); ph = 'Crucero'; }
  else if (t < 82) { const k = sm((t - 70) / 12); v = 72 * (1 - k); h = 90 - 50 * k; hdg = 180; ph = 'Transición a vuelo estacionario'; }
  else if (t < VT.FLIGHT) { h = 40 * (1 - sm((t - 82) / 10)); hdg = 180; ph = 'Aterrizaje vertical'; }
  else { hdg = 180; ph = 'En tierra, vuelo terminado'; }
  return { h, v, hdg, plume, ph }; };

/* ---------- entorno de vuelo: una sola pieza gobierna los sensores del pod ---------- */
VT.env = (s) => { if (s.__vtenv === undefined) s.__vtenv = s.parts.find(q => q.type === 'SENS' && q.kind === 'ENV') || null; return s.__vtenv && s.__vtenv.st.cur ? s.__vtenv.st.cur : null; };
const srcEnv = (s, p) => (p.o && p.o.src === 'Manual') ? null : VT.env(s);
VT.srcEnv = srcEnv;
const SRC = { k: 'src', label: 'Origen de los datos', opts: ['Entorno de vuelo', 'Manual'], def: 'Entorno de vuelo', fmt: (o) => o === 'Manual' ? 'Manual (controles propios)' : 'Entorno de vuelo (si hay uno en la placa)' };
const srcNote = (it, sv) => (it.o && it.o.src === 'Manual') ? 'datos: controles propios' : (sv && sv.__envOn ? 'datos: entorno de vuelo' : 'datos: controles propios (no hay «Entorno de vuelo» en la placa)');

reg('ENV', { name: 'Entorno de vuelo + sonda Pitot', desc: 'Pieza de ayuda de simulación (no es electrónica): fija las condiciones de vuelo que miden TODOS los sensores del pod a la vez: velocidad aerodinámica (la presión dinámica de la sonda Pitot es ½·ρ·v²), altitud y presión (atmósfera estándar ISA con el QNH que elijas), temperatura, humedad, CO₂, partículas PM2,5, satélites y rumbo (el GPS avanza según velocidad y rumbo). «Vuelo de ejemplo» recorre despegue vertical, transición, crucero con una columna de humo y aterrizaje en 92 s. «Prospección con viento» (fuente del entorno) hace una vuelta de calibración y seis pasadas a 45 y 90 m sobre el penacho de un foco a barlovento, con el viento que fijes, para probar el mapa de contaminación. Los sensores siguen esta pieza salvo que pongas su origen en «Manual». Con «Fuente del entorno» = SANT·SIM (en vivo) toma los datos del simulador de vuelo abierto en otra pestaña de la misma web (BroadcastChannel; no funciona desde archivos locales).',
  pins: [{ n: '', dx: 0 }], box: { x: -30, y: -170, w: 180, h: 176 },
  stim: [{ k: 'vel', label: 'Velocidad aerodinámica', unit: 'km/h', min: 0, max: 250, step: 1, def: 0 }, { k: 'alt', label: 'Altitud del aeródromo', unit: 'm', min: 0, max: 3000, step: 1, def: 50 },
    { k: 'qnh', label: 'Presión a nivel del mar (QNH)', unit: 'hPa', min: 950, max: 1050, step: 0.1, def: 1013 }, { k: 'temp', label: 'Temperatura', unit: '°C', min: -30, max: 45, step: 0.5, def: 20 },
    { k: 'hum', label: 'Humedad', unit: '%', min: 0, max: 100, step: 1, def: 50 }, { k: 'co2', label: 'CO₂', unit: 'ppm', min: 400, max: 5000, step: 10, def: 420 },
    { k: 'pm25', label: 'PM2,5', unit: 'µg/m³', min: 0, max: 500, step: 1, def: 8 }, { k: 'sats', label: 'Satélites a la vista', unit: '', min: 0, max: 14, step: 1, def: 9 },
    { k: 'hdg', label: 'Rumbo', unit: '°', min: 0, max: 359, step: 1, def: 90 },
    { k: 'wv', label: 'Viento (solo prospección)', unit: 'km/h', min: 0, max: 60, step: 1, def: 20 }, { k: 'wd', label: 'Viento: dirección de la que viene', unit: '°', min: 0, max: 359, step: 1, def: 240 },
    { k: 'fly', label: '▶ Vuelo de ejemplo (92 s)', type: 'btn' }, { k: 'smoke', label: '☁ Columna de humo', type: 'btn' }, { k: 'land', label: '■ Parar el vuelo', type: 'btn' }],
  props: [{ k: 'fuente', label: 'Fuente del entorno', opts: ['Vuelo de ejemplo', 'Prospección con viento', 'SANT·SIM (en vivo)'], def: 'Vuelo de ejemplo', fmt: (o) => o === 'Vuelo de ejemplo' ? 'Vuelo de ejemplo (controles de esta pieza)' : o === 'Prospección con viento' ? 'Prospección con viento (≈4,5 min: vuelta de calibración y pasadas sobre un penacho)' : 'SANT·SIM en otra pestaña (datos en vivo)' }],
  model(s, p) { const q = p.stim, st = p.st;
    st.live = null; if (p.o && p.o.fuente === 'SANT·SIM (en vivo)' && VT.liveModel && VT.liveModel(s, p)) return; if (p.o && p.o.fuente === 'Prospección con viento' && VT.surveyModel && VT.surveyModel(s, p)) return;
    if (q.fly) { q.fly = 0; st.fl = s.t; } if (q.land) { q.land = 0; st.fl = null; } if (q.smoke) { q.smoke = 0; st.sm = s.t; }
    const tf = st.fl == null ? -1 : s.t - st.fl, pf = tf >= 0 ? VT.prof(tf) : null;
    const h = pf ? pf.h : 0, vk = pf ? pf.v : q.vel, hdg = pf ? pf.hdg : q.hdg; let plume = pf ? pf.plume : 0;
    if (st.sm != null) { const ts = s.t - st.sm, g = ts < 3 ? ts / 3 : ts < 13 ? 1 : ts < 20 ? 1 - (ts - 13) / 7 : 0; if (ts > 20) st.sm = null; plume = Math.max(plume, g); }
    const alt = q.alt + h, T = q.temp - 0.0065 * h, pa = isaP(alt, q.qnh), rho = pa / (287.05 * (T + 273.15)), v = vk / 3.6;
    const pm25 = q.pm25 + 160 * plume;
    st.cur = { vk, v, alt, h, T, RH: clamp(q.hum + 4 * plume, 0, 100), co2: q.co2 + 650 * plume, pm25, pm10: pm25 * 1.35 + 1.5, pm1: pm25 * 0.65, sats: q.sats, hdg, qnh: q.qnh, p: pa, rho, dp: 0.5 * rho * v * v, plume, tf, ph: pf ? pf.ph : 'Manual', fl: pf != null && tf <= VT.FLIGHT }; VT.logTick && VT.logTick(s, p); },
  readout: (it, sv) => { const c = sv && sv.st && sv.st.cur; if (!c) return 'sin datos aún (pulsa «Simular»)'; return `${c.ph}${c.fl ? ' · t = ' + fx(c.tf, 0) + ' s' : ''}\nIAS ${fx(c.vk, 0)} km/h (${fx(c.v)} m/s) · rumbo ${fx(c.hdg, 0)}°\naltitud ${fx(c.alt, 0)} m · presión ${fx(c.p / 100)} hPa · densidad ${fx(c.rho, 3)} kg/m³\npresión dinámica ½ρv² = ${fx(c.dp)} Pa\nT ${fx(c.T)} °C · HR ${fx(c.RH, 0)} % · CO₂ ${fx(c.co2, 0)} ppm · PM2,5 ${fx(c.pm25, 0)} µg/m³` + (sv.st.live ? '\n⇄ ' + sv.st.live.st : ''); },
  draw(it, sv) { const c = (sv && sv.st && sv.st.cur) || { vk: it.stim.vel, ph: 'Manual', alt: it.stim.alt, hdg: it.stim.hdg, plume: 0 }, ar = clamp(c.vk / 250, 0, 1);
    const wind = [0, 1, 2].map(i => `<g opacity="${c.vk > 0 ? 0.35 + 0.65 * ar : 0.15}"><line x1="${122 - ar * 12}" y1="${-128 + i * 14}" x2="${142}" y2="${-128 + i * 14}" stroke="#6A7B6C" stroke-width="2"/><path d="M142,${-128 + i * 14} l-6,-4 v8 z" fill="#6A7B6C"/></g>`).join('');
    const smoke = c.plume > 0.05 ? `<g opacity="${clamp(c.plume, 0, 1) * 0.7}" fill="#6b6f6b"><circle cx="20" cy="-150" r="${6 + 8 * c.plume}"/><circle cx="40" cy="-154" r="${5 + 6 * c.plume}"/><circle cx="6" cy="-156" r="${4 + 5 * c.plume}"/></g>` : '';
    return `<rect x="-30" y="-166" width="180" height="162" rx="4" fill="#f4f1e8" stroke="#bdb8a6"/><text x="-22" y="-152" font-size="9" font-weight="700" fill="#B85D34">ENTORNO DE VUELO</text>
      <path d="M0,-108 H92 a10,10 0 0 1 0,20 H0 z" fill="#c9ccd0" stroke="#6c7073" stroke-width="1.4"/><circle cx="99" cy="-98" r="2.6" fill="#2b2f33"/><rect x="62" y="-107" width="3" height="4" fill="#2b2f33"/><rect x="68" y="-107" width="3" height="4" fill="#2b2f33"/><rect x="62" y="-93" width="3" height="4" fill="#2b2f33"/><rect x="68" y="-93" width="3" height="4" fill="#2b2f33"/>
      <rect x="14" y="-120" width="8" height="13" fill="#8e9398" stroke="#555"/><rect x="11" y="-124" width="14" height="5" rx="1" fill="#8e9398" stroke="#555"/><rect x="40" y="-120" width="8" height="13" fill="#8e9398" stroke="#555"/><rect x="37" y="-124" width="14" height="5" rx="1" fill="#8e9398" stroke="#555"/>
      <path d="M18,-124 C18,-140 4,-140 2,-128" fill="none" stroke="#9fd0ff" stroke-width="3.2" opacity=".8"/><path d="M44,-124 C44,-138 58,-138 60,-128" fill="none" stroke="#ffd29f" stroke-width="3.2" opacity=".8"/>
      <text x="18" y="-130" font-size="7" fill="#2b5d9e" text-anchor="middle">P1</text><text x="44" y="-130" font-size="7" fill="#b8742b" text-anchor="middle">P2</text>
      <text x="18" y="-80" font-size="6" fill="#555" text-anchor="middle">dinámica</text><text x="44" y="-80" font-size="6" fill="#555" text-anchor="middle">estática</text><text x="96" y="-80" font-size="6" fill="#555" text-anchor="middle">toma frontal</text>${wind}${smoke}
      <text x="-22" y="-62" font-size="9.5" font-weight="700" fill="#1F2421">IAS ${fx(c.vk, 0)} km/h · ${fx(c.alt, 0)} m</text><text x="-22" y="-49" font-size="8" fill="#555">${esc(c.ph)}</text>
      <g transform="translate(124 -42)"><circle r="14" fill="#fff" stroke="#6c7073"/><text y="-5" font-size="6" text-anchor="middle" fill="#555">N</text><g transform="rotate(${c.hdg})"><path d="M0,-11 L4,3 L0,0 L-4,3 z" fill="#B85D34"/></g></g>
      <text x="-22" y="-20" font-size="7" fill="#696C69">Sin conexión eléctrica: fija el entorno</text><text x="-22" y="-11" font-size="7" fill="#696C69">de todos los sensores del pod.</text>${pinsSvg(this, false)}`; } });

/* ---------- BME280: presión, humedad y temperatura (I²C) ---------- */
reg('BME280', { name: 'BME280 presión, humedad y T (I²C)', i2c: { vcc: 0, gnd: 1, scl: 2, sda: 3 },
  desc: 'BME280 (módulo GY-BME280): presión 300–1100 hPa (±1 hPa), humedad 0–100 % (±3 %) y temperatura −40…85 °C (±1 °C). En el pod mide la presión estática en la subcámara ventilada (altitud barométrica) y la densidad del aire para el cálculo de IAS/TAS. I²C 0x76 (SDO a GND) o 0x77 (SDO a VCC), alimentado a 3,3 V. Librería Adafruit_BME280 (readTemperature, readHumidity, readPressure en Pa, readAltitude). ESP32-S3: SDA = GPIO8, SCL = GPIO9.',
  pins: [{ n: 'VCC', dx: 0 }, { n: 'GND', dx: 1 }, { n: 'SCL', dx: 2 }, { n: 'SDA', dx: 3 }, { n: 'CSB', dx: 4 }, { n: 'SDO', dx: 5 }], box: { x: -14, y: -66, w: 126, h: 70 },
  stim: [{ k: 'temp', label: 'Temperatura', unit: '°C', min: -40, max: 85, step: 0.1, def: 22 }, { k: 'hum', label: 'Humedad', unit: '%', min: 0, max: 100, step: 0.5, def: 45 }, { k: 'pres', label: 'Presión', unit: 'hPa', min: 300, max: 1100, step: 0.5, def: 1013 }], props: [SRC],
  meas(s, p) { const e = srcEnv(s, p), q = p.stim; return e ? { T: e.T, RH: e.RH, P: e.p / 100, env: 1 } : { T: q.temp, RH: q.hum, P: q.pres }; },
  model(s, p) { p.__envOn = !!VT.env(s); if (!pwr(p, s, 0, 1, 1.7, 3.8, 3.6e-6)) return; lnk(p, 5, 1, 1 / 1e5); drv(p, 4, V(s, p, 0), 1e4); bus(p, s, 3, 2); p.st.addr = (V(s, p, 5) - V(s, p, 1)) > 0.5 * p.st.vcc ? 0x77 : 0x76; p.st.m = CAT.BME280.meas(s, p); },
  readout(it, sv) { const st = statsOf(sv); if (st.ok === false) return 'sin alimentación válida (1,7–3,6 V y GND a masa; ¡no 5 V!)'; const m = st.m || { T: it.stim.temp, RH: it.stim.hum, P: it.stim.pres }; const alt = 44330 * (1 - Math.pow(m.P / 1013.25, 1 / 5.255));
    return (st.addr ? 'dirección I²C 0x' + hex2(st.addr) + '\n' : '') + `${fx(m.T)} °C · ${fx(m.RH, 0)} % HR · ${fx(m.P)} hPa\naltitud con 1013,25 hPa ≈ ${fx(alt, 0)} m\n` + srcNote(it, sv); }, maxV: 3.8,
  draw(it, sv) { const st = statsOf(sv); return `<rect x="-14" y="-62" width="126" height="56" rx="3" fill="#8a3f6f" stroke="#4d2140"/>${hole(-4, -52)}${hole(102, -52)}<rect x="22" y="-54" width="18" height="18" rx="2" fill="#c9ccce" stroke="#6c7073"/><circle cx="28" cy="-48" r="2.2" fill="#2b2f33"/>${smd(52, -48, 10, 6)}${smd(52, -38, 10, 6)}${chip(66, -52, 26, 14, '3V3')}${led(86, -24, st.ok, '#e0432f', 3)}<text x="8" y="-22" font-size="9" font-weight="700" fill="#f8e6f0">BME280</text>${pinsSvg(this, true, '#f8e6f0', -9)}`; } });

/* ---------- SCD40 / SCD41: CO₂, temperatura y humedad (I²C 0x62) ---------- */
reg('SCD4X', { name: 'CO₂ SCD40 / SCD41 (I²C)', i2c: { vcc: 0, gnd: 1, scl: 2, sda: 3 },
  desc: 'Sensirion SCD40/SCD41: CO₂ fotoacústico (400–2000 ppm garantizados en el SCD40, hasta 5000 ppm en el SCD41; ±(50 ppm + 5 %)), temperatura y humedad. I²C fijo 0x62, alimentación 2,4–5,5 V (módulo a 3,3 V, ≈15 mA). Hay que lanzar «start periodic measurement» (cada 5 s hay un dato nuevo; el primero tarda ≈5 s) y comprobar «data ready» antes de leer. El SCD41 añade el disparo único. Librerías: Sensirion I2C SCD4x (readMeasurement(co2, temp, hum)) o Adafruit SCD4x (scd4x.CO2…). SDA = GPIO8, SCL = GPIO9.',
  pins: [{ n: 'VCC', dx: 0 }, { n: 'GND', dx: 1 }, { n: 'SCL', dx: 2 }, { n: 'SDA', dx: 3 }], box: { x: -14, y: -66, w: 90, h: 70 },
  stim: [{ k: 'co2', label: 'CO₂', unit: 'ppm', min: 400, max: 5000, step: 10, def: 420 }, { k: 'temp', label: 'Temperatura', unit: '°C', min: -10, max: 60, step: 0.1, def: 22 }, { k: 'hum', label: 'Humedad', unit: '%', min: 0, max: 100, step: 0.5, def: 45 }],
  props: [SRC, { k: 'mod', label: 'Modelo', opts: ['SCD41', 'SCD40'], def: 'SCD41' }],
  meas(s, p) { const e = srcEnv(s, p), q = p.stim; return e ? { co2: e.co2, T: e.T, RH: e.RH, env: 1 } : { co2: q.co2, T: q.temp, RH: q.hum }; },
  model(s, p) { p.__envOn = !!VT.env(s); if (!pwr(p, s, 0, 1, 2.3, 5.6, 0.015)) { p.st.on0 = null; return; } bus(p, s, 3, 2); p.st.addr = 0x62; if (p.st.on0 == null) p.st.on0 = s.t; p.st.m = CAT.SCD4X.meas(s, p); },
  readout(it, sv) { const st = statsOf(sv); if (st.ok === false) return 'sin alimentación válida (2,4–5,5 V y GND a masa)'; const m = st.m || { co2: it.stim.co2, T: it.stim.temp, RH: it.stim.hum }, w = st.sc || {};
    return `dirección I²C 0x62 · ${it.o.mod}\n${w.mode === 'periodic' ? 'medición periódica activa (dato nuevo cada 5 s)' : w.mode === 'single' ? 'disparo único en curso' : 'en reposo: falta «start periodic measurement»'}\nCO₂ real ${fx(m.co2, 0)} ppm · ${fx(m.T)} °C · ${fx(m.RH, 0)} % HR` + (it.o.mod === 'SCD40' && m.co2 > 2000 ? '\n⚠ SCD40: por encima de 2000 ppm no está garantizado' : '') + '\n' + srcNote(it, sv); }, maxV: 5.6,
  draw(it, sv) { const st = statsOf(sv); return `<rect x="-14" y="-62" width="90" height="56" rx="3" fill="#2f4a8c" stroke="#182a55"/>${hole(-4, -52)}${hole(66, -52)}<rect x="12" y="-56" width="36" height="36" rx="2" fill="#d9dde0" stroke="#7a8086"/><circle cx="30" cy="-38" r="9" fill="#8f979d" stroke="#555"/><circle cx="30" cy="-38" r="3.2" fill="#2b2f33"/><text x="30" y="-24" font-size="6.5" font-weight="700" text-anchor="middle" fill="#333">${esc(it.o.mod || 'SCD41')}</text>${smd(54, -48, 9, 6)}${smd(54, -38, 9, 6)}${led(60, -22, st.ok, '#3be39c', 3)}<text x="-8" y="-18" font-size="8" font-weight="700" fill="#e7eefc">CO₂</text>${pinsSvg(this, true, '#e7eefc', -9)}`; } });

/* ---------- sensores de presión diferencial: MS4525DO (I²C) y MPXV7002DP (analógico) ---------- */
const NEUM = { k: 'neum', label: 'Tubos Pitot', opts: ['Correctos', 'Invertidos (P1↔P2)', 'Toma dinámica obstruida', 'Fuga en el tubo'], def: 'Correctos' };
const dpOf = (s, p, rho0) => { const e = srcEnv(s, p), q = p.stim, st = p.st; let dp = e ? e.dp : 0.5 * (rho0 || 1.225) * Math.pow(q.vel / 3.6, 2); const n = p.o.neum || 'Correctos';
  if (n.indexOf('obstruida') >= 0) { if (st.lastDp === undefined) st.lastDp = dp; return st.lastDp; } st.lastDp = dp; if (n.indexOf('Invertidos') === 0) dp = -dp; else if (n.indexOf('Fuga') === 0) dp *= 0.7; return dp; };
VT.dpOf = dpOf;
reg('MS4525DO', { name: 'Presión diferencial MS4525DO (I²C)', i2c: { vcc: 0, gnd: 1, scl: 2, sda: 3 },
  desc: 'TE MS4525DO: sensor de presión diferencial de 14 bits para velocidad aerodinámica (airspeed), I²C 0x28 (otras direcciones según pedido), 3,3 V (DS3) o 5 V (DS5). P1 = toma dinámica (frontal de la sonda Pitot), P2 = toma estática. Lectura de 4 bytes: 2 bits de estado + 14 de presión, 11 de temperatura. Salida 10–90 % de 2¹⁴: P = (cuentas − 1638)/(14745 − 1638)·(Pmáx − Pmín) + Pmín. Tiene un cero que hay que tarar al encender (≈±20 Pa ⇒ varios m/s a baja velocidad) y ruido de pocos Pa. IAS = √(2·ΔP/ρ), con ρ = 1,225 kg/m³ (o la del BME280). Librería Bolder Flight Ms4525do o lectura directa con Wire.',
  pins: [{ n: 'VCC', dx: 0 }, { n: 'GND', dx: 1 }, { n: 'SCL', dx: 2 }, { n: 'SDA', dx: 3 }], box: { x: -14, y: -96, w: 100, h: 100 },
  stim: [{ k: 'vel', label: 'Velocidad aerodinámica', unit: 'km/h', min: 0, max: 300, step: 1, def: 0 }],
  props: [SRC, NEUM, { k: 'vsup', label: 'Versión', opts: ['3,3 V (DS3)', '5 V (DS5)'], def: '3,3 V (DS3)' }, { k: 'rng', label: 'Rango', opts: ['±1 psi (001DP)', '±5 psi (005DP)'], def: '±1 psi (001DP)' }, { k: 'dir', label: 'Dirección I²C', opts: ['0x28', '0x36', '0x46'], def: '0x28' }],
  model(s, p) { p.__envOn = !!VT.env(s); const st = p.st, e = VT.env(s); if (st.zero === undefined) st.zero = (rnd((p.pins[0] || 3) * 7.31) - 0.5) * 50;
    const dp = dpOf(s, p, e && !(p.o.src === 'Manual') ? e.rho : 1.225), fs = p.o.rng && p.o.rng.indexOf('±5') === 0 ? 34473.8 : 6894.757; st.dpTrue = dp; st.fs = fs;
    st.dpm = clamp(dp + st.zero + nz(s, 5, 2.2), -fs, fs); st.T = (e && !(p.o.src === 'Manual')) ? e.T : 20;
    const v5 = p.o.vsup && p.o.vsup.indexOf('5') === 0, vc = V(s, p, 0) - V(s, p, 1); st.ok = v5 ? vc > 4.5 && vc < 5.6 : vc > 3.0 && vc < 3.7; st.vcc = vc; if (p.pins[1] !== 0) st.ok = false; if (st.ok) lnk(p, 0, 1, 1 / (vc / 0.0021)); else { p.st.addr = 0; return; } bus(p, s, 3, 2); st.addr = parseInt(p.o.dir, 16) || 0x28; },
  readout(it, sv) { const st = statsOf(sv); if (st.ok === false) return `sin alimentación válida (${it.o.vsup && it.o.vsup.indexOf('5') === 0 ? '4,5–5,5 V' : '3,0–3,6 V'} y GND a masa)`; const dp = st.dpm || 0, rho = 1.225;
    return `dirección I²C ${it.o.dir}\nΔP medida ${fx(dp)} Pa (cero real ${fx(st.zero || 0)} Pa)\nIAS con ρ = 1,225 ≈ ${fx(Math.sqrt(2 * Math.max(dp, 0) / rho) * 3.6, 0)} km/h\n` + srcNote(it, sv); }, maxV: 5.6,
  draw(it, sv) { const st = statsOf(sv), ob = (it.o.neum || '').indexOf('obstruida') >= 0; return `<rect x="-14" y="-62" width="100" height="56" rx="3" fill="#1f6b3a" stroke="#0f3a1f"/>${hole(-4, -52)}${hole(76, -52)}<rect x="10" y="-52" width="50" height="34" rx="3" fill="#2b2f33" stroke="#000"/><text x="35" y="-30" font-size="7" font-weight="700" text-anchor="middle" fill="#9aa0a3">MS4525DO</text>
      <rect x="14" y="-80" width="9" height="30" fill="#8e9398" stroke="#555"/><rect x="11" y="-84" width="15" height="6" rx="1" fill="#8e9398" stroke="#555"/><rect x="46" y="-80" width="9" height="30" fill="#8e9398" stroke="#555"/><rect x="43" y="-84" width="15" height="6" rx="1" fill="#8e9398" stroke="#555"/>
      <text x="18" y="-88" font-size="6.5" fill="#2b5d9e" text-anchor="middle">P1 ${ob ? '✕' : ''}</text><text x="50" y="-88" font-size="6.5" fill="#b8742b" text-anchor="middle">P2</text>${led(66, -24, st.ok, '#3be39c', 3)}${pinsSvg(this, true, '#e8f4ec', -9)}`; } });

reg('MPXV7002DP', { name: 'Presión diferencial MPXV7002DP (analógico)',
  desc: 'NXP MPXV7002DP: sensor diferencial de ±2 kPa con salida analógica ratiométrica: Vout = Vs·(0,2·P[kPa] + 0,5) ⇒ 2,5 V con presión nula y 4,5 V a +2 kPa (Vs = 5 V, 4,75–5,25 V). Incluye error de cero (se tara al encender). En el ESP32-S3 NO se puede conectar directo (máx. 3,3 V): divisor R1 = 10 kΩ en serie y R2 = 20 kΩ a GND ⇒ 4,5 V pasan a 3,0 V en GPIO1. Mismas tomas que el MS4525DO: P1 dinámica y P2 estática.',
  pins: [{ n: 'VCC', dx: 0 }, { n: 'GND', dx: 1 }, { n: 'VOUT', dx: 2 }], box: { x: -14, y: -96, w: 82, h: 100 },
  stim: [{ k: 'vel', label: 'Velocidad aerodinámica', unit: 'km/h', min: 0, max: 200, step: 1, def: 0 }], props: [SRC, NEUM],
  model(s, p) { p.__envOn = !!VT.env(s); const st = p.st, e = VT.env(s); if (st.zero === undefined) st.zero = (rnd((p.pins[0] || 3) * 3.17) - 0.5) * 80; const dp = dpOf(s, p, e && !(p.o.src === 'Manual') ? e.rho : 1.225); st.dp = dp;
    const vs = V(s, p, 0) - V(s, p, 1); st.vcc = vs; st.ok = vs > 2.9 && vs < 17 && p.pins[1] === 0; if (!st.ok) return; lnk(p, 0, 1, 1 / (vs / 0.0050));
    const pk = clamp((dp + st.zero + nz(s, 9, 3)) / 1000, -2, 2); st.vo = clamp(vs * (0.2 * pk + 0.5), 0, vs); drv(p, 2, st.vo, 300 + 1e3 * 0); },
  readout(it, sv) { const st = statsOf(sv); if (st.ok === false) return 'sin alimentación válida (VCC y GND a masa)'; return `Vs = ${fx(st.vcc, 2)} V${st.vcc < 4.7 || st.vcc > 5.3 ? ' ⚠ fuera de 4,75–5,25 V' : ''}\nVout = ${fx(st.vo || 0, 3)} V (2,5 V = 0 Pa)\nΔP real ${fx(st.dp || 0)} Pa · cero ${fx(st.zero || 0)} Pa\n` + srcNote(it, sv); }, maxV: 17,
  draw(it, sv) { const st = statsOf(sv); return `<rect x="-14" y="-62" width="82" height="56" rx="3" fill="#2a2f6a" stroke="#14173a"/>${hole(-4, -52)}${hole(58, -52)}<rect x="6" y="-54" width="44" height="30" rx="3" fill="#202225" stroke="#000"/><text x="28" y="-36" font-size="6.5" font-weight="700" text-anchor="middle" fill="#9aa0a3">MPXV7002DP</text>
      <rect x="10" y="-76" width="8" height="24" fill="#8e9398" stroke="#555"/><rect x="38" y="-76" width="8" height="24" fill="#8e9398" stroke="#555"/><text x="14" y="-80" font-size="6.5" fill="#2b5d9e" text-anchor="middle">P1</text><text x="42" y="-80" font-size="6.5" fill="#b8742b" text-anchor="middle">P2</text>${led(60, -24, st.ok, '#3be39c', 3)}${pinsSvg(this, true, '#e7eefc', -9)}`; } });

/* ---------- PMS5003: partículas PM1,0 / PM2,5 / PM10 (UART 9600) ---------- */
reg('PMS5003', { name: 'Partículas PMS5003 (UART)', uart: { rx: 3, tx: 4, baud: 9600 },
  desc: 'Plantower PMS5003: contador láser de partículas con ventilador. Alimentación 5 V (≈100 mA; con menos de 4,5 V no arranca bien), lógica de 3,3 V: TX del sensor → RX del ESP32. UART 9600 8N1; en modo activo envía una trama de 32 bytes cada ≈1 s: 0x42 0x4D, longitud 28, 13 palabras (PM1,0, PM2,5, PM10 en CF=1 y atmosféricas, recuentos >0,3/0,5/1/2,5/5/10 µm por 0,1 L) y suma de comprobación. SET a GND = reposo (ventilador parado); RESET a GND = reinicio. Tarda ≈30 s en estabilizarse. Pines (adaptador): VCC, GND, SET, RX, TX, RST. ESP32-S3: sensor TX → GPIO18, sensor RX ← GPIO17 (Serial1).',
  pins: [{ n: 'VCC', dx: 0 }, { n: 'GND', dx: 1 }, { n: 'SET', dx: 2 }, { n: 'RX', dx: 3 }, { n: 'TX', dx: 4 }, { n: 'RST', dx: 5 }], box: { x: -34, y: -190, w: 144, h: 194 },
  stim: [{ k: 'pm25', label: 'PM2,5', unit: 'µg/m³', min: 0, max: 500, step: 1, def: 8 }], props: [SRC],
  meas(s, p) { const e = srcEnv(s, p); return e ? { pm25: e.pm25, pm10: e.pm10, pm1: e.pm1 } : { pm25: p.stim.pm25, pm10: p.stim.pm25 * 1.35 + 1.5, pm1: p.stim.pm25 * 0.65 }; },
  model(s, p) { p.__envOn = !!VT.env(s); const st = p.st, vc = V(s, p, 0) - V(s, p, 1); st.vcc = vc; st.pwr = vc > 0.5 && p.pins[1] === 0; st.ok = vc > 4.4 && vc < 5.7 && p.pins[1] === 0; st.over = (V(s, p, 3) - V(s, p, 1)) > 3.9;
    drv(p, 2, 3.3, 1e4); drv(p, 5, 3.3, 1e4); st.sleep = (V(s, p, 2) - V(s, p, 1)) < 0.8 || (V(s, p, 5) - V(s, p, 1)) < 0.8 || !!st.softSleep;
    if (!st.ok) { st.on0 = null; st.pm = null; if (st.pwr) lnk(p, 0, 1, 1 / (vc / 0.002)); return; }
    if (st.on0 == null) { st.on0 = s.t; st.frames = 0; st.nextF = s.t + 1; st.pm = { pm1: 0, pm25: 0, pm10: 0 }; st.passive = false; } lnk(p, 0, 1, 1 / (vc / (st.sleep ? 0.0002 : 0.1)));
    if (!st.sleep && !st.spun) st.spun = s.t; if (st.sleep) st.spun = null; drv(p, 4, 3.3, 100); },
  uart: { rx: 3, tx: 4, baud: 9600,
    pump(p, s, emit) { const st = p.st; if (!st.ok || st.sleep) return; while (st.outq && st.outq.length) emit(st.outq.shift()); if (st.passive || s.t < st.nextF) return; st.nextF = s.t + 1; this.frame(p, s, emit); },
    frame(p, s, emit) { const st = p.st, m = CAT.PMS5003.meas(s, p), k = 1 - Math.exp(-1 / 3);
      st.pm.pm25 += (m.pm25 - st.pm.pm25) * k; st.pm.pm10 += (m.pm10 - st.pm.pm10) * k; st.pm.pm1 += (m.pm1 - st.pm.pm1) * k;
      const r = (x) => Math.max(0, Math.round(x + (st.frames % 3 === 1 ? 1 : 0))), a = r(st.pm.pm1), b = r(st.pm.pm25), c = r(st.pm.pm10), n03 = Math.round(120 * b + 40);
      const w = [a, b, c, a, b, c, n03, Math.round(n03 * 0.35), Math.round(n03 * 0.08), Math.round(n03 * 0.012), Math.round(n03 * 0.003), Math.round(n03 * 0.0008), 0x9100];
      const f = [0x42, 0x4D, 0, 28]; w.forEach(x => { f.push((x >> 8) & 255, x & 255); }); let sum = 0; f.forEach(x => { sum += x; }); f.push((sum >> 8) & 255, sum & 255);
      st.frames++; st.last = { pm1: a, pm25: b, pm10: c, n03 }; emit(f); },
    onrx(p, b, s, baud) { const st = p.st; if (baud !== 9600) { st.badbaud = true; return; } if (!st.ok) return; st.rb = st.rb || []; if (!st.rb.length && b !== 0x42) return; st.rb.push(b); if (st.rb.length === 2 && st.rb[1] !== 0x4D) st.rb = []; if (st.rb.length < 7) return;
      const r = st.rb; st.rb = []; const sum = 0x42 + 0x4D + r[2] + r[3] + r[4], ck = (r[5] << 8) | r[6]; if (sum !== ck) return; const cmd = r[2], d = (r[3] << 8) | r[4];
      if (cmd === 0xE1) { st.passive = d === 0; } else if (cmd === 0xE2 && st.passive && !st.sleep) { st.outq = st.outq || []; this.frame(p, s, (f) => st.outq.push(f)); } else if (cmd === 0xE4) { st.softSleep = d === 0; if (!st.softSleep) st.nextF = s.t + 1; } } },
  readout(it, sv) { const st = statsOf(sv); if (!st.pwr) return 'sin alimentación (VCC = 5 V, GND a masa)'; if (!st.ok) return `alimentación insuficiente (${fx(st.vcc)} V): el PMS5003 necesita 4,5–5,5 V`;
    return (st.sleep ? 'en reposo (SET o RESET a nivel bajo): ventilador parado\n' : (st.last ? `PM1,0 ${st.last.pm1} · PM2,5 ${st.last.pm25} · PM10 ${st.last.pm10} µg/m³\nrecuento >0,3 µm: ${st.last.n03} por 0,1 L (estimado)\ntramas enviadas: ${st.frames}${st.passive ? ' (modo pasivo)' : ''}\n` : 'arrancando (la primera trama sale a ≈1 s)\n')) + (st.over ? '⚠ RX recibe 5 V: el PMS5003 espera lógica de 3,3 V\n' : '') + (st.badbaud ? '⚠ el programa le habla a otra velocidad: usa 9600 baudios\n' : '') + (st.cross ? '⚠ TX con TX / RX con RX: cruza las líneas\n' : '') + srcNote(it, sv); }, maxV: 6,
  draw(it, sv) { const st = statsOf(sv), on = st.ok && !st.sleep;
    const ribbon = [0, 1, 2, 3, 4, 5].map(i => `<line x1="${i * P}" y1="-6" x2="${i * 14}" y2="-90" stroke="${['#b33', '#222', '#c9a227', '#2a7ab8', '#3a9a52', '#8a8a8a'][i]}" stroke-width="3.2"/>`).join('');
    const blades = [0, 1, 2, 3, 4, 5].map(i => `<path d="M0,0 L0,-22 Q9,-20 11,-7 Z" fill="#555" transform="rotate(${i * 60})"/>`).join('');
    return `${ribbon}<rect x="-34" y="-190" width="144" height="100" rx="5" fill="#bfc3c6" stroke="#6c7073" stroke-width="1.6"/><rect x="-28" y="-184" width="132" height="88" rx="3" fill="#cfd3d6" stroke="#9aa0a4"/>
      <g transform="translate(-4 -140)"><circle r="28" fill="#2b2f33" stroke="#111"/><circle r="24" fill="#3a3f43"/>${on ? `<circle r="23" fill="#888" opacity=".35"/>` : blades}<circle r="4.6" fill="#9aa0a3"/></g>
      <rect x="42" y="-176" width="50" height="11" rx="2" fill="#2b2f33"/><text x="67" y="-168" font-size="6" text-anchor="middle" fill="#cfd3d6">ENTRADA</text><rect x="42" y="-114" width="50" height="11" rx="2" fill="#2b2f33"/><text x="67" y="-106" font-size="6" text-anchor="middle" fill="#cfd3d6">SALIDA</text>
      <text x="67" y="-144" font-size="9" font-weight="700" text-anchor="middle" fill="#333">PMS5003</text><text x="67" y="-133" font-size="5.5" text-anchor="middle" fill="#555">PLANTOWER</text>${led(96, -102, on, '#3be39c', 2.4)}${pinsSvg(this, true, '#fff', -9)}`; } });

/* ---------- GPS NEO-6M / NEO-M8N (UART NMEA 9600) ---------- */
reg('GPS', { name: 'GPS NEO-6M / M8N (UART)', uart: { rx: 1, tx: 2, baud: 9600 },
  desc: 'Módulo GPS (GY-GPS6MV2 con u-blox NEO-6M o NEO-M8N): UART 9600 baudios, NMEA 0183 a 1 Hz (GGA, GLL, GSA, GSV, RMC, VTG; el M8N habla «GN…» al usar varios sistemas). Alimentación 3,3–5 V (≈45 mA); TX del módulo → RX del ESP32. Sin fix envía las frases vacías; el primer fix tarda ≈2 s (caliente), ≈10 s (templado) o ≈30 s (frío) y exige ≥4 satélites con el cielo despejado. El LED parpadea a 1 Hz cuando hay fix. Librería TinyGPSPlus (encode, location.lat(), satellites.value(), speed.kmph()…). ESP32-S3: módulo TX → GPIO16, módulo RX ← GPIO15 (Serial2).',
  pins: [{ n: 'VCC', dx: 0 }, { n: 'RX', dx: 1 }, { n: 'TX', dx: 2 }, { n: 'GND', dx: 3 }], box: { x: -18, y: -150, w: 126, h: 156 },
  stim: [{ k: 'lat', label: 'Latitud', unit: '°', min: -85, max: 85, step: 0.0001, def: 36.7213 }, { k: 'lon', label: 'Longitud', unit: '°', min: -180, max: 180, step: 0.0001, def: -4.4214 }, { k: 'alt', label: 'Altitud', unit: 'm', min: 0, max: 3000, step: 1, def: 50 },
    { k: 'vel', label: 'Velocidad', unit: 'km/h', min: 0, max: 250, step: 1, def: 0 }, { k: 'hdg', label: 'Rumbo', unit: '°', min: 0, max: 359, step: 1, def: 90 }, { k: 'sats', label: 'Satélites', unit: '', min: 0, max: 14, step: 1, def: 9 }],
  props: [SRC, { k: 'chip', label: 'Chip', opts: ['NEO-6M', 'NEO-M8N'], def: 'NEO-6M' }, { k: 'ttff', label: 'Arranque', opts: ['Caliente (≈2 s)', 'Templado (≈10 s)', 'Frío (≈30 s)'], def: 'Templado (≈10 s)' }],
  meas(s, p) { const e = srcEnv(s, p), q = p.stim; return e ? { alt: e.alt, vel: e.gsk != null ? e.gsk : e.vk, hdg: e.hdg, sats: e.sats, env: 1, lat: e.lat, lon: e.lon, fix: e.fix } : { alt: q.alt, vel: q.vel, hdg: q.hdg, sats: q.sats }; },
  model(s, p) { p.__envOn = !!VT.env(s); const st = p.st, vc = V(s, p, 0) - V(s, p, 3); st.vcc = vc; st.ok = vc > 2.7 && vc < 5.6 && p.pins[3] === 0; st.over = (V(s, p, 1) - V(s, p, 3)) > 3.9; if (!st.ok) { st.on0 = null; return; }
    lnk(p, 0, 3, 1 / (vc / 0.045)); if (st.on0 == null) { st.on0 = s.t; st.dN = 0; st.dE = 0; st.next = s.t + 1; st.n = 0; }
    const m = CAT.GPS.meas(s, p), v = m.vel / 3.6, a = m.hdg * Math.PI / 180; st.dN += v * Math.cos(a) * s.dt; st.dE += v * Math.sin(a) * s.dt; st.m = m;
    const need = /Caliente/.test(p.o.ttff) ? 2 : /Frío/.test(p.o.ttff) ? 30 : 10; st.fix = m.sats >= 4 && m.fix !== 0 && s.t - st.on0 >= need; st.lat = p.stim.lat + st.dN / 111320; st.lon = p.stim.lon + st.dE / (111320 * Math.cos(st.lat * Math.PI / 180)); if (m.lat != null) { st.lat = m.lat; st.lon = m.lon; } drv(p, 2, 3.3, 100); },
  uart: { rx: 1, tx: 2, baud: 9600,
    pump(p, s, emit) { const st = p.st; if (!st.ok || s.t < st.next) return; st.next += 1; if (st.next < s.t) st.next = s.t + 1; emit(VT.nmea(p, s)); },
    onrx(p, b, s, baud) { if (baud !== 9600) p.st.badbaud = true; } },
  readout(it, sv) { const st = statsOf(sv); if (st.ok === false) return 'sin alimentación válida (3,3–5 V y GND a masa)'; if (!st.m) return 'arrancando…'; const m = st.m;
    return (st.fix ? `FIX con ${m.sats} satélites\n${fx(st.lat, 5)}°, ${fx(st.lon, 5)}°\naltitud ${fx(m.alt, 0)} m · ${fx(m.vel, 0)} km/h · rumbo ${fx(m.hdg, 0)}°\n` : (m.sats < 4 ? 'sin fix: menos de 4 satélites (cielo tapado)\n' : 'buscando satélites (arranque en frío/templado)…\n')) + (st.over ? '⚠ RX recibe 5 V: el chip u-blox es de 3,3 V\n' : '') + (st.badbaud ? '⚠ el programa usa otra velocidad: el módulo va a 9600 baudios\n' : '') + (st.cross ? '⚠ TX con TX / RX con RX: cruza las líneas\n' : '') + srcNote(it, sv); }, maxV: 6,
  draw(it, sv) { const st = statsOf(sv);
    return `<rect x="-18" y="-146" width="126" height="138" rx="4" fill="#1d3f86" stroke="#0e2252"/>${hole(-8, -136)}${hole(98, -136)}${hole(-8, -18)}${hole(98, -18)}
      <rect x="2" y="-142" width="80" height="74" rx="3" fill="#e9e2c8" stroke="#a79f87" stroke-width="1.4"/><rect x="9" y="-135" width="66" height="60" rx="2" fill="#f3eed8" stroke="#c9c1a3"/><circle cx="42" cy="-105" r="3.6" fill="#b9b190"/><text x="42" y="-82" font-size="5.5" text-anchor="middle" fill="#8f875f">ANTENA CERÁMICA</text>
      <rect x="22" y="-60" width="28" height="22" rx="2" fill="#262a2b" stroke="#111"/><text x="36" y="-50" font-size="5.5" text-anchor="middle" fill="#9aa0a3">${esc((it.o && it.o.chip) || 'NEO-6M')}</text><text x="36" y="-43" font-size="4.6" text-anchor="middle" fill="#9aa0a3">u-blox</text>${smd(58, -56, 9, 5)}${smd(58, -47, 9, 5)}${led(92, -52, st.fix, '#e0432f', 3)}<text x="60" y="-24" font-size="9" font-weight="700" fill="#e7eefc">GPS</text>${pinsSvg(this, true, '#e7eefc', -9)}`; } });

/* ---------- módulo MicroSD (SPI) ---------- */
reg('SDMOD', { name: 'Módulo MicroSD (SPI)', fs: true, files: true,
  desc: 'Módulo lector de tarjetas microSD por SPI (ESP32-S3: CS = GPIO10, MOSI = GPIO11, SCK = GPIO12, MISO = GPIO13). Dos tipos: adaptador sin regulador (alimentado a 3,3 V, como en el esquema del pod) y módulo con regulador AMS1117 y adaptador de niveles, que SÍ necesita 5 V (con 3,3 V no arranca). Librería SD: SD.begin(CS), SD.open("/log.csv", FILE_APPEND). Los datos solo quedan en la tarjeta tras flush() o close() (o al llenar un sector de 512 B): si se corta la alimentación antes, se pierden. En el ESP32 FILE_WRITE borra el fichero; usa FILE_APPEND para añadir. La tarjeta conserva sus ficheros al reiniciar la simulación y se pueden descargar.',
  pins: [{ n: 'GND', dx: 0 }, { n: 'VCC', dx: 1 }, { n: 'MISO', dx: 2 }, { n: 'MOSI', dx: 3 }, { n: 'SCK', dx: 4 }, { n: 'CS', dx: 5 }], box: { x: -26, y: -140, w: 144, h: 146 },
  stim: [{ k: 'ins', label: 'Tarjeta insertada', type: 'bool', def: 1 }, { k: 'wp', label: 'Protegida (solo lectura)', type: 'bool', def: 0 }],
  props: [{ k: 'tipo', label: 'Tipo de módulo', opts: ['Adaptador 3,3 V', 'Con regulador 5 V'], def: 'Adaptador 3,3 V' }, { k: 'cap', label: 'Tarjeta', opts: ['2 GB (FAT16)', '16 GB (FAT32)'], def: '16 GB (FAT32)' }],
  model(s, p) { const st = p.st, vc = V(s, p, 1) - V(s, p, 0), reg5 = p.o.tipo && p.o.tipo.indexOf('regulador') >= 0; st.vcc = vc; st.reg5 = reg5; st.ok = false; st.why = '';
    if (p.pins[0] !== 0) { st.why = 'sin masa'; return; } if (vc < 1) { st.why = 'sin alimentación'; return; }
    if (reg5) { if (vc < 4.4) { st.why = 'el regulador necesita ≥4,5 V (con 3,3 V la tarjeta recibe ≈2,2 V y no arranca)'; return; } } else { if (vc > 3.7) { st.why = '5 V directos a una tarjeta de 3,3 V: se estropea'; return; } if (vc < 2.7) { st.why = 'tensión baja (necesita 2,7–3,6 V)'; return; } }
    st.ok = !!p.stim.ins; lnk(p, 1, 0, 1 / (vc / (st.busy ? 0.08 : 0.02))); drv(p, 5, vc, 5e4); },
  fileList(it, sv) { const fs = (sv && sv.fs) || it.fs || {}; return Object.keys(fs).sort().map(n => ({ name: n, size: String(fs[n]).length })); },
  readout(it, sv) { const st = statsOf(sv), fs = (sv && sv.fs) || it.fs || {}, names = Object.keys(fs).sort(), used = names.reduce((a, n) => a + String(fs[n]).length, 0);
    const hd = !it.stim.ins ? 'sin tarjeta' : st.ok === false ? st.why : st.mounted ? 'tarjeta montada (SD.begin correcto)' : 'alimentado, esperando SD.begin()';
    return hd + `\n${it.o.cap}: ${names.length} fichero${names.length === 1 ? '' : 's'} · ${used >= 1024 ? fx(used / 1024) + ' KB' : used + ' B'} usados` + (names.length ? '\n' + names.slice(0, 8).map(n => `· ${n} (${String(fs[n]).length} B)`).join('\n') : ''); }, maxV: 6,
  draw(it, sv) { const st = statsOf(sv), ins = it.stim.ins;
    return `<rect x="-26" y="-136" width="144" height="128" rx="4" fill="#1d5aa8" stroke="#0e2f66"/>${hole(-16, -126)}${hole(108, -126)}${hole(-16, -18)}${hole(108, -18)}
      <rect x="-4" y="-128" width="92" height="60" rx="2" fill="#c9ccd0" stroke="#7b8085"/><rect x="2" y="-122" width="80" height="44" fill="#9aa0a4"/>${ins ? `<rect x="14" y="-132" width="38" height="50" rx="3" fill="#2b2f33" stroke="#000"/><rect x="18" y="-126" width="30" height="9" fill="#caa23a"/><text x="33" y="-98" font-size="6.5" font-weight="700" text-anchor="middle" fill="#9aa0a3">microSD</text>` : '<text x="42" y="-96" font-size="7" text-anchor="middle" fill="#555">sin tarjeta</text>'}
      ${chip(92, -92, 20, 12, '')}${smd(92, -74, 9, 5)}${st.reg5 ? chip(92, -62, 22, 10, '1117') : ''}${led(96, -44, st.ok, '#3be39c', 3)}<text x="-18" y="-40" font-size="9" font-weight="700" fill="#e7eefc">SD</text>${pinsSvg(this, true, '#e7eefc', -9)}`; } });

/* ---------- Controladora de vuelo (Pixhawk · ArduPilot/PX4): puerto TELEM2 con MAVLink ---------- */
const MAVN = { 0: ['HEARTBEAT', 50, 9], 1: ['SYS_STATUS', 124, 43], 24: ['GPS_RAW_INT', 24, 52], 29: ['SCALED_PRESSURE', 115, 16], 30: ['ATTITUDE', 39, 28], 33: ['GLOBAL_POSITION_INT', 104, 28], 74: ['VFR_HUD', 20, 20], 107: ['HIL_SENSOR', 108, 65], 113: ['HIL_GPS', 124, 39], 251: ['NAMED_VALUE_FLOAT', 170, 18], 253: ['STATUSTEXT', 83, 54], 254: ['DEBUG', 46, 9] };
VT.MAVN = MAVN;
const crcAcc = (b, c) => { let t = (b ^ (c & 0xFF)) & 0xFF; t = (t ^ (t << 4)) & 0xFF; return ((c >> 8) ^ (t << 8) ^ (t << 3) ^ (t >> 4)) & 0xFFFF; };
VT.crc = (bytes, extra) => { let c = 0xFFFF; bytes.forEach(b => { c = crcAcc(b, c); }); return crcAcc(extra, c); };
const rd32 = (a, o) => (a[o] | (a[o + 1] << 8) | (a[o + 2] << 16) | (a[o + 3] << 24)) >>> 0, rdf = (a, o) => { const u = new DataView(new ArrayBuffer(4)); u.setUint32(0, rd32(a, o), true); return u.getFloat32(0, true); };
const txt = (a, o, n) => { let r = ''; for (let i = 0; i < n && a[o + i]; i++) r += String.fromCharCode(a[o + i]); return r; };
reg('PIXHAWK', { name: 'Controladora de vuelo (Pixhawk · TELEM2)', uart: { rx: 2, tx: 1, baud: 57600 },
  desc: 'Controladora de vuelo ArduPilot/PX4 (Pixhawk): puerto TELEM2 como enlace MAVLink con el pod. Los parámetros SERIAL2_PROTOCOL = 2 (MAVLink 2) y SERIAL2_BAUD = 57 (57600 baudios) son los del esquema. Esta pieza envía un HEARTBEAT por segundo y decodifica lo que le manda el ESP32-S3 (GPIO5 = TX → TELEM2 RX; GPIO4 = RX ← TELEM2 TX), comprobando la suma CRC-16/X.25 con el «CRC_EXTRA» de cada mensaje: HEARTBEAT, NAMED_VALUE_FLOAT (ENV_CO2, ENV_PM25…), STATUSTEXT, HIL_SENSOR (la presión diferencial que ArduPilot usa como airspeed con ARSPD_TYPE = 8). El pin +5 V del conector NO se conecta: el pod se alimenta de un BEC externo con masa común.',
  pins: [{ n: '+5V', dx: 0 }, { n: 'TX', dx: 1 }, { n: 'RX', dx: 2 }, { n: 'GND', dx: 3 }], box: { x: -20, y: -150, w: 117, h: 156 },
  stim: [], props: [{ k: 'prot', label: 'SERIAL2_PROTOCOL', opts: ['2 · MAVLink 2', '1 · MAVLink 1', '0 · Ninguno'], def: '2 · MAVLink 2' }, { k: 'baud', label: 'SERIAL2_BAUD', opts: ['57 · 57600', '115 · 115200', '921 · 921600'], def: '57 · 57600' }],
  model(s, p) { const st = p.st; st.ok = p.pins[3] === 0; st.v5 = (V(s, p, 0) - V(s, p, 3)) > 1.5; if (!st.ok) return; drv(p, 1, 3.3, 150); st.baud = +String(p.o.baud).split('· ')[1] || 57600; st.proto = +String(p.o.prot)[0]; },
  uart: { rx: 2, tx: 1, baud: 57600, baudOf: (p) => p.st.baud || 57600,
    pump(p, s, emit) { const st = p.st; if (!st.ok || st.proto === 0) return; if (st.hb === undefined) st.hb = s.t + 1; if (s.t < st.hb) return; st.hb += 1; st.seq = ((st.seq || 0) + 1) & 255; const pl = [0, 0, 0, 0, 20, 3, 0x81, 4, 3];
      if (st.proto === 1) { const b = [9, st.seq, 1, 1, 0].concat(pl), c = VT.crc(b, 50); emit([0xFE].concat(b, [c & 255, c >> 8])); } else { const b = [9, 0, 0, st.seq, 1, 1, 0, 0, 0].concat(pl), c = VT.crc(b, 50); emit([0xFD].concat(b, [c & 255, c >> 8])); } },
    onrx(p, b, s, baud) { const st = p.st; if (!st.ok) return; if (baud !== st.baud) { st.badbaud = baud; return; } st.badbaud = 0; if (st.proto === 0) return; const R = st.rx = st.rx || []; if (!R.length && b !== 0xFD && b !== 0xFE) { st.junk = (st.junk || 0) + 1; return; } R.push(b);
      const v2 = R[0] === 0xFD; if (R.length < 2) return; const len = R[1], tot = v2 ? 12 + len : 8 + len; if (R.length < tot) return; const fr = R.splice(0, R.length);
      const body = fr.slice(1, tot - 2), id = v2 ? fr[7] | (fr[8] << 8) | (fr[9] << 16) : fr[5], pay0 = v2 ? fr.slice(10, 10 + len) : fr.slice(6, 6 + len), ck = fr[tot - 2] | (fr[tot - 1] << 8), def = MAVN[id];
      if (!def) { st.unk = (st.unk || 0) + 1; st.lastUnk = id; return; } if (VT.crc(body, def[1]) !== ck) { st.bad = (st.bad || 0) + 1; st.lastBad = def[0]; return; }
      if (v2 !== (st.proto === 2)) { st.wrongv = (st.wrongv || 0) + 1; return; } const pay = pay0.slice(); while (pay.length < def[2]) pay.push(0); st.good = (st.good || 0) + 1; st.cnt = st.cnt || {}; st.cnt[def[0]] = (st.cnt[def[0]] || 0) + 1; st.nv = st.nv || {};
      if (id === 251) { st.nv[txt(pay, 8, 10)] = { v: rdf(pay, 4), t: s.t }; } else if (id === 253) { st.txt = (st.txt || []); st.txt.push(`[${pay[0]}] ${txt(pay, 1, 50)}`); if (st.txt.length > 4) st.txt.shift(); }
      else if (id === 107) { st.hil = { abs: rdf(pay, 44), diff: rdf(pay, 48), temp: rdf(pay, 56), t: s.t }; } else if (id === 0) { st.hbIn = (st.hbIn || 0) + 1; } } },
  readout(it, sv) { const st = statsOf(sv); if (!st.ok) return 'sin masa común: une GND de la controladora con GND del ESP32'; const lines = [`TELEM2: ${it.o.prot} · ${it.o.baud}`];
    if (st.v5) lines.push('⚠ +5 V del conector conectado: no alimentes el pod desde TELEM2 (usa el BEC)'); if (st.badbaud) lines.push(`⚠ el ESP32 transmite a ${st.badbaud} baud y SERIAL2_BAUD es ${st.baud}: basura en el puerto`); if (st.cross) lines.push('⚠ TX con TX / RX con RX: cruza las líneas');
    lines.push(`mensajes válidos: ${st.good || 0} · CRC erróneo: ${st.bad || 0}${st.lastBad ? ' (' + st.lastBad + ')' : ''}${st.wrongv ? ' · versión MAVLink distinta: ' + st.wrongv : ''}${st.unk ? ' · id desconocido ' + st.lastUnk : ''}`);
    if (st.cnt) lines.push(Object.keys(st.cnt).map(k => `${k} ×${st.cnt[k]}`).join(' · ')); if (st.nv) Object.keys(st.nv).sort().forEach(k => lines.push(`${k} = ${fx(st.nv[k].v, 1)}`));
    if (st.hil) lines.push(`HIL_SENSOR: ΔP ${fx(st.hil.diff * 100)} Pa → airspeed ${fx(Math.sqrt(2 * Math.max(st.hil.diff * 100, 0) / 1.225) * 3.6, 0)} km/h · P abs ${fx(st.hil.abs)} hPa`);
    (st.txt || []).forEach(t => lines.push('STATUSTEXT ' + t)); return lines.join('\n'); }, maxV: 6,
  draw(it, sv) { const st = statsOf(sv); return `<rect x="-20" y="-146" width="117" height="100" rx="8" fill="#26292b" stroke="#0e0f10" stroke-width="1.6"/><rect x="-12" y="-138" width="101" height="13" rx="2" fill="#3a3f43"/><text x="38" y="-128" font-size="6.5" font-weight="700" text-anchor="middle" fill="#e7e7e0">CONTROLADORA DE VUELO</text>
      <text x="38" y="-100" font-size="12" font-weight="700" text-anchor="middle" fill="#B85D34">ArduPilot</text><text x="38" y="-86" font-size="6.5" text-anchor="middle" fill="#9aa0a3">Pixhawk · TELEM2 · MAVLink</text>${led(-4, -62, st.ok, '#3be39c', 3)}${led(12, -62, st.good > 0, '#2f66b3', 3)}${led(28, -62, st.bad > 0, '#e0432f', 3)}
      <rect x="-10" y="-46" width="74" height="26" rx="2" fill="#f3f1e8" stroke="#a79f87"/>${[0, 1, 2, 3].map(i => `<path d="M${i * P},-20 L${i * P},-6" stroke="${['#b33', '#222', '#3a9a52', '#444'][i]}" stroke-width="3"/>`).join('')}<text x="27" y="-31" font-size="6" text-anchor="middle" fill="#555">JST-GH 4 hilos</text>${pinsSvg(this, true, '#fff', -9)}`; } });

/* ---------- NMEA 0183 del GPS ---------- */
VT.nmea = (p, s) => { const st = p.st, m = st.m, gn = p.o.chip === 'NEO-M8N', tk = gn ? 'GN' : 'GP', d = new Date((st.base = st.base || Date.now()) + (s.t - st.on0) * 1000), z = (n, w) => String(n).padStart(w || 2, '0');
  const tm = z(d.getUTCHours()) + z(d.getUTCMinutes()) + z(d.getUTCSeconds()) + '.00', dt = z(d.getUTCDate()) + z(d.getUTCMonth() + 1) + z(d.getUTCFullYear() % 100);
  const sent = (b) => { let c = 0; for (let i = 0; i < b.length; i++) c ^= b.charCodeAt(i); return '$' + b + '*' + hex2(c) + '\r\n'; };
  const ll = (v, lonQ) => { const a = Math.abs(v), dg = Math.floor(a), mn = (a - dg) * 60; return z(dg, lonQ ? 3 : 2) + z(Math.floor(mn), 2) + '.' + String(Math.round((mn - Math.floor(mn)) * 10000)).padStart(4, '0').slice(0, 4); };
  let out = '';
  const nsat = Math.min(12, m.sats), hd = clamp(1 + (12 - nsat) * 0.3, 0.8, 9.9), kn = m.vel / 1.852;
  const prn = [2, 5, 12, 13, 15, 18, 21, 24, 25, 29, 31, 32, 10, 20], used = prn.slice(0, nsat).map(x => z(x));
  if (st.fix) { const la = ll(st.lat), lo = ll(st.lon, 1), ns = st.lat >= 0 ? 'N' : 'S', ew = st.lon >= 0 ? 'E' : 'W';
    out += sent(`${tk}GGA,${tm},${la},${ns},${lo},${ew},1,${z(nsat)},${hd.toFixed(1)},${m.alt.toFixed(1)},M,49.9,M,,`);
    out += sent(`${tk}GLL,${la},${ns},${lo},${ew},${tm},A,A`); out += sent(`${tk}GSA,A,3,${used.concat(['', '', '', '', '', '', '', '', '', '', '', '']).slice(0, 12).join(',')},${(hd * 1.4).toFixed(1)},${hd.toFixed(1)},${(hd * 1.1).toFixed(1)}`);
    out += gsv(tk, m.sats, prn, s);
    out += sent(`${tk}RMC,${tm},A,${la},${ns},${lo},${ew},${kn.toFixed(2)},${m.hdg.toFixed(1)},${dt},,,A`); out += sent(`${tk}VTG,${m.hdg.toFixed(1)},T,,M,${kn.toFixed(2)},N,${m.vel.toFixed(1)},K,A`);
  } else { out += sent(`${tk}RMC,${tm},V,,,,,,,${dt},,,N`); out += sent(`${tk}VTG,,,,,,,,,N`); out += sent(`${tk}GGA,${tm},,,,,0,00,99.99,,,,,,`); out += sent(`${tk}GSA,A,1,,,,,,,,,,,,,99.99,99.99,99.99`); out += gsv(tk, Math.min(m.sats, 3), prn, s); out += sent(`${tk}GLL,,,,,${tm},V,N`); }
  function gsv(t, n, pr, ss) { n = Math.min(n, 14); if (!n) return sent(`GPGSV,1,1,00`); const tot = Math.ceil(n / 4); let r = ''; for (let i = 0; i < tot; i++) { let b = `GPGSV,${tot},${i + 1},${z(n)}`; for (let k = i * 4; k < Math.min(n, i * 4 + 4); k++) b += `,${z(pr[k])},${z(20 + (k * 17) % 60)},${z((k * 47) % 360, 3)},${z(28 + (k * 5 + Math.floor(ss.t)) % 16)}`; r += sent(b); } return r; }
  return Array.from(out).map(c => c.charCodeAt(0)); };

/* protección por tensión de alimentación (hoja de características) */
const SUP = root.DSim && root.DSim.SENSSUP; if (SUP) { Object.assign(SUP, { BME280: [0, 1, 4.3, 1], SCD4X: [0, 1, 6, 1], MS4525DO: [0, 1, 6, 1], MPXV7002DP: [0, 1, 17, 1], PMS5003: [0, 1, 6.5, 1], GPS: [0, 1, 6, 1], SDMOD: [1, 0, 6, 1] }); Object.keys(SUP).forEach(k => { if (CAT[k] && !CAT[k].maxV) CAT[k].maxV = SUP[k][2]; }); }
SC.H.vt = VT;
})(typeof window !== 'undefined' ? window : globalThis);
