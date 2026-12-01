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
    L.ch.onmessage = (ev) => { const m = ev.data; if (!m) return; if (m.k === 'tel') { L.pkt = m; L.at = performance.now(); L.n++; } else if (m.k === 'pres') { L.pres = m; L.presAt = performance.now(); } };
    setInterval(() => { try { L.ch.postMessage({ k: 'rx', n: L.n, v: 1 }); } catch (e) { } }, 1000);
  } catch (e) { L.ch = null; L.err = 'Este navegador no permite comunicar pestañas (BroadcastChannel).'; }
  return L; };
VT.liveStatus = function () {
  if (L.err) return L.err; if (location.protocol === 'file:') return 'Abierto como archivo local: las pestañas no pueden comunicarse. Usa la web (https).';
  const now = performance.now();
  if (!L.pkt) return (L.pres && now - L.presAt < 3000) ? (L.pres.on ? 'El simulador de vuelo está en el hangar: pulsa «Volar».' : 'En el simulador de vuelo, activa «Enviar datos» en Electrónica adicional.') : 'Esperando al simulador de vuelo (ábrelo en otra pestaña de la misma web).';
  const age = (now - L.at) / 1000; if (age > 1.5) return `Sin datos desde hace ${fx(age, 0)} s (¿pausado o cerrado?): se mantienen los últimos valores.`;
  return `Conectado a SANT·SIM · ${L.pkt.pz ? 'en pausa' : 'volando'} · paquete ${L.n}`; };

/* modelo del ENV con datos reales; devuelve false si todavía no ha llegado ningún paquete */
VT.liveModel = function (s, p) {
  const st = p.st; VT.liveStart(); st.live = { st: VT.liveStatus() }; const k = L.pkt; if (!k) return false;
  const v = Math.max(0, k.va || 0), rho = k.rho || 1.225;
  st.cur = { vk: v * 3.6, v, alt: k.alt, h: k.agl, T: k.T, RH: clamp(k.hum, 0, 100), co2: k.co2, pm25: k.pm25, pm10: k.pm10, pm1: k.pm1, sats: k.sats, hdg: k.crs, qnh: k.qnh, p: k.pr * 100, rho, dp: 0.5 * rho * v * v,
    plume: clamp(k.pl || 0, 0, 1), tf: k.t, ph: ({ ground: 'En tierra', flying: 'En vuelo', crashed: 'Accidente' }[k.st] || k.st || '—') + (k.pz ? ' (pausa)' : ''), fl: k.agl > 1 || k.gs > 1,
    lat: k.lat, lon: k.lon, gsk: k.gs * 3.6, fix: k.fix, pit: k.pit, rol: k.rol, bat: k.bp, bv: k.bv, bi: k.bi, ws: k.ws, live: 1 };
  VT.logTick(s, p); return true; };

/* ---------- registrador (1 muestra por segundo de simulación) ---------- */
const LOG = VT.log = { rec: true, rows: [], prev: [], lastT: -1e9, t0: null };
const COLS = [['t', 't (s)', 1], ['tv', 't vuelo (s)', 1], ['ph', 'fase', 0], ['lat', 'latitud (°)', 6], ['lon', 'longitud (°)', 6], ['alt', 'altitud (m)', 1], ['agl', 'altura s/suelo (m)', 1], ['ias', 'IAS (km/h)', 1], ['gs', 'vel. suelo (km/h)', 1], ['hdg', 'rumbo (°)', 0],
  ['pit', 'cabeceo (°)', 1], ['rol', 'alabeo (°)', 1], ['T', 'T (°C)', 1], ['RH', 'HR (%)', 0], ['p', 'P (hPa)', 1], ['co2', 'CO₂ (ppm)', 0], ['pm1', 'PM1 (µg/m³)', 1], ['pm25', 'PM2,5 (µg/m³)', 1], ['pm10', 'PM10 (µg/m³)', 1], ['sats', 'satélites', 0], ['fix', 'fix GPS', 0], ['bat', 'batería (%)', 0], ['bv', 'batería (V)', 1], ['bi', 'corriente (A)', 1], ['ws', 'viento (m/s)', 1]];
