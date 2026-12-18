/* Viento y mapa de contaminación a partir de los datos del vuelo (registrador de vtlive.js).
   · Viento: en cada giro, los vectores de velocidad respecto al suelo (sacados de las posiciones GPS) caen sobre una
     circunferencia cuyo centro es el viento y cuyo radio es la velocidad aerodinámica verdadera (Pitot): |Vsuelo − W| = TAS.
   · Cuadrícula de interés: se recalcula con cada posición GPS (rectángulo que envuelve la traza).
   · Mapa 2D por capas de altura, perfil vertical, corte a lo largo del viento y origen probable del penacho
     (modelo gaussiano de penacho ajustado por mínimos cuadrados sobre una malla de posibles focos a barlovento).
   · Salida: página HTML autónoma con un desplegable para elegir el objeto de estudio (PM2,5, PM10, PM1, CO₂, T, HR).
   WCORE y WDRAW no usan nada de fuera: se copian tal cual (Function.toString) dentro de la página exportada. */
(function (root) {
'use strict';
const VT = root.VT; if (!VT) return;

/* =================================== análisis =================================== */
function WCORE() {
  const D = Math.PI / 180;
  const VARS = {
    pm25: { l: 'PM2,5', u: 'µg/m³', d: 0, pol: 1, lim: 25, thr: 5, txt: 'Partículas finas de menos de 2,5 µm (humo, combustión)' },
    pm10: { l: 'PM10', u: 'µg/m³', d: 0, pol: 1, lim: 50, thr: 6, txt: 'Partículas de menos de 10 µm (polvo, humo)' },
    pm1: { l: 'PM1', u: 'µg/m³', d: 0, pol: 1, thr: 4, txt: 'Partículas ultrafinas de menos de 1 µm' },
    co2: { l: 'CO₂', u: 'ppm', d: 0, pol: 1, lim: 1000, thr: 40, txt: 'Dióxido de carbono (combustión)' },
    T: { l: 'Temperatura', u: '°C', d: 1, txt: 'Temperatura del aire (el humo caliente la sube un poco)' },
    RH: { l: 'Humedad relativa', u: '%', d: 0, txt: 'Humedad relativa del aire' } };
  const ORDER = ['pm25', 'pm10', 'pm1', 'co2', 'T', 'RH'];
  const ok = (x) => x != null && isFinite(x);
  const fx = (x, d) => ok(x) ? (+x).toFixed(d === undefined ? 1 : d).replace('.', ',') : '–';
  const ang = (a) => ((a % 360) + 360) % 360;
  const RUMBOS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  const rumbo = (a) => RUMBOS[Math.round(ang(a) / 22.5) % 16];
  const nice = (x, L) => (L || [5, 10, 20, 25, 50, 100, 200, 250, 500]).find(v => v >= x) || 1000;

  /* el registro puede juntar varios vuelos (reinicios en SANT·SIM, cambio de escenario, saltos de posición): se separan */
  function flights(R) {
    const P = (R || []).filter(r => ok(r.lat) && ok(r.lon) && (r.lat || r.lon)), F = []; let cur = null, pr = null;
    P.forEach((r, i) => { let cut = !pr;
      if (pr) { const dy = (r.lat - pr.lat) * 111320, dx = (r.lon - pr.lon) * 111320 * Math.cos(r.lat * D), d = Math.hypot(dx, dy), dt = Math.max(1, Math.abs(r.t - pr.t)), v = Math.max(ok(r.gs) ? r.gs / 3.6 : 0, ok(pr.gs) ? pr.gs / 3.6 : 0, 30);
        if (d > 80 + 2 * v * dt) cut = true; if ((r.scn || '') !== (pr.scn || '')) cut = true; if (ok(r.tv) && ok(pr.tv) && r.tv < pr.tv - 2) cut = true; }
      if (cut) { cur = { rows: [], scn: r.scn || '', t0: r.t }; F.push(cur); } cur.rows.push(r); pr = r; });
    F.forEach(f => { f.n = f.rows.length; f.t1 = f.rows[f.n - 1].t; f.air = f.rows.filter(r => ok(r.agl) ? r.agl > 2 : true).length; });
    return F.filter(f => f.n >= 3); }
  function pickFlight(F) { const ok2 = F.filter(f => f.air >= 15); return ok2.length ? F.indexOf(ok2[ok2.length - 1]) : F.reduce((b, f, i) => (b < 0 || f.n > F[b].n) ? i : b, -1); }
  /* filas de un vuelo → puntos en metros (x al este, y al norte) respecto a su primera posición */
  function prep(R) {
    const P = (R || []).filter(r => ok(r.lat) && ok(r.lon) && (r.lat || r.lon));
    const G = { pts: [], la0: 0, lo0: 0, k: 111320 }; if (P.length < 2) return G;
    G.la0 = P[0].lat; G.lo0 = P[0].lon; G.k = Math.cos(G.la0 * D) * 111320;
    G.pts = P.map(r => { const o = { t: r.t, tv: r.tv, x: (r.lon - G.lo0) * G.k, y: (r.lat - G.la0) * 111320, z: ok(r.agl) ? r.agl : (ok(r.alt) && ok(P[0].alt) ? r.alt - P[0].alt : null), alt: r.alt, lat: r.lat, lon: r.lon, ias: r.ias, ph: r.ph, ws: r.ws, wd: r.wd };
      ORDER.forEach(v => { o[v] = ok(r[v]) ? +r[v] : null; });
      /* velocidad respecto al aire: la que da el simulador de vuelo (TAS) o, si no, la IAS del Pitot corregida con la densidad; solo la parte horizontal */
      const rho = (ok(r.p) && r.p > 300 && ok(r.T)) ? r.p * 100 / (287.05 * (r.T + 273.15)) : 1.225, a = ok(r.tas) ? r.tas / 3.6 : ok(r.ias) ? r.ias / 3.6 * Math.sqrt(1.225 / rho) : null;
      o.tas = a == null ? null : Math.sqrt(Math.max(0, a * a - (ok(r.vz) ? r.vz * r.vz : 0)));
      /* velocidad respecto al suelo: módulo y rumbo que da el GPS (no depende del reloj del registro) */
      if (ok(r.gs) && ok(r.hdg)) { const g = r.gs / 3.6; o.vx = g * Math.sin(r.hdg * D); o.vy = g * Math.cos(r.hdg * D); o.vsrc = 1; }
      return o; });
    /* si no hay rumbo y velocidad del GPS, se sacan de las posiciones */
    const dtOf = (a, b) => { const d1 = (ok(a.tv) && ok(b.tv)) ? b.tv - a.tv : NaN; return d1 > 0 && d1 < 10 ? d1 : b.t - a.t; };
    for (let i = 0; i < G.pts.length; i++) { if (G.pts[i].vsrc) continue; const a = G.pts[Math.max(0, i - 1)], b = G.pts[Math.min(G.pts.length - 1, i + 1)], dt = dtOf(a, b);
      if (a !== b && dt > 0.2 && dt <= 6) { G.pts[i].vx = (b.x - a.x) / dt; G.pts[i].vy = (b.y - a.y) / dt; } }
    G.pts.forEach(p => { if (ok(p.vx) && Math.hypot(p.vx, p.vy) > 90) { p.vx = null; p.vy = null; } });
    return G; }
  const toLL = (G, x, y) => ({ lat: G.la0 + y / 111320, lon: G.lo0 + x / G.k });

  /* sistema lineal pequeño (eliminación de Gauss con pivote) */
  function solve(A, b) { const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-12) return null; const t = M[c]; M[c] = M[p]; M[p] = t;
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } }
    return M.map((r, i) => r[n] / r[i]); }
  /* cobertura angular de un conjunto de rumbos (grados): 360 − mayor hueco */
  function coverage(S) { const a = S.map(p => ang(Math.atan2(p.vx, p.vy) / D)).sort((x, y) => x - y); if (a.length < 2) return 0; let g = 360 - a[a.length - 1] + a[0]; for (let i = 1; i < a.length; i++) g = Math.max(g, a[i] - a[i - 1]); return 360 - g; }
  /* ajuste |Vsuelo − W| = k·TAS (k = factor de calibración del Pitot, solo si el giro es casi completo) */
  function fitCircle(S, freeK) {
    let wx = 0, wy = 0; S.forEach(p => { wx += p.vx; wy += p.vy; }); wx /= S.length; wy /= S.length;
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0]; S.forEach(p => { const r = [p.vx, p.vy, 1], q = p.vx * p.vx + p.vy * p.vy; for (let i = 0; i < 3; i++) { b[i] += r[i] * q; for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; } });
    const kz = solve(A, b); if (kz && isFinite(kz[0])) { wx = kz[0] / 2; wy = kz[1] / 2; }
    let k = 1;
    for (let it = 0; it < 30; it++) { const n = freeK ? 3 : 2, JJ = [], Jr = []; for (let i = 0; i < n; i++) { JJ.push(new Array(n).fill(0)); Jr.push(0); }
      S.forEach(p => { const dx = p.vx - wx, dy = p.vy - wy, d = Math.hypot(dx, dy) || 1e-6, r = d - k * p.tas, J = [-dx / d, -dy / d, -p.tas]; for (let i = 0; i < n; i++) { Jr[i] += J[i] * r; for (let j = 0; j < n; j++) JJ[i][j] += J[i] * J[j]; } });
      const st = solve(JJ, Jr.map(x => -x)); if (!st) break; wx += st[0]; wy += st[1]; if (freeK) k += st[2]; if (Math.hypot(st[0], st[1]) < 1e-4) break; }
    let ss = 0; S.forEach(p => { const r = Math.hypot(p.vx - wx, p.vy - wy) - k * p.tas; ss += r * r; });
    return { wx, wy, k, rms: Math.sqrt(ss / S.length) }; }
  const pack = (o) => { o.spd = Math.hypot(o.wx, o.wy); o.dir = ang(Math.atan2(-o.wx, -o.wy) / D); o.to = ang(o.dir + 180); o.rumbo = rumbo(o.dir); return o; };

  /* viento: detecta los giros (cambio de rumbo sobre el suelo ≥ 150°) y ajusta cada uno */
  function wind(G) {
    const F = G.pts.filter(p => ok(p.vx) && ok(p.tas) && p.tas > 3 && (!ok(p.z) || p.z > 2));
    const out = { ok: false, turns: [], F, why: '' }; if (F.length < 6) { out.why = 'Todavía no hay suficientes muestras en vuelo con GPS y Pitot.'; return out; }
    const segs = []; let cur = null; const close = () => { if (cur && cur.abs >= 150 * D && cur.i1 - cur.i0 >= 4) segs.push(cur); cur = null; };
    for (let i = 1; i < F.length; i++) { const a = F[i - 1], b = F[i], dt = b.t - a.t;
      if (Math.hypot(a.vx, a.vy) < 2 || Math.hypot(b.vx, b.vy) < 2 || !(dt > 0 && dt <= 5)) { close(); continue; }
      let dc = Math.atan2(b.vx, b.vy) - Math.atan2(a.vx, a.vy); if (dc > Math.PI) dc -= 2 * Math.PI; if (dc < -Math.PI) dc += 2 * Math.PI;
      if (Math.abs(dc / dt) >= 3 * D) { if (!cur) cur = { i0: i - 1, abs: 0, gap: 0 }; cur.i1 = i; cur.abs += Math.abs(dc); cur.gap = 0; }
      else if (cur) { if (++cur.gap > 2) close(); else cur.i1 = i; } }
    close();
    segs.forEach((g, j) => { const S = F.slice(g.i0, g.i1 + 1), cov = coverage(S); if (cov < 120) return; const f = pack(fitCircle(S, cov >= 220));
      if (cov >= 220 && (f.k < 0.75 || f.k > 1.3)) Object.assign(f, pack(fitCircle(S, false)));
      const am = S.reduce((q, p) => q + p.tas, 0) / S.length; if (!(f.spd < 0.85 * am && f.spd < 40 && f.rms < 2.5)) { out.rej = (out.rej || 0) + 1; return; }   /* viento más rápido que el dron o ajuste malo: se descarta */
      S.forEach(p => { p.turn = out.turns.length + 1; });
      out.turns.push(Object.assign(f, { n: S.length, cov, t0: S[0].t, t1: S[S.length - 1].t, z: S.reduce((a, p) => a + (p.z || 0), 0) / S.length })); });
    if (out.turns.length) { let sw = 0, wx = 0, wy = 0, k = 0, sk = 0; out.turns.forEach(t => { const w = t.n * t.cov / 360 / (t.rms * t.rms + 0.25); t.w = w; sw += w; wx += w * t.wx; wy += w * t.wy; if (t.cov >= 220) { k += w * t.k; sk += w; } });
      Object.assign(out, pack({ wx: wx / sw, wy: wy / sw }), { ok: true, k: sk ? k / sk : 1, method: out.turns.length === 1 ? 'un giro' : out.turns.length + ' giros' });
      let sd = 0; out.turns.forEach(t => { sd += t.w * ((t.wx - out.wx) ** 2 + (t.wy - out.wy) ** 2); }); out.sd = out.turns.length > 1 ? Math.sqrt(sd / sw) : null;
      out.rms = Math.sqrt(out.turns.reduce((a, t) => a + t.w * t.rms * t.rms, 0) / sw); }
    else { const cov = coverage(F.filter(p => Math.hypot(p.vx, p.vy) > 2));
      const f = cov >= 120 && F.length >= 10 ? pack(fitCircle(F, false)) : null, am = F.reduce((q, p) => q + p.tas, 0) / F.length;
      if (f && f.spd < 0.85 * am && f.spd < 40 && f.rms < 2.5) { Object.assign(out, f, { ok: true, method: 'todo el vuelo (sin giros claros)', k: 1, weak: true }); }
      else out.why = out.rej ? 'Los giros de este vuelo no dan un viento creíble (sale más rápido que el propio dron o el ajuste es malo). Haz una vuelta completa a velocidad y altura constantes.' : 'Haz un giro de al menos media vuelta (mejor una vuelta completa) a velocidad constante para estimar el viento.'; }
    const W = F.filter(p => ok(p.ws)); if (W.length) { out.real = { spd: W[W.length - 1].ws, dir: ok(W[W.length - 1].wd) ? W[W.length - 1].wd : null }; }
    return out; }

  /* viento LOCAL a lo largo de la traza: en cada punto, ajuste de |Vsuelo − W| = k·TAS con las muestras de ±win s y un «ancla» suave al viento
     medio (peso lam). En los giros el ajuste fija las dos componentes; en los tramos rectos solo la de cara/cola, y la de través se queda cerca
     de la media (sin brújula no se puede medir). Resultado: viento de cada zona y momento (rachas, roladas), no un único vector para todo el mapa. */
  function localWind(G, W, o) {
    o = o || {}; if (!W || !W.ok) return []; const F = W.F || [], win = o.win || 6, lam = o.lam || 2, k = W.k || 1, out = [];
    if (F.length < 6) return out; let j0 = 0, j1 = 0;
    for (let i = 0; i < F.length; i++) { const c = F[i];
      while (F[j0].t < c.t - win) j0++; while (j1 + 1 < F.length && F[j1 + 1].t <= c.t + win) j1++;
      if (j1 - j0 < 3) continue; let wx = W.wx, wy = W.wy;
      for (let it = 0; it < 8; it++) { let a = lam, b = 0, d = lam, rx = lam * (wx - W.wx), ry = lam * (wy - W.wy);
        for (let j = j0; j <= j1; j++) { const p = F[j], dx = p.vx - wx, dy = p.vy - wy, n = Math.hypot(dx, dy) || 1e-6, r = n - k * p.tas, jx = -dx / n, jy = -dy / n;
          a += jx * jx; b += jx * jy; d += jy * jy; rx += jx * r; ry += jy * r; }
        const det = a * d - b * b; if (Math.abs(det) < 1e-9) break; const sx = -(d * rx - b * ry) / det, sy = -(a * ry - b * rx) / det; wx += sx; wy += sy; if (Math.hypot(sx, sy) < 1e-3) break; }
      if (!(Math.hypot(wx, wy) < 40)) continue; out.push(pack({ wx, wy, x: c.x, y: c.y, z: c.z, t: c.t })); }
    return out; }
  /* viento local en un punto del mapa: media ponderada (inversa de la distancia) de las estimaciones a menos de R metros */
  function windAt(L, x, y, R) { let sw = 0, wx = 0, wy = 0; const R2 = R * R;
    for (let i = 0; i < L.length; i++) { const q = L[i], d2 = (q.x - x) ** 2 + (q.y - y) ** 2; if (d2 > R2) continue; const w = 1 / (d2 + R2 * 0.02); sw += w; wx += w * q.wx; wy += w * q.wy; }
    return sw ? pack({ wx: wx / sw, wy: wy / sw }) : null; }

  /* cuadrícula de interés: rectángulo que envuelve la traza en vuelo */
  function frame(G, cell) {
    const P = G.pts.filter(p => !ok(p.z) || p.z > 2), Q = P.length > 3 ? P : G.pts; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    Q.forEach(p => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
    if (!isFinite(x0)) return null; const span = Math.max(x1 - x0, y1 - y0, 40), c = cell || nice(span / 28);
    const gx0 = Math.floor(x0 / c) * c - c, gy0 = Math.floor(y0 / c) * c - c; return { x0: gx0, y0: gy0, cell: c, nx: Math.ceil((x1 - gx0) / c) + 1, ny: Math.ceil((y1 - gy0) / c) + 1, span }; }
  function bands(G, th) { let zm = 0; G.pts.forEach(p => { if (ok(p.z)) zm = Math.max(zm, p.z); }); const t = th || nice(Math.max(zm, 10) / 4, [10, 20, 25, 50, 100, 200]), B = [];
    for (let z = 0; z <= zm; z += t) { const n = G.pts.filter(p => ok(p.z) && p.z >= z && p.z < z + t).length; if (n) B.push({ z0: z, z1: z + t, n }); } return { th: t, B, zmax: zm }; }
  function grid(G, v, o) {
    o = o || {}; const fr = frame(G, o.cell); if (!fr) return null; const { x0, y0, cell, nx, ny } = fr, C = new Array(nx * ny).fill(null);
    G.pts.forEach(p => { const val = p[v]; if (!ok(val)) return; if (o.z0 != null && !(ok(p.z) && p.z >= o.z0 && p.z < o.z1)) return; if (o.air && ok(p.z) && p.z <= 2) return;
      const i = Math.floor((p.x - x0) / cell), j = Math.floor((p.y - y0) / cell); if (i < 0 || j < 0 || i >= nx || j >= ny) return; const k = j * nx + i;
      const c = C[k] || (C[k] = { n: 0, s: 0, max: -Infinity, min: Infinity, zmax: null, i, j }); c.n++; c.s += val; if (val > c.max) { c.max = val; c.zmax = p.z; } c.min = Math.min(c.min, val); });
    let lo = Infinity, hi = -Infinity, nm = 0; C.forEach(c => { if (!c) return; c.v = o.agg === 'max' ? c.max : c.s / c.n; lo = Math.min(lo, c.v); hi = Math.max(hi, c.v); nm++; });
    if (o.fill) { const M = C.filter(Boolean), add = [];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (C[j * nx + i]) continue; let sw = 0, sv = 0, near = false;
        M.forEach(c => { const d2 = (c.i - i) ** 2 + (c.j - j) ** 2; if (d2 <= 6.25) near = true; if (d2 <= 16) { sw += 1 / d2; sv += c.v / d2; } }); if (near && sw) add.push({ i, j, v: sv / sw, est: 1, n: 0 }); }
      add.forEach(c => { C[c.j * nx + c.i] = c; }); }
    return Object.assign(fr, { C, lo, hi, nm, v, agg: o.agg || 'mean' }); }
  /* perfil vertical por tramos de altura */
  function profile(G, v, th) { const t = th || 10, M = {}; G.pts.forEach(p => { if (!ok(p[v]) || !ok(p.z) || p.z <= 2) return; const k = Math.floor(p.z / t); const m = M[k] || (M[k] = { z: k * t + t / 2, n: 0, s: 0, max: -Infinity }); m.n++; m.s += p[v]; m.max = Math.max(m.max, p[v]); });
    return Object.keys(M).map(k => M[k]).sort((a, b) => a.z - b.z).map(m => ({ z: m.z, mean: m.s / m.n, max: m.max, n: m.n })); }
  function stats(G, v) { const P = G.pts.filter(p => ok(p[v]) && (!ok(p.z) || p.z > 2)), A = (P.length ? P : G.pts.filter(p => ok(p[v]))).map(p => p[v]).sort((a, b) => a - b); if (!A.length) return null;
    const top = G.pts.filter(p => ok(p[v])).reduce((a, p) => (!a || p[v] > a[v]) ? p : a, null), lim = VARS[v].lim;
    return { n: A.length, min: A[0], max: A[A.length - 1], mean: A.reduce((a, b) => a + b, 0) / A.length, bg: A[Math.floor(A.length * 0.15)], top, over: lim ? A.filter(x => x > lim).length : null }; }

  /* origen probable del penacho: modelo gaussiano (estabilidad C, con reflexión en el suelo) sobre una malla de focos a barlovento */
  const sig = (d) => [0.11 * d / Math.sqrt(1 + 1e-4 * d), 0.08 * d / Math.sqrt(1 + 2e-4 * d)];
  function plumeG(dx, dy, z, H, ux, uy) { const d = dx * ux + dy * uy; if (d <= 5) return 0; const c = -dx * uy + dy * ux, s = sig(d);
    return Math.exp(-c * c / (2 * s[0] * s[0])) / (s[0] * s[1]) * (Math.exp(-(z - H) * (z - H) / (2 * s[1] * s[1])) + Math.exp(-(z + H) * (z + H) / (2 * s[1] * s[1]))); }
  /* datos comunes a las dos búsquedas de foco: muestras en vuelo, exceso sobre el fondo y malla de búsqueda */
  function srcData(G, W, v) {
    const V = VARS[v]; if (!V || !V.pol) return { ok: false, why: 'El origen solo se estima para contaminantes (partículas y CO₂).' };
    if (!W || !W.ok || W.spd < 0.7) return { ok: false, why: W && W.ok ? 'Viento casi en calma: el penacho no tiene una dirección clara.' : 'Primero hace falta estimar el viento (haz un giro).' };
    const P = G.pts.filter(p => ok(p[v]) && ok(p.z) && p.z > 2); if (P.length < 15) return { ok: false, why: 'Pocas muestras en vuelo.' };
    const S = stats(G, v), bg = S.bg; if (S.max - bg < Math.max(V.thr, 0.25 * Math.abs(bg))) return { ok: false, why: 'No se ve penacho: los valores apenas suben sobre el fondo (' + fx(bg, V.d) + ' ' + V.u + ').' };
    const E = P.map(p => Math.max(0, p[v] - bg)); let ee = 0; E.forEach(e => { ee += e * e; });
    const ux = W.wx / W.spd, uy = W.wy / W.spd; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; P.forEach(p => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
    const span = Math.max(x1 - x0, y1 - y0, 200), m = span, X0 = x0 - m, Y0 = y0 - m, N = 40, sx = (x1 - x0 + 2 * m) / N, sy = (y1 - y0 + 2 * m) / N;
    return { ok: true, P, E, ee, bg, ux, uy, X0, Y0, N, sx, sy }; }
  function srcOut(G, A, fine, extra) { let dmax = 0; A.P.forEach(p => { dmax = Math.max(dmax, (p.x - fine.x) * A.ux + (p.y - fine.y) * A.uy); });
    const ll = toLL(G, fine.x, fine.y), dist = Math.hypot(fine.x, fine.y);
    return Object.assign({ ok: true, x: fine.x, y: fine.y, H: fine.H, r2: fine.r2, Q: fine.Q, lat: ll.lat, lon: ll.lon, edge: fine.edge, cs: [A.sx, A.sy], ux: A.ux, uy: A.uy, dmax: Math.max(dmax, 100), bg: A.bg, dist, brg: ang(Math.atan2(fine.x, fine.y) / D) }, extra); }
  function source(G, W, v) {
    const A = srcData(G, W, v); if (!A.ok) return A;
    const { P, E, ee, ux, uy, X0, Y0, N, sx, sy } = A, HS = [0, 10, 25, 50];
    const score = (cx, cy, H) => { let eg = 0, gg = 0; for (let i = 0; i < P.length; i++) { const g = plumeG(P[i].x - cx, P[i].y - cy, P[i].z, H, ux, uy); eg += E[i] * g; gg += g * g; } return gg > 0 && eg > 0 ? { r2: eg * eg / (gg * ee), Q: eg / gg } : { r2: 0, Q: 0 }; };
    let best = { r2: -1 }; const cand = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const cx = X0 + i * sx, cy = Y0 + j * sy; let b = { r2: -1 }; HS.forEach(H => { const s = score(cx, cy, H); if (s.r2 > b.r2) b = Object.assign(s, { H }); });
      b.x = cx; b.y = cy; b.edge = i === 0 || j === 0 || i === N || j === N; cand.push(b); if (b.r2 > best.r2) best = b; }
    if (best.r2 <= 0.05) return { ok: false, why: 'Los datos no encajan con un penacho que venga de un solo foco.' };
    let fine = best; for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const cx = best.x + i * sx / 4, cy = best.y + j * sy / 4; for (let H = Math.max(0, best.H - 15); H <= best.H + 15; H += 5) { const s = score(cx, cy, H); if (s.r2 > fine.r2) fine = Object.assign(s, { H, x: cx, y: cy, edge: best.edge }); } }
    const zone = cand.filter(c => c.r2 >= fine.r2 - 0.08).map(c => [c.x, c.y]);
    return srcOut(G, A, fine, { kind: 'pt', zone }); }
  /* foco lineal (frente de fuego): segmento de longitud L, en principio perpendicular al viento, que emite lo mismo por cada metro.
     Perpendicular al viento tiene solución cerrada (integral del penacho gaussiano a lo largo del segmento → diferencia de funciones error);
     girado se aproxima sumando 15 focos puntuales repartidos por el segmento. */
  const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
  function lineG(dx, dy, z, H, ux, uy, L) { const d = dx * ux + dy * uy; if (d <= 5) return 0; const c = -dx * uy + dy * ux, s = sig(d), k = Math.SQRT2 * s[0];
    return 0.5 * (erf((c + L / 2) / k) - erf((c - L / 2) / k)) * Math.sqrt(2 * Math.PI) / s[1] * (Math.exp(-(z - H) * (z - H) / (2 * s[1] * s[1])) + Math.exp(-(z + H) * (z + H) / (2 * s[1] * s[1]))) / L; }
  function lineRotG(dx, dy, z, H, ux, uy, L, rot) { const tx = -uy * Math.cos(rot) - ux * Math.sin(rot), ty = ux * Math.cos(rot) - uy * Math.sin(rot), K = 15; let g = 0;
    for (let k = 0; k < K; k++) { const a = (k + 0.5) / K * L - L / 2; g += plumeG(dx - a * tx, dy - a * ty, z, H, ux, uy); } return g * L / K / L; }
  function sourceLine(G, W, v) {
    const A = srcData(G, W, v); if (!A.ok) return A;
    const { E: E0, ee: ee0, ux, uy, X0, Y0, sx, sy } = A, st = Math.max(1, Math.ceil(A.P.length / 450)), P = A.P.filter((p, i) => i % st === 0), E = E0.filter((e, i) => i % st === 0);
    let ee = 0; E.forEach(e => { ee += e * e; });
    const sc = (gf) => { let eg = 0, gg = 0; for (let i = 0; i < P.length; i++) { const g = gf(P[i]); eg += E[i] * g; gg += g * g; } return gg > 0 && eg > 0 ? { r2: eg * eg / (gg * ee), Q: eg / gg } : { r2: 0, Q: 0 }; };
    const score = (cx, cy, H, L) => sc(p => lineG(p.x - cx, p.y - cy, p.z, H, ux, uy, L)), LS = [100, 200, 300, 450, 600, 800, 1000], HS = [0, 20, 40, 60, 90, 130], N = 24, gx = A.sx * A.N / N, gy = A.sy * A.N / N;
    let best = { r2: -1 }; const cand = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const cx = X0 + i * gx, cy = Y0 + j * gy; let b = { r2: -1 };
      LS.forEach(L => HS.forEach(H => { const s = score(cx, cy, H, L); if (s.r2 > b.r2) b = Object.assign(s, { H, L }); }));
      b.x = cx; b.y = cy; b.edge = i === 0 || j === 0 || i === N || j === N; cand.push(b); if (b.r2 > best.r2) best = b; }
    if (best.r2 <= 0.05) return { ok: false, why: 'Los datos no encajan con un penacho que venga de un frente.' };
    /* refinado en tres pasadas cada vez más finas: posición, longitud y altura a la vez (altura y distancia se compensan entre sí) */
    /* se refinan los cuatro mejores candidatos de la malla (la altura y la distancia se compensan y hay máximos locales), en tres pasadas cada vez más finas */
    const top = cand.slice().sort((a, b) => b.r2 - a.r2).slice(0, 4);
    let fine = best; top.forEach(c1 => { let f1 = c1; [4, 8, 16].forEach(q => { const c0 = f1; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const cx = c0.x + i * gx / q, cy = c0.y + j * gy / q;
      [0.85, 1, 1.18].forEach(f => { const L = c0.L * f; for (let H = Math.max(0, c0.H - 120 / q); H <= c0.H + 120 / q; H += 40 / q) { const s = score(cx, cy, H, L); if (s.r2 > f1.r2) f1 = Object.assign(s, { H, L, x: cx, y: cy, edge: c1.edge }); } }); } });
      if (f1.r2 > fine.r2) fine = f1; });
    fine.rot = 0; if (fine.L >= 150) [-30, -20, -10, 10, 20, 30].forEach(r => { const s = sc(p => lineRotG(p.x - fine.x, p.y - fine.y, p.z, fine.H, ux, uy, fine.L, r * D)); if (s.r2 > fine.r2 + 0.005) fine = Object.assign({}, fine, s, { rot: r }); });
    const rr = fine.rot * D, tx = -uy * Math.cos(rr) - ux * Math.sin(rr), ty = ux * Math.cos(rr) - uy * Math.sin(rr), h = fine.L / 2;
    const zone = cand.filter(c => c.r2 >= fine.r2 - 0.08).map(c => [c.x, c.y]), ends = [[fine.x - h * tx, fine.y - h * ty], [fine.x + h * tx, fine.y + h * ty]];
    return srcOut(G, A, fine, { kind: 'line', L: fine.L, rot: fine.rot, ends, tx, ty, zone, cs: [gx, gy], orient: ang(Math.atan2(tx, ty) / D) }); }
  /* tipo de foco: 'pt' (chimenea), 'line' (frente de fuego) o 'auto' (lineal si el vuelo es del escenario «incendio» de SANT·SIM, puntual en los demás) */
  function sourceAuto(G, W, v, mode, scn) { return (mode === 'line' || (mode !== 'pt' && /incendio/.test(scn || ''))) ? sourceLine(G, W, v) : source(G, W, v); }
  /* ---------- vuelos reales: lectura de CSV ----------
     Acepta el CSV que exporta DIGITAL-SIM (punto y coma, coma decimal, cabeceras «latitud (°)»…), el del pod real (claves cortas lat, lon, pm25…, coma y punto decimal)
     y cabeceras parecidas en inglés. Las líneas que empiezan por # son comentarios. Devuelve { rows, keys, warn }. */
  const NAMES = { tiempo: 't', time: 't', tseg: 't', segundos: 't', ms: 't', millis: 't', tv: 'tv', tvuelo: 'tv', fase: 'ph', ph: 'ph', scn: 'scn', escenario: 'scn',
    lat: 'lat', latitud: 'lat', latitude: 'lat', lon: 'lon', lng: 'lon', long: 'lon', longitud: 'lon', longitude: 'lon',
    alt: 'alt', altitud: 'alt', altitude: 'alt', altmsl: 'alt', agl: 'agl', alturassuelo: 'agl', altura: 'agl', relalt: 'agl', height: 'agl',
    ias: 'ias', velaire: 'ias', airspeed: 'ias', vaire: 'ias', tas: 'tas', gs: 'gs', velsuelo: 'gs', groundspeed: 'gs', vsuelo: 'gs',
    hdg: 'hdg', rumbo: 'hdg', crs: 'hdg', derrota: 'hdg', course: 'hdg', cog: 'hdg', vz: 'vz', pit: 'pit', cabeceo: 'pit', pitch: 'pit', rol: 'rol', alabeo: 'rol', roll: 'rol',
    temp: 'T', temperatura: 'T', temperature: 'T', rh: 'RH', hr: 'RH', humedad: 'RH', hum: 'RH', humidity: 'RH', p: 'p', presion: 'p', pressure: 'p', pres: 'p',
    co2: 'co2', pm1: 'pm1', pm25: 'pm25', pm10: 'pm10', sats: 'sats', sat: 'sats', satelites: 'sats', satellites: 'sats', nsats: 'sats', fix: 'fix', fixgps: 'fix',
    bat: 'bat', bateria: 'bat', bv: 'bv', bi: 'bi', corriente: 'bi', ws: 'ws', viento: 'ws', wd: 'wd', vientode: 'wd' };
  const TXT = { ph: 1, scn: 1 };
  function parseCsv(text) {
    const L = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim() && !/^\s*#/.test(l)), warn = [];
    if (L.length < 2) return { rows: [], keys: [], warn: ['El archivo no tiene filas de datos.'] };
    const h0 = L[0], cnt = (c) => h0.split(c).length - 1, sep = cnt(';') >= Math.max(1, cnt(',')) ? ';' : cnt('\t') > cnt(',') ? '\t' : ',', dec = sep === ';';
    const split = (l) => { const o = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; } else if (ch === '"') q = true; else if (ch === sep) { o.push(cur); cur = ''; } else cur += ch; } o.push(cur); return o.map(s => s.trim()); };
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/₂/g, '2').replace(/[^a-z0-9]/g, '');
    const cols = split(h0).map(hd => { const m = hd.match(/^([^(\[]*)[(\[]?([^)\]]*)/); let raw = (m ? m[1] : hd).trim(), unit = norm(m ? m[2] : '');
      if (!unit && /_/.test(raw) && !NAMES[norm(raw)]) { const i = raw.indexOf('_'); unit = norm(raw.slice(i + 1)); raw = raw.slice(0, i); }   /* t_s, ias_kmh, temp_C… */
      let n = norm(raw), k = NAMES[n] || null, f = 1;
      if (n === 't') k = raw === 'T' || unit === 'c' ? 'T' : 't'; if (n === 'tc') k = 'T';
      if (!k && /^pm2/.test(n)) k = 'pm25';
      if (k === 'bat' && unit === 'v') k = 'bv';
      if (k === 't' && (unit === 'ms' || n === 'ms' || n === 'millis')) f = 0.001;
      if ((k === 'ias' || k === 'tas' || k === 'gs') && unit === 'ms') f = 3.6;
      if (k === 'ws' && unit === 'kmh') f = 1 / 3.6;
      if (k === 'p' && unit === 'pa') f = 0.01;
      return { k, f, hd }; });
    const seen = {}; cols.forEach(c => { if (c.k) { if (seen[c.k]) c.k = null; else seen[c.k] = 1; } });
    const num = (s) => { if (s === '' || s == null) return null; const v = Number(dec ? s.replace(',', '.') : s); return isFinite(v) ? v : NaN; };
    const rows = [], tstr = []; let bad = 0;
    for (let i = 1; i < L.length; i++) { const v = split(L[i]), r = {}; let any = false;
      cols.forEach((c, j) => { if (!c.k) return; const s = v[j]; if (s == null || s === '') return;
        if (TXT[c.k]) { r[c.k] = s; return; }
        if (c.k === 't') { const x = num(s); if (isFinite(x)) { r.t = x * c.f; any = true; } else { tstr[rows.length] = s; any = true; } return; }
        const x = num(s); if (x == null) return; if (!isFinite(x)) { bad++; return; } r[c.k] = x * c.f; any = true; });
      if (any) rows.push(r); }
    /* tiempo: segundos; si viene como hora (hh:mm:ss o fecha ISO) se pasa a segundos desde la primera fila; si falta, una fila por segundo */
    if (tstr.length) { let t0 = null; rows.forEach((r, i) => { const s = tstr[i]; if (s == null) return; let x = NaN; const m = s.match(/(\d{1,2}):(\d{2}):(\d{2}(?:[.,]\d+)?)/);
      if (/\d{4}-\d{2}-\d{2}/.test(s)) x = Date.parse(s) / 1000; else if (m) x = +m[1] * 3600 + +m[2] * 60 + +m[3].replace(',', '.');
      if (isFinite(x)) { if (t0 == null) t0 = x; let d = x - t0; if (d < -43200) d += 86400; r.t = d; } }); }
    if (!seen.t) warn.push('No hay columna de tiempo: se supone una fila por segundo.');
    rows.forEach((r, i) => { if (!ok(r.t)) r.t = i > 0 && ok(rows[i - 1].t) ? rows[i - 1].t + 1 : i; });
    /* presión en Pa sin unidad en la cabecera */
    const P = rows.map(r => r.p).filter(ok).sort((a, b) => a - b); if (P.length && P[P.length >> 1] > 2000) rows.forEach(r => { if (ok(r.p)) r.p /= 100; });
    rows.forEach(r => { const g = ok(r.lat) && ok(r.lon) && (r.lat || r.lon) && Math.abs(r.lat) <= 90 && Math.abs(r.lon) <= 180; if (!g) { delete r.lat; delete r.lon; r.fix = 0; } else if (!ok(r.fix)) r.fix = 1; });
    const keys = Object.keys(seen);
    if (!seen.lat || !seen.lon) warn.push('Faltan las columnas de latitud y longitud: sin GPS no se puede dibujar el mapa.');
    if (!['pm25', 'pm10', 'pm1', 'co2'].some(k => seen[k])) warn.push('No hay ninguna columna de contaminación (pm25, pm10, pm1 o co2).');
    if (!seen.ias && !seen.tas) warn.push('No hay velocidad aerodinámica (ias o tas): el viento no se podrá estimar.');
    if (!seen.gs || !seen.hdg) warn.push('Sin velocidad sobre el suelo (gs) o derrota (hdg) del GPS: se calcularán con las posiciones.');
    if (bad) warn.push(`${bad} valores no numéricos se han ignorado.`);
    const ign = cols.filter(c => !c.k).map(c => c.hd).filter(Boolean); if (ign.length) warn.push('Columnas que no se usan: ' + ign.slice(0, 8).join(', ') + (ign.length > 8 ? '…' : '') + '.');
    return { rows, keys, warn, n: rows.length }; }
  /* retardo del sensor: el valor medido a los t + s segundos corresponde al aire de la posición del instante t */
  function lag(R, s, K) { R = R || []; if (!(s > 0) || R.length < 2) return R; K = K || ['pm1', 'pm25', 'pm10']; let j = 0;
    return R.map((r, i) => { const o = Object.assign({}, r), tt = r.t + s; while (j < R.length - 1 && R[j + 1].t <= tt) j++; if (j < i) j = i;
      const a = R[j], b = R[Math.min(R.length - 1, j + 1)];
      K.forEach(k => { if (a.t > tt + 0.01 || (b === a && a.t < tt - 1.5)) { o[k] = null; return; } const va = a[k], vb = b[k];
        o[k] = !ok(va) ? null : (!ok(vb) || b.t <= a.t) ? va : va + (vb - va) * Math.max(0, Math.min(1, (tt - a.t) / (b.t - a.t))); }); return o; }); }
  /* celdas más cargadas */
  function hot(G, gr, n) { return gr.C.filter(c => c && !c.est).sort((a, b) => b.v - a.v).slice(0, n || 8).map(c => { const cx = gr.x0 + (c.i + 0.5) * gr.cell, cy = gr.y0 + (c.j + 0.5) * gr.cell; return Object.assign({ cx, cy }, toLL(G, cx, cy), c); }); }
  return { VARS, ORDER, fx, ang, rumbo, parseCsv, lag, flights, pickFlight, prep, wind, localWind, windAt, frame, bands, grid, profile, stats, source, sourceLine, sourceAuto, hot, toLL, sig, ok }; }

