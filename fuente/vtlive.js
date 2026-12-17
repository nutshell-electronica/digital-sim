/* Enlace en vivo con SANT·SIM (BroadcastChannel «santsim-electronica»), registrador de datos del vuelo, panel gráfico y exportación (CSV + informe HTML).
   Solo funciona si las dos pestañas se abren desde la misma web (https); desde archivos locales (file://) los navegadores aíslan cada archivo. */
(function (root) {
'use strict';
const VT = root.VT; if (!VT) return;
const LIVE = VT.LIVE = 'SANT·SIM (en vivo)';
const fx = (x, d) => (x == null || !isFinite(x)) ? '' : (+x).toFixed(d === undefined ? 1 : d).replace('.', ',');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- canal ---------- */
const L = VT.live = { ch: null, pkt: null, at: 0, n: 0, pres: null, presAt: 0, started: false, err: '' };
VT.liveStart = function () {
  if (L.started) return L; L.started = true;
  try { L.ch = new BroadcastChannel('santsim-electronica');
    L.ch.onmessage = (ev) => { const m = ev.data; if (!m) return; if (m.k === 'tel') { L.pkt = m; L.at = performance.now(); L.n++; VT.liveRec(m); } else if (m.k === 'pres') { L.pres = m; L.presAt = performance.now(); } };
    setInterval(() => { try { L.ch.postMessage({ k: 'rx', n: L.n, v: 1 }); } catch (e) { } }, 1000);
  } catch (e) { L.ch = null; L.err = 'Este navegador no permite comunicar pestañas (BroadcastChannel).'; }
  return L; };
VT.liveStatus = function () {
  if (L.err) return L.err; if (location.protocol === 'file:') return 'Abierto como archivo local: las pestañas no pueden comunicarse. Usa la web (https).';
  const now = performance.now();
  if (!L.pkt) return (L.pres && now - L.presAt < 3000) ? (L.pres.on ? 'El simulador de vuelo está en el hangar: pulsa «Volar».' : 'En el simulador de vuelo, activa «Enviar datos» en Electrónica adicional.') : 'Esperando al simulador de vuelo (ábrelo en otra pestaña de la misma web).';
  const age = (now - L.at) / 1000; if (age > 1.5) return `Sin datos desde hace ${fx(age, 0)} s (¿pausado o cerrado?): se mantienen los últimos valores.`;
  return `Conectado a SANT·SIM · ${L.pkt.pz ? 'en pausa' : 'volando'} · paquete ${L.n}`; };

/* paquete de SANT·SIM → magnitudes del ENV (lo usan el modelo y el registrador) */
function liveCur(k) {
  const v = Math.max(0, k.va || 0), rho = k.rho || 1.225;
  return { vk: v * 3.6, v, alt: k.alt, h: k.agl, T: k.T, RH: clamp(k.hum, 0, 100), co2: k.co2, pm25: k.pm25, pm10: k.pm10, pm1: k.pm1, sats: k.sats, hdg: k.crs, qnh: k.qnh, p: k.pr * 100, rho, dp: 0.5 * rho * v * v,
    plume: clamp(k.pl || 0, 0, 1), tf: k.t, ph: ({ ground: 'En tierra', flying: 'En vuelo', crashed: 'Accidente' }[k.st] || k.st || '—') + (k.pz ? ' (pausa)' : ''), fl: k.agl > 1 || k.gs > 1,
    lat: k.lat, lon: k.lon, gsk: k.gs * 3.6, fix: k.fix, pit: k.pit, rol: k.rol, bat: k.bp, bv: k.bv, bi: k.bi, ws: k.ws, wd: (k.wx != null && k.wz != null && (k.wx || k.wz)) ? ((Math.atan2(-k.wx, k.wz) * 180 / Math.PI) + 360) % 360 : k.wd, tas: v * 3.6, vz: k.vz, scn: k.scn, yaw: k.hdg, live: 1 }; }
/* modelo del ENV con datos reales; devuelve false si todavía no ha llegado ningún paquete */
VT.liveModel = function (s, p) {
  const st = p.st; VT.liveStart(); st.live = { st: VT.liveStatus() }; const k = L.pkt; if (!k) return false;
  st.cur = liveCur(k);
  VT.logTick(s, p); return true; };

/* ---------- registrador (1 muestra por segundo de simulación) ---------- */
const LOG = VT.log = { rec: true, rows: [], prev: [], lastT: -1e9, t0: null, lastTv: null, tb: 0, file: '' };
const COLS = [['t', 't (s)', 1], ['tv', 't vuelo (s)', 1], ['ph', 'fase', 0], ['lat', 'latitud (°)', 6], ['lon', 'longitud (°)', 6], ['alt', 'altitud (m)', 1], ['agl', 'altura s/suelo (m)', 1], ['ias', 'IAS (km/h)', 1], ['gs', 'vel. suelo (km/h)', 1], ['hdg', 'rumbo (°)', 0],
  ['pit', 'cabeceo (°)', 1], ['rol', 'alabeo (°)', 1], ['T', 'T (°C)', 1], ['RH', 'HR (%)', 0], ['p', 'P (hPa)', 1], ['co2', 'CO₂ (ppm)', 0], ['pm1', 'PM1 (µg/m³)', 1], ['pm25', 'PM2,5 (µg/m³)', 1], ['pm10', 'PM10 (µg/m³)', 1], ['sats', 'satélites', 0], ['fix', 'fix GPS', 0], ['bat', 'batería (%)', 0], ['bv', 'batería (V)', 1], ['bi', 'corriente (A)', 1], ['ws', 'viento (m/s)', 1], ['wd', 'viento de (°)', 0]];
VT.logCols = COLS;
VT.logTick = function (s, p) {
  if (!LOG.rec) return; const c = p.st.cur; if (!c) return; if (p.o && p.o.fuente === LIVE) return;   /* en vivo graba VT.liveRec, al llegar cada paquete */
  if (s.t < LOG.lastT - 0.5) { if (LOG.rows.length > 2) LOG.prev = LOG.rows; LOG.rows = []; LOG.lastT = -1e9; }   /* la simulación se ha reiniciado */
  if (s.t - LOG.lastT < 1) return; LOG.lastT = s.t;
  let lat = c.lat, lon = c.lon, fix = c.fix; const g = s.parts && s.parts.find(q => q.kind === 'GPS');
  if (lat == null && g && g.st && g.st.fix) { lat = g.st.lat; lon = g.st.lon; fix = 1; }
  pushRow(s.t, c, lat, lon, fix); };
function pushRow(t, c, lat, lon, fix) {
  if (LOG.rows.length < 20000) LOG.rows.push({ t, tv: c.live ? c.tf : c.tf < 0 ? null : c.tf, ph: c.ph, lat, lon, alt: c.alt, agl: c.h, ias: c.vk, gs: c.gsk != null ? c.gsk : c.vk, hdg: c.hdg, pit: c.pit, rol: c.rol, T: c.T, RH: c.RH, p: c.p / 100, co2: c.co2, pm1: c.pm1, pm25: c.pm25, pm10: c.pm10, sats: c.sats, fix, bat: c.bat, bv: c.bv, bi: c.bi, ws: c.ws, wd: c.wd, tas: c.tas, vz: c.vz, scn: c.scn }); }

/* En vivo se graba al llegar cada paquete del canal, no en el bucle de la simulación: así sigue grabando aunque esta pestaña
   quede en segundo plano mientras vuelas en la de SANT·SIM (el navegador para el dibujo y la simulación de las pestañas ocultas,
   pero sí les entrega los mensajes). El tiempo de cada fila es el del vuelo de SANT·SIM; cada vuelo nuevo continúa tras el anterior. */
const envLive = () => { try { const sim = root.App && root.App.boardEd && root.App.boardEd.sim, e = sim && sim.parts.find(q => q.kind === 'ENV'); return !!(e && e.o && e.o.fuente === LIVE); } catch (e) { return false; } };
VT.liveRec = function (k) {
  if (!LOG.rec || k.hg || !(k.t >= 0)) return;
  const tv = k.t; let nf = false;
  if (LOG.lastTv != null && tv < LOG.lastTv - 0.5) nf = true;   /* SANT·SIM ha empezado otro vuelo */
  else if (LOG.lastTv != null && tv - LOG.lastTv < 1) return;
  if (!envLive()) return;
  if (nf || LOG.lastTv == null) { const last = LOG.rows[LOG.rows.length - 1]; LOG.tb = last ? last.t + 1 - tv : 0; }
  LOG.lastTv = tv; const c = liveCur(k); pushRow(LOG.tb + tv, c, c.lat, c.lon, c.fix); };

const rowsAll = () => LOG.rows;
function stats(R) {
  const o = { n: R.length }; if (!R.length) return o; const col = (k) => R.map(r => r[k]).filter(v => v != null && isFinite(v)), mm = (k) => { const a = col(k); return a.length ? { min: Math.min.apply(null, a), max: Math.max.apply(null, a), avg: a.reduce((x, y) => x + y, 0) / a.length } : null; };
  o.dur = R[R.length - 1].t - R[0].t; ['alt', 'agl', 'ias', 'gs', 'T', 'RH', 'p', 'co2', 'pm1', 'pm25', 'pm10', 'sats', 'bat'].forEach(k => o[k] = mm(k));
  let d = 0, pr = null; R.forEach(r => { if (r.lat != null && r.fix !== 0) { if (pr) { const dy = (r.lat - pr.lat) * 111320, dx = (r.lon - pr.lon) * 111320 * Math.cos(r.lat * Math.PI / 180); d += Math.hypot(dx, dy); } pr = r; } });
  o.dist = d; o.t25 = R.filter(r => r.pm25 > 25).length; o.t35 = R.filter(r => r.pm25 > 35).length; o.i = R.reduce((a, r) => (r.pm25 > (a ? a.pm25 : -1) ? r : a), null); return o; }

/* ---------- gráficos (canvas) ---------- */
const INK = '#1F2421', AC = '#B85D34', SG = '#6A7B6C', GR = '#E2DFD8', T2 = '#696C69', SOFT = '#9A8F7C';
function chart(cv, R, series, o) {
  o = o || {}; const dpr = o.dpr || Math.min(2, root.devicePixelRatio || 1), W = o.w || cv.clientWidth || 280, H = o.h || cv.clientHeight || 120; cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#FBFAF8'; g.fillRect(0, 0, W, H); g.font = '10px Arial'; g.textBaseline = 'middle';
  const ml = 38, mr = 8, mt = 26, mb = 16, pw = W - ml - mr, ph = H - mt - mb;
  g.fillStyle = INK; g.font = 'bold 11px Arial'; g.textAlign = 'left'; g.fillText(o.title || '', 6, 9); g.font = '10px Arial';
  if (R.length < 2) { g.fillStyle = T2; g.textAlign = 'center'; g.fillText('sin datos todavía', W / 2, H / 2 + 4); return; }
  let lo = Infinity, hi = -Infinity; series.forEach(s => R.forEach(r => { const v = r[s.k]; if (v != null && isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
  if (!isFinite(lo)) { g.fillStyle = T2; g.textAlign = 'center'; g.fillText('sin datos', W / 2, H / 2 + 4); return; }
  if (o.min != null) lo = Math.min(lo, o.min); if (hi - lo < (o.minSpan || 1e-6)) { const m = (hi + lo) / 2, h = (o.minSpan || 1) / 2; lo = m - h; hi = m + h; } const pad = (hi - lo) * 0.08; if (o.min == null) lo -= pad; hi += pad;
  const t0 = R[0].t, t1 = R[R.length - 1].t, X = (t) => ml + (t - t0) / Math.max(1e-9, t1 - t0) * pw, Y = (v) => mt + (1 - (v - lo) / (hi - lo)) * ph;
  g.strokeStyle = GR; g.fillStyle = T2; g.lineWidth = 1; g.textAlign = 'right';
  for (let i = 0; i <= 3; i++) { const v = lo + (hi - lo) * i / 3, y = Y(v); g.beginPath(); g.moveTo(ml, y); g.lineTo(W - mr, y); g.stroke(); g.fillText(o.fmt ? o.fmt(v) : (Math.abs(hi - lo) < 5 ? v.toFixed(1) : v.toFixed(0)), ml - 4, y); }
  g.textAlign = 'center'; for (let i = 0; i <= 4; i++) { const t = t0 + (t1 - t0) * i / 4; g.fillText(fx(t - t0, 0) + ' s', X(t), H - 7); }
  if (o.band) { g.fillStyle = 'rgba(184,93,52,.10)'; const y = Y(o.band); if (y > mt && y < mt + ph) g.fillRect(ml, mt, pw, y - mt); }
  series.forEach((s, i) => { g.strokeStyle = s.c; g.lineWidth = i === 0 ? 1.8 : 1.2; g.beginPath(); let on = false; R.forEach(r => { const v = r[s.k]; if (v == null || !isFinite(v)) { on = false; return; } const x = X(r.t), y = Y(v); if (on) g.lineTo(x, y); else { g.moveTo(x, y); on = true; } }); g.stroke(); });
  g.textAlign = 'right'; let lx = W - mr; series.slice().reverse().forEach(s => { const w = g.measureText(s.l).width; g.fillStyle = s.c; g.fillRect(lx - w - 12, 19, 8, 8); g.fillStyle = T2; g.fillText(s.l, lx, 23); lx -= w + 20; }); }

const pmCol = (v) => { const k = clamp((v - 10) / 140, 0, 1), a = [106, 123, 108], b = [184, 93, 52]; return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * k)).join(',')})`; };
function trackMap(cv, R, o) {
  o = o || {}; const dpr = o.dpr || Math.min(2, root.devicePixelRatio || 1), W = o.w || cv.clientWidth || 280, H = o.h || cv.clientHeight || 160; cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#FBFAF8'; g.fillRect(0, 0, W, H); g.font = 'bold 11px Arial'; g.fillStyle = INK; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('Traza coloreada por PM2,5', 6, 9);
  const P = R.filter(r => r.lat != null && r.fix !== 0); if (P.length < 2) { g.font = '10px Arial'; g.fillStyle = T2; g.textAlign = 'center'; g.fillText('sin traza GPS todavía', W / 2, H / 2 + 4); return; }
  const la0 = P[0].lat, k = Math.cos(la0 * Math.PI / 180), pts = P.map(r => ({ x: (r.lon - P[0].lon) * 111320 * k, y: -(r.lat - la0) * 111320, v: r.pm25 }));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; pts.forEach(q => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); });
  const m = 14, top = 18, sc = Math.min((W - 2 * m) / Math.max(40, x1 - x0), (H - top - m) / Math.max(40, y1 - y0)), ox = (W - (x1 - x0) * sc) / 2 - x0 * sc, oy = top + ((H - top - m) - (y1 - y0) * sc) / 2 - y0 * sc;
  g.lineWidth = 3; g.lineCap = 'round'; for (let i = 1; i < pts.length; i++) { g.strokeStyle = pmCol(pts[i].v); g.beginPath(); g.moveTo(pts[i - 1].x * sc + ox, pts[i - 1].y * sc + oy); g.lineTo(pts[i].x * sc + ox, pts[i].y * sc + oy); g.stroke(); }
  const e = pts[pts.length - 1]; g.fillStyle = INK; g.beginPath(); g.arc(e.x * sc + ox, e.y * sc + oy, 3.5, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect(pts[0].x * sc + ox - 3, pts[0].y * sc + oy - 3, 6, 6);
  g.font = '10px Arial'; g.fillStyle = T2; g.textAlign = 'left'; const sl = [100, 200, 500, 1000].find(v => v * sc < W * 0.4) || 50; g.fillRect(8, H - 10, sl * sc, 2); g.fillText(sl + ' m · N ↑', 10 + sl * sc, H - 8); }

/* ---------- descargas ---------- */
function dl(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: type || 'text/plain' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
const stamp = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}`; };
VT.csv = function () { const R = rowsAll(), cell = (r, c) => { const v = r[c[0]]; if (v == null) return ''; return c[2] === 0 && typeof v === 'string' ? '"' + v.replace(/"/g, '""') + '"' : fx(v, c[2]); };
  return '﻿' + COLS.map(c => c[1]).join(';') + '\r\n' + R.map(r => COLS.map(c => cell(r, c)).join(';')).join('\r\n') + '\r\n'; };
function sdFiles(App) { const sd = App.boardEd && App.boardEd.sim && App.boardEd.sim.parts.find(p => p.kind === 'SDMOD'); const fs = sd && (sd.fs || (sd.st && sd.st.fs)) || {}; return Object.keys(fs).sort().map(n => ({ name: n, text: String(fs[n]) })); }

/* ---------- informe PDF (generador mínimo, sin librerías: Helvetica/Courier estándar + gráficas JPEG) ---------- */
async function pdfReport(App) {
  const R = rowsAll(), S = stats(R), sd = sdFiles(App), now = new Date(), live = !!(R.length && VT.live.pkt), serial = (App.mcuCtl && App.mcuCtl.serial) || '';
  const pix = App.boardEd.sim.parts.find(p => p.kind === 'PIXHAWK'), nv = pix && pix.st && pix.st.nv ? Object.keys(pix.st.nv).sort().map(k => [k, pix.st.nv[k].v]) : [];
  const W = 595.28, H = 841.89, M = 40, CW = W - 2 * M, mc = document.createElement('canvas').getContext('2d');
  const san = (x) => String(x == null ? '' : x).replace(/₂/g, '2').replace(/≥/g, '>=').replace(/≈/g, '~').replace(/→/g, '->').replace(/↑/g, '^').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\x7E -ÿ]/g, '?');
  const rgb = (c) => c.slice(1).match(/../g).map(h => (parseInt(h, 16) / 255).toFixed(3)).join(' '), pe = (x) => x.replace(/[\\()]/g, '\\$&');
  const tw = (x, sz, f) => { if (f === 'F3') return x.length * sz * 0.6; mc.font = (f === 'F2' ? 'bold ' : '') + sz + 'px Arial'; return mc.measureText(x).width; };
  const pages = [], imgs = []; let cur = null, y = 0;
  const newPage = () => { cur = [`${rgb('#F9F8F6')} rg 0 0 ${W} ${H} re f`]; pages.push(cur); y = M; };
  const need = (h) => { if (y + h > H - M - 14) newPage(); };
  const T = (x, yy, x_, sz, o) => { o = o || {}; const f = o.f || 'F1', t = san(x_); let xx = x; if (o.r) xx = x - tw(t, sz, f); cur.push(`BT /${f} ${sz} Tf ${rgb(o.c || INK)} rg ${xx.toFixed(2)} ${(H - yy).toFixed(2)} Td (${pe(t)}) Tj ET`); };
  const RECT = (x, yy, w, h, c) => cur.push(`${rgb(c)} rg ${x.toFixed(2)} ${(H - yy - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  const LN = (x1, yy, x2, c, w) => cur.push(`${rgb(c)} RG ${w || 0.6} w ${x1} ${(H - yy).toFixed(2)} m ${x2} ${(H - yy).toFixed(2)} l S`);
  const IM = (id, x, yy, w, h) => cur.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(H - yy - h).toFixed(2)} cm /Im${id} Do Q`);
  const addImg = (cv) => { const b = atob(cv.toDataURL('image/jpeg', 0.92).split(',')[1]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); imgs.push({ w: cv.width, h: cv.height, u }); return imgs.length; };
  const H2 = (t) => { need(40); y += 16; RECT(M, y, 26, 2.2, SG); T(M, y + 16, t, 13, { c: AC }); y += 26; };
  newPage();
  /* cabecera: avatar + nombre */
  if (root.__AVATAR__) { try { const im = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = root.__AVATAR__; }); const c = document.createElement('canvas'); c.width = c.height = 160; const g = c.getContext('2d'); g.fillStyle = '#F9F8F6'; g.fillRect(0, 0, 160, 160); g.beginPath(); g.arc(80, 80, 78, 0, 7); g.clip(); g.drawImage(im, 0, 0, 160, 160); IM(addImg(c), M, y, 30, 30); } catch (e) { } }
  T(M + 38, y + 19, 'José Luis Guerrero Marín', 11, { f: 'F2' }); y += 62;
  T(M, y, 'DIGITAL-SIM · EQUIPOS MICROPROGRAMABLES', 7.5, { c: T2 }); y += 30;
  T(M, y, 'Informe de vuelo y toma de datos', 24, { f: 'F2' }); y += 20;
  T(M, y, `${now.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })} · ${now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · origen de los datos: ${LOG.file ? 'archivo ' + LOG.file : live ? 'SANT·SIM en vivo' : 'vuelo de ejemplo del simulador digital'}`, 9, { c: T2 }); y += 8;
  /* resumen */
  const MM = (o, u, d) => o ? `${fx(o.min, d)} ... ${fx(o.max, d)} ${u}` : '-';
  const kv = [['Duración registrada', S.n ? `${fx(S.dur, 0)} s (${S.n} muestras, 1 por segundo)` : '-'], ['Distancia recorrida (GPS)', S.dist ? fx(S.dist / 1000, 2) + ' km' : '-'], ['Altura sobre el suelo', MM(S.agl, 'm', 0)], ['Velocidad aerodinámica', MM(S.ias, 'km/h', 0)],
    ['Temperatura', MM(S.T, '°C', 1)], ['Humedad', MM(S.RH, '%', 0)], ['CO2', MM(S.co2, 'ppm', 0)], ['PM2,5', S.pm25 ? `máx ${fx(S.pm25.max, 0)} · media ${fx(S.pm25.avg, 0)} µg/m³` : '-'],
    ['Tiempo con PM2,5 > 25 µg/m³', S.n ? `${S.t25} s${S.t35 ? ` (>35: ${S.t35} s)` : ''}` : '-'], ['Pico de PM2,5', S.i && S.i.pm25 != null ? `${fx(S.i.pm25, 0)} µg/m³ a los ${fx(S.i.t - R[0].t, 0)} s` + (S.i.lat != null ? ` · ${fx(S.i.lat, 5)}°, ${fx(S.i.lon, 5)}°` : '') : '-']];
  H2('Resumen'); kv.forEach(r => { need(18); T(M, y + 11, r[0], 9, { f: 'F2', c: T2 }); T(M + 190, y + 11, r[1], 9); y += 17; LN(M, y, M + CW, GR); });
  if (S.n < 2) { y += 10; need(30); RECT(M, y, 3, 24, AC); RECT(M + 3, y, CW - 3, 24, '#E9EDE8'); T(M + 12, y + 15, 'Todavía no hay datos suficientes: arranca la simulación y deja que se registren unos segundos.', 9); y += 30; }
  /* gráficas */
  const mk = (fn, w, h) => { const c = document.createElement('canvas'); fn(c, w, h); return addImg(c); };
  const CH = [
    mk((c) => chart(c, R, [{ k: 'agl', c: AC, l: 'altura (m)' }, { k: 'ias', c: SG, l: 'IAS (km/h)' }], { title: 'Altura (m) y velocidad aerodinámica (km/h)', w: 560, h: 220, dpr: 2, min: 0 })),
    mk((c) => chart(c, R, [{ k: 'pm25', c: AC, l: 'PM2,5' }, { k: 'pm10', c: SG, l: 'PM10' }, { k: 'pm1', c: SOFT, l: 'PM1' }], { title: 'Partículas (µg/m³)', w: 560, h: 220, dpr: 2, min: 0, minSpan: 20, band: 25 })),
    mk((c) => chart(c, R, [{ k: 'co2', c: AC, l: 'CO2 (ppm)' }], { title: 'CO2 (ppm)', w: 560, h: 220, dpr: 2, minSpan: 60 })),
    mk((c) => chart(c, R, [{ k: 'T', c: AC, l: 'T (°C)' }, { k: 'RH', c: SG, l: 'HR (%)' }], { title: 'Temperatura (°C) y humedad (%)', w: 560, h: 220, dpr: 2 })),
    mk((c) => chart(c, R, [{ k: 'p', c: INK, l: 'P (hPa)' }], { title: 'Presión (hPa)', w: 560, h: 220, dpr: 2, minSpan: 4 })),
    mk((c) => trackMap(c, R, { w: 560, h: 220, dpr: 2 }))];
  H2('Gráficas'); const cw = (CW - 12) / 2, ch = cw * 220 / 560;
  for (let k = 0; k < 6; k += 2) { need(ch + 8); IM(CH[k], M, y, cw, ch); IM(CH[k + 1], M + cw + 12, y, cw, ch); y += ch + 8; }
  T(M, y + 8, 'La banda sombreada de la gráfica de partículas marca 25 µg/m³ de PM2,5 (valor de referencia usado en este informe).', 7, { c: T2 }); T(M, y + 17, 'La traza va del verde salvia (aire limpio) al terracota (150 µg/m³ o más).', 7, { c: T2 }); y += 22;
  /* tabla */
  const step = Math.max(1, Math.ceil(R.length / 90)), dec = R.filter((r, i) => i % step === 0), TC = [['t', 't s', 0], ['agl', 'h m', 0], ['ias', 'IAS km/h', 0], ['T', 'T °C', 1], ['RH', 'HR %', 0], ['p', 'P hPa', 1], ['co2', 'CO2 ppm', 0], ['pm25', 'PM2,5', 0], ['pm10', 'PM10', 0], ['sats', 'sat.', 0]], cwid = CW / TC.length;
  if (dec.length) { H2(step > 1 ? `Tabla de datos (1 de cada ${step} muestras; el CSV las contiene todas)` : 'Tabla de datos'); const hdr = () => { need(24); TC.forEach((c, i) => T(M + cwid * (i + 1) - 6, y + 9, c[1], 7, { f: 'F2', c: T2, r: 1 })); y += 13; LN(M, y - 2, M + CW, '#B9B5AA'); };
    hdr(); dec.forEach(r => { if (y + 11 > H - M - 14) { newPage(); hdr(); } TC.forEach((c, i) => T(M + cwid * (i + 1) - 6, y + 8, fx(r[c[0]], c[2]) || '-', 7.5, { r: 1 })); y += 11; LN(M, y, M + CW, GR, 0.3); }); }
  /* otros bloques */
  const pre = (txt, max) => { const L = String(txt).split(/\r?\n/).map(san).filter(l => l.length), cut = L.length > max ? L.slice(0, max) : L; need(30); cut.forEach(l => { if (y + 9 > H - M - 14) newPage(); T(M + 6, y + 7, l.length > 110 ? l.slice(0, 110) + '...' : l, 7, { f: 'F3' }); y += 9; }); if (L.length > max) { need(10); T(M + 6, y + 7, `... (${L.length - max} líneas más: descarga el archivo desde el panel)`, 7, { c: T2 }); y += 10; } y += 4; };
  if (nv.length) { H2('Valores enviados a la controladora de vuelo (MAVLink)'); nv.forEach(r => { need(16); T(M, y + 10, r[0], 9, { f: 'F2', c: T2 }); T(M + 190, y + 10, fx(r[1], 3), 9); y += 15; LN(M, y, M + CW, GR); }); }
  sd.forEach(f => { H2('Tarjeta microSD · ' + f.name + ` (${f.text.length} B)`); pre(f.text, 40); });
  if (serial) { H2('Monitor serie (últimas líneas)'); const L = serial.split(/\r?\n/).filter(l => l.length); pre(L.slice(-30).join('\n'), 30); }
  /* pie con numeración */
  const N = pages.length; pages.forEach((pg, i) => { cur = pg; LN(M, H - 34, W - M, GR); T(M, H - 22, 'José Luis Guerrero Marín', 7.5, { c: T2 }); T(W - M, H - 22, `Página ${i + 1} de ${N}`, 7.5, { c: T2, r: 1 }); });
  /* ensamblado del PDF */
  const parts = [], enc = (x) => { const u = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) u[i] = x.charCodeAt(i) & 255; return u; }, offs = []; let len = 0;
  const put = (u) => { parts.push(u); len += u.length; }, obj = (n, body) => { offs[n] = len; put(enc(`${n} 0 obj\n`)); (Array.isArray(body) ? body : [body]).forEach(b => put(typeof b === 'string' ? enc(b) : b)); put(enc('\nendobj\n')); };
  const nI = imgs.length, base = 6 + nI; put(enc('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, `<< /Type /Pages /Count ${N} /Kids [${pages.map((_, i) => `${base + 2 * i + 1} 0 R`).join(' ')}] >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'); obj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
  imgs.forEach((im, i) => obj(6 + i, [`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.u.length} >>\nstream\n`, im.u, '\nendstream']));
  const res = `<< /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> /XObject << ${imgs.map((_, i) => `/Im${i + 1} ${6 + i} 0 R`).join(' ')} >> >>`;
  pages.forEach((pg, i) => { const c = enc(pg.join('\n')); obj(base + 2 * i, [`<< /Length ${c.length} >>\nstream\n`, c, '\nendstream']); obj(base + 2 * i + 1, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources ${res} /Contents ${base + 2 * i} 0 R >>`); });
  const total = base + 2 * N, xr = len; put(enc(`xref\n0 ${total}\n0000000000 65535 f \n` + offs.slice(1, total).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')));
  put(enc(`trailer\n<< /Size ${total} /Root 1 0 R /Info << /Title (Informe de vuelo - DIGITAL-SIM) /Author (Jose Luis Guerrero Marin) >> >>\nstartxref\n${xr}\n%%EOF\n`));
  return new Blob(parts, { type: 'application/pdf' }); }

/* ---------- panel ---------- */
const P = { open: false, mini: false, el: null, n: -1, sz: '', tick: 0 };
VT.panelInit = function (App) {
  if (P.el) return; const hx = document.querySelector('#hsx'); if (!hx) return;
  const btn = document.createElement('button'); btn.className = 'b sm'; btn.id = 'hdat'; btn.hidden = true; btn.textContent = '▤ Datos'; btn.title = 'Panel gráfico con los datos recogidos durante el vuelo'; hx.insertAdjacentElement('afterend', btn);
  const el = P.el = document.createElement('div'); el.id = 'vtp'; el.hidden = true;
  el.innerHTML = `<div class="vh"><b>Datos del vuelo</b><span class="vs" id="vts"></span><span class="sp"></span><button class="b sm" id="vtr" title="Pausa o reanuda el registro">● Grabando</button><button class="b sm" id="vtc">Borrar</button><button class="b sm" id="vtl" title="Abre el CSV de un vuelo real (el que graba el pod en la microSD) para verlo aquí y en «Mapa y viento»">📂 Cargar CSV</button><input type="file" id="vtlf" accept=".csv,.txt,text/csv" hidden><button class="b sm" id="vtv">⬇ CSV</button><button class="b sm" id="vth">⬇ Informe PDF</button><button class="b sm" id="vtw" title="Viento estimado con los giros y mapa 2D de contaminación por alturas (página HTML)">🗺 Mapa y viento</button><span class="vm"><button class="b sm" id="vtd">⬇ SD ▾</button><div id="vtm" hidden></div></span><button class="b sm" id="vtn" title="Contraer">▁</button><button class="b sm" id="vtx" title="Cerrar">✕</button></div>
  <div class="vk" id="vtk"></div><div class="vg"><canvas id="vc1"></canvas><canvas id="vc2"></canvas><canvas id="vc3"></canvas><canvas id="vc4"></canvas><canvas id="vc5"></canvas></div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s), setOpen = (o) => { P.open = o; P.n = -1; el.hidden = !o; btn.classList.toggle('on', o); };
  VT.panelOpen = setOpen; btn.onclick = () => setOpen(!P.open); $('#vtx').onclick = () => setOpen(false);
  $('#vtn').onclick = () => { P.mini = !P.mini; el.classList.toggle('mini', P.mini); $('#vtn').textContent = P.mini ? '▔' : '▁'; P.n = -1; };
  $('#vtr').onclick = () => { if (!LOG.rec && LOG.file) { if (!confirm(`Se quitará el vuelo cargado («${LOG.file}») para volver a grabar la simulación. ¿Continuar?`)) return; LOG.rows = []; LOG.prev = []; LOG.file = ''; LOG.lastT = -1e9; LOG.lastTv = null; LOG.tb = 0; P.n = -1; }
    LOG.rec = !LOG.rec; $('#vtr').textContent = LOG.rec ? '● Grabando' : '○ En pausa'; $('#vtr').classList.toggle('off', !LOG.rec); };
  $('#vtc').onclick = () => { if (LOG.rows.length > 5 && !confirm('Se borrarán los datos registrados. ¿Continuar?')) return; LOG.rows = []; LOG.prev = []; LOG.lastT = -1e9; LOG.lastTv = null; LOG.tb = 0; LOG.file = ''; P.n = -1; };
  $('#vtl').onclick = () => $('#vtlf').click();
  $('#vtlf').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) VT.loadCsvFile(App, f); };
  $('#vtv').onclick = () => { if (!LOG.rows.length) return App.toast('Aún no hay datos registrados.'); dl(`vuelo_${stamp()}.csv`, VT.csv(), 'text/csv;charset=utf-8'); };
  $('#vth').onclick = async () => { if (LOG.rows.length < 2) return App.toast('Aún no hay datos suficientes para el informe.'); try { dl(`informe_vuelo_${stamp()}.pdf`, await pdfReport(App), 'application/pdf'); } catch (e) { console.error(e); App.toast('No se pudo generar el PDF.'); } };
  $('#vtw').onclick = () => { try { VT.mapOpen && VT.mapOpen(App); } catch (e) { console.error(e); App.toast('No se pudo generar el mapa.'); } };
  $('#vtd').onclick = () => { const m = $('#vtm'), f = sdFiles(App); if (!m.hidden) { m.hidden = true; return; } m.innerHTML = f.length ? f.map((x, i) => `<button class="b sm" data-i="${i}">⬇ ${esc(x.name)} <span class="mut">${x.text.length} B</span></button>`).join('') : '<span class="mut">La tarjeta SD no tiene archivos todavía.</span>'; m.hidden = false;
    m.onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const x = f[+b.dataset.i]; dl(x.name, x.text, 'text/plain;charset=utf-8'); m.hidden = true; }; };
  P.btn = btn; };