VT.logCols = COLS;
VT.logTick = function (s, p) {
  if (!LOG.rec) return; const c = p.st.cur; if (!c) return; if (p.o && p.o.fuente === LIVE && !c.live) return;
  if (s.t < LOG.lastT - 0.5) { if (LOG.rows.length > 2) LOG.prev = LOG.rows; LOG.rows = []; LOG.lastT = -1e9; }   /* la simulación se ha reiniciado */
  if (s.t - LOG.lastT < 1) return; LOG.lastT = s.t;
  let lat = c.lat, lon = c.lon, fix = c.fix; const g = s.parts && s.parts.find(q => q.kind === 'GPS');
  if (lat == null && g && g.st && g.st.fix) { lat = g.st.lat; lon = g.st.lon; fix = 1; }
  if (LOG.rows.length < 20000) LOG.rows.push({ t: s.t, tv: c.live ? c.tf : c.tf < 0 ? null : c.tf, ph: c.ph, lat, lon, alt: c.alt, agl: c.h, ias: c.vk, gs: c.gsk != null ? c.gsk : c.vk, hdg: c.hdg, pit: c.pit, rol: c.rol, T: c.T, RH: c.RH, p: c.p / 100, co2: c.co2, pm1: c.pm1, pm25: c.pm25, pm10: c.pm10, sats: c.sats, fix, bat: c.bat, bv: c.bv, bi: c.bi, ws: c.ws }); };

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