/* =================================== dibujo (canvas) =================================== */
function WDRAW(C) {
  const INK = '#1F2421', AC = '#B85D34', SG = '#6A7B6C', GR = '#E2DFD8', T2 = '#696C69', BG = '#FBFAF8';
  /* rampa de calor de varios tonos (amarillo claro → naranja → rojo → granate oscuro): los focos destacan mucho más que con un solo tono */
  const STOPS = [[255, 252, 196], [254, 224, 120], [253, 174, 67], [246, 112, 40], [222, 45, 38], [165, 15, 45], [84, 10, 52]], WIND = '#1D5FA8';
  const ramp = (t) => { t = Math.max(0, Math.min(1, t)) * (STOPS.length - 1); const i = Math.min(STOPS.length - 2, Math.floor(t)), k = t - i, a = STOPS[i], b = STOPS[i + 1]; return 'rgb(' + a.map((x, j) => Math.round(x + (b[j] - x) * k)).join(',') + ')'; };
  const setup = (cv, o) => { const dpr = o.dpr || Math.min(2, (typeof devicePixelRatio !== 'undefined' && devicePixelRatio) || 1), W = o.w || cv.clientWidth || 300, H = o.h || cv.clientHeight || 200; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = BG; g.fillRect(0, 0, W, H); g.textBaseline = 'middle'; g.font = '11px Arial'; return { g, W, H }; };
  const title = (g, t) => { g.fillStyle = INK; g.font = 'bold 12px Arial'; g.textAlign = 'left'; g.fillText(t, 8, 11); g.font = '11px Arial'; };
  const empty = (g, W, H, t) => { g.fillStyle = T2; g.textAlign = 'center'; g.font = '11px Arial'; g.fillText(t, W / 2, H / 2); };
  const arrow = (g, x1, y1, x2, y2, c, w) => { const a = Math.atan2(y2 - y1, x2 - x1), h = 4 + 2 * (w || 2); g.strokeStyle = c; g.fillStyle = c; g.lineWidth = w || 2; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2 - Math.cos(a) * h * 0.8, y2 - Math.sin(a) * h * 0.8); g.stroke(); g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - h * Math.cos(a - 0.45), y2 - h * Math.sin(a - 0.45)); g.lineTo(x2 - h * Math.cos(a + 0.45), y2 - h * Math.sin(a + 0.45)); g.closePath(); g.fill(); };

  /* mapa 2D: celdas coloreadas, traza, viento, foco estimado y cono */
  function map(cv, G, gr, o) {
    o = o || {}; const { g, W, H } = setup(cv, o), V = C.VARS[gr ? gr.v : 'pm25']; title(g, o.title || 'Mapa');
    if (!gr || !G.pts.length) { empty(g, W, H, 'sin traza GPS todavía'); return null; }
    let x0 = gr.x0, x1 = gr.x0 + gr.nx * gr.cell, y0 = gr.y0, y1 = gr.y0 + gr.ny * gr.cell; const S = o.src && o.src.ok ? o.src : null;
    if (S) (S.ends || [[S.x, S.y]]).forEach(e => { x0 = Math.min(x0, e[0] - gr.cell); x1 = Math.max(x1, e[0] + gr.cell); y0 = Math.min(y0, e[1] - gr.cell); y1 = Math.max(y1, e[1] + gr.cell); });
    const top = 22, bot = o.legend === false ? 8 : 30, m = 10, sc = Math.min((W - 2 * m) / (x1 - x0), (H - top - bot) / (y1 - y0)), ox = (W - (x1 - x0) * sc) / 2 - x0 * sc, oy = top + ((H - top - bot) + (y1 - y0) * sc) / 2 + y0 * sc;
    const X = (x) => ox + x * sc, Y = (y) => oy - y * sc, span = Math.max(1e-9, gr.hi - gr.lo), tv = (v) => o.sqrt ? Math.sqrt(Math.max(0, (v - gr.lo) / span)) : (v - gr.lo) / span;
    /* zona probable del foco */
    if (S && o.cone !== false) { g.fillStyle = 'rgba(31,36,33,.10)'; S.zone.forEach(z => g.fillRect(X(z[0] - S.cs[0] / 2), Y(z[1] + S.cs[1] / 2), S.cs[0] * sc, S.cs[1] * sc)); }
    /* celdas */
    gr.C.forEach(c => { if (!c) return; g.globalAlpha = c.est ? 0.45 : 1; g.fillStyle = ramp(tv(c.v)); g.fillRect(X(gr.x0 + c.i * gr.cell) + 0.5, Y(gr.y0 + (c.j + 1) * gr.cell) + 0.5, gr.cell * sc - 1, gr.cell * sc - 1); }); g.globalAlpha = 1;
    g.strokeStyle = GR; g.lineWidth = 0.5; g.strokeRect(X(gr.x0), Y(gr.y0 + gr.ny * gr.cell), gr.nx * gr.cell * sc, gr.ny * gr.cell * sc);
    /* campo de flechas del viento: cada flecha da el viento LOCAL estimado cerca de ella (dirección y velocidad propias);
       lejos de la traza, donde no hay medidas, solo se pinta la media, más tenue */
    if (o.wind && o.wind.ok && o.arrows !== false) { const st = o.small ? 46 : 64, L0 = o.small ? 9 : 13, Wm = o.wind;
      const LW = G._lw && G._lw.W === Wm ? G._lw.L : (G._lw = { W: Wm, L: C.localWind(G, Wm) }).L, R = Math.max(st / sc * 0.75, gr.cell * 1.5);
      for (let py = top + st / 2; py < H - bot; py += st) for (let px = st / 2; px < W; px += st) {
        const q = LW.length ? C.windAt(LW, (px - ox) / sc, (oy - py) / sc, R) : null, w = q || Wm, L = L0 * Math.min(1.8, 0.5 + w.spd / 8), ax = Math.sin(w.to * Math.PI / 180), ay = -Math.cos(w.to * Math.PI / 180);
        g.globalAlpha = q ? 0.8 : 0.22; arrow(g, px - ax * L, py - ay * L, px + ax * L, py + ay * L, WIND, o.small ? 1.3 : 1.8); } g.globalAlpha = 1; }
    /* altura del máximo en cada celda (si caben los números) */
    if (o.zlab && gr.cell * sc >= 26) { g.font = '9px Arial'; g.textAlign = 'center'; gr.C.forEach(c => { if (!c || c.est || !C.ok(c.zmax)) return; g.fillStyle = tv(c.v) > 0.55 ? '#fff' : INK; g.fillText(Math.round(c.zmax) + ' m', X(gr.x0 + (c.i + 0.5) * gr.cell), Y(gr.y0 + (c.j + 0.5) * gr.cell)); }); g.font = '11px Arial'; }
    else if (o.zlab) { /* celdas pequeñas: solo las 5 más cargadas, con etiqueta y sin solaparse */ const used = []; g.font = 'bold 10px Arial'; g.textAlign = 'left'; gr.C.filter(c => c && !c.est && C.ok(c.zmax)).sort((a, b) => b.v - a.v).slice(0, 8).forEach(c => { const x = X(gr.x0 + (c.i + 1) * gr.cell) + 2, y = Y(gr.y0 + (c.j + 1) * gr.cell) - 2, t = Math.round(c.zmax) + ' m', w = g.measureText(t).width + 6;
      if (used.length >= 5 || used.some(u => x < u[0] + u[2] && u[0] < x + w && Math.abs(u[1] - y) < 15)) return; used.push([x, y, w]);
      g.fillStyle = 'rgba(251,250,248,.92)'; g.fillRect(x, y - 7, w, 14); g.strokeStyle = INK; g.lineWidth = 0.8; g.strokeRect(x, y - 7, w, 14); g.fillStyle = INK; g.fillText(t, x + 3, y); }); g.font = '11px Arial'; }
    /* traza */
    if (o.track !== false) { g.strokeStyle = 'rgba(31,36,33,.55)'; g.lineWidth = 1; g.beginPath(); G.pts.forEach((p, i) => { if (i) g.lineTo(X(p.x), Y(p.y)); else g.moveTo(X(p.x), Y(p.y)); }); g.stroke();
      const p0 = G.pts[0], pn = G.pts[G.pts.length - 1]; g.strokeStyle = INK; g.strokeRect(X(p0.x) - 3, Y(p0.y) - 3, 6, 6); g.fillStyle = INK; g.beginPath(); g.arc(X(pn.x), Y(pn.y), 3.5, 0, 7); g.fill(); }
    /* foco y cono */
    if (S && o.cone !== false && S.kind === 'line') { const d = S.dmax, n = 24, E = S.ends; g.setLineDash([5, 4]); g.strokeStyle = INK; g.lineWidth = 1.2;
      [[-1, E[0]], [1, E[1]]].forEach(q => { const sd = q[0], b = q[1]; g.beginPath(); for (let k = 0; k <= n; k++) { const dd = d * k / n, w = 2 * C.sig(Math.max(dd, 1))[0] * sd, x = b[0] + S.ux * dd - S.uy * w, y = b[1] + S.uy * dd + S.ux * w; if (k) g.lineTo(X(x), Y(y)); else g.moveTo(X(x), Y(y)); } g.stroke(); });
      g.setLineDash([]); g.lineCap = 'round'; g.strokeStyle = BG; g.lineWidth = 9; g.beginPath(); g.moveTo(X(E[0][0]), Y(E[0][1])); g.lineTo(X(E[1][0]), Y(E[1][1])); g.stroke();
      g.strokeStyle = AC; g.lineWidth = 5; g.stroke(); g.lineCap = 'butt'; g.fillStyle = INK; g.font = 'bold 11px Arial'; g.textAlign = 'left'; const ex = E[1][0] > E[0][0] ? E[1] : E[0]; g.fillText('frente estimado', X(ex[0]) + 8, Y(ex[1]) - 8); g.font = '11px Arial'; }
    else if (S && o.cone !== false) { const d = S.dmax, n = 24; g.setLineDash([5, 4]); g.strokeStyle = INK; g.lineWidth = 1.2;
      [-1, 1].forEach(sd => { g.beginPath(); for (let k = 0; k <= n; k++) { const dd = d * k / n, w = 2 * C.sig(Math.max(dd, 1))[0] * sd, x = S.x + S.ux * dd - S.uy * w, y = S.y + S.uy * dd + S.ux * w; if (k) g.lineTo(X(x), Y(y)); else g.moveTo(X(x), Y(y)); } g.stroke(); });
      g.setLineDash([]); g.strokeStyle = BG; g.lineWidth = 4; g.beginPath(); g.moveTo(X(S.x) - 6, Y(S.y) - 6); g.lineTo(X(S.x) + 6, Y(S.y) + 6); g.moveTo(X(S.x) + 6, Y(S.y) - 6); g.lineTo(X(S.x) - 6, Y(S.y) + 6); g.stroke();
      g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); g.fillStyle = INK; g.font = 'bold 11px Arial'; g.textAlign = 'left'; g.fillText('foco estimado', X(S.x) + 9, Y(S.y) - 8); g.font = '11px Arial'; }
    /* punto máximo */
    if (o.top) { g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath(); g.arc(X(o.top.x), Y(o.top.y), 6, 0, 7); g.stroke(); }
    /* viento */
    const Wd = o.wind; if (Wd && Wd.ok) { const cx = W - 34, cy = top + 26; g.fillStyle = 'rgba(251,250,248,.9)'; g.fillRect(cx - 30, cy - 24, 60, 62); g.strokeStyle = GR; g.lineWidth = 1; g.strokeRect(cx - 30, cy - 24, 60, 62);
      const L = 18, ax = Math.sin(Wd.to * Math.PI / 180), ay = -Math.cos(Wd.to * Math.PI / 180); arrow(g, cx - ax * L, cy - ay * L, cx + ax * L, cy + ay * L, WIND, 3.5);
      g.fillStyle = INK; g.textAlign = 'center'; g.font = 'bold 10px Arial'; g.fillText(C.fx(Wd.spd * 3.6, 0) + ' km/h', cx, cy + 24); g.font = '10px Arial'; g.fillStyle = T2; g.fillText('viene del ' + Wd.rumbo, cx, cy + 34); g.font = '11px Arial'; }
    /* norte y escala */
    g.fillStyle = INK; g.textAlign = 'center'; arrow(g, 18, top + 30, 18, top + 12, INK, 1.5); g.font = 'bold 10px Arial'; g.fillText('N', 18, top + 38); g.font = '11px Arial';
    const sl = [10, 20, 50, 100, 200, 500, 1000, 2000].filter(v => v * sc < W * 0.3).pop() || 10; g.fillStyle = INK; g.fillRect(W - m - sl * sc, H - bot + (o.legend === false ? -8 : 10), sl * sc, 2); g.textAlign = 'right'; g.fillStyle = T2; g.fillText(sl + ' m', W - m, H - bot + (o.legend === false ? -16 : 20));
    /* leyenda (rampa) */
    if (o.legend !== false) { const lw = Math.min(180, W * 0.4), lx = m, ly = H - bot + 8; for (let i = 0; i < lw; i++) { g.fillStyle = ramp(i / lw); g.fillRect(lx + i, ly, 1.2, 8); }
      g.fillStyle = T2; g.textAlign = 'left'; g.font = '10px Arial'; g.fillText(C.fx(gr.lo, V.d), lx, ly + 16); g.textAlign = 'right'; g.fillText(C.fx(gr.hi, V.d) + ' ' + V.u + (o.sqrt ? ' (escala raíz)' : ''), lx + lw, ly + 16); g.font = '11px Arial'; }
    return { X, Y, inv: (px, py) => ({ x: (px - ox) / sc, y: (oy - py) / sc }), sc }; }

  /* hodógrafo: velocidades sobre el suelo y circunferencia ajustada */
  function hodo(cv, Wd, o) {
    o = o || {}; const { g, W, H } = setup(cv, o); title(g, 'Cómo se estima el viento (velocidad sobre el suelo, m/s)');
    const F = (Wd && Wd.F || []).filter(p => C.ok(p.vx)); if (F.length < 3) { empty(g, W, H, 'sin datos de vuelo'); return; }
    let R = 5; F.forEach(p => { R = Math.max(R, Math.abs(p.vx), Math.abs(p.vy)); }); R *= 1.1; const cx = W / 2, cy = 22 + (H - 30) / 2, sc = Math.min(W - 20, H - 34) / 2 / R;
    g.strokeStyle = GR; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - R * sc, cy); g.lineTo(cx + R * sc, cy); g.moveTo(cx, cy - R * sc); g.lineTo(cx, cy + R * sc); g.stroke();
    g.fillStyle = T2; g.font = '10px Arial'; g.textAlign = 'left'; g.fillText('E', cx + R * sc - 8, cy - 8); g.textAlign = 'center'; g.fillText('N', cx + 8, cy - R * sc + 6);
    F.forEach(p => { g.fillStyle = p.turn ? 'rgba(31,36,33,.75)' : 'rgba(150,145,135,.35)'; g.beginPath(); g.arc(cx + p.vx * sc, cy - p.vy * sc, p.turn ? 2.4 : 1.8, 0, 7); g.fill(); });
    if (Wd.ok) { const a = F.filter(p => p.turn).reduce((s, p) => s + p.tas, 0) / Math.max(1, F.filter(p => p.turn).length) || F.reduce((s, p) => s + p.tas, 0) / F.length;
      g.strokeStyle = AC; g.lineWidth = 2; g.beginPath(); g.arc(cx + Wd.wx * sc, cy - Wd.wy * sc, a * (Wd.k || 1) * sc, 0, 7); g.stroke();
      arrow(g, cx, cy, cx + Wd.wx * sc, cy - Wd.wy * sc, WIND, 2.5); g.fillStyle = INK; g.textAlign = 'left'; g.font = 'bold 11px Arial'; g.fillText('W', cx + Wd.wx * sc + 6, cy - Wd.wy * sc - 8); g.font = '11px Arial'; }
    g.fillStyle = T2; g.textAlign = 'left'; g.font = '10px Arial'; g.fillText('● en un giro · ○ resto · círculo de radio TAS centrado en W', 8, H - 7); }

  /* perfil vertical: valor medio y máximo por tramo de altura */
  function prof(cv, G, v, o) {
    o = o || {}; const { g, W, H } = setup(cv, o), V = C.VARS[v], P = C.profile(G, v, o.th || 10); title(g, 'Perfil vertical de ' + V.l + ' (' + V.u + ')');
    if (P.length < 1) { empty(g, W, H, 'sin datos en vuelo'); return; }
    const ml = 44, mr = 12, mt = 34, mb = 22; let lo = Infinity, hi = -Infinity, zm = 0; P.forEach(p => { lo = Math.min(lo, p.mean); hi = Math.max(hi, p.max); zm = Math.max(zm, p.z + 5); }); if (hi - lo < 1e-6) { hi += 1; lo -= 1; } const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const X = (x) => ml + (x - lo) / (hi - lo) * (W - ml - mr), Y = (z) => H - mb - z / zm * (H - mt - mb);
    g.strokeStyle = GR; g.fillStyle = T2; g.lineWidth = 1; g.font = '10px Arial'; g.textAlign = 'right';
    for (let i = 0; i <= 4; i++) { const z = zm * i / 4; g.beginPath(); g.moveTo(ml, Y(z)); g.lineTo(W - mr, Y(z)); g.stroke(); g.fillText(Math.round(z) + ' m', ml - 4, Y(z)); }
    g.textAlign = 'center'; for (let i = 0; i <= 3; i++) { const x = lo + (hi - lo) * i / 3; g.fillText(C.fx(x, V.d), X(x), H - 8); }
    [['max', SG, 'máximo'], ['mean', AC, 'media']].forEach(s => { g.strokeStyle = s[1]; g.fillStyle = s[1]; g.lineWidth = 2; g.beginPath(); P.forEach((p, i) => { if (i) g.lineTo(X(p[s[0]]), Y(p.z)); else g.moveTo(X(p[s[0]]), Y(p.z)); }); g.stroke(); P.forEach(p => { g.beginPath(); g.arc(X(p[s[0]]), Y(p.z), 4, 0, 7); g.fill(); }); });
    g.textAlign = 'right'; g.font = '10px Arial'; let lx = W - mr; [['media', AC], ['máximo', SG]].forEach(s => { const w = g.measureText(s[0]).width; g.fillStyle = T2; g.fillText(s[0], lx, 24); g.fillStyle = s[1]; g.fillRect(lx - w - 12, 20, 8, 8); lx -= w + 22; }); }

  /* corte a lo largo del viento: distancia a favor del viento frente a altura */
  function side(cv, G, v, Wd, S, o) {
    o = o || {}; const { g, W, H } = setup(cv, o), V = C.VARS[v]; title(g, 'Corte a lo largo del viento (' + V.l + ')');
    if (!Wd || !Wd.ok) { empty(g, W, H, 'hace falta estimar el viento'); return; }
    const ux = Wd.wx / Wd.spd, uy = Wd.wy / Wd.spd, bx = S && S.ok ? S.x : 0, by = S && S.ok ? S.y : 0, P = G.pts.filter(p => C.ok(p[v]) && C.ok(p.z) && p.z > 2).map(p => ({ d: (p.x - bx) * ux + (p.y - by) * uy, z: p.z, v: p[v] }));
    if (P.length < 3) { empty(g, W, H, 'sin datos en vuelo'); return; }
    let d0 = Infinity, d1 = -Infinity, zm = 10, lo = Infinity, hi = -Infinity; P.forEach(p => { d0 = Math.min(d0, p.d); d1 = Math.max(d1, p.d); zm = Math.max(zm, p.z); lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }); if (S && S.ok) { d0 = Math.min(d0, 0); zm = Math.max(zm, S.H); } zm *= 1.12;
    const ml = 44, mr = 12, mt = 28, mb = 24, X = (d) => ml + (d - d0) / Math.max(1, d1 - d0) * (W - ml - mr), Y = (z) => H - mb - z / zm * (H - mt - mb);
    g.strokeStyle = GR; g.fillStyle = T2; g.lineWidth = 1; g.font = '10px Arial'; g.textAlign = 'right'; for (let i = 0; i <= 3; i++) { const z = zm * i / 3; g.beginPath(); g.moveTo(ml, Y(z)); g.lineTo(W - mr, Y(z)); g.stroke(); g.fillText(Math.round(z) + ' m', ml - 4, Y(z)); }
    g.textAlign = 'center'; for (let i = 0; i <= 4; i++) { const d = d0 + (d1 - d0) * i / 4; g.fillText(Math.round(d) + ' m', X(d), H - 9); }
    P.sort((a, b) => a.v - b.v).forEach(p => { g.fillStyle = ramp((p.v - lo) / Math.max(1e-9, hi - lo)); g.beginPath(); g.arc(X(p.d), Y(p.z), 3.2, 0, 7); g.fill(); });
    if (S && S.ok) { g.strokeStyle = INK; g.lineWidth = 2; const x = X(0), y = Y(S.H); g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); g.fillStyle = INK; g.textAlign = 'left'; g.fillText(S.kind === 'line' ? 'frente' : 'foco', x + 8, y - 6); }
    g.fillStyle = T2; g.textAlign = 'right'; g.fillText('→ hacia donde sopla el viento', W - mr, mt - 6); }
  return { map, hodo, prof, side, ramp }; }

