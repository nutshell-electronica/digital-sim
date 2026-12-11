/* Arduino Nano V3: el mismo ATmega328P que el UNO (mismo C++, mismos tiempos, ADC de 10 bits y 5 V), con dos entradas más, A6 y A7,
   que son solo analógicas. Por dentro la placa se simula como un UNO; cambian el dibujo, los pines y los avisos.
   Los ejemplos del UNO sirven tal cual en el Nano (mismos números de pin). Va después de todos los módulos que tocan McuCtl y los ejemplos. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.McuCtl || !M.rhook) return;
const Base = M.McuCtl;
M.McuCtl = class extends Base {
  constructor(boardName, part, src, o) { M._model = boardName; super(boardName === 'NANO' ? 'UNO' : boardName, part, src, o); this.model = boardName; M._model = null; }
};
/* botón BOOT del ESP32 (unido al GPIO0): mientras está pulsado, la placa ve el GPIO0 a 0 (digitalRead e interrupciones) */
{ const s0 = Base.prototype.sample;
  M.McuCtl.prototype.sample = function (levels, t, sim) { if (this.bootHeld && this.board !== 'UNO' && this.idxOf[0] !== undefined) { levels = Array.from(levels); levels[this.idxOf[0]] = 0; } return s0.call(this, levels, t, sim); }; }
M.rhook.push((R, me) => {
  if (M._model !== 'NANO') return;
  me.model = 'NANO'; R.A6 = 20; R.A7 = 21;
  const only = (fn, what) => (p, ...a) => { if (p === 20 || p === 21) { me.note(`${what}(A${p - 14}, …): en el Nano, A6 y A7 solo son entradas analógicas (usa analogRead).`); return what === 'digitalRead' ? 0 : undefined; } return fn(p, ...a); };
  ['pinMode', 'digitalWrite', 'digitalRead'].forEach(k => { if (R[k]) R[k] = only(R[k], k); });
});
const ec = M.exampleCircuit, ecode = M.exampleCode;
M.exampleCircuit = (id, bd) => ec(id, bd === 'NANO' ? 'UNO' : bd);
M.exampleCode = (id, bd) => ecode(id, bd === 'NANO' ? 'UNO' : bd);
})(typeof window !== 'undefined' ? window : globalThis);
