/* Editor de código estilo Arduino IDE: colores, números de línea, sangría automática y autocompletado.
   Técnica: <textarea> transparente sobre un <pre> coloreado con el scroll sincronizado. */
(function (root) {
'use strict';
const CE = {};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ---- vocabulario ---- */
const CONTROL = 'if else for while do switch case default break continue return goto'.split(' ');
const TYPES = 'void int long short char byte float double bool boolean unsigned signed const static volatile String uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t size_t word LiquidCrystal LiquidCrystal_I2C Adafruit_NeoPixel RTC_DS1307 RTC_DS3231 DateTime TimeSpan WiFiClient PubSubClient IPAddress'.split(' ');
const CONSTS = 'HIGH LOW INPUT OUTPUT INPUT_PULLUP LED_BUILTIN true false PI DEC HEX BIN OCT A0 A1 A2 A3 A4 A5 NULL RISING FALLING CHANGE ONLOW ONHIGH NEO_GRB NEO_RGB NEO_KHZ800 __DATE__ __TIME__ WL_CONNECTED WL_DISCONNECTED WL_CONNECT_FAILED WL_NO_SSID_AVAIL WL_CONNECTION_LOST WL_IDLE_STATUS WIFI_STA'.split(' ');
const OBJECTS = ['Serial', 'EEPROM', 'Timer1', 'WiFi'];
/* [nombre, firma, descripción] */
const FUNCS = [
  ['pinMode', '(pin, modo)', 'Configura un pin como INPUT, OUTPUT o INPUT_PULLUP'],
  ['digitalWrite', '(pin, valor)', 'Escribe HIGH o LOW en un pin de salida'],
  ['digitalRead', '(pin)', 'Lee un pin digital: HIGH o LOW'],
  ['analogRead', '(pin)', 'Lee el ADC (UNO: 0–1023; ESP32: 0–4095)'],
  ['analogWrite', '(pin, 0-255)', 'Salida PWM (ciclo de trabajo 0–255)'],
  ['delay', '(ms)', 'Espera en milisegundos'],
  ['delayMicroseconds', '(us)', 'Espera en microsegundos'],
  ['millis', '()', 'Milisegundos desde el arranque'],
  ['micros', '()', 'Microsegundos desde el arranque'],
  ['map', '(x, deMin, deMax, aMin, aMax)', 'Cambia de escala un valor'],
  ['constrain', '(x, min, max)', 'Limita x entre min y max'],
  ['random', '(min, max)', 'Número aleatorio en [min, max)'],
  ['randomSeed', '(semilla)', 'Inicializa el generador aleatorio'],
  ['abs', '(x)', 'Valor absoluto'], ['min', '(a, b)', 'Mínimo'], ['max', '(a, b)', 'Máximo'],
  ['sq', '(x)', 'Cuadrado'], ['sqrt', '(x)', 'Raíz cuadrada'], ['pow', '(base, exp)', 'Potencia'],
  ['sin', '(rad)', 'Seno'], ['cos', '(rad)', 'Coseno'],
  ['shiftOut', '(dataPin, clockPin, MSBFIRST, valor)', 'Saca un byte bit a bit (74HC595)'], ['shiftIn', '(dataPin, clockPin, MSBFIRST)', 'Lee un byte bit a bit (74HC165)'],
  ['toupper', '(c)', 'Mayúscula (devuelve int: usa (char) para imprimir la letra)'], ['tolower', '(c)', 'Minúscula (devuelve int)'], ['isDigit', '(c)', '¿Es una cifra 0-9?'], ['isAlpha', '(c)', '¿Es una letra?'], ['isAlphaNumeric', '(c)', '¿Letra o cifra?'], ['isUpperCase', '(c)', '¿Mayúscula?'], ['isLowerCase', '(c)', '¿Minúscula?'], ['isSpace', '(c)', '¿Espacio, tabulador o salto de línea?'], ['isPunct', '(c)', '¿Signo de puntuación?'], ['isHexadecimalDigit', '(c)', '¿Cifra hexadecimal?'],
  ['makeKeymap', '(teclas)', 'Mapa de teclas para Keypad'],
  ['ledcAttach', '(pin, frecuencia, bits)', 'ESP32: PWM con frecuencia y resolución propias'], ['ledcWrite', '(pin, duty)', 'ESP32: ciclo de trabajo (0 a 2^bits − 1)'], ['ledcFade', '(pin, desde, hasta, ms)', 'ESP32: fundido de brillo sin ocupar el programa'], ['ledcWriteTone', '(pin, frecuencia)', 'ESP32: onda cuadrada al 50 % (zumbador)'], ['ledcRead', '(pin)', 'ESP32: ciclo de trabajo actual'],
  ['timerBegin', '(frecuencia)', 'ESP32: crea un temporizador (1000000 = 1 tic por µs)'], ['timerAttachInterrupt', '(temporizador, &rutina)', 'ESP32: rutina que se ejecuta en cada alarma'], ['timerAlarm', '(temporizador, tics, repetir, 0)', 'ESP32: alarma cada N tics'],
  ['bitRead', '(x, n)', 'Lee el bit n'], ['bitWrite', '(x, n, bit)', 'Escribe el bit n'],
  ['lowByte', '(x)', 'Byte bajo'], ['highByte', '(x)', 'Byte alto'],
  ['sprintf', '(buf, formato, ...)', 'Formatea texto: %d %02d %s %c %x %f'],
  ['strlen', '(texto)', 'Longitud de una cadena'],
  ['tone', '(pin, frecuencia)', 'Genera un tono en un pin'], ['noTone', '(pin)', 'Detiene el tono'],
  ['attachInterrupt', '(digitalPinToInterrupt(pin), rutina, modo)', 'Ejecuta la rutina cuando cambia el pin: RISING, FALLING, CHANGE, LOW'], ['detachInterrupt', '(digitalPinToInterrupt(pin))', 'Quita la interrupción de ese pin'], ['noInterrupts', '()', 'Desactiva las interrupciones'], ['interrupts', '()', 'Vuelve a activarlas'], ['digitalPinToInterrupt', '(pin)', 'Número de interrupción de un pin'],
  ['setup', '()', 'Se ejecuta una vez al arrancar'], ['loop', '()', 'Se repite indefinidamente']
];
const SERIAL = [['begin', '(baudios)', 'Abre el puerto serie'], ['print', '(valor)', 'Escribe sin salto de línea'], ['println', '(valor)', 'Escribe con salto de línea'], ['write', '(byte)', 'Escribe un byte/carácter'], ['available', '()', 'Caracteres recibidos que aún no has leído'], ['read', '()', 'Lee un carácter recibido (-1 si no hay)'], ['peek', '()', 'Mira el siguiente carácter sin sacarlo'], ['parseInt', '()', 'Lee un número entero (espera hasta 1 s)'], ['parseFloat', '()', 'Lee un número decimal (espera hasta 1 s)'], ['readString', '()', 'Lee todo lo recibido hasta agotar el tiempo'], ['readStringUntil', "(carácter)", 'Lee hasta el carácter indicado'], ['setTimeout', '(ms)', 'Tiempo máximo de espera de las lecturas']];
const EEPR = [['read', '(dirección)', 'Lee un byte (255 si nunca se escribió)'], ['write', '(dirección, byte)', 'Escribe un byte'], ['update', '(dirección, byte)', 'Escribe solo si el valor cambia'], ['get', '(dirección, variable)', 'Lee una variable completa'], ['put', '(dirección, valor)', 'Guarda una variable completa'], ['length', '()', 'Tamaño de la EEPROM en bytes'], ['begin', '(tamaño)', 'Reserva memoria (solo ESP32)'], ['commit', '()', 'Graba los cambios (solo ESP32)']];
const LCD = [['init', '()', 'Inicializa la LCD I²C'], ['createChar', '(n, patrón[8])', 'Define el carácter propio n (0–7)'], ['scrollDisplayLeft', '()', 'Desplaza el texto a la izquierda'], ['begin', '(columnas, filas)', 'Inicializa la pantalla'], ['setCursor', '(columna, fila)', 'Coloca el cursor'], ['print', '(valor)', 'Escribe en la pantalla'], ['write', '(carácter)', 'Escribe un carácter'], ['clear', '()', 'Borra la pantalla'], ['home', '()', 'Cursor a (0,0)'], ['backlight', '()', 'Enciende la retroiluminación'], ['noBacklight', '()', 'Apaga la retroiluminación'], ['display', '()', 'Muestra el contenido'], ['noDisplay', '()', 'Oculta el contenido'], ['cursor', '()', 'Muestra el cursor'], ['noCursor', '()', 'Oculta el cursor'], ['blink', '()', 'Cursor parpadeante'], ['noBlink', '()', 'Sin parpadeo']];
const NEO = [['begin', '()', 'Prepara el pin de datos'], ['show', '()', 'Manda los colores a la tira'], ['setPixelColor', '(n, r, g, b)', 'Color del LED n (0 = el primero)'], ['Color', '(r, g, b)', 'Junta r, g, b en un número de 32 bits'], ['clear', '()', 'Apaga todos (hay que llamar a show)'], ['fill', '(color, primero, cuántos)', 'Rellena un tramo'], ['setBrightness', '(0-255)', 'Brillo general'], ['numPixels', '()', 'Número de LED'], ['ColorHSV', '(tono 0-65535, sat, brillo)', 'Color por tono'], ['rainbow', '(tonoInicial)', 'Arcoíris en toda la tira'], ['getPixelColor', '(n)', 'Color guardado del LED n']];
const RTCM = [['begin', '()', 'Busca el reloj en el bus I²C (0x68)'], ['now', '()', 'Fecha y hora actuales (DateTime)'], ['adjust', '(DateTime(...))', 'Pone el reloj en hora'], ['isrunning', '()', 'DS1307: ¿está en marcha?'], ['lostPower', '()', 'DS3231: ¿perdió la hora?'], ['getTemperature', '()', 'DS3231: temperatura interna']];
const WIFIM = [['begin', '(ssid, contraseña)', 'Empieza a conectarse a la red (tarda un poco)'], ['status', '()', 'WL_CONNECTED cuando ya está conectado'], ['localIP', '()', 'IP que le ha dado el router'], ['RSSI', '()', 'Intensidad de la señal en dBm'], ['SSID', '()', 'Nombre de la red'], ['macAddress', '()', 'Dirección MAC'], ['scanNetworks', '()', 'Busca redes: devuelve cuántas hay'], ['disconnect', '()', 'Se desconecta'], ['mode', '(WIFI_STA)', 'Modo estación'], ['isConnected', '()', '¿Conectado?']];
const MQTTM = [['setServer', '(servidor, 1883)', 'Bróker MQTT'], ['setCallback', '(rutina)', 'Rutina que recibe los mensajes: (char* topic, byte* payload, unsigned int length)'], ['connect', '(id)', 'Conecta con el bróker; devuelve true si lo consigue'], ['connected', '()', '¿Conectado al bróker?'], ['publish', '(tema, mensaje)', 'Publica un mensaje'], ['subscribe', '(tema)', 'Se suscribe a un tema (admite + y #)'], ['loop', '()', 'Llámalo en cada vuelta: recibe mensajes y mantiene viva la conexión'], ['state', '()', 'Código del último error']];
const DTM = [['year', '()', 'Año'], ['month', '()', 'Mes 1-12'], ['day', '()', 'Día del mes'], ['hour', '()', 'Hora 0-23'], ['minute', '()', 'Minuto'], ['second', '()', 'Segundo'], ['dayOfTheWeek', '()', 'Día de la semana (0 = domingo)'], ['unixtime', '()', 'Segundos desde 1970'], ['timestamp', '()', 'Texto AAAA-MM-DDThh:mm:ss'], ['toString', '("DD/MM/YYYY hh:mm:ss")', 'Texto con el formato que pongas']];
/* plantillas: «|» marca dónde queda el cursor */
const SNIPS = [
  ['for', 'bucle for', 'for (int i = 0; i < |; i++) {\n  \n}'],
  ['while', 'bucle while', 'while (|) {\n  \n}'],
  ['if', 'condición if', 'if (|) {\n  \n}'],
  ['ifelse', 'if … else', 'if (|) {\n  \n} else {\n  \n}'],
  ['switch', 'switch / case', 'switch (|) {\n  case 0:\n    break;\n  default:\n    break;\n}'],
  ['void', 'función void', 'void |() {\n  \n}'],
  ['setup', 'void setup()', 'void setup() {\n  |\n}'],
  ['loop', 'void loop()', 'void loop() {\n  |\n}'],
  ['serial', 'abrir el serie', 'Serial.begin(9600);'],
  ['leerserie', 'leer un carácter del serie', 'if (Serial.available() > 0) {\n  char c = Serial.read();\n  |\n}'],
  ['isr', 'interrupción externa', 'volatile int cuenta = 0;\n\nvoid rutina() {\n  cuenta++;\n}\n\n// en setup(): attachInterrupt(digitalPinToInterrupt(|), rutina, FALLING);'],
  ['lcd', 'declarar una LCD', 'LiquidCrystal lcd(12, 11, 5, 4, A0, A1);'],
  ['lcdi2c', 'LCD 16×2 I²C', '#include <Wire.h>\n#include <LiquidCrystal_I2C.h>\n\nLiquidCrystal_I2C lcd(0x27, 16, 2);\n\n// en setup(): lcd.init(); lcd.backlight();|'],
  ['neopixel', 'tira NeoPixel', '#include <Adafruit_NeoPixel.h>\n\nAdafruit_NeoPixel tira(8, |6, NEO_GRB + NEO_KHZ800);\n\n// en setup(): tira.begin();'],
  ['rtc', 'reloj RTC DS3231', '#include <RTClib.h>\n\nRTC_DS3231 rtc;\n\n// en setup(): rtc.begin();\n// en loop(): DateTime ahora = rtc.now();|'],
  ['keypad', 'teclado 4×4 (Keypad)', '#include <Keypad.h>\n\nconst byte FILAS = 4, COLUMNAS = 4;\nchar teclas[FILAS][COLUMNAS] = {\n  {\'1\', \'2\', \'3\', \'A\'},\n  {\'4\', \'5\', \'6\', \'B\'},\n  {\'7\', \'8\', \'9\', \'C\'},\n  {\'*\', \'0\', \'#\', \'D\'}\n};\nbyte pinesFilas[FILAS] = {9, 8, 7, 6};\nbyte pinesColumnas[COLUMNAS] = {5, 4, 3, 2};\nKeypad teclado = Keypad(makeKeymap(teclas), pinesFilas, pinesColumnas, FILAS, COLUMNAS);\n// en loop(): char tecla = teclado.getKey();|']
];
CE.WORDS = { CONTROL, TYPES, CONSTS, FUNCS, SERIAL, EEPR, LCD };

const isW = (c) => /[A-Za-z0-9_]/.test(c);
const fnSet = new Set(FUNCS.map(f => f[0])), ctl = new Set(CONTROL), typ = new Set(TYPES), cns = new Set(CONSTS), obj = new Set(OBJECTS);
const methSet = new Set(SERIAL.concat(EEPR, LCD).map(f => f[0]));
const RX = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(^[ \t]*#[ \t]*\w+)|(\b0[xXbB][0-9A-Fa-f]+\b|\b\d+\.?\d*(?:[eE][-+]?\d+)?[uUlLfF]*\b)|([A-Za-z_]\w*)/gm;
/* colores de Arduino IDE: control verde, tipos y constantes azul-verdoso, funciones naranja, comentarios gris */
CE.highlight = function (src) {
  let out = '', last = 0, m; RX.lastIndex = 0;
  while ((m = RX.exec(src))) {
    out += esc(src.slice(last, m.index)); last = m.index + m[0].length; const t = esc(m[0]);
    if (m[1]) out += `<i class="c">${t}</i>`;
    else if (m[2]) out += `<i class="s">${t}</i>`;
    else if (m[3]) out += `<i class="p">${t}</i>`;
    else if (m[4]) out += `<i class="n">${t}</i>`;
    else {
      const w = m[0], prev = src[m.index - 1], nxt = src.slice(last).match(/^\s*\(/);
      if (ctl.has(w)) out += `<i class="k">${t}</i>`;
      else if (typ.has(w) || cns.has(w)) out += `<i class="t">${t}</i>`;
      else if (obj.has(w)) out += `<i class="t">${t}</i>`;
      else if (fnSet.has(w) && nxt) out += `<i class="f">${t}</i>`;
      else if (prev === '.' && methSet.has(w)) out += `<i class="f">${t}</i>`;
      else out += t;
    }
  }
  return out + esc(src.slice(last));
};

/* ---- editor ---- */
class Editor {
  constructor(host, o = {}) {
    this.host = host; this.o = o; this.ac = null;
    host.classList.add('ce');
    host.innerHTML = `<div class="ce-g"><div></div></div><div class="ce-w"><div class="ce-hl" hidden></div><pre class="ce-p" aria-hidden="true"><code></code></pre><textarea class="ce-t" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off"></textarea></div><div class="ce-ac" hidden></div>`;
    this.g = host.querySelector('.ce-g > div'); this.p = host.querySelector('.ce-p code'); this.ta = host.querySelector('.ce-t'); this.pop = host.querySelector('.ce-ac');
    const ta = this.ta, d = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    Object.defineProperty(ta, 'value', { get() { return d.get.call(ta); }, set: (v) => { d.set.call(ta, v); this.render(); } });
    this.mw = null; this.bp = new Set(); this.cur = 0; this.hl = host.querySelector('.ce-hl');
    /* puntos de ruptura: clic en el número de línea */
    host.querySelector('.ce-g').addEventListener('mousedown', (e) => { e.preventDefault(); const r = this.g.parentElement.getBoundingClientRect(), n = Math.floor((e.clientY - r.top - 6 + this.ta.scrollTop) / 18) + 1;
      if (n < 1 || n > this.nl) return; if (this.bp.has(n)) this.bp.delete(n); else this.bp.add(n); this.gutter(); this.o.onBp && this.o.onBp(n, this.bp.has(n)); });
    ta.addEventListener('input', () => { this.shiftBp(); this.render(); this.o.onInput && this.o.onInput(); this.suggest(); });
    ta.addEventListener('scroll', () => this.sync());
    ta.addEventListener('keydown', (e) => this.key(e));
    ta.addEventListener('blur', () => setTimeout(() => this.hide(), 120));
    ta.addEventListener('click', () => this.hide());
    this.pop.addEventListener('mousedown', (e) => { e.preventDefault(); const li = e.target.closest('[data-i]'); if (li) this.accept(+li.dataset.i); });
    this.render();
  }
  get value() { return this.ta.value; }
  set value(v) { this.ta.value = v; }
  metrics() { if (!this.mw) { const s = document.createElement('span'); s.className = 'ce-m'; s.textContent = 'M'.repeat(40); this.host.appendChild(s); this.mw = s.getBoundingClientRect().width / 40 || 7.5; s.remove(); } return this.mw; }
  render() {
    const v = this.ta.value; this.p.innerHTML = CE.highlight(v) + '\n';
    const n = v.split('\n').length; if (this.nl !== n) { this.nl = n; this.gutter(); }
    this.sync();
  }
  gutter() { let h = ''; for (let i = 1; i <= this.nl; i++) { const c = (this.bp.has(i) ? 'bp' : '') + (this.cur === i ? ' cur' : ''); h += (c ? `<span class="${c.trim()}">${i}</span>` : i) + '\n'; } this.g.innerHTML = h; }
  /* al añadir o quitar líneas, los puntos de ruptura siguen a su línea */
  shiftBp() { const v = this.ta.value, n = v.split('\n').length, d = n - (this.nl || n); if (!d || !this.bp.size) return; const L = v.slice(0, this.ta.selectionStart).split('\n').length, nb = new Set();
    this.bp.forEach(b => { if (d > 0) nb.add(b > L - d ? b + d : b); else if (b <= L) nb.add(b); else if (b > L - d) nb.add(b + d); }); this.bp.clear(); nb.forEach(b => this.bp.add(b)); this.o.onBp && this.o.onBp(); }
  /* línea en la que está parado el depurador (0 = ninguna) */
  setLine(n, scroll) { this.cur = n || 0; this.gutter(); this.hl.hidden = !this.cur; this.sync();
    if (this.cur && scroll) { const t = this.ta, y = 6 + (this.cur - 1) * 18; if (y < t.scrollTop + 18 || y > t.scrollTop + t.clientHeight - 36) t.scrollTop = Math.max(0, y - t.clientHeight / 3); this.sync(); } }
  sync() { const t = this.ta; this.p.style.transform = `translate(${-t.scrollLeft}px,${-t.scrollTop}px)`; this.g.style.transform = `translateY(${-t.scrollTop}px)`; if (this.cur) this.hl.style.top = (6 + (this.cur - 1) * 18 - t.scrollTop) + 'px'; }
  /* ---- teclado ---- */
  edit(start, end, text, caret) { const ta = this.ta; ta.focus(); ta.setSelectionRange(start, end); if (!document.execCommand || !document.execCommand('insertText', false, text)) { ta.setRangeText(text, start, end, 'end'); ta.dispatchEvent(new Event('input')); } if (caret !== undefined) ta.setSelectionRange(caret, caret); }
  key(e) {
    const ta = this.ta, v = ta.value, s = ta.selectionStart, en = ta.selectionEnd;
    if (this.ac) {
      if (e.key === 'ArrowDown') { e.preventDefault(); this.move(1); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); this.move(-1); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); this.accept(this.ac.i); return; }
      if (e.key === 'Escape') { e.preventDefault(); this.hide(); return; }
    }
    if (e.key === ' ' && e.ctrlKey) { e.preventDefault(); this.suggest(true); return; }
    if (e.key === 'Tab') {
      e.preventDefault(); const ls = v.lastIndexOf('\n', s - 1) + 1;
      if (s !== en && v.slice(s, en).includes('\n')) { // sangrar / desangrar bloque
        const ee = v.indexOf('\n', en) < 0 ? v.length : en; const blk = v.slice(ls, ee).split('\n');
        const nb = blk.map(l => e.shiftKey ? l.replace(/^ {1,2}/, '') : '  ' + l).join('\n'); this.edit(ls, ee, nb); ta.setSelectionRange(ls, ls + nb.length); return;
      }
      if (e.shiftKey) { const m = v.slice(ls, s).match(/^ {1,2}/); if (m) this.edit(ls, ls + m[0].length, ''); return; }
      this.edit(s, en, '  '); return;
    }
    if (e.key === 'Enter' && !e.ctrlKey) {
      e.preventDefault(); const ls = v.lastIndexOf('\n', s - 1) + 1, ind = v.slice(ls, s).match(/^[ \t]*/)[0], before = v.slice(ls, s).trimEnd(), after = v[en];
      if (before.endsWith('{') && after === '}') { const t = '\n' + ind + '  \n' + ind; this.edit(s, en, t, s + 1 + ind.length + 2); }
      else this.edit(s, en, '\n' + ind + (before.endsWith('{') ? '  ' : '')); return;
    }
    if (e.key === '}' && /^[ \t]+$/.test(v.slice(v.lastIndexOf('\n', s - 1) + 1, s)) && s === en) { e.preventDefault(); const ls = v.lastIndexOf('\n', s - 1) + 1, ind = v.slice(ls, s); this.edit(ls, s, ind.slice(0, Math.max(0, ind.length - 2)) + '}'); return; }
    if (e.key === '/' && (e.ctrlKey || e.metaKey)) { // comentar / descomentar líneas
      e.preventDefault(); const ls = v.lastIndexOf('\n', s - 1) + 1, ee = v.indexOf('\n', en) < 0 ? v.length : v.indexOf('\n', en);
      const ls_ = v.slice(ls, ee).split('\n'), all = ls_.every(l => /^\s*\/\//.test(l) || !l.trim());
      const nb = ls_.map(l => all ? l.replace(/^(\s*)\/\/ ?/, '$1') : l.replace(/^(\s*)/, '$1// ')).join('\n'); this.edit(ls, ee, nb); ta.setSelectionRange(ls, ls + nb.length); return;
    }
  }
  /* ---- autocompletado ---- */
  context() {
    const ta = this.ta, v = ta.value, s = ta.selectionStart; if (s !== ta.selectionEnd) return null;
    const ls = v.lastIndexOf('\n', s - 1) + 1, line = v.slice(ls, s);
    if (/\/\/|["']/.test(line.replace(/'[^']*'|"[^"]*"/g, ''))) { if (/\/\//.test(line)) return null; }
    const m = line.match(/([A-Za-z_]\w*)\.([A-Za-z_]\w*)?$/);
    if (m) return { kind: 'm', obj: m[1], prefix: m[2] || '', s: s - (m[2] || '').length, ls };
    const w = line.match(/[A-Za-z_]\w*$/); return { kind: 'w', prefix: w ? w[0] : '', s: s - (w ? w[0].length : 0), ls };
  }
  items(c, force) {
    const v = this.ta.value, pre = c.prefix.toLowerCase(), res = [];
    const add = (n, sig, desc, t, ins) => { if (!pre || n.toLowerCase().startsWith(pre)) res.push({ n, sig, desc, t, ins: ins || n }); };
    if (c.kind === 'm') {
      const lcds = new Set([...v.matchAll(/\bLiquidCrystal(?:_I2C)?\s+(\w+)/g)].map(x => x[1]));
      const neos = new Set([...v.matchAll(/\bAdafruit_NeoPixel\s+(\w+)/g)].map(x => x[1])), rtcs = new Set([...v.matchAll(/\bRTC_DS\d+\s+(\w+)/g)].map(x => x[1])), dts = new Set([...v.matchAll(/\bDateTime\s+(\w+)/g)].map(x => x[1])), mqs = new Set([...v.matchAll(/\bPubSubClient\s+(\w+)/g)].map(x => x[1]));
      const list = c.obj === 'Serial' ? SERIAL : c.obj === 'EEPROM' ? EEPR : lcds.has(c.obj) ? LCD : neos.has(c.obj) ? NEO : rtcs.has(c.obj) ? RTCM : dts.has(c.obj) ? DTM : c.obj === 'WiFi' ? WIFIM : mqs.has(c.obj) ? MQTTM : [];
      list.forEach(f => add(f[0], f[1], f[2], 'f', f[0] + (f[1] === '()' ? '()' : '(|)')));
    } else {
      if (!pre && !force) return [];
      if (pre.length < 1 && !force) return [];
      SNIPS.forEach(sn => add(sn[0], '', sn[1], 's', sn[2]));
      FUNCS.forEach(f => { if (f[0] !== 'setup' && f[0] !== 'loop') add(f[0], f[1], f[2], 'f', f[0] + (f[1] === '()' ? '()' : '(|)')); });
      CONSTS.forEach(k => add(k, '', 'constante', 'c')); OBJECTS.forEach(k => add(k, '', 'puerto serie', 'c')); TYPES.forEach(k => add(k, '', 'tipo', 't'));
      CONTROL.forEach(k => add(k, '', 'palabra clave', 'k'));
      const seen = new Set(res.map(r => r.n)), code = v.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
      [...code.matchAll(/\b[A-Za-z_]\w{2,}\b/g)].forEach(x => { const n = x[0]; if (!seen.has(n) && !ctl.has(n) && !typ.has(n) && !cns.has(n) && n !== c.prefix) { seen.add(n); add(n, '', 'de tu programa', 'v'); } });
    }
    res.sort((a, b) => (a.n.toLowerCase() === pre ? 1 : 0) - (b.n.toLowerCase() === pre ? 1 : 0)); // la coincidencia exacta al final
    const uniq = []; const k = new Set(); res.forEach(r => { const id = r.n + r.t; if (!k.has(id)) { k.add(id); uniq.push(r); } });
    return uniq.slice(0, 40);
  }
  suggest(force) {
    const c = this.context(); if (!c) return this.hide();
    let it = this.items(c, force); if (!force && c.kind === 'w' && it.length === 1 && it[0].n === c.prefix) it = [];
    if (!it.length) return this.hide();
    this.ac = { items: it, i: 0, c }; this.draw();
  }
  draw() {
    const a = this.ac, ta = this.ta, v = ta.value, cw = this.metrics(), lh = 18, s = ta.selectionStart;
    const ls = v.lastIndexOf('\n', s - 1) + 1, row = v.slice(0, s).split('\n').length - 1, col = a.c.s - ls;
    this.pop.innerHTML = a.items.map((x, i) => `<div data-i="${i}" class="${i === a.i ? 'on' : ''}"><b class="ty ${x.t}">${{ f: 'ƒ', s: '▤', c: 'c', t: 'T', k: 'k', v: 'v' }[x.t]}</b><span class="nm">${esc(x.n)}</span><span class="sg">${esc(x.sig)}</span><span class="ds">${esc(x.desc)}</span></div>`).join('');
    const g = this.host.querySelector('.ce-g').offsetWidth, W = this.host.clientWidth, H = this.host.clientHeight;
    let x = g + 8 + col * cw - ta.scrollLeft, y = 6 + (row + 1) * lh - ta.scrollTop;
    this.pop.hidden = false; const pw = this.pop.offsetWidth, ph = this.pop.offsetHeight;
    if (x + pw > W - 4) x = Math.max(4, W - pw - 4); if (y + ph > H - 4) y = Math.max(4, 6 + row * lh - ta.scrollTop - ph);
    this.pop.style.left = x + 'px'; this.pop.style.top = y + 'px';
    const on = this.pop.querySelector('.on'); on && on.scrollIntoView({ block: 'nearest' });
  }
  move(d) { const a = this.ac; a.i = (a.i + d + a.items.length) % a.items.length; this.draw(); }
  hide() { this.ac = null; this.pop.hidden = true; }
  accept(i) {
    const a = this.ac; if (!a) return; const it = a.items[i], ta = this.ta, v = ta.value, s = ta.selectionStart; this.hide();
    let ins = it.ins; const ls = v.lastIndexOf('\n', a.c.s - 1) + 1, ind = v.slice(ls, a.c.s).match(/^[ \t]*/)[0];
    if (it.t === 's' || ins.includes('\n')) ins = ins.replace(/\n/g, '\n' + ind);
    if (it.t === 'f' && v.slice(s).startsWith('(')) ins = it.n;   // ya hay paréntesis: no duplicar
    const k = ins.indexOf('|'), text = ins.replace('|', '');
    this.edit(a.c.s, s, text, a.c.s + (k < 0 ? text.length : k)); this.o.onInput && this.o.onInput();
  }
}
CE.Editor = Editor;
root.CodeEd = CE;
if (typeof module !== 'undefined') module.exports = CE;
})(typeof window !== 'undefined' ? window : globalThis);
