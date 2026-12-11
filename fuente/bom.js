/* Lista de materiales del montaje de la protoboard: lo que hay que sacar del almacén para montarlo de verdad.
   Agrupa piezas iguales (resistencias por valor, LED por color, integrados por referencia…) y deja aparte los instrumentos. */
(function (root) {
'use strict';
const Board = root.Board; if (!Board) return;
const LEDC = { red: 'rojo', green: 'verde', yellow: 'amarillo', blue: 'azul', white: 'blanco', orange: 'naranja' };
const WC = () => Object.fromEntries((root.UI && root.UI.WIRECOLORS || []).map(c => [c[0], c[1]]));
Board.bom = function (b) {
  const S = root.Schem, SC = root.SensCat, D = root.DSim, rows = new Map(), inst = new Map();
  const add = (key, ord, name, val, note, n) => { const r = rows.get(key) || { ord, name, val: val || '', note: note || '', n: 0 }; r.n += n || 1; rows.set(key, r); };
  const fv = (v, u) => { const x = S && S.parseVal ? S.parseVal(v) : NaN; return isFinite(x) ? S.fmtVal(x, u) : String(v) + ' ' + u; };
  add('bb', 0, 'Protoboard de 830 puntos', '', '');
  if (b.bb2) add('bb', 0, 'Protoboard de 830 puntos', '', '');
  add('mb', 1, 'Módulo de alimentación MB102 para protoboard', '5 V / 3,3 V', 'con su alimentador de 6,5–12 V o cable USB');
  if (b.mcu) add('mcu', 2, b.mcu.board === 'UNO' ? 'Placa Arduino UNO R3' : b.mcu.board === 'NANO' ? 'Placa Arduino Nano V3' : 'Placa ESP32-S3 DevKitC-1', '', b.mcu.board === 'NANO' ? 'con su cable mini-USB' : 'con su cable USB');
  const wires = {};
  (b.items || []).forEach(it => {
    switch (it.type) {
      case 'R': add('R' + fv(it.v, 'Ω'), 4, 'Resistencia 1/4 W', fv(it.v, 'Ω'), 'tolerancia 5 %'); break;
      case 'C': { const x = S.parseVal(it.v); add('C' + fv(it.v, 'F'), 5, x >= 1e-6 ? 'Condensador electrolítico' : 'Condensador cerámico', fv(it.v, 'F'), x >= 1e-6 ? 'respeta la polaridad; tensión ≥ 16 V' : ''); break; }
      case 'LED': add('L' + it.color, 6, 'LED de 5 mm', LEDC[it.color] || it.color, ''); break;
      case 'PUSH': add('push', 8, 'Pulsador de 4 patas (6×6 mm)', '', ''); break;
      case 'DIPSW': add('dip', 8, 'Interruptor DIP de 8 posiciones', '', ''); break;
      case 'D7': add('d7' + (+it.ca), 7, 'Display de 7 segmentos de 1 dígito', +it.ca ? '5161BS (ánodo común)' : '5161AS (cátodo común)', ''); break;
      case 'IC': { const ic = D.IC[it.ic] || { name: it.ic, desc: '' }; add('ic' + it.ic, 3, 'Circuito integrado ' + ic.name, String(ic.desc || '').split(/[:(]/)[0].trim(), ic.n ? 'encapsulado DIP-' + ic.n : ''); break; }
      case 'SENS': { const c = SC.CAT[it.kind]; if (!c) break; const o = it.o || {}, v = o.tipo || o.r || (o.addr ? 'dirección ' + o.addr : '') || '';
        add('s' + it.kind + v, c.group === 'Actuadores' ? 10 : 9, c.name, v, /^Sin pila/.test(o.pila || '') ? 'sin pila' : o.pila ? 'con pila CR2032' : ''); break; }
      case 'WIRE': { const k = it.color || '#4C6A8C'; wires[k] = (wires[k] || 0) + 1; break; }
      case 'DMM': inst.set('Multímetro', (inst.get('Multímetro') || 0) + 1); break;
      case 'LP': inst.set('Sonda lógica', (inst.get('Sonda lógica') || 0) + 1); break;
      case 'LA': inst.set('Analizador lógico de 8 canales', (inst.get('Analizador lógico de 8 canales') || 0) + 1); break;
      case 'CLK': inst.set('Generador de señales (reloj)', (inst.get('Generador de señales (reloj)') || 0) + 1); break;
    }
  });
  const nw = Object.values(wires).reduce((a, x) => a + x, 0), wc = WC();
  if (nw) add('w', 11, 'Cables de puente macho-macho', '', Object.entries(wires).map(([k, n]) => `${n} ${wc[k] || 'de otro color'}`).join(', '), nw);
  const list = [...rows.values()].sort((a, b) => a.ord - b.ord || a.name.localeCompare(b.name, 'es') || (parseFloat(String(a.val).replace(',', '.')) || 0) - (parseFloat(String(b.val).replace(',', '.')) || 0));
  return { rows: list, inst: [...inst.entries()].map(([name, n]) => ({ name, n })) };
};
Board.bomTSV = (bm) => ['Cantidad\tComponente\tValor o modelo\tNotas'].concat(bm.rows.map(r => [r.n, r.name, r.val, r.note].join('\t'))).join('\n');
Board.bomHTML = (bm, esc) => `<table class="rt bom"><tr><th>Cant.</th><th>Componente</th><th>Valor o modelo</th><th>Notas</th></tr>${bm.rows.map(r => `<tr><td>${r.n}</td><td>${esc(r.name)}</td><td>${esc(r.val)}</td><td>${esc(r.note)}</td></tr>`).join('')}</table>`
  + (bm.inst.length ? `<p class="mut">Instrumentos del taller: ${bm.inst.map(x => `${x.n} × ${esc(x.name)}`).join(', ')}.</p>` : '');
})(typeof window !== 'undefined' ? window : globalThis);
