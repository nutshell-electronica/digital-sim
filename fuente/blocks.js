/* Programación por bloques (como los «bloques de código» de los simuladores educativos) para la placa Arduino / ESP32.
   - Dos pilas: «Al arrancar» (setup) y «Repetir siempre» (loop). Se arrastran bloques desde la paleta y se sueltan entre otros bloques
     o dentro de los huecos de «si», «repetir» y «mientras». Los huecos de valor aceptan un número escrito o un bloque de valor.
   - Cada cambio genera C++ legible, que es lo que compila y ejecuta el simulador (y se ve debajo). Los pinMode se ponen solos.
   - Modelo: { vars: ['n'], setup: [bloque], loop: [bloque] }; bloque = { t, ...campos }; valor = { t: 'lit', v } o un bloque de valor. */
(function (root) {
'use strict';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const L = (v) => ({ t: 'lit', v: String(v) });
const PINS = {
  UNO: { d: ['2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'], pwm: ['3', '5', '6', '9', '10', '11'], a: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'], baud: 9600 },
  NANO: { d: ['2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'], pwm: ['3', '5', '6', '9', '10', '11'], a: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'], baud: 9600 },
  ESP32: { d: ['1', '2', '4', '5', '6', '7', '15', '16', '17', '18', '8', '9', '10', '11', '12', '13', '14', '21', '35', '36', '37', '38', '39', '40', '41', '42', '47', '48'], pwm: null, a: ['1', '2', '4', '5', '6', '7', '8', '9', '10'], baud: 115200 }
};
/* catálogo: c = categoría, k = 's' sentencia, 'v' valor, 'c' contenedor */
const CAT = {
  out: { n: 'Salida', col: '#4C6A8C' }, inp: { n: 'Entrada', col: '#7B5EA7' }, ctl: { n: 'Control', col: '#C9A227' }, mat: { n: 'Matemáticas', col: '#4F8A57' }, var: { n: 'Variables', col: '#D9822B' }, ser: { n: 'Monitor serie', col: '#2AA7A0' }
};
const DEF = {
  dw: { c: 'out', k: 's', mk: (P) => ({ t: 'dw', pin: P.d[6] || P.d[0], v: 'HIGH' }), lab: 'poner pin digital … a ALTO/BAJO' },
  aw: { c: 'out', k: 's', mk: (P) => ({ t: 'aw', pin: (P.pwm || P.d)[3] || P.d[0], v: L(128) }), lab: 'poner pin PWM … a (0–255)' },
  tone: { c: 'out', k: 's', mk: (P) => ({ t: 'tone', pin: P.d[6] || P.d[0], f: L(440), d: L(200) }), lab: 'tono en pin …' },
  notone: { c: 'out', k: 's', mk: (P) => ({ t: 'notone', pin: P.d[6] || P.d[0] }), lab: 'apagar el tono del pin …' },
  servo: { c: 'out', k: 's', mk: (P) => ({ t: 'servo', pin: (P.pwm || P.d)[3] || P.d[0], v: L(90) }), lab: 'girar servo a … grados' },
  wait: { c: 'ctl', k: 's', mk: () => ({ t: 'wait', v: L(1), u: 's' }), lab: 'esperar …' },
  rep: { c: 'ctl', k: 'c', mk: () => ({ t: 'rep', n: L(10), b: [] }), lab: 'repetir … veces' },
  whl: { c: 'ctl', k: 'c', mk: () => ({ t: 'whl', c: null, b: [] }), lab: 'mientras …' },
  if: { c: 'ctl', k: 'c', mk: () => ({ t: 'if', c: null, b: [] }), lab: 'si … entonces' },
  ife: { c: 'ctl', k: 'c', mk: () => ({ t: 'ife', c: null, b: [], e: [] }), lab: 'si … entonces … si no' },
  cmt: { c: 'ctl', k: 's', mk: () => ({ t: 'cmt', v: 'comentario' }), lab: 'comentario' },
  set: { c: 'var', k: 's', mk: (P, m) => ({ t: 'set', n: m.vars[0] || '', v: L(0) }), lab: 'fijar variable … a …' },
  chg: { c: 'var', k: 's', mk: (P, m) => ({ t: 'chg', n: m.vars[0] || '', v: L(1) }), lab: 'cambiar variable … en …' },
  print: { c: 'ser', k: 's', mk: () => ({ t: 'print', v: { t: 'txt', v: 'hola' }, nl: 'nl' }), lab: 'escribir en el monitor serie …' },
  dr: { c: 'inp', k: 'v', mk: (P) => ({ t: 'dr', pin: P.d[0], pu: 'INPUT' }), lab: 'leer pin digital …' },
  ar: { c: 'inp', k: 'v', mk: (P) => ({ t: 'ar', pin: P.a[0] }), lab: 'leer pin analógico …' },
  ms: { c: 'inp', k: 'v', mk: () => ({ t: 'ms' }), lab: 'tiempo desde el arranque (ms)' },
  avail: { c: 'ser', k: 'v', mk: () => ({ t: 'avail' }), lab: 'hay datos en el monitor serie' },
  rdint: { c: 'ser', k: 'v', mk: () => ({ t: 'rdint' }), lab: 'leer número del monitor serie' },
  txt: { c: 'ser', k: 'v', mk: () => ({ t: 'txt', v: 'texto' }), lab: 'texto' },
  ar2: { c: 'mat', k: 'v', mk: () => ({ t: 'op', a: L(1), op: '+', b: L(1) }), lab: '… + − × ÷ …' },
  cmp: { c: 'mat', k: 'v', mk: () => ({ t: 'cmp', a: L(1), op: '==', b: L(1) }), lab: '… = ≠ < > …' },
  log: { c: 'mat', k: 'v', mk: () => ({ t: 'log', a: null, op: '&&', b: null }), lab: '… y / o …' },
  not: { c: 'mat', k: 'v', mk: () => ({ t: 'not', a: null }), lab: 'no …' },
  rnd: { c: 'mat', k: 'v', mk: () => ({ t: 'rnd', a: L(1), b: L(6) }), lab: 'aleatorio entre … y …' },
  map: { c: 'mat', k: 'v', mk: () => ({ t: 'map', v: L(512), a: L(0), b: L(1023), c: L(0), d: L(255) }), lab: 'mapear …' },
  getv: { c: 'var', k: 'v', mk: (P, m) => ({ t: 'getv', n: m.vars[0] || '' }), lab: 'variable …' }
};
const OPS = [['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷'], ['%', 'resto']], CMPS = [['==', '='], ['!=', '≠'], ['<', '<'], ['>', '>'], ['<=', '≤'], ['>=', '≥']];

/* ---------- generación de C++ ---------- */
function gen(m, board) {
  const P = PINS[board] || PINS.UNO, use = { out: new Set(), inp: new Map(), servo: new Set(), ser: false };
  const pin = (p) => /^A\d$/.test(p) ? p : String(+p);
  const V = (x, top) => { if (!x) return '0'; switch (x.t) {
    case 'lit': { const s = String(x.v).trim().replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(s) ? s : (/^[A-Za-z_]\w*$/.test(s) ? s : '0'); }
    case 'txt': return JSON.stringify(String(x.v));
    case 'dr': use.inp.set(pin(x.pin), x.pu || 'INPUT'); return `digitalRead(${pin(x.pin)})`;
    case 'ar': return `analogRead(${pin(x.pin)})`;
    case 'ms': return 'millis()';
    case 'avail': use.ser = true; return 'Serial.available() > 0';
    case 'rdint': use.ser = true; return 'Serial.parseInt()';
    case 'getv': return x.n || '0';
    case 'op': { const s = `${V(x.a)} ${x.op} ${V(x.b)}`; return top ? s : `(${s})`; }
    case 'cmp': { const s = `${V(x.a)} ${x.op} ${V(x.b)}`; return top ? s : `(${s})`; }
    case 'log': { const s = `${V(x.a)} ${x.op} ${V(x.b)}`; return top ? s : `(${s})`; }
    case 'not': return `!(${V(x.a, true)})`;
    case 'rnd': return `random(${V(x.a, true)}, ${V(x.b)} + 1)`;
    case 'map': return `map(${V(x.v, true)}, ${V(x.a, true)}, ${V(x.b, true)}, ${V(x.c, true)}, ${V(x.d, true)})`;
  } return '0'; };
  const C = (x) => x ? V(x, true) : 'false';
  const S = (arr, ind) => arr.map(b => { const i = ind; switch (b.t) {
    case 'dw': use.out.add(pin(b.pin)); return `${i}digitalWrite(${pin(b.pin)}, ${b.v});`;
    case 'aw': use.out.add(pin(b.pin)); return `${i}analogWrite(${pin(b.pin)}, ${V(b.v, true)});`;
    case 'tone': use.out.add(pin(b.pin)); return `${i}tone(${pin(b.pin)}, ${V(b.f, true)}, ${V(b.d, true)});`;
    case 'notone': return `${i}noTone(${pin(b.pin)});`;
    case 'servo': use.servo.add(pin(b.pin)); return `${i}servo${pin(b.pin)}.write(${V(b.v, true)});`;
    case 'wait': { const v = V(b.v, true); return b.u === 's' ? `${i}delay(${/^\d+(\.\d+)?$/.test(v) ? String(Math.round(parseFloat(v) * 1000)) : '(' + v + ') * 1000'});` : `${i}delay(${v});`; }
    case 'rep': return `${i}for (int i${ind.length / 2} = 0; i${ind.length / 2} < ${V(b.n, true)}; i${ind.length / 2}++) {\n${S(b.b, ind + '  ')}\n${i}}`;
    case 'whl': return `${i}while (${C(b.c)}) {\n${S(b.b, ind + '  ')}\n${i}}`;
    case 'if': return `${i}if (${C(b.c)}) {\n${S(b.b, ind + '  ')}\n${i}}`;
    case 'ife': return `${i}if (${C(b.c)}) {\n${S(b.b, ind + '  ')}\n${i}} else {\n${S(b.e, ind + '  ')}\n${i}}`;
    case 'cmt': return `${i}// ${String(b.v).replace(/\n/g, ' ')}`;
    case 'set': return b.n ? `${i}${b.n} = ${V(b.v, true)};` : `${i}// (fijar: elige una variable)`;
    case 'chg': return b.n ? `${i}${b.n} = ${b.n} + ${V(b.v)};` : `${i}// (cambiar: elige una variable)`;
    case 'print': use.ser = true; return `${i}Serial.${b.nl === 'nl' ? 'println' : 'print'}(${V(b.v, true)});`;
  } return ''; }).filter(s => s !== '').join('\n');
  const su = S(m.setup, '  '), lo = S(m.loop, '  ');
  const head = ['// Programa hecho con bloques en DIGITAL-SIM (este texto se genera solo: cambia los bloques).'];
  if (use.servo.size) head.push('#include <Servo.h>');
  m.vars.forEach(v => head.push(`int ${v} = 0;`));
  use.servo.forEach(p => head.push(`Servo servo${p};`));
  const init = [];
  if (use.ser) init.push(`  Serial.begin(${P.baud});`);
  use.servo.forEach(p => init.push(`  servo${p}.attach(${p});`));
  use.out.forEach(p => { if (!use.servo.has(p)) init.push(`  pinMode(${p}, OUTPUT);`); });
  use.inp.forEach((md, p) => { if (!use.out.has(p)) init.push(`  pinMode(${p}, ${md});`); });
  return `${head.join('\n')}\n\nvoid setup() {\n${init.concat(su ? [su] : []).join('\n')}\n}\n\nvoid loop() {\n${lo}\n}\n`;
}

/* ---------- editor ---------- */
class Editor {
  constructor(host, o) { this.host = host; this.o = o || {}; this.m = null; this.board = 'UNO'; this.drag = null;
    host.classList.add('bk');
    host.innerHTML = `<div class="bk-pal"></div><div class="bk-ws"></div>`;
    this.pal = host.querySelector('.bk-pal'); this.ws = host.querySelector('.bk-ws');
    host.addEventListener('dragstart', (e) => this.dstart(e)); host.addEventListener('dragover', (e) => this.dover(e)); host.addEventListener('drop', (e) => this.ddrop(e)); host.addEventListener('dragend', () => this.dend());
    host.addEventListener('dragleave', (e) => { const z = e.target.closest && e.target.closest('.bk-dz,.bk-slot'); if (z) z.classList.remove('on'); });
    host.addEventListener('input', (e) => this.edit(e)); host.addEventListener('change', (e) => this.edit(e));
    host.addEventListener('click', (e) => this.click(e));
    /* para poder escribir en los campos de un bloque que se puede arrastrar */
    host.addEventListener('mousedown', (e) => { if (!/^(INPUT|SELECT)$/.test(e.target.tagName)) return; const off = []; let n = e.target.parentElement; while (n && n !== host) { if (n.getAttribute('draggable') === 'true') { n.setAttribute('draggable', 'false'); off.push(n); } n = n.parentElement; }
      const back = () => { off.forEach(x => x.setAttribute('draggable', 'true')); document.removeEventListener('mouseup', back); }; document.addEventListener('mouseup', back); }); }
  set(m, board) { this.m = m; this.board = PINS[board] ? board : 'UNO'; this.render(); }
  changed() { this.o.onChange && this.o.onChange(this.m); }
  P() { return PINS[this.board]; }
  /* paleta */
  palette() { const groups = {}; Object.entries(DEF).forEach(([k, d]) => { (groups[d.c] = groups[d.c] || []).push(k); });
    return Object.entries(CAT).map(([c, cd]) => `<details${c === 'out' || c === 'ctl' ? ' open' : ''}><summary style="border-left:4px solid ${cd.col}">${cd.n}</summary>${c === 'var' ? `<button class="b sm bk-nv" data-a="newvar">＋ Crear variable</button>${this.m.vars.length ? `<div class="mut sm">${this.m.vars.map(v => `<span class="bk-vn">${esc(v)}<span data-a="delvar" data-v="${esc(v)}" title="Borrar la variable">✕</span></span>`).join(' ')}</div>` : ''}` : ''}${(groups[c] || []).map(k => `<div class="bk-p ${DEF[k].k === 'v' ? 'val' : ''}" draggable="true" data-new="${k}" style="--c:${cd.col}">${esc(DEF[k].lab)}</div>`).join('')}</details>`).join('') + `<div class="bk-trash" data-trash="1">🗑 Arrastra aquí para borrar</div>`; }
  render() { if (!this.m) return; const op = new Set([...this.pal.querySelectorAll('details[open] summary')].map(s => s.textContent)); this.pal.innerHTML = this.palette(); if (op.size) this.pal.querySelectorAll('details').forEach(d => { d.open = op.has(d.querySelector('summary').textContent); });
    this.reg = new Map(); this.nid = 0;
    this.ws.innerHTML = `<div class="bk-ev"><div class="bk-evh">Al arrancar <span class="mut">(setup: una vez)</span></div>${this.stack(this.m.setup)}</div><div class="bk-ev"><div class="bk-evh">Repetir siempre <span class="mut">(loop)</span></div>${this.stack(this.m.loop)}</div>`; }
  id(o) { const k = 'n' + (this.nid++); this.reg.set(k, o); return k; }
  stack(arr) { const a = this.id({ arr }); let h = `<div class="bk-st" data-st="${a}">`;
    arr.forEach((b, i) => { h += `<div class="bk-dz" data-dz="${a}" data-i="${i}"></div>` + this.blk(b, arr, i); });
    return h + `<div class="bk-dz end" data-dz="${a}" data-i="${arr.length}">${arr.length ? '' : 'suelta aquí un bloque'}</div></div>`; }
  sel(f, opts, cur) { return `<select data-f="${f}">${opts.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`; }).join('')}</select>`; }
  pinSel(b, kind) { const P = this.P(), list = kind === 'pwm' ? (P.pwm || P.d) : kind === 'a' ? P.a : P.d; const opts = list.includes(b.pin) ? list : [b.pin].concat(list); return this.sel('pin', opts.map(p => [p, (this.board === 'ESP32' ? 'GPIO' : '') + p]), b.pin); }
  varSel(b) { return this.m.vars.length ? this.sel('n', this.m.vars, b.n) : '<i class="mut">crea una variable</i>'; }
  slot(o, key, w) { const v = o[key], k = this.id({ o, key });
    if (v && v.t !== 'lit') return `<span class="bk-slot full" data-slot="${k}">${this.val(v)}</span>`;
    return `<span class="bk-slot" data-slot="${k}"><input data-lit="${k}" value="${esc(v ? v.v : '')}" style="width:${w || 4}em" placeholder="${v === null ? '…' : ''}"></span>`; }
  head(b, arr, i, inner) { const d = DEF[b.t === 'op' ? 'ar2' : b.t] || {}, col = CAT[d.c || 'mat'].col, k = this.id({ arr, i, b });
    return `<div class="bk-b${d.k === 'c' ? ' cont' : ''}" draggable="true" data-b="${k}" style="--c:${col}"><div class="bk-row">${inner}<span class="bk-x" data-a="del" data-k="${k}" title="Borrar el bloque">✕</span></div>`; }
  blk(b, arr, i) { const o = (s) => this.head(b, arr, i, s);
    switch (b.t) {
      case 'dw': return o(`poner pin digital ${this.pinSel(b)} a ${this.sel('v', [['HIGH', 'ALTO'], ['LOW', 'BAJO']], b.v)}`) + '</div>';
      case 'aw': return o(`poner pin PWM ${this.pinSel(b, 'pwm')} a ${this.slot(b, 'v')} <span class="mut">(0–255)</span>`) + '</div>';
      case 'tone': return o(`tono en pin ${this.pinSel(b)} de ${this.slot(b, 'f')} Hz durante ${this.slot(b, 'd')} ms`) + '</div>';
      case 'notone': return o(`apagar el tono del pin ${this.pinSel(b)}`) + '</div>';
      case 'servo': return o(`girar el servo del pin ${this.pinSel(b, 'pwm')} a ${this.slot(b, 'v')} grados`) + '</div>';
      case 'wait': return o(`esperar ${this.slot(b, 'v')} ${this.sel('u', [['s', 'segundos'], ['ms', 'milisegundos']], b.u)}`) + '</div>';
      case 'cmt': return o(`<span class="mut">//</span> <input data-f="v" value="${esc(b.v)}" style="width:14em">`) + '</div>';
      case 'set': return o(`fijar ${this.varSel(b)} a ${this.slot(b, 'v')}`) + '</div>';
      case 'chg': return o(`cambiar ${this.varSel(b)} en ${this.slot(b, 'v')}`) + '</div>';
      case 'print': return o(`escribir en el monitor serie ${this.slot(b, 'v', 8)} ${this.sel('nl', [['nl', 'con salto de línea'], ['', 'sin salto']], b.nl)}`) + '</div>';
      case 'rep': return o(`repetir ${this.slot(b, 'n')} veces`) + this.stack(b.b) + '</div>';
      case 'whl': return o(`mientras ${this.slot(b, 'c')}`) + this.stack(b.b) + '</div>';
      case 'if': return o(`si ${this.slot(b, 'c')} entonces`) + this.stack(b.b) + '</div>';
      case 'ife': return o(`si ${this.slot(b, 'c')} entonces`) + this.stack(b.b) + `<div class="bk-row">si no</div>` + this.stack(b.e) + '</div>';
    } return ''; }
  val(v) { const d = DEF[v.t === 'op' ? 'ar2' : v.t] || DEF.ar2, col = CAT[d.c].col, k = this.id({ v }); let s = '';
    switch (v.t) {
      case 'dr': s = `leer pin digital ${this.pinSel(v)} ${this.sel('pu', [['INPUT', 'entrada'], ['INPUT_PULLUP', 'con pull-up']], v.pu)}`; break;
      case 'ar': s = `leer pin analógico ${this.pinSel(v, 'a')}`; break;
      case 'ms': s = 'milisegundos desde el arranque'; break;
      case 'avail': s = 'hay datos en el monitor serie'; break;
      case 'rdint': s = 'leer número del monitor serie'; break;
      case 'txt': s = `«<input data-f="v" value="${esc(v.v)}" style="width:7em">»`; break;
      case 'getv': s = this.varSel(v); break;
      case 'op': s = `${this.slot(v, 'a')} ${this.sel('op', OPS, v.op)} ${this.slot(v, 'b')}`; break;
      case 'cmp': s = `${this.slot(v, 'a')} ${this.sel('op', CMPS, v.op)} ${this.slot(v, 'b')}`; break;
      case 'log': s = `${this.slot(v, 'a')} ${this.sel('op', [['&&', 'y'], ['||', 'o']], v.op)} ${this.slot(v, 'b')}`; break;
      case 'not': s = `no ${this.slot(v, 'a')}`; break;
      case 'rnd': s = `aleatorio entre ${this.slot(v, 'a')} y ${this.slot(v, 'b')}`; break;
      case 'map': s = `mapear ${this.slot(v, 'v')} de ${this.slot(v, 'a')}–${this.slot(v, 'b')} a ${this.slot(v, 'c')}–${this.slot(v, 'd')}`; break;
    }
    return `<span class="bk-v" draggable="true" data-v="${k}" style="--c:${col}">${s}<span class="bk-x" data-a="delv" data-k="${k}" title="Quitar">✕</span></span>`; }
  /* edición de campos */
  owner(el) { const n = el.closest('[data-v],[data-b]'); if (!n) return null; const r = this.reg.get(n.dataset.v || n.dataset.b); return r && (r.v || r.b); }
  edit(e) { const t = e.target; if (!this.m) return;
    if (t.dataset.lit) { const r = this.reg.get(t.dataset.lit); if (r) { r.o[r.key] = L(t.value); this.changed(); } return; }
    if (t.dataset.f) { const o = this.owner(t); if (o) { o[t.dataset.f] = t.value; this.changed(); if (e.type === 'change' && t.tagName === 'SELECT') this.render(); } } }
  click(e) { const a = e.target.closest('[data-a]'); if (!a || !this.m) return; const k = a.dataset.a;
    if (k === 'newvar') { let n = prompt('Nombre de la variable (letras, números y _; sin espacios ni tildes):', 'contador'); if (n == null) return; n = n.trim(); if (!/^[A-Za-z_]\w*$/.test(n)) { alert('Nombre no válido: empieza por una letra y usa solo letras sin tilde, números y _.'); return; } if (!this.m.vars.includes(n)) this.m.vars.push(n); this.render(); this.changed(); return; }
    if (k === 'delvar') { const v = a.dataset.v; this.m.vars = this.m.vars.filter(x => x !== v); this.render(); this.changed(); return; }
    if (k === 'del') { const r = this.reg.get(a.dataset.k); if (r) { r.arr.splice(r.arr.indexOf(r.b), 1); this.render(); this.changed(); } return; }
    if (k === 'delv') { const r = this.reg.get(a.dataset.k); if (r) { this.detachVal(r.v); this.render(); this.changed(); } } }
  /* busca y quita un bloque de valor de donde esté */
  detachVal(v) { let done = false; const walk = (o) => { if (!o || typeof o !== 'object' || done) return; for (const key of Object.keys(o)) { const x = o[key]; if (x === v) { o[key] = (key === 'c' || (o.t === 'log' || o.t === 'not')) ? null : L(0); done = true; return; } if (x && typeof x === 'object') walk(x); } }; walk(this.m); }
  /* arrastrar y soltar */
  dstart(e) { const t = e.target; if (!t.closest) return; const nw = t.closest('[data-new]'), vb = t.closest('[data-v]'), sb = t.closest('[data-b]');
    if (['INPUT', 'SELECT'].includes(e.target.tagName)) { e.preventDefault(); return; }
    if (nw) this.drag = { nw: nw.dataset.new, k: DEF[nw.dataset.new].k };
    else if (vb && vb === t) this.drag = { v: this.reg.get(vb.dataset.v).v, k: 'v' };
    else if (sb) { const r = this.reg.get(sb.dataset.b); this.drag = { b: r.b, arr: r.arr, k: 's' }; }
    else return;
    e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('text/plain', 'bloque'); e.stopPropagation(); this.host.classList.add(this.drag.k === 'v' ? 'dragv' : 'drags'); }
  target(e) { if (!this.drag || !e.target.closest) return null; const t = e.target.closest('.bk-dz,.bk-slot,.bk-trash');
    if (t && t.classList.contains('bk-trash')) return t;
    if (this.drag.k === 'v') return t && t.classList.contains('bk-slot') ? t : null;
    if (t && t.classList.contains('bk-dz')) return t;
    /* encima de un bloque: antes o después según la mitad; en el hueco libre de un evento: al final */
    const row = e.target.closest('.bk-row'), bb = row && row.parentElement;
    if (bb && bb.classList.contains('bk-b')) { const r = row.getBoundingClientRect(), dz = bb.previousElementSibling; if (dz && dz.classList.contains('bk-dz')) { if (e.clientY < r.top + r.height / 2) return dz; let n = bb.nextElementSibling; return n && n.classList.contains('bk-dz') ? n : dz; } }
    const ev = e.target.closest('.bk-ev'); if (ev) { const st = ev.querySelector(':scope > .bk-st'); return st && st.querySelector(':scope > .bk-dz.end'); }
    return null; }
  dover(e) { const t = this.target(e); if (!t) return; e.preventDefault(); this.host.querySelectorAll('.on').forEach(x => x !== t && x.classList.remove('on')); t.classList.add('on'); }
  ddrop(e) { const t = this.target(e), d = this.drag; this.dend(); if (!t || !d) return; e.preventDefault(); const P = this.P();
    if (t.classList.contains('bk-trash')) { if (d.b) d.arr.splice(d.arr.indexOf(d.b), 1); else if (d.v) this.detachVal(d.v); this.render(); this.changed(); return; }
    if (t.classList.contains('bk-dz')) { const r = this.reg.get(t.dataset.dz); let i = +t.dataset.i; let b;
      if (d.nw) b = DEF[d.nw].mk(P, this.m); else { b = d.b; if (this.contains(b, r.arr)) return; const j = d.arr.indexOf(b); d.arr.splice(j, 1); if (d.arr === r.arr && j < i) i--; }
      r.arr.splice(i, 0, b); this.render(); this.changed(); return; }
    const r = this.reg.get(t.dataset.slot); if (!r) return; let v;
    if (d.nw) v = DEF[d.nw].mk(P, this.m); else { v = d.v; if (v === r.o || this.contains(v, r.o)) return; this.detachVal(v); }
    r.o[r.key] = v; this.render(); this.changed(); }
  contains(a, b) { if (a === b) return true; if (!a || typeof a !== 'object') return false; return Object.values(a).some(x => x && typeof x === 'object' && (x === b || this.contains(x, b))); }
  dend() { this.drag = null; this.host.classList.remove('dragv', 'drags'); this.host.querySelectorAll('.on').forEach(x => x.classList.remove('on')); }
}
const empty = () => ({ vars: [], setup: [], loop: [] });
const starter = (board) => { const P = PINS[board] || PINS.UNO, pin = board === 'ESP32' ? '4' : '13'; return { vars: [], setup: [], loop: [{ t: 'dw', pin, v: 'HIGH' }, { t: 'wait', v: L(1), u: 's' }, { t: 'dw', pin, v: 'LOW' }, { t: 'wait', v: L(1), u: 's' }] }; };
root.Blocks = { Editor, gen, empty, starter, PINS };
})(typeof window !== 'undefined' ? window : globalThis);
