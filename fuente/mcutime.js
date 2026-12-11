/* PWM con frecuencia y resolución (ledc del ESP32, núcleo 2.x y 3.x), temporizadores por interrupción (timerBegin del ESP32,
   TimerOne del UNO y Ticker) y fundido con ledcFade. La rutina del temporizador se ejecuta entera, como las de attachInterrupt.
   Limitación: el paso de simulación (50 µs por defecto) es el grano más fino: un PWM de 5 kHz solo tiene 4 pasos por periodo.
   Se engancha a mcu.js con M.pre y M.rhook. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.pre || !M.rhook || !M.McuCtl) return;

M.pre.push((code) => code
  .replace(/\bhw_timer_t\s*\*\s*(\w+)\s*=\s*([^;]+);/g, 'let $1 = $2;').replace(/\bhw_timer_t\s*\*\s*(\w+)\s*;/g, 'let $1 = null;')
  .replace(/\bportMUX_TYPE\s+\w+\s*=\s*[^;]+;/g, '').replace(/\bport(?:ENTER|EXIT)_CRITICAL(?:_ISR)?\s*\([^)]*\)\s*;/g, '')
  .replace(/\bTicker\s+(\w+)\s*;/g, 'const $1 = __ticker();')
  .replace(/\bARDUINO_ISR_ATTR\b/g, ''));

M.rhook.push((R, me) => {
  me.pwmf = {}; me.tmr = []; me.fade = {}; me.lch = {};
  const lc = {};                                  // pin → { f, res }
  const setDuty = (p, duty, f, res) => { const top = Math.pow(2, res); me.pwm[p] = Math.max(0, Math.min(1, duty / top)); me.pwmf[p] = f; me.pm[p] = 1; delete me.tn[p]; };
  const pinsOf = (x) => me.lch[x] ? me.lch[x].pins : [x];
  const cfg = (x) => me.lch[x] || lc[x];
  Object.assign(R, {
    /* núcleo 3.x: por pin */
    ledcAttach: (p, f, res) => { lc[p] = { f: +f || 5000, res: +res || 8, duty: 0 }; me.pm[p] = 1; me.pwm[p] = 0; me.pwmf[p] = lc[p].f; return true; },
    ledcAttachChannel: (p, f, res) => R.ledcAttach(p, f, res),
    ledcDetach: (p) => { delete lc[p]; delete me.pwm[p]; delete me.pwmf[p]; delete me.fade[p]; return true; },
    ledcChangeFrequency: (p, f, res) => { const c = cfg(p); if (!c) return 0; c.f = +f; if (res) c.res = +res; pinsOf(p).forEach(q => setDuty(q, c.duty, c.f, c.res)); return c.f; },
    /* núcleo 2.x: por canal */
    ledcSetup: (ch, f, res) => { me.lch[ch] = { f: +f || 5000, res: +res || 8, duty: 0, pins: (me.lch[ch] && me.lch[ch].pins) || [] }; return me.lch[ch].f; },
    ledcAttachPin: (p, ch) => { const c = me.lch[ch] || R.ledcSetup(ch, 5000, 8) && me.lch[ch]; if (c.pins.indexOf(p) < 0) c.pins.push(p); setDuty(p, c.duty, c.f, c.res); },
    ledcDetachPin: (p) => { Object.values(me.lch).forEach(c => { const i = c.pins.indexOf(p); if (i >= 0) c.pins.splice(i, 1); }); delete me.pwm[p]; },
    /* los dos */
    ledcWrite: (x, duty) => { const c = cfg(x); if (!c) { me.note('ledcWrite(' + x + ', …) sin ledcAttach (o ledcSetup + ledcAttachPin) antes: el pin no da PWM.'); return false; } c.duty = duty; pinsOf(x).forEach(p => { delete me.fade[p]; setDuty(p, duty, c.f, c.res); }); return true; },
    ledcRead: (x) => { const c = cfg(x); return c ? c.duty : 0; }, ledcReadFreq: (x) => { const c = cfg(x); return c ? c.f : 0; },
    ledcWriteTone: (x, f) => { const c = cfg(x); if (!c) return 0; if (!f) { c.duty = 0; pinsOf(x).forEach(p => setDuty(p, 0, c.f, c.res)); return 0; } c.f = +f; c.duty = Math.pow(2, c.res) / 2; pinsOf(x).forEach(p => setDuty(p, c.duty, c.f, c.res)); return c.f; },
    ledcWriteNote: (x, note, oct) => { const N = { NOTE_C: 0, NOTE_Cs: 1, NOTE_D: 2, NOTE_Eb: 3, NOTE_E: 4, NOTE_F: 5, NOTE_Fs: 6, NOTE_G: 7, NOTE_Gs: 8, NOTE_A: 9, NOTE_Bb: 10, NOTE_B: 11 }; const n = typeof note === 'number' ? note : N[note] || 0; return R.ledcWriteTone(x, 440 * Math.pow(2, (n - 9) / 12 + (oct - 4))); },
    NOTE_C: 0, NOTE_Cs: 1, NOTE_D: 2, NOTE_Eb: 3, NOTE_E: 4, NOTE_F: 5, NOTE_Fs: 6, NOTE_G: 7, NOTE_Gs: 8, NOTE_A: 9, NOTE_Bb: 10, NOTE_B: 11,
    ledcFade: (p, a, b, ms) => { const c = cfg(p); if (!c) return false; me.fade[p] = { t0: me.t, d: Math.max(0.001, ms / 1000), a, b, top: Math.pow(2, c.res) }; c.duty = b; me.pwmf[p] = c.f; me.pm[p] = 1; return true; },
    analogWriteFrequency: (p, f) => { if (f === undefined) return; me.pwmf[p] = +f; }, analogWriteResolution: (p, r) => { }
  });
  /* temporizadores: { per (s), next, auto, fn, on } */
  const mk = (freq) => { const t = { freq: +freq || 1e6, ticks: 0, auto: true, fn: null, on: false, run: true, t0: me.t, next: Infinity, cnt: 0, max: 0 }; me.tmr.push(t); return t; };
  const arm = (t) => { t.per = t.ticks / t.freq; t.next = me.t + t.per; t.on = t.per > 0; };
  Object.assign(R, {
    timerBegin: (a, div) => div === undefined ? mk(a) : mk(80e6 / (+div || 80)),          // 3.x: timerBegin(frecuencia) · 2.x: timerBegin(nº, divisor, ascendente)
    timerAttachInterrupt: (t, fn) => { if (t) t.fn = fn; },
    timerDetachInterrupt: (t) => { if (t) t.fn = null; },
    timerAlarm: (t, ticks, auto, count) => { if (!t) return; t.ticks = +ticks; t.auto = !!auto; t.max = count || 0; t.cnt = 0; arm(t); },
    timerAlarmWrite: (t, ticks, auto) => { if (!t) return; t.ticks = +ticks; t.auto = !!auto; if (t.on) arm(t); },
    timerAlarmEnable: (t) => { if (t) arm(t); }, timerAlarmDisable: (t) => { if (t) t.on = false; },
    timerStart: (t) => { if (t) { t.run = true; if (t.ticks) arm(t); } }, timerStop: (t) => { if (t) t.run = false; }, timerRestart: (t) => { if (t) { t.t0 = me.t; if (t.ticks) arm(t); } },
    timerEnd: (t) => { if (t) { t.on = false; t.fn = null; } },
    timerRead: (t) => t ? Math.floor((me.t - t.t0) * t.freq) : 0, timerReadMicros: (t) => t ? Math.floor((me.t - t.t0) * 1e6) : 0, timerReadMillis: (t) => t ? Math.floor((me.t - t.t0) * 1e3) : 0,
    timerWrite: (t, v) => { if (t) t.t0 = me.t - v / t.freq; }, timerGetFrequency: (t) => t ? t.freq : 0,
    /* Ticker (ESP32): attach(segundos, rutina), attach_ms(ms, rutina), once… */
    __ticker: () => { let t = null; const set = (s, fn, auto) => { if (!t) t = mk(1e6); t.fn = fn; t.ticks = s * 1e6; t.auto = auto; arm(t); };
      return { attach: (s, fn) => set(s, fn, true), attach_ms: (ms, fn) => set(ms / 1000, fn, true), once: (s, fn) => set(s, fn, false), once_ms: (ms, fn) => set(ms / 1000, fn, false), detach: () => { if (t) t.on = false; }, active: () => !!(t && t.on) }; },
    /* TimerOne (UNO, Timer1 de 16 bits): periodo en µs; pwm solo en los pines 9 y 10 */
    Timer1: (() => { let t = null, per = 1e6; const T = () => t || (t = mk(1e6));
      return { initialize: (us) => { per = us === undefined ? 1e6 : +us; T().ticks = per; }, setPeriod: (us) => { per = +us; T().ticks = per; if (t.on) arm(t); },
        attachInterrupt: (fn, us) => { if (us !== undefined) per = +us; const x = T(); x.fn = fn; x.ticks = per; x.auto = true; arm(x); }, detachInterrupt: () => { if (t) t.fn = null; },
        start: () => { if (t) { t.run = true; arm(t); } }, stop: () => { if (t) t.run = false; }, restart: () => { if (t) arm(t); }, resume: () => { if (t) t.run = true; },
        pwm: (p, duty, us) => { if (us !== undefined) per = +us; if (p !== 9 && p !== 10) me.note('Timer1.pwm solo funciona en los pines 9 y 10 del UNO.'); else setDuty(p, duty, 1e6 / per, 10); },
        setPwmDuty: (p, duty) => { if (p === 9 || p === 10) setDuty(p, duty, 1e6 / per, 10); }, disablePwm: (p) => { delete me.pwm[p]; } }; })()
  });
});

