/* Autocorrección de prácticas: el botón «✔ Comprobar» de la barra de la práctica revisa la tabla, el esquema, la protoboard y el programa
   contra lo que pide el enunciado y explica qué está mal para que el alumno lo corrija. No pone nota.
   Criterios iniciales sacados de los enunciados de P1.1–P10.1; para cambiar uno, edita SPEC. Cada resultado es
   { a: área, k: 'ok' | 'mal' | 'info', m: mensaje }. */
(function (root) {
'use strict';
const X = 2;   // valor indiferente
const bits = (m, n) => Array.from({ length: n }, (_, i) => (m >> (n - 1 - i)) & 1);
/* funciones esperadas: f(m) devuelve un array con una salida por posición (0, 1 o X) */
const SPEC = {
  '3.1': { names: ['D', 'I', 'P'], outs: ['E', 'PV', 'PP'], f: (m) => { const [D, I, P] = bits(m, 3);
      if (!D && !I && P) return [0, 0, 1]; if (D && I) return [0, 1, 0]; if ((D ^ I) && P) return [1, 0, 0]; return [X, X, X]; },
    why: (m) => { const [D, I, P] = bits(m, 3); return !D && !I && P ? 'no viene nadie y hay peatones' : D && I ? 'vienen vehículos por los dos lados' : (D ^ I) && P ? 'solo viene un lado y hay peatones' : ''; } },
  '3.2': { names: ['S1', 'S2', 'S3', 'S4'], outs: ['D', 'C'], f: (m) => { const Dm = [0, 15, 2, 12, 14, 13, 9, 11], Cm = [3, 7]; return [Dm.includes(m) ? 1 : 0, Cm.includes(m) ? 1 : 0]; },
    why: (m) => { const on = bits(m, 4).map((b, i) => b ? 'S' + (i + 1) : null).filter(Boolean); return on.length ? 'activos ' + on.join(', ') : 'ningún sensor activo'; } },
  '3.3': { names: ['S0', 'E1', 'E0'], outs: ['X'], f: (m) => { const [S, E1, E0] = bits(m, 3); return [S ? E1 : E0]; },
    why: (m) => bits(m, 3)[0] ? 'con S0 = 1 la salida copia E1' : 'con S0 = 0 la salida copia E0' },
  '4.1': { names: ['C', 'B', 'A'], outs: ['Y', 'F'], f: (m) => [[0, 1, 0, 0, 1, 1, 0, 1][m], [1, 2, 4, 7].includes(m) ? 1 : 0], byName: true,
    why: (m) => `selección ${m}: Y copia D${m} del patrón 1 0 1 1 0 0 1 0 (D7…D0); F = Σ(1, 2, 4, 7)` },
  '8.1': { names: ['A1', 'A0', 'B1', 'B0'], outs: ['S2', 'S1', 'S0'], f: (m) => { const s = (m >> 2) + (m & 3); return [(s >> 2) & 1, (s >> 1) & 1, s & 1]; }, why: (m) => `${m >> 2} + ${m & 3} = ${(m >> 2) + (m & 3)}` }
};
const SEQ = {
  '5.1': { n: 3, ok: (a, b) => b === ((a + 7) % 8), desc: 'descendente 7, 6, 5 … 0, 7', states: 8 },
  '5.2': { n: 4, ok: (a, b) => b === (a + 1) % 14, desc: 'de 0 a 13 y vuelta a 0', states: 14 }
};
const lab = (s) => String(s || '').trim().toUpperCase();
const fmtRow = (names, m) => names.join(' ') + ' = ' + bits(m, names.length).join(' ');
const vname = (v) => v === X ? 'X' : String(v);

/* ---------- tabla de verdad (página Tablas y Karnaugh) ---------- */
function checkTable(app, sp, R) {
  const st = app.kmap && app.kmap.st; if (!st) return;
  const touched = st.outs.some(o => o.t.some(v => v)); if (!touched) { R.push({ a: 'Tabla', k: 'info', m: 'La tabla está vacía: rellénala en «Tablas y Karnaugh» y vuelve a comprobar.' }); return; }
  if (st.n !== sp.names.length) { R.push({ a: 'Tabla', k: 'mal', m: `La tabla tiene ${st.n} variables y el enunciado usa ${sp.names.length} (${sp.names.join(', ')}). Cambia el número de variables.` }); return; }
  const nm = st.names.map(lab); if (nm.join() !== sp.names.join()) R.push({ a: 'Tabla', k: 'info', m: `Las variables se llaman ${st.names.join(', ')}; el enunciado pide ${sp.names.join(', ')} en ese orden (${sp.names[0]} la más significativa). Compruebo suponiendo ese orden.` });
  const map = sp.outs.map((o, i) => { const j = st.outs.findIndex(x => lab(x.name) === o); return j >= 0 ? j : (sp.byName ? -1 : (i < st.outs.length ? i : -1)); });
  sp.outs.forEach((o, i) => { if (map[i] < 0) R.push({ a: 'Tabla', k: sp.byName ? 'info' : 'mal', m: `Falta la salida ${o} en la tabla${sp.byName ? ' (si todavía no has llegado a ella, ignora este aviso)' : ''}.` }); else if (lab(st.outs[map[i]].name) !== o) R.push({ a: 'Tabla', k: 'info', m: `La salida ${i + 1} se llama ${st.outs[map[i]].name}; la compruebo como ${o}.` }); });
  let bad = 0, shown = 0, total = 0;
  for (let m = 0; m < (1 << st.n); m++) { const e = sp.f(m); sp.outs.forEach((o, i) => { const j = map[i]; if (j < 0) return; const got = st.outs[j].t[m], exp = e[i];
    if (exp === X) return; total++;
    if (got !== exp) { bad++; if (shown++ < 8) R.push({ a: 'Tabla', k: 'mal', m: `Fila ${fmtRow(sp.names, m)}: ${o} vale ${vname(got)} y debería valer ${exp}${sp.why && sp.why(m) ? ' (' + sp.why(m) + ')' : ''}.` }); } }); }
  const xs = []; for (let m = 0; m < (1 << st.n); m++) { const e = sp.f(m); if (e.every(v => v === X)) xs.push(m); }
  if (!bad) R.push({ a: 'Tabla', k: 'ok', m: `Las ${total} casillas definidas por el enunciado son correctas${xs.length ? '; las filas ' + xs.join(', ') + ' son indiferentes (X) y puedes elegirlas al simplificar' : ''}.` });
  else if (bad > shown) R.push({ a: 'Tabla', k: 'mal', m: `… y ${bad - shown} casillas más mal. Repasa el enunciado fila a fila.` });
}

/* ---------- esquema lógico: tabla de verdad del circuito ---------- */
function schemParts(app) { const d = app.schemEd && app.schemEd.doc; return d ? d.parts : []; }
function checkSchemComb(app, sp, R) {
  const parts = schemParts(app), ins = parts.filter(p => p.kind === 'SW').sort((a, b) => a.y - b.y || a.x - b.x), outs = parts.filter(p => p.kind === 'LED').sort((a, b) => a.y - b.y || a.x - b.x);
  if (!parts.length) { R.push({ a: 'Esquema', k: 'info', m: 'El esquema está vacío: cuando lo dibujes, vuelve a comprobar.' }); return; }
  if (ins.length !== sp.names.length) { R.push({ a: 'Esquema', k: 'mal', m: `El esquema tiene ${ins.length} entradas fijas (interruptores «Entrada digital fija») y harían falta ${sp.names.length}: ${sp.names.join(', ')}.` }); return; }
  if (!outs.length) { R.push({ a: 'Esquema', k: 'mal', m: `No hay ningún LED de salida: pon uno por cada salida (${sp.outs.join(', ')}) con su nombre.` }); return; }
  /* entradas y salidas por nombre si coinciden; si no, por posición de arriba abajo */
  const byL = sp.names.map(n => ins.find(p => lab(p.props.label) === n)), useL = byL.every(Boolean), order = useL ? byL : ins;
  if (!useL) R.push({ a: 'Esquema', k: 'info', m: `Las entradas no se llaman ${sp.names.join(', ')}: las tomo de arriba abajo como ${sp.names.join(', ')}. Ponles esos nombres para que no haya dudas.` });
  const omap = sp.outs.map((o, i) => outs.find(p => lab(p.props.label) === o) || (sp.byName ? null : outs[i]) || null);
  const c = Schem.compile(app.schemEd.doc, { autoPower: app.schemEd.autoPower }), sim = new DSim.Sim(c.nl, { dt: 1e-5 }), n = order.length;
  if (c.nl.warnings && c.nl.warnings.length) c.nl.warnings.slice(0, 6).forEach(w => R.push({ a: 'Esquema', k: 'mal', m: w.msg }));
  let bad = 0, shown = 0, total = 0;
  for (let m = 0; m < (1 << n); m++) {
    order.forEach((p, i) => { sim.parts[c.refs[p.id]].level = (m >> (n - 1 - i)) & 1; }); sim.run(5e-4);
    const e = sp.f(m);
    sp.outs.forEach((o, i) => { const p = omap[i]; if (!p || e[i] === X) return; total++; const got = sim.parts[c.refs[p.id]].st.on ? 1 : 0;
      if (got !== e[i]) { bad++; if (shown++ < 8) R.push({ a: 'Esquema', k: 'mal', m: `Con ${fmtRow(sp.names, m)} el LED ${p.props.label || o} está ${got ? 'encendido' : 'apagado'} y debería estar ${e[i] ? 'encendido' : 'apagado'}${sp.why && sp.why(m) ? ' (' + sp.why(m) + ')' : ''}.` }); } }); }
  sp.outs.forEach((o, i) => { if (!omap[i]) R.push({ a: 'Esquema', k: sp.byName ? 'info' : 'mal', m: `No encuentro el LED de la salida ${o}: ponle ese nombre.` }); });
  if (total && !bad) R.push({ a: 'Esquema', k: 'ok', m: `El circuito da la salida correcta en los ${total} casos que define el enunciado.` });
  else if (bad > shown) R.push({ a: 'Esquema', k: 'mal', m: `… y ${bad - shown} casos más con la salida mal.` });
}
/* contadores: se sustituye el reloj por pulsos manuales y se lee la cuenta en los LED */
function checkSchemSeq(app, sq, R) {
  const parts = schemParts(app); if (!parts.length) { R.push({ a: 'Esquema', k: 'info', m: 'El esquema está vacío: cuando lo dibujes, vuelve a comprobar.' }); return; }
  const clk = parts.filter(p => p.kind === 'CLK'), leds = parts.filter(p => p.kind === 'LED');
  if (clk.length !== 1) { R.push({ a: 'Esquema', k: 'mal', m: clk.length ? 'Hay más de un reloj: el contador asíncrono usa un solo reloj externo en la primera etapa.' : 'Falta el reloj («Reloj» en Entradas) en la primera etapa.' }); return; }
  if (leds.length < sq.n) { R.push({ a: 'Esquema', k: 'mal', m: `Hacen falta ${sq.n} LED, uno por salida Q (Q${sq.n - 1} … Q0), y hay ${leds.length}.` }); return; }
  /* orden de los bits: por el número del nombre (Q2, Q1, Q0) o, si no lo tiene, de izquierda a derecha / arriba abajo como MSB → LSB */
  const num = (p) => { const m = /(\d+)\s*$/.exec(p.props.label || ''); return m ? +m[1] : null; };
  let L = leds.filter(p => num(p) !== null && num(p) < sq.n); let named = L.length === sq.n && new Set(L.map(num)).size === sq.n;
  if (named) L.sort((a, b) => num(b) - num(a)); else { L = leds.slice().sort((a, b) => a.x - b.x || a.y - b.y).slice(0, sq.n); R.push({ a: 'Esquema', k: 'info', m: `Los LED no se llaman Q${sq.n - 1} … Q0: tomo los ${sq.n} primeros de izquierda a derecha como el bit más significativo primero.` }); }
  const c = Schem.compile(app.schemEd.doc, { autoPower: app.schemEd.autoPower }), sim = new DSim.Sim(c.nl, { dt: 1e-5 }), cp = sim.parts[c.refs[clk[0].id]];
  if (c.nl.warnings && c.nl.warnings.length) c.nl.warnings.slice(0, 6).forEach(w => R.push({ a: 'Esquema', k: 'mal', m: w.msg }));
  cp.mode = 'level'; cp.level = 0; sim.run(2e-3);
  const read = () => L.reduce((v, p) => (v << 1) | (sim.parts[c.refs[p.id]].st.on ? 1 : 0), 0), seq = [read()];
  for (let i = 0; i < 20; i++) { cp.level = 1; sim.run(1e-3); cp.level = 0; sim.run(1e-3); seq.push(read()); }
  const bad = []; for (let i = 1; i < seq.length; i++) if (!sq.ok(seq[i - 1], seq[i])) bad.push(i);
  const txt = seq.slice(0, 18).join(', ');
  if (!bad.length && new Set(seq).size === sq.states) R.push({ a: 'Esquema', k: 'ok', m: `La cuenta es correcta (${sq.desc}): ${txt}…` });
  else { const i = bad[0]; R.push({ a: 'Esquema', k: 'mal', m: `La cuenta no es ${sq.desc}. Con pulsos de reloj sale: ${txt}…${i ? ` El primer salto mal es de ${seq[i - 1]} a ${seq[i]}.` : ''} Revisa de qué salida (Q o Q̅) tomas el reloj de cada etapa${sq.states === 14 ? ' y qué estado detecta la NAND del borrado' : ''}.` });
    if (new Set(seq).size === 1) R.push({ a: 'Esquema', k: 'mal', m: 'La cuenta no cambia nunca: comprueba que J y K estén a 1, que preset y clear estén en su nivel inactivo y que el reloj llegue a la primera etapa.' }); }
}

/* ---------- protoboard: alimentación, entradas al aire, LED sin resistencia, daños ---------- */
function checkBoard(app, R) {
  const ed = app.boardEd, b = ed && ed.board; if (!b || !b.items.length) { R.push({ a: 'Protoboard', k: 'info', m: 'La protoboard está vacía.' }); return; }
  const sim = ed.sim, w = ed.warns || [], al = sim ? sim.alerts.map(a => a.msg) : [];
  w.slice(0, 8).forEach(m => R.push({ a: 'Protoboard', k: 'mal', m }));
  al.slice(-6).forEach(m => R.push({ a: 'Protoboard', k: 'mal', m: 'Durante la simulación: ' + m }));
  (ed.extraAlerts || []).slice(-4).forEach(m => R.push({ a: 'Protoboard', k: 'mal', m }));
  if (sim) { const RS = new Set(); sim.parts.forEach(p => { if (p.type === 'R') p.pins.forEach(n => RS.add(n)); });
    let k = 0; sim.parts.forEach(p => { if (p.type !== 'LED' || !p.pins || p.pins.some(n => n == null)) return; if (!p.pins.some(n => RS.has(n))) { k++; if (k <= 4) R.push({ a: 'Protoboard', k: 'mal', m: `Hay un LED${p.label ? ' (' + p.label + ')' : ''} sin resistencia en serie: con 5 V se quema. Pon una de 220 Ω a 1 kΩ entre la salida y el LED.` }); } });
    if (sim.t > 0) sim.parts.forEach(p => { if (p.type !== 'IC' || !p.def || !p.def.vcc || p.burned) return; const a = p.pins[p.def.vcc - 1], g = p.pins[p.def.gnd - 1]; if (a == null || g == null) return; const v = sim.v[a] - sim.v[g];
      if (v < 2) R.push({ a: 'Protoboard', k: 'mal', m: `${p.label || p.def.name}: entre VCC (pata ${p.def.vcc}) y GND (pata ${p.def.gnd}) hay ${v.toFixed(1).replace('.', ',')} V. ¿Llega la alimentación? ¿Está encendida la fuente?` }); });
    else R.push({ a: 'Protoboard', k: 'info', m: 'Pulsa «Simular» un momento y vuelve a comprobar: así reviso también la alimentación de los integrados y los daños.' }); }
  if (!R.some(r => r.a === 'Protoboard' && r.k === 'mal')) R.push({ a: 'Protoboard', k: 'ok', m: 'No veo entradas al aire, LED sin resistencia ni integrados sin alimentación.' });
}

/* ---------- programa de la placa ---------- */
function checkMcu(app, R) {
  const b = app.boardEd && app.boardEd.board.mcu, c = app.mcuCtl; if (!b) { R.push({ a: 'Programa', k: 'mal', m: 'No hay placa Arduino / ESP32 en la protoboard (Alimentación y placas).' }); return; }
  if (!c) { R.push({ a: 'Programa', k: 'info', m: 'Pulsa «Compilar y simular» y vuelve a comprobar.' }); return; }
  if (c.err) R.push({ a: 'Programa', k: 'mal', m: c.err }); else R.push({ a: 'Programa', k: 'ok', m: 'El programa compila y se ejecuta sin errores.' });
  (c.notes || []).slice(0, 5).forEach(m => R.push({ a: 'Programa', k: 'mal', m }));
  if (c.dead && c.dead.size) R.push({ a: 'Programa', k: 'mal', m: `La placa tiene ${c.dead.size} pin(es) dañados por sobretensión o exceso de corriente: revisa lo que conectas a cada pin y pulsa «Reiniciar».` });
}

function run(app) {
  const id = app.practice, R = [], sp = SPEC[id], sq = SEQ[id], P = root.Practicas && root.Practicas.get(id);
  if (!P || P.free) return { R: [{ a: 'Práctica', k: 'info', m: 'Abre una práctica en «Prácticas…» para comprobarla.' }] };
  if (sp) { checkTable(app, sp, R); if (id !== '8.1') checkSchemComb(app, sp, R); }
  if (sq) checkSchemSeq(app, sq, R);
  if (P.tool === 'board' || P.tool === 'mcu' || ['2.1', '5.3', '7.1', '7.2'].includes(id) || (app.boardEd && app.boardEd.board.items.length)) checkBoard(app, R);
  if (P.tool === 'mcu') checkMcu(app, R);
  const auto = sp ? 'la tabla de verdad y el circuito del esquema' : sq ? 'la secuencia del contador en el esquema' : null;
  return { R, auto, id };
}
root.Correccion = { run, SPEC, SEQ };
})(typeof window !== 'undefined' ? window : globalThis);