const C = VT.W = WCORE(), DR = VT.WD = WDRAW(C);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* =================================== página exportada =================================== */
function WVIEW(C, DR, DATA) {
  const $ = (s) => document.querySelector(s), fx = C.fx, V = C.VARS; let G, Wd, SRC, BD, FL = [], rowsAll = [];
  const st = { scale: 'lin', v: 'pm25', band: '', cell: 0, agg: 'mean', fill: true, track: true, cone: true, zlab: true, fl: -1, follow: true, sk: 'auto', lag: DATA.lag || 0 };
  const sel = (id, opts, val) => { const s = $(id); s.innerHTML = opts.map(o => `<option value="${o[0]}"${String(o[0]) === String(val) ? ' selected' : ''}>${o[1]}</option>`).join(''); };
  /* carga (o recarga en vivo) los datos: separa los vuelos y analiza el elegido */
  function load(rows) {
    rowsAll = rows || []; FL = C.flights(C.lag(rowsAll, st.lag)); const auto = C.pickFlight(FL);
    if (st.follow || st.fl < 0 || st.fl >= FL.length) st.fl = auto;
    sel('#ffl', FL.map((f, i) => [i, `Vuelo ${i + 1}${f.scn ? ' · ' + f.scn : ''} · ${f.n} muestras${i === auto ? ' (último)' : ''}`]), st.fl);
    $('#ffl').disabled = FL.length < 2; const F = FL[st.fl];
    G = C.prep(F ? F.rows : []); Wd = C.wind(G); SRC = {}; BD = C.bands(G);
    const avail = C.ORDER.filter(v => G.pts.some(p => C.ok(p[v]))); if (avail.length && avail.indexOf(st.v) < 0) st.v = avail[0];
    sel('#fv', avail.map(v => [v, V[v].l + ' (' + V[v].u + ')']), st.v);
    if (st.band && !BD.B.some(b => b.z0 + '-' + b.z1 === st.band)) st.band = '';
    sel('#fz', [['', 'Todas las alturas']].concat(BD.B.map(b => [b.z0 + '-' + b.z1, `De ${b.z0} a ${b.z1} m sobre el suelo (${b.n} muestras)`])), st.band);
    $('#nrows').textContent = `${rowsAll.length} muestras (1 por segundo)` + (FL.length > 1 ? ` en ${FL.length} vuelos` : ''); }
  sel('#fc', [[0, 'Automático']].concat([10, 20, 25, 50, 100].map(c => [c, c + ' m'])), 0); sel('#fa', [['mean', 'Media de la celda'], ['max', 'Máximo de la celda']], 'mean'); sel('#fs', [['lin', 'Lineal (resalta los focos)'], ['sqrt', 'Raíz (resalta el humo disperso)']], 'lin');
  const srcOf = (v) => (v in SRC) ? SRC[v] : (SRC[v] = C.sourceAuto(G, Wd, v, st.sk, FL[st.fl] && FL[st.fl].scn));
  sel('#flag', [0, 1, 2, 3, 4, 5, 6, 8, 10, 15].map(x => [x, x ? x + ' s' : 'Sin corregir']), st.lag);
  $('#flag').onchange = (e) => { st.lag = +e.target.value; load(rowsAll); render(); };
  /* vuelo real: CSV del pod (botón o arrastrar el archivo a la página) */
  const showMsg = (h) => { const m = $('#cmsg'); m.innerHTML = h || ''; m.hidden = !h; };
  function readFile(f) { if (!f) return; const rd = new FileReader(); rd.onload = () => { const r = C.parseCsv(rd.result), ng = r.rows.filter(x => C.ok(x.lat)).length;
      showMsg(`<b>${String(f.name).replace(/[&<>"]/g, '')}</b>: ${r.n} filas, ${ng} con posición GPS.` + (r.warn.length ? '<br>' + r.warn.map(w => '· ' + w).join('<br>') : ''));
      if (ng < 2) return; $('#src').textContent = 'archivo ' + f.name; $('#live').textContent = ''; st.follow = true; st.band = ''; load(r.rows); render(); };
    rd.onerror = () => showMsg('No se pudo leer el archivo.'); rd.readAsText(f); }
  if (DATA.embed) $('#ldw').hidden = true; else {
    $('#fcsv').onchange = (e) => { readFile(e.target.files[0]); e.target.value = ''; };
    addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drop'); }); addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
    addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('drop'); readFile(e.dataTransfer.files[0]); }); }
  sel('#fsk', [['auto', 'Automático (lineal en el incendio)'], ['pt', 'Puntual (chimenea)'], ['line', 'Lineal (frente de fuego)']], 'auto');
  let hov = null, GRID = null;
  function render() {
    $('#empty').hidden = G.pts.length > 1; $('#body').hidden = G.pts.length < 2; $('#empty0').hidden = rowsAll.length > 0; $('#empty1').hidden = !rowsAll.length; if (G.pts.length < 2) return;
    const v = st.v, Vv = V[v], z = st.band ? st.band.split('-').map(Number) : null, S = C.stats(G, v), src = srcOf(v);
    GRID = C.grid(G, v, { cell: st.cell || 0, z0: z ? z[0] : null, z1: z ? z[1] : null, agg: st.agg, fill: st.fill, air: true });
    $('#vdesc').textContent = Vv.txt + (z ? ` · capa de ${z[0]} a ${z[1]} m sobre el suelo` : ' · todas las alturas') + (GRID ? ` · celdas de ${GRID.cell} m` : '');
    const tile = (l, b, i) => `<div class="kt"><span>${l}</span><b>${b}</b><i>${i || ''}</i></div>`;
    $('#tiles').innerHTML = !S ? '<p class="mut">No hay datos de esta magnitud.</p>' :
      tile('Máximo', fx(S.max, Vv.d), `${Vv.u} · a ${fx(S.top.z, 0)} m de altura`) + tile('Fondo', fx(S.bg, Vv.d), Vv.u + ' (percentil 15)') + tile('Media en vuelo', fx(S.mean, Vv.d), Vv.u) +
      (Vv.lim ? tile('Por encima de ' + Vv.lim, S.over, `muestras de ${S.n} (${fx(100 * S.over / S.n, 0)} %)`) : '') +
      tile('Viento estimado', Wd.ok ? fx(Wd.spd * 3.6, 0) + ' km/h' : '—', Wd.ok ? `del ${Wd.rumbo} (${fx(Wd.dir, 0)}°)` : 'gira para estimarlo') +
      tile(src.kind === 'line' ? 'Frente estimado' : 'Foco estimado', src.ok ? fx(src.dist, 0) + ' m' : '—', src.ok ? `al ${C.rumbo(src.brg)} del despegue` + (src.kind === 'line' ? ` · ${fx(src.L, 0)} m de largo` : '') : (Vv.pol ? 'no determinado' : 'no aplica'));
    const cv = $('#map'), w = cv.clientWidth, h = Math.max(360, Math.min(640, Math.round(w * 0.72)));
    cv.style.height = h + 'px';
    const tr = DR.map(cv, G, GRID, { w, h, sqrt: st.scale === 'sqrt', wind: Wd, src: st.cone ? src : null, track: st.track, cone: st.cone, zlab: st.zlab, top: S && S.top, title: `${Vv.l} (${st.agg === 'max' ? 'máximo' : 'media'} por celda, ${Vv.u})` }); hov = tr;
    DR.hodo($('#hodo'), Wd, { h: 300 }); DR.prof($('#prof'), G, v, { h: 300, th: Math.max(5, BD.th / 2) }); DR.side($('#side'), G, v, Wd, src, { h: 300 });
    /* explicación del viento */
    const real = Wd.real ? `<p class="mut">Viento real del simulador de vuelo: ${fx(Wd.real.spd * 3.6, 0)} km/h${C.ok(Wd.real.dir) ? ' del ' + C.rumbo(Wd.real.dir) + ' (' + fx(Wd.real.dir, 0) + '°)' : ''}. Compáralo con la estimación.</p>` : '';
    $('#wtxt').innerHTML = Wd.ok ? `<p><b>${fx(Wd.spd, 1)} m/s (${fx(Wd.spd * 3.6, 0)} km/h) del ${Wd.rumbo} (${fx(Wd.dir, 0)}°)</b>, es decir, sopla hacia el ${C.rumbo(Wd.to)}. Método: ${Wd.method}${Wd.sd != null ? ` · dispersión entre giros ±${fx(Wd.sd, 1)} m/s` : ''} · error de ajuste ${fx(Wd.rms, 2)} m/s${Wd.k && Math.abs(Wd.k - 1) > 0.03 ? ` · el Pitot parece medir un ${fx(Math.abs(Wd.k - 1) * 100, 0)} % ${Wd.k > 1 ? 'de menos' : 'de más'}` : ''}.${Wd.weak ? ' <b>Estimación débil:</b> no hubo un giro claro; haz una vuelta completa para mejorarla.' : ''}</p>${real}` +
      (Wd.turns.length ? `<table><tr><th>Giro</th><th>Tiempo</th><th>Altura media</th><th>Rumbos cubiertos</th><th>Viento</th><th>Error</th></tr>${Wd.turns.map((t, i) => `<tr><td>${i + 1}</td><td>${fx(t.t0 - G.pts[0].t, 0)}–${fx(t.t1 - G.pts[0].t, 0)} s</td><td>${fx(t.z, 0)} m</td><td>${fx(t.cov, 0)}°</td><td>${fx(t.spd * 3.6, 0)} km/h del ${t.rumbo} (${fx(t.dir, 0)}°)</td><td>${fx(t.rms, 2)} m/s</td></tr>`).join('')}</table>` : '')
      : `<p>${Wd.why}</p>${real}`;
    $('#stxt').innerHTML = src.ok && src.kind === 'line' ? `<p><b>Frente probable de unos ${fx(src.L, 0)} m</b>, centrado en ${fx(src.lat, 5)}°, ${fx(src.lon, 5)}° (a ${fx(src.dist, 0)} m al ${C.rumbo(src.brg)} del punto de despegue), orientado ${C.rumbo(src.orient)}–${C.rumbo(src.orient + 180)}${src.rot ? ` (girado ${fx(Math.abs(src.rot), 0)}° respecto a la perpendicular al viento)` : ', perpendicular al viento'} y con el humo saliendo a unos ${fx(src.H, 0)} m de altura. Encaje del modelo con las medidas: R² = ${fx(src.r2, 2)}${src.r2 < 0.5 ? ' (bajo: tómalo con cautela)' : ''}. La zona sombreada reúne los centros del frente que encajan casi igual de bien.${src.edge ? ' <b>Ojo:</b> el mejor frente queda en el borde de la zona buscada; puede estar aún más a barlovento: vuela más hacia el ' + C.rumbo(Wd.dir) + '.' : ''}</p>`
      : src.ok ? `<p><b>Foco probable en ${fx(src.lat, 5)}°, ${fx(src.lon, 5)}°</b> (a ${fx(src.dist, 0)} m al ${C.rumbo(src.brg)} del punto de despegue), emitiendo a unos ${fx(src.H, 0)} m de altura. Encaje del modelo con las medidas: R² = ${fx(src.r2, 2)}${src.r2 < 0.5 ? ' (bajo: tómalo con cautela)' : ''}. La zona sombreada del mapa reúne los focos que encajan casi igual de bien.${src.edge ? ' <b>Ojo:</b> el mejor foco queda en el borde de la zona buscada; puede estar aún más a barlovento: vuela más hacia el ' + C.rumbo(Wd.dir) + '.' : ''}</p>`
      : `<p>${src.why}</p>`;
    /* celdas más cargadas */
    const H8 = GRID ? C.hot(G, GRID, 8) : [];
    $('#hot').innerHTML = H8.length ? `<table><tr><th>#</th><th>Latitud</th><th>Longitud</th><th>${st.agg === 'max' ? 'Máximo' : 'Media'} (${Vv.u})</th><th>Altura del máximo</th><th>Muestras</th></tr>${H8.map((c, i) => `<tr><td>${i + 1}</td><td>${fx(c.lat, 5)}</td><td>${fx(c.lon, 5)}</td><td>${fx(c.v, Vv.d)}</td><td>${fx(c.zmax, 0)} m</td><td>${c.n}</td></tr>`).join('')}</table>` : '<p class="mut">Sin celdas con datos en esta capa.</p>'; }
  /* tooltip de celda */
  const tip = $('#tip'); $('#map').addEventListener('mousemove', (e) => { if (!hov || !GRID) return; const r = e.target.getBoundingClientRect(), q = hov.inv(e.clientX - r.left, e.clientY - r.top), i = Math.floor((q.x - GRID.x0) / GRID.cell), j = Math.floor((q.y - GRID.y0) / GRID.cell);
    const c = i >= 0 && j >= 0 && i < GRID.nx && j < GRID.ny ? GRID.C[j * GRID.nx + i] : null; if (!c) { tip.hidden = true; return; } const Vv = V[st.v], ll = C.toLL(G, GRID.x0 + (i + 0.5) * GRID.cell, GRID.y0 + (j + 0.5) * GRID.cell);
    tip.innerHTML = c.est ? `<b>${fx(c.v, Vv.d)} ${Vv.u}</b><br>estimado (sin medidas en la celda)` : `<b>${fx(c.v, Vv.d)} ${Vv.u}</b> (${st.agg === 'max' ? 'máximo' : 'media'})<br>${c.n} muestras · máx. ${fx(c.max, Vv.d)} a ${fx(c.zmax, 0)} m<br>${fx(ll.lat, 5)}°, ${fx(ll.lon, 5)}°`;
    tip.hidden = false; tip.style.left = (e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; }); $('#map').addEventListener('mouseleave', () => { tip.hidden = true; });
  $('#ffl').onchange = (e) => { st.fl = +e.target.value; st.follow = st.fl === C.pickFlight(FL); load(rowsAll); render(); };
  $('#fv').onchange = (e) => { st.v = e.target.value; render(); }; $('#fz').onchange = (e) => { st.band = e.target.value; render(); }; $('#fc').onchange = (e) => { st.cell = +e.target.value; render(); }; $('#fa').onchange = (e) => { st.agg = e.target.value; render(); }; $('#fs').onchange = (e) => { st.scale = e.target.value; render(); }; $('#fsk').onchange = (e) => { st.sk = e.target.value; SRC = {}; render(); };
  [['#ff', 'fill'], ['#ft', 'track'], ['#fk', 'cone'], ['#fl', 'zlab']].forEach(x => { $(x[0]).checked = st[x[1]]; $(x[0]).onchange = (e) => { st[x[1]] = e.target.checked; render(); }; });
  /* se redibuja cuando cambia el ancho útil: al cambiar la ventana y también cuando aparece la barra de desplazamiento tras el primer dibujo
     (sin esto, en Windows los gráficos salían estirados hasta tocar un desplegable) */
  let rt = 0, lw = 0; const again = () => { const w = $('main').clientWidth; if (w && w !== lw) { lw = w; clearTimeout(rt); rt = setTimeout(render, 120); } };
  addEventListener('resize', again); if (typeof ResizeObserver === 'function') new ResizeObserver(again).observe($('main'));
  /* datos nuevos mientras la página está abierta dentro del simulador */
  addEventListener('message', (e) => { const m = e.data; if (m && m.k === 'wdata' && Array.isArray(m.rows)) { load(m.rows); render(); $('#live').textContent = m.live || ''; } });
  load(DATA.rows); render(); lw = $('main').clientWidth; requestAnimationFrame(again); addEventListener('load', again); }