function reportHTML(App) {
  const R = rowsAll(), S = stats(R), sd = sdFiles(App), now = new Date(), live = !!(R.length && VT.live.pkt), serial = (App.mcuCtl && App.mcuCtl.serial) || '';
  const pix = App.boardEd.sim.parts.find(p => p.kind === 'PIXHAWK'), nv = pix && pix.st && pix.st.nv ? Object.keys(pix.st.nv).sort().map(k => [k, pix.st.nv[k].v]) : [];
  const img = (fn, w, h) => { const c = document.createElement('canvas'); fn(c, w, h); return c.toDataURL('image/png'); };
  const CH = [
    ['Altitud sobre el suelo y velocidad', (c) => chart(c, R, [{ k: 'agl', c: AC, l: 'altura (m)' }, { k: 'ias', c: SG, l: 'IAS (km/h)' }], { title: 'Altura (m) y velocidad aerodinámica (km/h)', w: 560, h: 220, dpr: 2, min: 0 })],
    ['Partículas', (c) => chart(c, R, [{ k: 'pm25', c: AC, l: 'PM2,5' }, { k: 'pm10', c: SG, l: 'PM10' }, { k: 'pm1', c: SOFT, l: 'PM1' }], { title: 'Partículas (µg/m³)', w: 560, h: 220, dpr: 2, min: 0, minSpan: 20, band: 25 })],
    ['CO₂', (c) => chart(c, R, [{ k: 'co2', c: AC, l: 'CO₂ (ppm)' }], { title: 'CO₂ (ppm)', w: 560, h: 220, dpr: 2, minSpan: 60 })],
    ['Temperatura y humedad', (c) => chart(c, R, [{ k: 'T', c: AC, l: 'T (°C)' }, { k: 'RH', c: SG, l: 'HR (%)' }], { title: 'Temperatura (°C) y humedad (%)', w: 560, h: 220, dpr: 2 })],
    ['Presión', (c) => chart(c, R, [{ k: 'p', c: INK, l: 'P (hPa)' }], { title: 'Presión (hPa)', w: 560, h: 220, dpr: 2, minSpan: 4 })],
    ['Traza', (c) => trackMap(c, R, { w: 560, h: 320, dpr: 2 })]];
  const av = root.__AVATAR__ ? `<img src="${root.__AVATAR__}" alt="" style="width:44px;height:44px;border-radius:50%">` : '';
  const M = (o, u, d) => o ? `${fx(o.min, d)} … ${fx(o.max, d)} ${u}` : '—';
  const kv = [['Duración registrada', S.n ? fx(S.dur, 0) + ' s (' + S.n + ' muestras, 1 por segundo)' : '—'], ['Distancia recorrida (GPS)', S.dist ? fx(S.dist / 1000, 2) + ' km' : '—'], ['Altura sobre el suelo', M(S.agl, 'm', 0)], ['Velocidad aerodinámica', M(S.ias, 'km/h', 0)],
    ['Temperatura', M(S.T, '°C', 1)], ['Humedad', M(S.RH, '%', 0)], ['CO₂', M(S.co2, 'ppm', 0)], ['PM2,5', S.pm25 ? `máx ${fx(S.pm25.max, 0)} · media ${fx(S.pm25.avg, 0)} µg/m³` : '—'],
    ['Tiempo con PM2,5 > 25 µg/m³', S.n ? `${S.t25} s${S.t35 ? ` (>35: ${S.t35} s)` : ''}` : '—'], ['Pico de PM2,5', S.i && S.i.pm25 != null ? `${fx(S.i.pm25, 0)} µg/m³ a los ${fx(S.i.t - R[0].t, 0)} s` + (S.i.lat != null ? ` · ${fx(S.i.lat, 5)}°, ${fx(S.i.lon, 5)}°` : '') : '—']];
  const dec = R.length > 400 ? R.filter((r, i) => i % Math.ceil(R.length / 400) === 0) : R, shown = ['t', 'agl', 'ias', 'T', 'RH', 'p', 'co2', 'pm25', 'pm10', 'sats'], cols = COLS.filter(c => shown.indexOf(c[0]) >= 0);
  const css = 'body{margin:0;background:#F9F8F6;color:#1F2421;font:13px/1.55 Arial,sans-serif}.pg{max-width:960px;margin:0 auto;padding:36px 32px}h1{font-size:30px;line-height:1.1;margin:6px 0 4px}h2{font-size:17px;color:#B85D34;font-weight:400;margin:30px 0 10px;border-top:3px solid #6A7B6C;padding-top:10px;width:100%}.top{display:flex;align-items:center;gap:10px;font-weight:700}.mut{color:#696C69}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #E2DFD8;padding:4px 8px;text-align:left;font-size:12px}th{color:#696C69;font-weight:700}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}.g{display:grid;grid-template-columns:1fr 1fr;gap:14px}.g img{width:100%;border:1px solid #E2DFD8;border-radius:6px}pre{background:#E9EDE8;border-left:4px solid #B85D34;padding:10px 12px;overflow:auto;font:11px/1.4 "Courier New",monospace;max-height:420px}.nota{background:#E9EDE8;border-left:4px solid #B85D34;padding:8px 12px;border-radius:0 6px 6px 0}@media print{body{background:#fff}pre{max-height:none}.g img{break-inside:avoid}h2{break-after:avoid}}';
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Informe de vuelo · DIGITAL-SIM</title><style>${css}</style></head><body><div class="pg">
<div class="top">${av}<span>José Luis Guerrero Marín</span></div><div class="mut" style="margin-top:22px;text-transform:uppercase;letter-spacing:.12em;font-size:11px">DIGITAL-SIM · Equipos Microprogramables</div>
<h1>Informe de vuelo y toma de datos</h1><div class="mut">${now.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })} · ${now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · origen de los datos: ${live ? 'SANT·SIM en vivo' : 'vuelo de ejemplo del simulador digital'}</div>
<h2>Resumen</h2><table>${kv.map(r => `<tr><th style="width:38%">${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`).join('')}</table>
${S.n < 2 ? '<p class="nota">Todavía no hay datos suficientes: arranca la simulación y deja que se registren unos segundos.</p>' : ''}
<h2>Gráficas</h2><div class="g">${CH.map(c => `<img alt="${esc(c[0])}" src="${img(c[1], 560, c[0] === 'Traza' ? 320 : 220)}">`).join('')}</div>
<p class="mut" style="font-size:11px">La banda sombreada de la gráfica de partículas marca 25 µg/m³ de PM2,5 (valor de referencia usado en este informe). La traza se colorea del verde salvia (aire limpio) al terracota (≥ 150 µg/m³).</p>
<h2>Tabla de datos${R.length > dec.length ? ` (1 de cada ${Math.ceil(R.length / 400)} muestras; el CSV las contiene todas)` : ''}</h2>
<table><tr>${cols.map(c => `<th class="n">${esc(c[1])}</th>`).join('')}</tr>${dec.map(r => `<tr>${cols.map(c => `<td class="n">${fx(r[c[0]], c[2])}</td>`).join('')}</tr>`).join('')}</table>
${nv.length ? `<h2>Valores enviados a la controladora de vuelo (MAVLink)</h2><table>${nv.map(r => `<tr><th style="width:38%">${esc(r[0])}</th><td>${fx(r[1], 3)}</td></tr>`).join('')}</table>` : ''}
${sd.length ? `<h2>Archivos de la tarjeta microSD</h2>${sd.map(f => `<p><b>${esc(f.name)}</b> <span class="mut">(${f.text.length} B)</span></p><pre>${esc(f.text.length > 12000 ? f.text.slice(0, 12000) + '\n… (recortado; descarga el archivo desde el panel)' : f.text)}</pre>`).join('')}` : ''}
${serial ? `<h2>Monitor serie (últimas líneas)</h2><pre>${esc(serial.slice(-4000))}</pre>` : ''}
</div></body></html>`; }

/* ---------- panel ---------- */
const P = { open: false, mini: false, el: null, n: -1, sz: '', tick: 0 };
VT.panelInit = function (App) {
  if (P.el) return; const hx = document.querySelector('#hsx'); if (!hx) return;
  const btn = document.createElement('button'); btn.className = 'b sm'; btn.id = 'hdat'; btn.hidden = true; btn.textContent = '▤ Datos'; btn.title = 'Panel gráfico con los datos recogidos durante el vuelo'; hx.insertAdjacentElement('afterend', btn);
  const el = P.el = document.createElement('div'); el.id = 'vtp'; el.hidden = true;
  el.innerHTML = `<div class="vh"><b>Datos del vuelo</b><span class="vs" id="vts"></span><span class="sp"></span><button class="b sm" id="vtr" title="Pausa o reanuda el registro">● Grabando</button><button class="b sm" id="vtc">Borrar</button><button class="b sm" id="vtv">⬇ CSV</button><button class="b sm" id="vth">⬇ Informe HTML</button><span class="vm"><button class="b sm" id="vtd">⬇ SD ▾</button><div id="vtm" hidden></div></span><button class="b sm" id="vtn" title="Contraer">▁</button><button class="b sm" id="vtx" title="Cerrar">✕</button></div>
  <div class="vk" id="vtk"></div><div class="vg"><canvas id="vc1"></canvas><canvas id="vc2"></canvas><canvas id="vc3"></canvas><canvas id="vc4"></canvas><canvas id="vc5"></canvas></div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s), setOpen = (o) => { P.open = o; P.n = -1; el.hidden = !o; btn.classList.toggle('on', o); };
  VT.panelOpen = setOpen; btn.onclick = () => setOpen(!P.open); $('#vtx').onclick = () => setOpen(false);
  $('#vtn').onclick = () => { P.mini = !P.mini; el.classList.toggle('mini', P.mini); $('#vtn').textContent = P.mini ? '▔' : '▁'; P.n = -1; };
  $('#vtr').onclick = () => { LOG.rec = !LOG.rec; $('#vtr').textContent = LOG.rec ? '● Grabando' : '○ En pausa'; $('#vtr').classList.toggle('off', !LOG.rec); };
  $('#vtc').onclick = () => { if (LOG.rows.length > 5 && !confirm('Se borrarán los datos registrados. ¿Continuar?')) return; LOG.rows = []; LOG.prev = []; LOG.lastT = -1e9; P.n = -1; };
  $('#vtv').onclick = () => { if (!LOG.rows.length) return App.toast('Aún no hay datos registrados.'); dl(`vuelo_${stamp()}.csv`, VT.csv(), 'text/csv;charset=utf-8'); };
  $('#vth').onclick = () => { if (LOG.rows.length < 2) return App.toast('Aún no hay datos suficientes para el informe.'); dl(`informe_vuelo_${stamp()}.html`, reportHTML(App), 'text/html;charset=utf-8'); };
  $('#vtd').onclick = () => { const m = $('#vtm'), f = sdFiles(App); if (!m.hidden) { m.hidden = true; return; } m.innerHTML = f.length ? f.map((x, i) => `<button class="b sm" data-i="${i}">⬇ ${esc(x.name)} <span class="mut">${x.text.length} B</span></button>`).join('') : '<span class="mut">La tarjeta SD no tiene archivos todavía.</span>'; m.hidden = false;
    m.onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const x = f[+b.dataset.i]; dl(x.name, x.text, 'text/plain;charset=utf-8'); m.hidden = true; }; };
  P.btn = btn; };