/* ---------- ejemplos ---------- */
const uno = (p) => p.AN === 'A0';
M.EXAMPLE_LIST.push(
  { id: 'temporizador', title: '43 · Temporizador: parpadeo por interrupción', code: (p) => uno(p) ? `// El LED del pin ${p.L} cambia cada 500 ms desde una interrupción del Timer1, sin delay().
// loop() queda libre: aquí solo informa de cuántas interrupciones lleva.
#include <TimerOne.h>

const int LED = ${p.L};
volatile bool estado = false;
volatile unsigned long ticks = 0;

void parpadeo() {                 // rutina del temporizador: corta y sin delay()
  estado = !estado;
  digitalWrite(LED, estado);
  ticks++;
}

void setup() {
  Serial.begin(9600);
  pinMode(LED, OUTPUT);
  Timer1.initialize(500000);      // periodo en microsegundos
  Timer1.attachInterrupt(parpadeo);
  delay(100);                     // lee la cuenta entre dos interrupciones, no justo a la vez
}

void loop() {
  delay(1000);
  noInterrupts();                 // copia segura de una variable que cambia la interrupción
  unsigned long n = ticks;
  interrupts();
  Serial.print("Interrupciones: ");
  Serial.println(n);
}
` : `// El LED del GPIO${p.L} cambia cada 500 ms desde una interrupción de temporizador, sin delay().
// API del núcleo 3.x de Arduino-ESP32: timerBegin(frecuencia) y timerAlarm(...).
const int LED = ${p.L};
hw_timer_t *temporizador = NULL;
volatile bool estado = false;
volatile unsigned long ticks = 0;

void IRAM_ATTR parpadeo() {       // rutina del temporizador: corta y sin delay()
  estado = !estado;
  digitalWrite(LED, estado);
  ticks++;
}

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  temporizador = timerBegin(1000000);                  // cuenta a 1 MHz: 1 tic = 1 µs
  timerAttachInterrupt(temporizador, &parpadeo);
  timerAlarm(temporizador, 500000, true, 0);           // cada 500000 tics, repetido, sin límite
  delay(100);                     // lee la cuenta entre dos interrupciones, no justo a la vez
}

void loop() {
  delay(1000);
  noInterrupts();
  unsigned long n = ticks;
  interrupts();
  Serial.print("Interrupciones: ");
  Serial.println(n);
}
` },
  { id: 'ledc', title: '44 · PWM de 10 bits: respiración del LED (ledc / Timer1)', code: (p) => uno(p) ? `// Respiración del LED del pin 9 con el Timer1: PWM de 10 bits (0–1023) a 1 kHz.
// analogWrite() solo tiene 8 bits (0–255) y unos 490 Hz.
#include <TimerOne.h>

const int LED = 9;                // Timer1.pwm solo va en los pines 9 y 10

void setup() {
  Serial.begin(9600);
  Timer1.initialize(1000);        // periodo de 1000 µs = 1 kHz
  Timer1.pwm(LED, 0);
}

void loop() {
  for (int d = 0; d <= 1023; d += 16) {
    Timer1.setPwmDuty(LED, d);
    delay(10);
  }
  Serial.println("maximo");
  for (int d = 1023; d >= 0; d -= 16) {
    Timer1.setPwmDuty(LED, d);
    delay(10);
  }
  Serial.println("minimo");
}
` : `// Respiración del LED del GPIO${p.PWM} con ledc: PWM de 5 kHz y 10 bits (0–1023), con fundido por hardware.
// API del núcleo 3.x de Arduino-ESP32: ledcAttach(pin, frecuencia, bits).
const int LED = ${p.PWM};

void setup() {
  Serial.begin(115200);
  ledcAttach(LED, 5000, 10);
}

void loop() {
  ledcFade(LED, 0, 1023, 1000);   // de 0 a 1023 en 1000 ms, sin ocupar el programa
  delay(1100);
  Serial.print("duty = ");
  Serial.println(ledcRead(LED));
  ledcFade(LED, 1023, 0, 1000);
  delay(1100);
  Serial.print("duty = ");
  Serial.println(ledcRead(LED));
}
` }
);
const ec0 = M.exampleCircuit;
M.exampleCircuit = (id, bd) => id === 'temporizador' ? ec0('blink', bd) : id === 'ledc' ? ec0('fade', bd) : ec0(id, bd);

/* en cada paso: fundidos y temporizadores vencidos (antes que el programa, como una interrupción) */
const P = M.McuCtl.prototype, sample0 = P.sample;
P.sample = function (levels, t, sim) {
  if (this.running && this.tmr && !(this.dbg && this.dbg.paused)) {
    const tt = t - this.t0; this.sim = sim;
    for (const p in this.fade) { const f = this.fade[p], x = Math.min(1, (tt - f.t0) / f.d); this.pwm[p] = Math.max(0, Math.min(1, (f.a + (f.b - f.a) * x) / f.top)); if (x >= 1) delete this.fade[p]; }
    if (this.tmr.length && !this.noint) { const sv = this.t; this.t = tt;
      for (const q of this.tmr) { let n = 0; while (q.on && q.run && tt >= q.next && n++ < 200) { if (q.fn) this.runIsr(q.fn); if (!this.running) break; q.cnt++;
          if (q.auto && (!q.max || q.cnt < q.max)) q.next += q.per; else { q.on = false; } } if (n >= 200) q.next = tt + q.per; }
      this.t = sv; }
  }
  return sample0.call(this, levels, t, sim);
};
})(typeof window !== 'undefined' ? window : globalThis);