const CSS = `*{box-sizing:border-box}html{overflow-y:scroll}body{margin:0;background:#F9F8F6;color:#1F2421;font:14px/1.5 Arial,Helvetica,sans-serif}header{display:flex;align-items:center;gap:12px;padding:14px 24px;border-bottom:1px solid #E2DFD8}header img{width:40px;height:40px;border-radius:50%;object-fit:cover}header .who{font-weight:700}header .sub{color:#696C69;font-size:12px}
main{max-width:1180px;margin:0 auto;padding:16px 24px 40px}h1{font-size:26px;margin:6px 0 2px}h2{font-size:17px;color:#B85D34;margin:26px 0 8px;padding-top:8px;border-top:2px solid #6A7B6C;display:inline-block}.mut{color:#696C69}
.bar{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:end;padding:10px 12px;background:#fff;border:1px solid #E2DFD8;border-radius:8px;margin:12px 0;position:sticky;top:0;z-index:3}.bar label{display:flex;flex-direction:column;font-size:11px;color:#696C69;text-transform:uppercase;letter-spacing:.05em;gap:3px}.bar label.ck{flex-direction:row;align-items:center;text-transform:none;letter-spacing:0;font-size:13px;color:#1F2421}
select{font:inherit;font-size:14px;padding:5px 8px;border:1px solid #C9C4B8;border-radius:6px;background:#FBFAF8;color:#1F2421}#fv{font-weight:700;min-width:220px}
.tiles{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.kt{border:1px solid #E2DFD8;border-radius:8px;padding:6px 12px;background:#fff;display:flex;flex-direction:column;min-width:130px}.kt span{font-size:10px;color:#696C69;text-transform:uppercase;letter-spacing:.06em}.kt b{font-size:22px;font-variant-numeric:tabular-nums}.kt i{font-size:11px;color:#696C69;font-style:normal}
canvas{width:100%;display:block;border:1px solid #E2DFD8;border-radius:8px;background:#FBFAF8}.g3{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:10px;margin-top:10px}
table{border-collapse:collapse;font-size:13px;margin:6px 0;font-variant-numeric:tabular-nums}td,th{padding:4px 10px;border-bottom:1px solid #E2DFD8;text-align:right}th{color:#696C69;font-weight:600;font-size:12px}td:first-child,th:first-child{text-align:left}
  .lv{color:#B85D34;font-weight:600}#tip{position:fixed;background:#1F2421;color:#F9F8F6;font-size:12px;padding:6px 9px;border-radius:6px;pointer-events:none;z-index:9;max-width:260px}#tip[hidden]{display:none}.note{background:#E9EDE8;border-left:3px solid #6A7B6C;padding:8px 12px;border-radius:4px;font-size:13px}
code{background:#EFECE6;padding:0 4px;border-radius:3px;font-size:12px}.ld .b{display:inline-block;font:inherit;font-size:13px;text-transform:none;letter-spacing:0;color:#1F2421;padding:5px 10px;border:1px solid #C9C4B8;border-radius:6px;background:#fff;cursor:pointer}.ld .b:hover{border-color:#B85D34}#ldw[hidden]{display:none}body.drop main{outline:3px dashed #B85D34;outline-offset:-6px}#empty p{margin:4px 0}
footer{display:flex;justify-content:space-between;color:#696C69;font-size:12px;border-top:1px solid #E2DFD8;padding:10px 24px}@media print{.bar{position:static}}`;