VT.panelFrame = function (App) {
  const P_ = P; if (!P_.el) return; const on = App.page === 'board' && App.boardEd.sim && App.boardEd.sim.parts.some(p => p.kind === 'ENV'), hx = document.querySelector('#hsx');
  P_.btn.hidden = !on || (hx && hx.hidden); if (!on) { P_.el.hidden = true; return; } P_.el.hidden = !P_.open; if (!P_.open) return;
  const el = P_.el, pr = document.querySelector('.mcp'), vis = pr && pr.offsetParent !== null && !App.board.mcuHide, right = vis ? Math.round(innerWidth - pr.getBoundingClientRect().left + 8) : 8;
  el.style.right = right + 'px'; const sig = right + ':' + LOG.rows.length + ':' + P_.mini + ':' + innerWidth + 'x' + innerHeight + ':' + (App.boardEd.sim.parts.find(p => p.kind === 'ENV') || { st: {} }).st.cur;
  const R = rowsAll(), $ = (s) => el.querySelector(s), env = App.boardEd.sim.parts.find(p => p.kind === 'ENV'), c = env && env.st.cur, lv = env && env.st.live;
  $('#vts').textContent = lv ? lv.st : (env && env.o && env.o.fuente === LIVE ? '' : 'Vuelo de ejemplo del simulador digital (cambia la fuente en la pieza «Entorno de vuelo»)');
  const now = performance.now(); if (now - P_.tick < 500) return; P_.tick = now;
  const tile = (l, v, u) => `<div class="kt"><span>${l}</span><b>${v}</b><i>${u}</i></div>`;
  $('#vtk').innerHTML = c ? tile('PM2,5', fx(c.pm25, 0), 'µg/m³') + tile('CO₂', fx(c.co2, 0), 'ppm') + tile('T', fx(c.T, 1), '°C') + tile('HR', fx(c.RH, 0), '%') + tile('Altura', fx(c.h, 0), 'm') + tile('IAS', fx(c.vk, 0), 'km/h') + tile('Sat.', fx(c.sats, 0), '') + tile('Muestras', R.length, '') : '<span class="mut">Arranca la simulación para ver datos.</span>';
  if (P_.mini) return; if (sig === P_.sig && R.length === P_.n) return; P_.sig = sig; P_.n = R.length;
  chart($('#vc1'), R, [{ k: 'agl', c: AC, l: 'altura (m)' }, { k: 'ias', c: SG, l: 'IAS (km/h)' }], { title: 'Altura y velocidad', min: 0 });
  chart($('#vc2'), R, [{ k: 'pm25', c: AC, l: 'PM2,5' }, { k: 'pm10', c: SG, l: 'PM10' }, { k: 'pm1', c: SOFT, l: 'PM1' }], { title: 'Partículas (µg/m³)', min: 0, minSpan: 20, band: 25 });
  chart($('#vc3'), R, [{ k: 'co2', c: AC, l: 'ppm' }], { title: 'CO₂', minSpan: 60 });
  chart($('#vc4'), R, [{ k: 'T', c: AC, l: 'T °C' }, { k: 'RH', c: SG, l: 'HR %' }], { title: 'Temperatura y humedad' });
  trackMap($('#vc5'), R); };

