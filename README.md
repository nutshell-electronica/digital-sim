# DIGITAL-SIM

Simulador todo en uno para el módulo **Equipos Microprogramables** (FP, Electrónica). Es un único archivo HTML que funciona sin instalar nada ni conectarse a internet.

**Pruébalo:** https://nutshell-electronica.github.io/digital-sim/

Autor: José Luis Guerrero Marín.

![Pantalla de inicio](docs/img/00-inicio.png)

Al abrirlo, la pantalla de inicio muestra un contador de 4 bits animado con su analizador lógico y su display, y ofrece dos caminos: **Modo libre** o **Prácticas EMI**.

![Prácticas](docs/img/00-practicas.png)

## Qué incluye

| Pestaña | Sustituye a | Para qué sirve |
|---|---|---|
| 1 · Tablas y Karnaugh | Logisim | Tabla de verdad, mapa de Karnaugh, simplificación y circuito |
| 2 · Esquema lógico | SimulIDE | Puertas, biestables e integrados 74xx con su patillaje, cronograma, sonda y analizador |
| 3 · Protoboard | Tinkercad | Protoboard de 830 puntos, fuente MB102, multímetro, sonda lógica, analizador de 8 canales y placas Arduino UNO / ESP32-S3 DevKitC-1 con su programa |
| 4 · FPGA Alhambra II | Icestudio | Diseño con puertas, asignación de pines y placa virtual |
| 5 · Informe | — | Informe de la práctica con tus capturas y medidas |

Las prácticas P1.1–P10.1 se abren **vacías**: el alumno monta el circuito desde cero. El simulador ayuda, pero permite equivocarse (cortocircuitos, LED sin resistencia, tensiones excesivas) y lo marca con una llama y la causa del fallo. También hay un **modo libre** sin enunciado.

## Capturas

### Esquema lógico con cronograma
![Esquema lógico](docs/img/03-esquema.png)

### Protoboard con Arduino y editor de código
Al seleccionar la placa, el panel derecho muestra el programa con colores de Arduino, autocompletado, ejemplos precargados, monitor serie y LCD virtual.

![Protoboard y Arduino](docs/img/04-protoboard-arduino.png)

### Alhambra II
![Alhambra II](docs/img/05-alhambra.png)

### Enunciado de cada práctica
![Enunciado](docs/img/01-enunciado.png)

## Uso

1. Abre la web (o descarga `index.html` y ábrelo con cualquier navegador moderno).
2. Elige una práctica en **Prácticas…** o el modo libre.
3. **Compartir por enlace** (Archivo → Compartir por enlace…): el proyecto entero, sin el informe, va comprimido dentro del enlace; no se sube a ningún servidor.
4. **Placas**: Arduino UNO, Arduino Nano y ESP32-S3 DevKitC-1.
5. **Bloques**: el botón «🧩 Bloques» sobre el código permite programar la placa arrastrando bloques; el C++ generado se simula y se puede seguir editando como texto.
6. **Pestañas del programa**: el botón «＋» sobre el código crea pestañas `.h` (se incluyen con `#include "nombre.h"`), `.ino` o `.cpp` (se añaden al final), como en el IDE de Arduino.
7. **WiFi y MQTT (ESP32)**: router y bróker virtuales del aula; el panel «WiFi y MQTT» cambia la red y la cobertura, muestra lo que publica la placa y le envía mensajes (ejemplo 8.1); con `WebServer` su navegador abre la página que sirve la placa (ejemplo 8.2).
8. Atajos: `Alt+1…5` cambian de pestaña, `R` gira, `Supr` borra, `Ctrl+Z` deshace y `Ctrl+Y` rehace (esquema y protoboard, hasta 100 pasos), `F1` abre la guía.

El trabajo se autoguarda en el navegador. Para conservarlo, guárdalo en un archivo desde el menú **Archivo**.

## Vuelos reales del dron

El mapa de contaminación y viento también abre vuelos reales. El pod del dron (ESP32-S3 con BME280, SCD41, Pitot MS4525DO, PMS5003, GPS y microSD) graba un CSV por segundo, y ese archivo se carga con «📂 Cargar CSV»:

- en el **visor en blanco**, https://nutshell-electronica.github.io/digital-sim/visor.html (funciona sin internet una vez descargado);
- o en DIGITAL-SIM, con `?dron=1` → panel «▤ Datos» → «📂 Cargar CSV».

Columnas, avisos de los sensores y cómo volar para que salga bien: [docs/FORMATO_CSV.md](docs/FORMATO_CSV.md). Firmware del pod: [ejemplos/pod_esp32](ejemplos/pod_esp32/pod_esp32.ino). Vuelo de prueba generado: [ejemplos/vuelo_pod_ejemplo.csv](ejemplos/vuelo_pod_ejemplo.csv).

## Versiones

Lo añadido en cada sesión está en [CHANGELOG.md](CHANGELOG.md) y, dentro del simulador, en **Ayuda → Novedades**.

## Limitaciones

- El código de Arduino/ESP32 es un **subconjunto de C++**: variables, funciones, `if/for/while`, `millis`, `delay`, `pinMode`, `digitalRead/Write`, `analogRead/Write`, `Serial` (con entrada desde el monitor: `read`, `parseInt`, `readString`…), `attachInterrupt`, `EEPROM` y `Preferences` (persisten en el proyecto), `char` como número (`c - 'a'`, `toupper`, `isDigit`…), `shiftOut`/`shiftIn` con los registros 74HC595 y 74HC165, arrays de dos dimensiones, teclado 4×4 con la librería `Keypad`, tiras y anillos NeoPixel (`Adafruit_NeoPixel`), LCD 16×2 y 20×4 I²C montadas en el bus (`LiquidCrystal_I2C`), encoder rotativo KY-040, relojes DS1307 y DS3231 (`RTClib`, `DateTime`), PWM `ledc` y temporizadores del ESP32 (`timerBegin`, `Ticker`) y `TimerOne` en el UNO, displays de 7 segmentos de 1 y 4 dígitos (multiplexado, con persistencia de la visión), `sprintf` y `LiquidCrystal`. Tiene **depurador por líneas** (🐞 Depurar): puntos de ruptura con clic en el número de línea, paso a paso, paso por encima, salir de la función y ventana de variables locales y globales. I²C y SPI se emulan a nivel de librería, sin temporización de bits. Las rutinas de interrupción se ejecutan enteras, sin ceder el control.
- Es un simulador pedagógico de paso fijo, no SPICE: no sustituye a la medida en el banco.
- La Alhambra II se dibuja a partir de la serigrafía de la placa, no es una copia exacta.

## Estructura del repositorio

- `index.html`: el simulador completo (lo que sirve GitHub Pages).
- `fuente/`: código fuente por módulos; `python3 build.py` los concatena en un solo HTML (ajusta las rutas del script a tu copia).
- `visor.html`: el visor en blanco de Mapa y viento (se regenera desde el simulador: `VT.mapHtml(App, [], { blank: 1 })`).
- `docs/img/`: capturas. `docs/FORMATO_CSV.md`: formato de los vuelos reales.
- `ejemplos/`: firmware del pod, vuelo de ejemplo y su generador.

## Datos de referencia

Pines de la Alhambra II verificados con la documentación de FPGAwars/Icestudio (pinout.json).