VT.panelFrame = function (App) {
  const P_ = P; if (!P_.el) return; const on = App.page === 'board' && App.boardEd.sim && App.boardEd.sim.parts.some(p => p.kind === 'ENV'), hx = document.querySelector('#hsx');
  P_.btn.hidden = !on || (hx && hx.hidden); if (!on) { P_.el.hidden = true; return; } P_.el.hidden = !P_.open; if (!P_.open) return;
  const el = P_.el, pr = document.querySelector('.mcp'), vis = pr && pr.offsetParent !== null && !App.board.mcuHide, right = vis ? Math.round(innerWidth - pr.getBoundingClientRect().left + 8) : 8;
  el.style.right = right + 'px'; const sig = right + ':' + LOG.rows.length + ':' + P_.mini + ':' + innerWidth + 'x' + innerHeight + ':' + (App.boardEd.sim.parts.find(p => p.kind === 'ENV') || { st: {} }).st.cur;
  const R = rowsAll(), $ = (s) => el.querySelector(s), env = App.boardEd.sim.parts.find(p => p.kind === 'ENV'), lr = LOG.file && R[R.length - 1], c = lr ? { pm25: lr.pm25, co2: lr.co2, T: lr.T, RH: lr.RH, h: lr.agl, vk: lr.ias, sats: lr.sats } : env && env.st.cur, lv = env && env.st.live;
  $('#vts').textContent = LOG.file ? `Vuelo real cargado desde «${LOG.file}» (${LOG.rows.length} filas). El registro está en pausa; «● Grabando» lo quita y vuelve a la simulación.` : lv ? lv.st : (env && env.o && env.o.fuente === LIVE ? '' : env && env.o && env.o.fuente === VT.SURVEY ? 'Prospección con viento del simulador digital: pulsa «▶ Vuelo» en la pieza «Entorno de vuelo»; al terminar, abre «🗺 Mapa y viento»' : 'Vuelo de ejemplo del simulador digital (cambia la fuente en la pieza «Entorno de vuelo»)');
  const now = performance.now(); if (now - P_.tick < 500) return; P_.tick = now;
  const tile = (l, v, u) => `<div class="kt"><span>${l}</span><b>${v}</b><i>${u}</i></div>`;
  const LW = VT.windNow ? VT.windNow() : null, w = LW && LW.w, windTile = () => w && w.ok ? tile('Viento est.', fx(w.spd * 3.6, 0), 'km/h del ' + w.rumbo) : tile('Viento est.', '—', 'haz un giro');
  $('#vtk').innerHTML = c ? tile('PM2,5', fx(c.pm25, 0), 'µg/m³') + tile('CO₂', fx(c.co2, 0), 'ppm') + tile('T', fx(c.T, 1), '°C') + tile('HR', fx(c.RH, 0), '%') + tile('Altura', fx(c.h, 0), 'm') + tile('IAS', fx(c.vk, 0), 'km/h') + tile('Sat.', fx(c.sats, 0), '') + windTile() + tile('Muestras', R.length, '') : '<span class="mut">Arranca la simulación para ver datos.</span>';
  if (P_.mini) return; if (sig === P_.sig && R.length === P_.n && (!LW || LW.at === P_.lwat)) return; P_.sig = sig; P_.n = R.length; P_.lwat = LW && LW.at;
  chart($('#vc1'), R, [{ k: 'agl', c: AC, l: 'altura (m)' }, { k: 'ias', c: SG, l: 'IAS (km/h)' }], { title: 'Altura y velocidad', min: 0 });
  chart($('#vc2'), R, [{ k: 'pm25', c: AC, l: 'PM2,5' }, { k: 'pm10', c: SG, l: 'PM10' }, { k: 'pm1', c: SOFT, l: 'PM1' }], { title: 'Partículas (µg/m³)', min: 0, minSpan: 20, band: 25 });
  chart($('#vc3'), R, [{ k: 'co2', c: AC, l: 'ppm' }], { title: 'CO₂', minSpan: 60 });
  chart($('#vc4'), R, [{ k: 'T', c: AC, l: 'T °C' }, { k: 'RH', c: SG, l: 'HR %' }], { title: 'Temperatura y humedad' });
  if (VT.WD && LW && LW.G && LW.G.pts.length > 1) { const cv = $('#vc5'); VT.WD.map(cv, LW.G, VT.W.grid(LW.G, 'pm25', { air: true }), { wind: w, title: 'PM2,5 por celdas', legend: false, small: true }); } else trackMap($('#vc5'), R); };

