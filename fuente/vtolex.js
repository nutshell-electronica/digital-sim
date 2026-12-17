/* Ejemplos del proyecto eXploraVTOL (solo ESP32-S3): un programa y un montaje por sensor, y el pod completo. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.EXAMPLE_LIST) return;
const PRE = 'Dron · ';
const HDR = (t) => `// ${t}\n// Placa: ESP32-S3 DevKitC-1 (el montaje ya está cableado en la protoboard).\n`;

const BME = `#include <Wire.h>
#include <Adafruit_BME280.h>
Adafruit_BME280 bme;
void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);                 // SDA = GPIO8, SCL = GPIO9
  if (!bme.begin(0x76)) {           // SDO a GND = 0x76, a VCC = 0x77
    Serial.println("BME280 no responde: revisa VCC (3,3 V), SDA, SCL y SDO");
    while (1) delay(10);
  }
}
void loop() {
  float t = bme.readTemperature();
  float h = bme.readHumidity();
  float p = bme.readPressure() / 100.0;     // Pa -> hPa
  float alt = bme.readAltitude(1013.25);    // altitud barométrica (QNH estándar)
  Serial.printf("T=%.1f C  HR=%.0f %%  P=%.1f hPa  alt=%.0f m\\n", t, h, p, alt);
  delay(1000);
}
`;
const SCD = `#include <Wire.h>
#include <SensirionI2cScd4x.h>
SensirionI2cScd4x scd;
void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  scd.begin(Wire, 0x62);
  scd.stopPeriodicMeasurement();      // por si venía midiendo de antes
  scd.startPeriodicMeasurement();     // una medida cada 5 s
  Serial.println("SCD4x midiendo... la primera lectura tarda 5 s");
}
void loop() {
  bool listo = false;
  scd.getDataReadyStatus(listo);
  if (listo) {
    uint16_t co2;
    float t, h;
    scd.readMeasurement(co2, t, h);
    Serial.printf("CO2=%u ppm  T=%.1f C  HR=%.0f %%\\n", co2, t, h);
  }
  delay(500);
}
`;
const PMS = `#include <PMS.h>
PMS pms(Serial1);
PMS::DATA data;
void setup() {
  Serial.begin(115200);
  // UART1: RX = GPIO18 (<- TX del sensor), TX = GPIO17 (-> RX del sensor). El PMS5003 va a 9600.
  Serial1.begin(9600, SERIAL_8N1, 18, 17);
}
void loop() {
  if (pms.read(data)) {                         // el sensor manda una trama cada segundo
    Serial.printf("PM1.0=%u  PM2.5=%u  PM10=%u ug/m3\\n", data.PM_AE_UG_1_0, data.PM_AE_UG_2_5, data.PM_AE_UG_10_0);
  }
}
`;
const GPS = `#include <TinyGPS++.h>
TinyGPSPlus gps;
unsigned long t0 = 0;
void setup() {
  Serial.begin(115200);
  // UART2: RX = GPIO16 (<- TX del GPS), TX = GPIO15 (-> RX del GPS). Los NEO-6M/M8N salen a 9600.
  Serial2.begin(9600, SERIAL_8N1, 16, 15);
}
void loop() {
  while (Serial2.available()) gps.encode(Serial2.read());
  if (millis() - t0 > 1000) {
    t0 = millis();
    if (gps.location.isValid()) {
      Serial.printf("lat=%.5f lon=%.5f alt=%.0f m v=%.1f km/h sat=%d\\n", gps.location.lat(), gps.location.lng(),
                    gps.altitude.meters(), gps.speed.kmph(), gps.satellites.value());
    } else {
      Serial.printf("sin fix, satelites=%d, caracteres=%u\\n", gps.satellites.value(), gps.charsProcessed());
    }
  }
}
`;
const PIT = `#include <Wire.h>
// MS4525DO (I2C 0x28): 4 bytes = 2 bits de estado + 14 bits de presion + 11 bits de temperatura.
// Rango +-1 psi: salida 10 % .. 90 % de 16383 cuentas (1638 .. 14745).
float cero = 0, tc = 0;                          // tc: temperatura del chip (se actualiza en cada lectura)
float leerPa() {
  Wire.requestFrom(0x28, 4);
  if (Wire.available() < 4) return NAN;
  uint8_t b0 = Wire.read(), b1 = Wire.read(), b2 = Wire.read(), b3 = Wire.read();
  uint16_t p = ((b0 & 0x3F) << 8) | b1;
  uint16_t t = (b2 << 3) | (b3 >> 5);
  tc = t * 200.0 / 2047.0 - 50.0;
  float psi = (p - 1638) * 2.0 / 13107.0 - 1.0;
  return psi * 6894.757;
}
void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  delay(100);
  float s = 0;
  for (int i = 0; i < 20; i++) { s += leerPa(); delay(10); }
  cero = s / 20;                                 // calibracion en reposo (sin viento)
  Serial.printf("offset de cero = %.2f Pa\\n", cero);
}
void loop() {
  float dp = leerPa() - cero;
  float ias = sqrt(2.0 * fabs(dp) / 1.225) * 3.6;   // v = raiz(2·dp/rho), en km/h
  if (fabs(dp) < 6) ias = 0;                       // zona muerta: el ruido del sensor ronda +-2 Pa
  Serial.printf("dp=%.1f Pa  IAS=%.1f km/h  T=%.1f C\\n", dp, ias, tc);
  delay(500);
}
`;
const PITA = `// MPXV7002DP (analogico): Vout = Vs · (0,2 · P[kPa] + 0,5), con Vs = 5 V.
// Divisor 10 k / 20 k: la salida (hasta 4,5 V) llega a GPIO1 reducida a 2/3 (maximo 3,0 V).
const int PIN = 1;
float vcero = 2.5;
float leerVout() {
  long s = 0;
  for (int i = 0; i < 16; i++) s += analogRead(PIN);
  float vadc = (s / 16.0) * 3.3 / 4095.0;
  return vadc * 1.5;                              // deshacer el divisor: (10k+20k)/20k
}
void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  delay(200);
  vcero = leerVout();                             // calibracion en reposo
  Serial.printf("Vout en reposo = %.3f V\\n", vcero);
}
void loop() {
  float v = leerVout();
  float kpa = (v - vcero) / (5.0 * 0.2);
  float ias = sqrt(2.0 * fabs(kpa * 1000.0) / 1.225) * 3.6;
  if (fabs(kpa * 1000.0) < 12) ias = 0;            // zona muerta: el ADC del ESP32 tiene ruido de unos +-5 Pa
  Serial.printf("Vout=%.3f V  dp=%.0f Pa  IAS=%.1f km/h\\n", v, kpa * 1000.0, ias);
  delay(500);
}
`;
const SD = `#include <SPI.h>
#include <SD.h>
#include <Wire.h>
#include <Adafruit_BME280.h>
Adafruit_BME280 bme;
const int CS = 10;
unsigned long t0 = 0;
void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  bme.begin(0x76);
  SPI.begin(12, 13, 11, CS);                       // SCK, MISO, MOSI, CS
  if (!SD.begin(CS)) {
    Serial.println("SD no detectada: revisa el cableado SPI y que haya tarjeta");
    while (1) delay(10);
  }
  File f = SD.open("/vuelo.csv", FILE_WRITE);      // FILE_WRITE crea el archivo de cero
  f.print("t_s,temp_C,hum_pct,pres_hPa\\r\\n");
  f.close();
  Serial.println("registrando en /vuelo.csv (descargalo desde las propiedades de la tarjeta)");
}
void loop() {
  if (millis() - t0 >= 1000) {
    t0 = millis();
    File f = SD.open("/vuelo.csv", FILE_APPEND);
    if (f) {
      f.printf("%.0f,%.1f,%.0f,%.1f\\r\\n", millis() / 1000.0, bme.readTemperature(), bme.readHumidity(), bme.readPressure() / 100.0);
      f.close();                                   // cerrar guarda los datos
      Serial.println("fila guardada");
    } else {
      Serial.println("error al abrir /vuelo.csv");
    }
  }
}
`;
const MAV_CORE = `// MAVLink 2 hecho a mano: cabecera + carga util + CRC-16/X.25 con el CRC_EXTRA del mensaje.
HardwareSerial MAV(0);                 // UART0 libre en el ESP32-S3 (la consola va por USB)
uint8_t seq = 0;
uint16_t crcX25(uint16_t crc, uint8_t b) {
  uint8_t tmp = (b ^ (crc & 0xFF)) & 0xFF;
  tmp = (tmp ^ (tmp << 4)) & 0xFF;
  return ((crc >> 8) ^ (tmp << 8) ^ (tmp << 3) ^ (tmp >> 4)) & 0xFFFF;
}
void mavSend(uint32_t msgid, uint8_t *pl, uint8_t len, uint8_t extra) {
  uint8_t f[40];
  uint8_t i = 0;
  f[i++] = 0xFD; f[i++] = len; f[i++] = 0; f[i++] = 0;      // STX, longitud, flags
  f[i++] = seq; seq = (seq + 1) & 0xFF;
  f[i++] = 1; f[i++] = 191;                                  // sysid 1, compid 191 (ordenador de a bordo)
  f[i++] = msgid & 0xFF; f[i++] = (msgid >> 8) & 0xFF; f[i++] = (msgid >> 16) & 0xFF;
  for (uint8_t k = 0; k < len; k++) f[i++] = pl[k];
  uint16_t crc = 0xFFFF;
  for (uint8_t k = 1; k < i; k++) crc = crcX25(crc, f[k]);   // desde LEN hasta el final de la carga
  crc = crcX25(crc, extra);
  f[i++] = crc & 0xFF; f[i++] = (crc >> 8) & 0xFF;
  MAV.write(f, i);
}
void mavHeartbeat() {
  uint8_t pl[9] = {0, 0, 0, 0, 18, 8, 0, 4, 3};   // tipo 18 = controlador a bordo, autopilot 8 = ninguno, activo, MAVLink v3
  mavSend(0, pl, 9, 50);
}
void mavNamedFloat(const char *name, float v) {
  uint8_t pl[18];
  uint32_t ms = millis(), u;
  memcpy(&u, &v, 4);
  for (uint8_t k = 0; k < 4; k++) { pl[k] = (ms >> (8 * k)) & 0xFF; pl[4 + k] = (u >> (8 * k)) & 0xFF; }
  for (uint8_t k = 0; k < 10; k++) pl[8 + k] = 0;
  uint8_t n = strlen(name);
  if (n > 10) n = 10;
  for (uint8_t k = 0; k < n; k++) {
    uint8_t ch = name[k];                          // codigo ASCII de la letra
    pl[8 + k] = ch;
  }
  mavSend(251, pl, 18, 170);
}
`;
const MAV = MAV_CORE + `
unsigned long t1 = 0, t2 = 0;
void setup() {
  Serial.begin(115200);
  MAV.begin(57600, SERIAL_8N1, 4, 5);   // RX = GPIO4 (<- TELEM2 TX), TX = GPIO5 (-> TELEM2 RX)
}
void loop() {
  if (millis() - t1 >= 1000) { t1 = millis(); mavHeartbeat(); }
  if (millis() - t2 >= 500) {
    t2 = millis();
    mavNamedFloat("PRUEBA", millis() / 1000.0);
    Serial.println("enviado HEARTBEAT / NAMED_VALUE_FLOAT");
  }
}
`;
const POD = `#include <Wire.h>
#include <SPI.h>
#include <SD.h>
#include <Adafruit_BME280.h>
#include <SensirionI2cScd4x.h>
#include <PMS.h>
#include <TinyGPS++.h>
Adafruit_BME280 bme;
SensirionI2cScd4x scd;
PMS pms(Serial1);
PMS::DATA pm;
TinyGPSPlus gps;
` + MAV_CORE.replace(/^\/\/ MAVLink 2[^\n]*\n/, '// --- MAVLink 2 ---\n') + `
float cero = 0, co2 = 0, tc = 0, hum = 0, pres = 0, ias = 0, p0 = 0;
int pm1 = 0, pm25 = 0, pm10 = 0;
unsigned long t1 = 0, t2 = 0;
float leerPa() {
  Wire.requestFrom(0x28, 4);
  if (Wire.available() < 4) return 0;
  uint8_t b0 = Wire.read(), b1 = Wire.read();
  Wire.read(); Wire.read();
  uint16_t p = ((b0 & 0x3F) << 8) | b1;
  return ((p - 1638) * 2.0 / 13107.0 - 1.0) * 6894.757;
}
void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  bme.begin(0x76);
  scd.begin(Wire, 0x62);
  scd.stopPeriodicMeasurement();
  scd.startPeriodicMeasurement();
  Serial1.begin(9600, SERIAL_8N1, 18, 17);
  Serial2.begin(9600, SERIAL_8N1, 16, 15);
  MAV.begin(57600, SERIAL_8N1, 4, 5);
  SPI.begin(12, 13, 11, 10);
  bool sd = SD.begin(10);
  // mismas columnas que lee «Cargar CSV» de Mapa y viento (docs/FORMATO_CSV.md)
  if (sd) { File f = SD.open("/vuelo.csv", FILE_WRITE); f.print("t,lat,lon,alt,agl,ias,gs,hdg,T,RH,p,co2,pm1,pm25,pm10,sats,fix\\r\\n"); f.close(); }
  Serial.println(sd ? "pod listo" : "pod listo (SIN tarjeta SD)");
  delay(200);
  float s = 0;
  for (int i = 0; i < 20; i++) { s += leerPa(); delay(10); }
  cero = s / 20;                                   // offset del Pitot en reposo
  p0 = bme.readPressure() / 100.0;                 // presión en el suelo: altura con el barómetro
}
void loop() {
  while (Serial2.available()) gps.encode(Serial2.read());
  if (pms.read(pm)) { pm1 = pm.PM_AE_UG_1_0; pm25 = pm.PM_AE_UG_2_5; pm10 = pm.PM_AE_UG_10_0; }
  bool listo = false;
  scd.getDataReadyStatus(listo);
  if (listo) { uint16_t c; float t, h; scd.readMeasurement(c, t, h); co2 = c; }
  if (millis() - t1 >= 1000) {
    t1 = millis();
    mavHeartbeat();
  }
  if (millis() - t2 >= 1000) {
    t2 = millis();
    tc = bme.readTemperature(); hum = bme.readHumidity(); pres = bme.readPressure() / 100.0;
    float dp = leerPa() - cero;
    ias = sqrt(2.0 * fabs(dp) / 1.225) * 3.6;
    if (fabs(dp) < 6) ias = 0;                     // zona muerta (ruido del sensor)
    mavNamedFloat("IAS", ias);
    mavNamedFloat("CO2", co2);
    mavNamedFloat("PM25", pm25);
    mavNamedFloat("TEMP", tc);
    File f = SD.open("/vuelo.csv", FILE_APPEND);
    if (f) {
      float agl = 44330.0 * (1.0 - pow(pres / p0, 0.1903));
      int fix = gps.location.isValid() ? 1 : 0;
      f.printf("%.1f,%.6f,%.6f,%.1f,%.1f,%.1f,%.1f,%.0f,%.1f,%.0f,%.1f,%.0f,%d,%d,%d,%d,%d\\r\\n", millis() / 1000.0, gps.location.lat(), gps.location.lng(),
               gps.altitude.meters(), agl, ias, gps.speed.kmph(), gps.course.deg(), tc, hum, pres, co2, pm1, pm25, pm10, gps.satellites.value(), fix);
      f.close();
    }
    Serial.printf("IAS=%.0f km/h  alt=%.0f m  CO2=%.0f  PM2.5=%d  sat=%d  T=%.1f\\n", ias, gps.altitude.meters(), co2, pm25, gps.satellites.value(), tc);
  }
}
`;

const LIST = [
  { id: 'dron_bme280', title: 'BME280: temperatura, humedad y presión', code: BME },
  { id: 'dron_scd41', title: 'SCD41: CO₂ (I²C)', code: SCD },
  { id: 'dron_pms5003', title: 'PMS5003: partículas (UART1)', code: PMS },
  { id: 'dron_gps', title: 'GPS NEO-6M/M8N con TinyGPS++ (UART2)', code: GPS },
  { id: 'dron_pitot_i2c', title: 'Pitot MS4525DO (I²C): velocidad aerodinámica', code: PIT },
  { id: 'dron_pitot_analog', title: 'Pitot MPXV7002DP (analógico, divisor 10k/20k)', code: PITA },
  { id: 'dron_sd', title: 'Registro CSV en tarjeta microSD', code: SD },
  { id: 'dron_mavlink', title: 'Telemetría MAVLink 2 hacia la Pixhawk', code: MAV },
  { id: 'dron_pod', title: 'POD COMPLETO: sensores + SD + MAVLink', code: POD },
];
LIST.forEach(e => {
  M.EXAMPLE_LIST.push({ id: e.id, title: PRE + e.title, esp: true, code: ((c, t) => () => HDR(t) + c)(e.code, e.title) });
});
M.VTOL_IDS = LIST.map(e => e.id);

/* ---------- montajes ---------- */
const old = M.exampleCircuit;
M.exampleCircuit = function (id, bd) {
  if (!M.VTOL_IDS.includes(id)) return old(id, bd);
  if (bd === 'UNO') return null;
  const SC = root.SensCat, items = [], wires = [];
  const sk = (n) => typeof n === 'number' ? 's:GPIO' + n : 's:' + n, G = 's:GND', V5 = 's:5V', V3 = 's:3V3';
  const w = (a, b) => wires.push({ type: 'WIRE', a, b }), hl = (c, row) => `h:${c}${row || 'a'}`;
  const R = (a, b, v) => items.push({ type: 'R', a, b, v });
  const sens = (kind, col, extra) => { const d = SC.defaults(kind); items.push(Object.assign({ type: 'SENS', kind, col, r: 5, stim: d.stim, o: d.o }, extra || {})); return (dx) => hl(col + dx); };
  const I2 = (p, vcc) => { w(p(0), vcc); w(p(1), G); w(p(2), sk(9)); w(p(3), sk(8)); };
  const bme = (c) => { const p = sens('BME280', c); I2(p, V3); w(p(4), V3); w(p(5), G); };
  const scd = (c) => { const p = sens('SCD4X', c); I2(p, V3); };
  const ms = (c) => { const p = sens('MS4525DO', c); I2(p, V3); };
  const pms = (c) => { const p = sens('PMS5003', c); w(p(0), V5); w(p(1), G); w(p(3), sk(17)); w(p(4), sk(18)); };
  const gps = (c) => { const p = sens('GPS', c); w(p(0), V3); w(p(1), sk(15)); w(p(2), sk(16)); w(p(3), G); };
  const sd = (c) => { const p = sens('SDMOD', c); w(p(0), G); w(p(1), V3); w(p(2), sk(13)); w(p(3), sk(11)); w(p(4), sk(12)); w(p(5), sk(10)); };
  const pix = (c) => { const p = sens('PIXHAWK', c); w(p(1), sk(4)); w(p(2), sk(5)); w(p(3), G); };
  const env = (c) => { sens('ENV', c); };
  switch (id) {
    case 'dron_bme280': bme(3); env(30); break;
    case 'dron_scd41': scd(3); env(30); break;
    case 'dron_pms5003': pms(3); env(30); break;
    case 'dron_gps': gps(3); env(30); break;
    case 'dron_pitot_i2c': ms(3); env(30); break;
    case 'dron_pitot_analog': { const p = sens('MPXV7002DP', 3); w(p(0), V5); w(p(1), G); w(p(2), hl(7)); R(hl(7, 'd'), hl(11, 'd'), '10k'); w(hl(11), sk(1)); R(hl(11, 'c'), hl(15, 'c'), '20k'); w(hl(15), G); env(30); break; }
    case 'dron_sd': sd(3); bme(14); env(36); break;
    case 'dron_mavlink': pix(3); env(30); break;
    case 'dron_pod': pix(2); bme(9); scd(17); ms(23); pms(30); gps(38); sd(46); env(55); break;
    default: return null;
  }
  return { items: items.concat(wires) };
};
})(typeof window !== 'undefined' ? window : globalThis);