/* filas del registro → objetos con solo lo que usa el mapa (y redondeados) */
const KEYS = ['t', 'tv', 'ph', 'scn', 'lat', 'lon', 'alt', 'agl', 'ias', 'tas', 'gs', 'hdg', 'vz', 'T', 'RH', 'p', 'co2', 'pm1', 'pm25', 'pm10', 'fix', 'ws', 'wd'];
function compact(R) { return R.map(r => { const o = {}; KEYS.forEach(k => { const v = r[k]; if (v == null || (typeof v === 'number' && !isFinite(v))) return; o[k] = typeof v === 'number' ? +v.toFixed(k === 'lat' || k === 'lon' ? 7 : 3) : v; }); return o; }); }
VT.mapHtml = function (App, rows, opt) {
  opt = opt || {}; const R = opt.blank ? [] : rows || VT.log.rows, now = new Date(), live = !!(R.length && VT.live && VT.live.pkt), env = App && App.boardEd && App.boardEd.sim && App.boardEd.sim.parts.find(p => p.kind === 'ENV');
  const origin = opt.blank ? 'ninguno todavía (carga el CSV de un vuelo)' : VT.log.file && R === VT.log.rows ? 'archivo ' + VT.log.file : live ? 'SANT·SIM en vivo' : env && env.o && env.o.fuente === VT.SURVEY ? 'vuelo de prospección con viento del simulador digital' : 'vuelo de ejemplo del simulador digital';
  const fecha = now.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const av = root.__AVATAR__ ? `<img src="${root.__AVATAR__}" alt="">` : '';
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mapa de contaminación y viento · DIGITAL-SIM</title><style>${CSS}</style></head><body>
<header>${av}<div><div class="who">José Luis Guerrero Marín</div><div class="sub">DIGITAL-SIM · Equipos Microprogramables</div></div></header>
<main><h1>Mapa de contaminación y viento</h1><div class="mut">${esc(fecha)} · datos: <span id="src">${esc(origin)}</span> · <span id="nrows"></span> <b id="live" class="lv"></b></div>
<div class="bar"><label>Vuelo<select id="ffl"></select></label><label>Objeto de estudio<select id="fv"></select></label><label>Capa de altura<select id="fz"></select></label><label>Valor de la celda<select id="fa"></select></label><label>Tamaño de celda<select id="fc"></select></label><label>Escala de color<select id="fs"></select></label><label>Tipo de foco<select id="fsk"></select></label><label title="Tiempo que tarda el sensor de partículas en dar la medida. Con datos reales del PMS5003 suele estar entre 2 y 6 s.">Retardo del PM<select id="flag"></select></label><label id="ldw" class="ld">Vuelo real<span class="b">📂 Cargar CSV<input type="file" id="fcsv" accept=".csv,.txt,text/csv" hidden></span></label>
<label class="ck"><input type="checkbox" id="ff"> Rellenar huecos</label><label class="ck"><input type="checkbox" id="ft"> Traza</label><label class="ck"><input type="checkbox" id="fk"> Foco y cono</label><label class="ck"><input type="checkbox" id="fl"> Altura del máximo</label></div>
<p id="cmsg" class="note" hidden></p><div id="empty" class="note" hidden><p id="empty1">No hay posiciones GPS en este vuelo: no se puede dibujar el mapa. Comprueba que el GPS tiene fix y que el registro está grabando.</p><div id="empty0"><p><b>Todavía no hay datos.</b> Pulsa «📂 Cargar CSV» o arrastra a esta página el archivo del vuelo (el que graba el pod en la microSD o el que exporta DIGITAL-SIM).</p><p>Columnas mínimas: <code>t</code> (s), <code>lat</code>, <code>lon</code>, <code>agl</code> o <code>alt</code> (m) y al menos una de <code>pm25</code>, <code>pm10</code>, <code>pm1</code> o <code>co2</code>. Para estimar el viento hacen falta además <code>ias</code> (km/h, del Pitot), <code>gs</code> (km/h) y <code>hdg</code> (derrota del GPS, °). Ficha completa y archivo de prueba: <a href="https://github.com/nutshell-electronica/digital-sim/blob/main/docs/FORMATO_CSV.md" target="_blank" rel="noopener">formato del CSV</a> · <a href="https://nutshell-electronica.github.io/digital-sim/ejemplos/vuelo_pod_ejemplo.csv" target="_blank" rel="noopener">vuelo de ejemplo</a>.</p></div></div><div id="body"><div class="mut" id="vdesc"></div><div class="tiles" id="tiles"></div>
<canvas id="map"></canvas><p class="mut" style="font-size:12px">Cuadrícula de interés ajustada a la traza GPS. Amarillo claro = poco, rojo y granate = mucho; las flechas azules marcan hacia dónde sopla el viento estimado en cada zona (su largo crece con la velocidad; las tenues, lejos de la traza, solo repiten la media); las celdas translúcidas no tienen medidas (se estiman con las vecinas). Las etiquetas «45 m» dan la altura sobre el suelo a la que se midió el máximo de la celda (con celdas pequeñas, solo en las cinco más cargadas). Cuadrado = despegue, punto = última posición, círculo = máximo absoluto, ✕ = foco estimado (o línea terracota = frente estimado, en el incendio) y líneas discontinuas = cono del penacho (±2σ). Pasa el ratón por una celda para ver sus datos.</p>
<h2>Viento</h2><div id="wtxt"></div><h2>Origen del penacho</h2><div id="stxt"></div>
<div class="g3"><canvas id="hodo"></canvas><canvas id="prof"></canvas><canvas id="side"></canvas></div>
<h2>Celdas con más concentración</h2><div id="hot"></div>
</div><h2>Cómo se ha calculado</h2><div class="note"><p><b>Viento.</b> El GPS da la velocidad respecto al suelo (Vs) y la sonda Pitot la velocidad respecto al aire (TAS, corregida con la densidad del BME280). Como Vs = Vaire + W, en un giro a velocidad constante los vectores Vs dibujan una circunferencia de radio TAS cuyo centro es el viento W (gráfica «Cómo se estima el viento»). Se detectan los giros de más de 150° y se ajusta |Vs − W| = TAS por mínimos cuadrados; con una vuelta completa también se calcula un factor de corrección del Pitot.</p>
<p><b>Origen.</b> Se resta el fondo (percentil 15) y se prueba una malla de posibles focos a su alrededor y a barlovento, con varias alturas de emisión. Para cada foco se calcula el penacho gaussiano que dejaría el viento estimado (estabilidad C, con reflexión en el suelo) y se ve cuánto se parece a lo medido (R²). Gana el que mejor encaja. La posición a lo largo del viento es lo menos preciso: si el penacho real se abre más o menos que el modelo, el foco sale algo más cerca o más lejos.</p>
<p><b>Frente de fuego (foco lineal).</b> En un incendio el humo no sale de un punto sino de una línea de llamas. Se prueba entonces un segmento perpendicular al viento que emite lo mismo en cada metro: su penacho es la suma de los penachos de todos sus puntos (en el modelo, una diferencia de funciones error). Se buscan a la vez el centro, la longitud (de 100 m a 1 km) y la altura del humo, y al final se prueba a girarlo hasta 30°. Con «Tipo de foco» en «Automático» se usa el lineal en el escenario «Incendio forestal» de SANT·SIM y el puntual en los demás.</p>
<p><b>Vuelos reales.</b> Con un CSV del pod se usan las mismas cuentas: posición, velocidad sobre el suelo y derrota del GPS, IAS del Pitot corregida con la presión y la temperatura del BME280, y las partículas del PMS5003. Ese sensor da la medida con unos segundos de retraso, y a 25 m/s cada segundo son 25 m: ajusta «Retardo del PM» hasta que las pasadas en un sentido y en el contrario pongan el máximo en el mismo sitio. El CO₂ del SCD41 es demasiado lento (mide cada 5 s y tarda alrededor de un minuto en estabilizarse) para cartografiar en vuelo: úsalo como valor de fondo.</p>
<p><b>Límites.</b> Es una estimación didáctica: supone viento uniforme y un solo foco continuo (un punto o un frente recto). Con pocos pasos a través del penacho o con viento racheado el resultado puede alejarse bastante del real.</p></div>
</main><footer><span>José Luis Guerrero Marín</span><span>DIGITAL-SIM · mapa de contaminación</span></footer><div id="tip" hidden></div>
<script>"use strict";const DATA=${JSON.stringify({ rows: compact(R), embed: opt.embed ? 1 : 0, lag: opt.lag || 0 }).replace(/</g, '\\u003c')};
const C=(${String(WCORE)})();const DR=(${String(WDRAW)})(C);(${String(WVIEW)})(C,DR,DATA);<\/script></body></html>`; };

/* vista previa dentro del simulador (iframe aislado) con botón de descarga */
VT.mapOpen = function (App) {
  if ((VT.log.rows || []).length < 5) return App.toast('Aún no hay datos suficientes: deja volar el dron unos segundos.');
  const html = VT.mapHtml(App, null, { embed: 1 }); let ov = document.getElementById('vtmap');
  if (!ov) { ov = document.createElement('div'); ov.id = 'vtmap'; ov.innerHTML = `<div class="vmh"><b>Mapa de contaminación y viento</b><span class="sp"></span><button class="b sm" id="vtmb" title="Página del mapa sin datos, con el botón «Cargar CSV» para abrir vuelos reales del pod">⬇ Visor en blanco</button><button class="b sm" id="vtmd">⬇ Descargar HTML</button><button class="b sm" id="vtmx" title="Cerrar (Esc)">✕</button></div>`; document.body.appendChild(ov);
    ov.querySelector('#vtmx').onclick = () => VT.mapClose(); document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ov.hidden) VT.mapClose(); }); }
  const d = new Date(), z = (n) => String(n).padStart(2, '0'), name = `mapa_contaminacion_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}.html`;
  ov.querySelector('#vtmb').onclick = () => VT.mapBlank();
  ov.querySelector('#vtmd').onclick = () => { const html = VT.mapHtml(App), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  /* iframe nuevo cada vez, creado ya con la ventana visible: Chrome dejaba en blanco el que se reutilizaba tras ocultarlo */
  const old = ov.querySelector('iframe'); if (old) old.remove(); ov.hidden = false;
  const fr = document.createElement('iframe'); fr.setAttribute('sandbox', 'allow-scripts'); fr.title = 'Mapa de contaminación y viento'; ov.appendChild(fr); fr.srcdoc = html;
  /* mientras está abierta, le pasa los datos nuevos cada 3 s (conserva lo que hayas elegido en los desplegables) */
  clearInterval(VT._mapTimer); let n = VT.log.rows.length;
  VT._mapTimer = setInterval(() => { if (ov.hidden) { clearInterval(VT._mapTimer); return; } const R = VT.log.rows; if (R.length === n) return; n = R.length;
    try { fr.contentWindow.postMessage({ k: 'wdata', rows: compact(R), live: '● actualizándose en vivo' }, '*'); } catch (e) { } }, 3000); };

/* visor en blanco: la misma página sin datos, para abrir CSV de vuelos reales sin el simulador */
VT.mapBlank = function (App) { const html = VT.mapHtml(App || root.App, [], { blank: 1 }), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })); a.download = 'visor_mapa_y_viento.html'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
VT.mapClose = function () { const ov = document.getElementById('vtmap'); if (!ov) return; clearInterval(VT._mapTimer); const fr = ov.querySelector('iframe'); if (fr) fr.remove(); ov.hidden = true; };

/* estimación en vivo para el panel de datos (cada 2 s como mucho) */
const LIVEW = { at: 0, n: -1, w: null };
VT.windNow = function () { const R = VT.log.rows, now = performance.now(); if (R.length !== LIVEW.n && now - LIVEW.at > 2000) { LIVEW.at = now; LIVEW.n = R.length; try { const FL = C.flights(R), i = C.pickFlight(FL), G = C.prep(i >= 0 ? FL[i].rows : R); LIVEW.G = G; LIVEW.w = C.wind(G); } catch (e) { LIVEW.w = null; } } return LIVEW; };

/* =================================== vuelo de prospección con viento =================================== */
VT.SURVEY = 'Prospección con viento';
const D = Math.PI / 180;
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
/* trayectoria precalculada (cada 0,1 s): despegue, vuelta de calibración, pasadas en dos alturas, regreso y aterrizaje.
   El dron vuela respecto al aire (TAS 25 m/s) y el viento lo arrastra: corrige la deriva apuntando el morro (ángulo de corrección). */
function surveyPath(wv, wd) {
  const ws = wv / 3.6, wx = -ws * Math.sin(wd * D), wy = -ws * Math.cos(wd * D), TAS = 25, dt = 0.1, out = [];
  let x = 0, y = 0, h = 0, psi = Math.atan2(-wx, -wy), tas = 0, t = 0;
  const push = (ph, extra) => { out.push(Object.assign({ t, x, y, h, psi, tas, vx: tas * Math.sin(psi) + (h > 0.5 ? wx : 0), vy: tas * Math.cos(psi) + (h > 0.5 ? wy : 0), ph }, extra || {})); };
  const step = (ph) => { const vx = tas * Math.sin(psi) + (h > 0.5 ? wx : 0), vy = tas * Math.cos(psi) + (h > 0.5 ? wy : 0); x += vx * dt; y += vy * dt; t += dt; push(ph); };
  const hover = () => { tas = ws; psi = Math.atan2(-wx, -wy); };   /* en estacionario el dron se orienta hacia el viento y el Pitot mide el viento */
  const climb = (hz, r) => { h += Math.max(-r * dt, Math.min(r * dt, hz - h)); };
  const head = (ψd, rate) => { const e = wrap(ψd - psi), m = rate * D * dt; psi += Math.max(-m, Math.min(m, e)); };
  const crab = (chi) => { const px = Math.cos(chi), py = -Math.sin(chi), wc = wx * px + wy * py, al = Math.sqrt(Math.max(1, TAS * TAS - wc * wc)), ax = al * Math.sin(chi) - wc * px, ay = al * Math.cos(chi) - wc * py; return Math.atan2(ax, ay); };
  /* seguimiento de una recta A→B (guiado L1): el rumbo deseado corrige el error lateral; los giros entre pasadas salen abiertos, como en un dron real */
  const leg = (A, B, hz, ph) => { const lx = B[0] - A[0], ly = B[1] - A[1], len = Math.hypot(lx, ly), dx = lx / len, dy = ly / len, chiL = Math.atan2(dx, dy); let n = 0;
    while (n++ < 3000) { const ex = x - A[0], ey = y - A[1], along = ex * dx + ey * dy, e = ex * dy - ey * dx; if (along >= len) break;
      tas = TAS; head(crab(chiL - Math.atan2(e, 60)), 25); climb(hz, 3); step(ph); } };
  for (let i = 0; i < 60; i++) { hover(); tas = 0; t += dt; push('Motores en marcha, en tierra'); }
  while (h < 40) { hover(); climb(40, 4); t += dt; push('Despegue vertical'); }
  for (let k = 0; k < 100; k++) { tas = Math.min(TAS, tas + 0.25); head(crab(Math.atan2(60 - x, 60 - y)), 15); climb(60, 3); step('Transición a vuelo horizontal'); }
  let turned = 0; while (turned < 2 * Math.PI + 0.3) { const a = 10 * D * dt; psi += a; turned += a; tas = TAS; climb(60, 3); step('Vuelta de calibración del viento'); }
  const PAS = [[[60, 60], [460, 60], 45], [[460, 190], [60, 190], 45], [[60, 320], [460, 320], 45], [[460, 450], [60, 450], 45], [[140, 450], [140, 40], 90], [[300, 40], [300, 470], 90]];
  leg([x, y], PAS[0][0], 45, 'Hacia la zona de medida');
  PAS.forEach((P, k) => leg(P[0], P[1], P[2], `Pasada ${k + 1} de ${PAS.length} a ${P[2]} m`));
  leg([x, y], [0, 0], 50, 'Regreso');   /* acaba al pasar por encima del despegue: vuelve en modo multirrotor */
  let n = 0; while (n++ < 900) { const d = Math.hypot(x, y); if (d < 0.5) break; const sp = Math.min(15, d / 4) / d, gx = -x * sp, gy = -y * sp, ax = gx - wx, ay = gy - wy;
    tas = Math.hypot(ax, ay); psi = tas > 1 ? Math.atan2(ax, ay) : Math.atan2(-wx, -wy); x += gx * dt; y += gy * dt; climb(40, 3); t += dt; push('Transición a vuelo estacionario', { vx: gx, vy: gy }); }
  /* foco: 380 m a barlovento del centro de la zona, 40 m a un lado, emitiendo a 20 m */
  const u = [wx / (ws || 1), wy / (ws || 1)], sx = 260 - 380 * u[0] + 40 * u[1], sy = 255 - 380 * u[1] - 40 * u[0];
  const gT = (px, py, pz) => { const dx = px - sx, dy = py - sy, d = dx * u[0] + dy * u[1]; if (d <= 5) return 0; const c = -dx * u[1] + dy * u[0], sy_ = 0.14 * d / Math.sqrt(1 + 1e-4 * d), sz = 0.10 * d / Math.sqrt(1 + 1.5e-4 * d), H = 20;
    return Math.exp(-c * c / (2 * sy_ * sy_)) / (sy_ * sz) * (Math.exp(-((pz - H) ** 2) / (2 * sz * sz)) + Math.exp(-((pz + H) ** 2) / (2 * sz * sz))); };
  let gm = 1e-12; for (let d = 60; d <= 900; d += 20) gm = Math.max(gm, gT(sx + u[0] * d, sy + u[1] * d, 45));
  /* cerca del foco el modelo se dispara: se satura suavemente (≈ 2,5 veces el valor de referencia a 45 m) */
  return { pts: out, dur: t, ws, wx, wy, src: [sx, sy], plume: (px, py, pz) => (ws > 0.3 ? 2.5 * Math.tanh(gT(px, py, pz) / gm / 2.5) : 0) }; }
VT.surveyPath = surveyPath;

VT.surveyModel = function (s, p) {
  const q = p.stim, st = p.st;
  if (q.fly) { q.fly = 0; st.fl = s.t; } if (q.land) { q.land = 0; st.fl = null; } if (q.smoke) q.smoke = 0;
  const wv = q.wv != null ? q.wv : 20, wd = q.wd != null ? q.wd : 240, key = wv + ':' + wd;
  if (!st.sv || st.sv.key !== key) { st.sv = surveyPath(wv, wd); st.sv.key = key; }
  const S = st.sv, tf = st.fl == null ? -1 : s.t - st.fl, i = tf < 0 ? 0 : Math.min(S.pts.length - 1, Math.floor(tf / 0.1)), k = S.pts[i], fl = tf >= 0 && tf <= S.dur;
  const la0 = 36.7213, lo0 = -4.4214, lat = la0 + k.y / 111320, lon = lo0 + k.x / (111320 * Math.cos(la0 * D));
  const F = fl ? S.plume(k.x, k.y, k.h) : 0, h = fl ? k.h : 0, alt = q.alt + h, T = q.temp - 0.0065 * h + 0.8 * F, pa = VT.isaP(alt, q.qnh), rho = pa / (287.05 * (T + 273.15));
  const tas = fl ? k.tas : 0, ias = tas * Math.sqrt(rho / 1.225), v = ias, gs = fl ? Math.hypot(k.vx, k.vy) : 0, crs = gs > 0.5 ? ((Math.atan2(k.vx, k.vy) / D) + 360) % 360 : ((k.psi / D) + 360) % 360;
  const n1 = VT.nz(s, 31, 1.2), pm25 = Math.max(0, q.pm25 + 160 * F + n1);
  st.cur = { vk: ias * 3.6, v, alt, h, T, RH: Math.max(0, Math.min(100, q.hum + 4 * F)), co2: q.co2 + 650 * F + VT.nz(s, 37, 6), pm25, pm10: pm25 * 1.35 + 1.5, pm1: pm25 * 0.65, sats: q.sats, hdg: crs, qnh: q.qnh, p: pa, rho, dp: 0.5 * rho * v * v,
    plume: Math.min(1, F), tf, ph: tf < 0 ? 'Prospección preparada: pulsa «▶ Vuelo»' : fl ? k.ph : 'En tierra, vuelo terminado', fl, lat, lon, gsk: gs * 3.6, fix: 1, ws: S.ws, wd: wd, tas: tas * 3.6, scn: 'prospeccion', yaw: ((k.psi / D) + 360) % 360 };
  VT.logTick && VT.logTick(s, p); return true; };
})(typeof window !== 'undefined' ? window : globalThis);