/* ---------- vuelo real: carga un CSV en el registro (el de la microSD del pod o uno exportado) ---------- */
VT.loadCsv = function (App, text, name) {
  const r = VT.W.parseCsv(text), ng = r.rows.filter(x => x.lat != null).length;
  if (ng < 5) { App.toast(`«${name}» no sirve: ${r.warn[0] || 'tiene menos de 5 filas con posición GPS.'}`); return false; }
  if (LOG.rows.length > 5 && !LOG.file && !confirm('Se sustituirán los datos registrados por los del archivo. ¿Continuar?')) return false;
  LOG.rows = r.rows; LOG.prev = []; LOG.rec = false; LOG.file = name; LOG.lastT = -1e9; LOG.lastTv = null; LOG.tb = 0; P.n = -1;
  if (P.el) { const b = P.el.querySelector('#vtr'); b.textContent = '○ En pausa'; b.classList.add('off'); }
  App.toast(`Cargado «${name}»: ${r.n} filas (${ng} con GPS). El registro queda en pausa para no mezclarlo con la simulación.` + (r.warn.length ? ' Aviso: ' + r.warn[0] : ''));
  return r; };
VT.loadCsvFile = function (App, f) { const rd = new FileReader(); rd.onload = () => { try { VT.loadCsv(App, rd.result, f.name); } catch (e) { console.error(e); App.toast('No se pudo leer el CSV.'); } }; rd.readAsText(f); };