/* ---------- arranque con ?dron=1: monta el pod completo con la fuente en vivo ---------- */
VT.bootDron = function (App) {
  try { const e = App.boardEd, b = e.board; if (b.items.length && !b.items.some(i => i.type === 'SENS' && i.kind === 'ENV') && !confirm('Se sustituirá el montaje actual de la protoboard por el pod del dron. ¿Continuar?')) return;
    if (!b.items.some(i => i.type === 'SENS' && i.kind === 'ENV')) { b.items = []; b.nid = 1; b.mcu = { board: 'ESP32', code: '' }; e.sel = 'mcu'; e.changed(); if (e.showProps) e.showProps(); const sel = document.querySelector('#mcx'); sel.value = 'dron_pod'; sel.dispatchEvent(new Event('change')); }
    b.items.forEach(i => { if (i.type === 'SENS' && i.kind === 'ENV') { i.o = i.o || {}; i.o.fuente = LIVE; } }); e.changed();
    App.go('board'); VT.liveStart(); VT.panelOpen && VT.panelOpen(true); setTimeout(() => { const r = document.querySelector('#mcr'); if (r) r.click(); }, 500); App.toast('Pod del dron cargado y conectado a SANT·SIM (en vivo).');
  } catch (err) { console.error(err); } };
})(typeof window !== 'undefined' ? window : globalThis);
