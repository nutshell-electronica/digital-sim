/* =====================================================================================
   Pod de sensores del dron · registro CSV para «Mapa y viento» de DIGITAL-SIM
   José Luis Guerrero Marín · DIGITAL-SIM · Equipos Microprogramables

   Placa: ESP32-S3 DevKitC-1. Graba una fila por segundo en la microSD con las columnas
   de docs/FORMATO_CSV.md. El archivo se abre tal cual con «📂 Cargar CSV» en el visor.

   Montaje (el mismo que el ejemplo «POD COMPLETO» del simulador):
     I²C  SDA GPIO8 · SCL GPIO9 ........ BME280 (0x76), SCD41 (0x62), Pitot MS4525DO (0x28)
     UART1 RX GPIO18 · TX GPIO17 ....... PMS5003 (5 V; señales a 3,3 V)
     UART2 RX GPIO16 · TX GPIO15 ....... GPS NEO-M8N (configúralo a 5 Hz si puedes)
     SPI  SCK 12 · MISO 13 · MOSI 11 · CS 10 .... microSD
   Bibliotecas (Gestor de bibliotecas de Arduino): Adafruit BME280, Sensirion I2C SCD4x (1.x),
   PMS Library (Mariusz Kacki), TinyGPSPlus (Mikal Hart).

   Notas de montaje para que los datos sirvan:
   · La toma del PMS5003 fuera del chorro de las hélices y protegida del aire de frente.
   · El Pitot alineado con el eje del avión y lejos de la hélice. Se pone a cero al arrancar,
     así que enciende el pod quieto y sin viento sobre la sonda.
   · El tubo del Pitot y el sensor, a la sombra: el MS4525DO deriva con la temperatura.
   · El GPS con vista despejada del cielo; espera al «fix» antes de despegar.
   ===================================================================================== */
#include <Wire.h>
#include <SPI.h>
#include <SD.h>
#include <Adafruit_BME280.h>
#include <SensirionI2cScd4x.h>
#include <PMS.h>
#include <TinyGPS++.h>

Adafruit_BME280 bme;
SensirionI2cScd4x scd;
HardwareSerial &serPMS = Serial1, &serGPS = Serial2;
PMS pms(serPMS);
PMS::DATA pm;
TinyGPSPlus gps;

char ruta[24] = "/vuelo_000.csv";
bool hayTarjeta = false;
float ceroPitot = 0, p0 = 0, co2 = NAN;
int pm1 = -1, pm25 = -1, pm10 = -1;
unsigned long tPm = 0, tFila = 0;

/* Pitot MS4525DO, rango ±1 psi (tipo A): presión diferencial en Pa, o NAN si la lectura no vale */
float pitotPa() {
  if (Wire.requestFrom(0x28, 4) < 4) return NAN;
  uint8_t b0 = Wire.read(), b1 = Wire.read(); Wire.read(); Wire.read();
  if ((b0 >> 6) != 0) return NAN;                       // estado ≠ 0: dato viejo o fallo
  uint16_t c = ((b0 & 0x3F) << 8) | b1;
  float psi = (c - 1638.3f) * 2.0f / 13106.4f - 1.0f;     // 10 %…90 % de la escala = −1…+1 psi
  return psi * 6894.757f;
}