/* ---------- arranque con ?dron=1: monta el pod completo con la fuente en vivo ---------- */
VT.bootDron = function (App) {
  try { const e = App.boardEd, b = e.board; if (b.items.length && !b.items.some(i => i.type === 'SENS' && i.kind === 'ENV') && !confirm('Se sustituirá el montaje actual de la protoboard por el pod del dron. ¿Continuar?')) return;
    if (!b.items.some(i => i.type === 'SENS' && i.kind === 'ENV')) { b.items = []; b.nid = 1; b.mcu = { board: 'ESP32', code: '' }; e.sel = 'mcu'; e.changed(); if (e.showProps) e.showProps(); const sel = document.querySelector('#mcx'); sel.value = 'dron_pod'; sel.dispatchEvent(new Event('change')); }
    b.items.forEach(i => { if (i.type === 'SENS' && i.kind === 'ENV') { i.o = i.o || {}; i.o.fuente = LIVE; } }); e.changed();
    App.go('board'); VT.liveStart(); VT.panelOpen && VT.panelOpen(true); setTimeout(() => { const r = document.querySelector('#mcr'); if (r) r.click(); }, 500); App.toast('Pod del dron cargado y conectado a SANT·SIM (en vivo).');
  } catch (err) { console.error(err); } };
})(typeof window !== 'undefined' ? window : globalThis);