void nuevoArchivo() {
  for (int n = 1; n < 1000; n++) { snprintf(ruta, sizeof ruta, "/vuelo_%03d.csv", n); if (!SD.exists(ruta)) break; }
  File f = SD.open(ruta, FILE_WRITE); if (!f) { hayTarjeta = false; return; }
  f.print("# pod eXploraVTOL · firmware pod_esp32 1.0\r\n");
  f.print("t,lat,lon,alt,agl,ias,gs,hdg,T,RH,p,co2,pm1,pm25,pm10,sats,fix\r\n");
  f.close();
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9); Wire.setClock(100000);
  if (!bme.begin(0x76)) Serial.println("¡No encuentro el BME280!");
  scd.begin(Wire, 0x62); scd.stopPeriodicMeasurement(); delay(500); scd.startPeriodicMeasurement();
  serPMS.begin(9600, SERIAL_8N1, 18, 17); pms.activeMode();
  serGPS.begin(9600, SERIAL_8N1, 16, 15);
  SPI.begin(12, 13, 11, 10);
  hayTarjeta = SD.begin(10);
  if (hayTarjeta) nuevoArchivo();
  Serial.println(hayTarjeta ? String("Grabando en ") + ruta : String("SIN tarjeta SD: solo monitor serie"));
  delay(300);
  float s = 0; int n = 0;                                 // cero del Pitot (quieto y sin viento)
  for (int i = 0; i < 50; i++) { float v = pitotPa(); if (!isnan(v)) { s += v; n++; } delay(10); }
  ceroPitot = n ? s / n : 0;
  float q = 0; for (int i = 0; i < 10; i++) { q += bme.readPressure() / 100.0f; delay(20); }
  p0 = q / 10;                                            // presión en el suelo: referencia de la altura
}

/* escribe un número o deja la casilla vacía si no hay dato */
void campo(File &f, float v, int dec) { if (!isnan(v)) f.print(v, dec); f.print(','); }

void loop() {
  while (serGPS.available()) gps.encode(serGPS.read());
  if (pms.read(pm)) { pm1 = pm.PM_AE_UG_1_0; pm25 = pm.PM_AE_UG_2_5; pm10 = pm.PM_AE_UG_10_0; tPm = millis(); }
  bool listo = false;
  if (scd.getDataReadyStatus(listo) == 0 && listo) { uint16_t c; float t, h; if (scd.readMeasurement(c, t, h) == 0 && c) co2 = c; }

  if (millis() - tFila < 1000) return;
  tFila += 1000; if (millis() - tFila > 1000) tFila = millis();

  float T = bme.readTemperature(), RH = bme.readHumidity(), p = bme.readPressure() / 100.0f;
  float agl = 44330.0f * (1.0f - pow(p / p0, 0.1903f));  // altura sobre el despegue (barómetro)
  float dp = pitotPa() - ceroPitot;
  float ias = isnan(dp) ? NAN : sqrt(2.0f * fabs(dp) / 1.225f) * 3.6f;   // IAS en km/h (el visor la corrige con la densidad)
  if (!isnan(ias) && fabs(dp) < 6) ias = 0;               // zona muerta: ruido del sensor
  bool fix = gps.location.isValid() && gps.location.age() < 2000;
  bool pmOk = millis() - tPm < 3000;

  if (hayTarjeta) {
    File f = SD.open(ruta, FILE_APPEND);                  // abrir y cerrar cada segundo: si se corta la batería, se pierde como mucho una fila
    if (f) {
      f.print(millis() / 1000.0, 1); f.print(',');
      if (fix) { f.print(gps.location.lat(), 7); f.print(','); f.print(gps.location.lng(), 7); f.print(','); } else f.print(",,");
      campo(f, gps.altitude.isValid() ? gps.altitude.meters() : NAN, 1);
      campo(f, agl, 1); campo(f, ias, 1);
      campo(f, gps.speed.isValid() ? gps.speed.kmph() : NAN, 1);
      campo(f, gps.course.isValid() ? gps.course.deg() : NAN, 0);   // derrota (rumbo sobre el suelo), no la brújula
      campo(f, T, 2); campo(f, RH, 1); campo(f, p, 2); campo(f, co2, 0);
      campo(f, pmOk ? pm1 : NAN, 0); campo(f, pmOk ? pm25 : NAN, 0); campo(f, pmOk ? pm10 : NAN, 0);
      f.print(gps.satellites.value()); f.print(','); f.print(fix ? 1 : 0); f.print("\r\n");
      f.close();
    }
  }
  Serial.printf("t=%.0f s  fix=%d sat=%d  h=%.0f m  IAS=%.0f km/h  GS=%.0f km/h  PM2.5=%d  CO2=%.0f\n", millis() / 1000.0, fix, (int)gps.satellites.value(),
                agl, ias, gps.speed.kmph(), pm25, co2);
}
