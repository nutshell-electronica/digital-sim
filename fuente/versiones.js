/* Historial de versiones de DIGITAL-SIM: una entrada por sesión de trabajo, la más reciente primero.
   Se muestra en «Ayuda → Novedades» (sección 14 de la guía) y en la pantalla de inicio.
   Para una sesión nueva: añade una entrada al principio de LISTA y sube ACTUAL. */
(function (root) {
'use strict';
const LISTA = [
  { v: '1.7.2', fecha: '18 de diciembre de 2026', titulo: 'Ejemplos agrupados por tema', items: [
    'Ejemplos del editor de Arduino / ESP32 ordenados en 9 grupos (Primeros pasos, Sensores y entradas, Actuadores y sonido, Monitor serie y texto, Pantallas y displays, Buses I²C y SPI, Interrupciones, temporizadores y memoria, WiFi y Proyecto dron eXploraVTOL), cada uno con su fondo suave y numeración «grupo.n» (por ejemplo, 5.4 · Display de 7 segmentos).',
    'El ejemplo de Preferences (contador de arranques del ESP32) ya no aparece dentro del grupo del dron: ahora está en «Interrupciones, temporizadores y memoria», junto a la EEPROM.'] },
  { v: '1.7.1', fecha: '18 de diciembre de 2026', titulo: 'Mapa y viento: flechas con el viento de cada zona', items: [
    'Mapa y viento: cada flecha muestra el viento estimado cerca de ella, no una copia del viento medio. En cada punto de la traza se ajusta |Vsuelo − W| = TAS con las muestras de ±6 s, anclado suavemente a la media: en los giros salen las dos componentes y en los tramos rectos la de cara o cola. Así se ven las rachas y las roladas. Lejos de la traza las flechas, tenues, repiten la media.',
    'Probado con un vuelo de SANT·SIM con el nuevo viento real del incendio: frente al viento verdadero promediado en 12 s, el error baja de 2,3 m/s (un único vector) a 1,5 m/s (viento local).'] },
  { v: '1.7', fecha: '17 de diciembre de 2026 (noche)', titulo: 'Vuelos reales: cargar el CSV del pod', items: [
    'Vuelos reales: botón «📂 Cargar CSV» en el panel «▤ Datos». Abre el archivo que graba el pod en la microSD (o cualquier CSV con lat, lon y partículas) y lo muestra en las gráficas, el informe PDF y «🗺 Mapa y viento». El registro queda en pausa para no mezclarlo con la simulación.',
    'Visor en blanco: la página de Mapa y viento sin datos, con «📂 Cargar CSV» y arrastrar y soltar. Se descarga desde el mapa («⬇ Visor en blanco») y está en la web como visor.html.',
    'Mapa y viento: nuevo desplegable «Retardo del PM» para corregir lo que tarda el PMS5003 en dar la medida. En el vuelo de ejemplo, el foco pasa de salir a unos 220 m del real a unos 60 m.',
    'El ejemplo «POD COMPLETO» graba en la SD las mismas columnas que lee el visor (t, lat, lon, alt, agl, ias, gs, hdg, T, RH, p, co2, pm1, pm25, pm10, sats, fix).',
    'Nuevos en el repositorio: ficha del formato (docs/FORMATO_CSV.md), firmware del pod para ESP32-S3 (ejemplos/pod_esp32) y un vuelo de ejemplo generado con los defectos de los sensores reales.'] },
  { v: '1.6.2', fecha: '17 de diciembre de 2026 (noche)', titulo: 'Mapa y viento: ya no sale en blanco al reabrirlo', items: [
    'Mapa y viento: al cerrarlo y volver a abrirlo salía en blanco (sin botones ni nada) en Chrome. Ahora se crea de nuevo cada vez que se abre.',
    'Mapa y viento: la primera vez que se abría, los gráficos salían estirados hasta que se tocaba un desplegable (al aparecer la barra de desplazamiento cambiaba el ancho). Ahora se redibujan solos cuando cambia el ancho.'] },
  { v: '1.6.1', fecha: '17 de diciembre de 2026 (noche)', titulo: 'El registro en vivo sigue grabando en segundo plano', items: [
    'Con SANT·SIM en vivo, el registro ya no se detiene cuando vuelves a la pestaña del simulador de vuelo: cada muestra se graba al llegar el paquete, aunque esta pestaña esté oculta. Antes el navegador paraba esta pestaña, no se grababa nada y, al volver, el vuelo quedaba partido en dos (el mapa enseñaba un trozo casi vacío).',
    'El registro en vivo usa el tiempo de vuelo de SANT·SIM (una muestra por segundo de vuelo) y ya no se vacía si se reinicia la simulación de la placa; solo «Borrar» lo vacía.',
    'El indicador «Viento est.» del panel usa solo el último vuelo, como el mapa.'] },
  { v: '1.6', fecha: '17 de diciembre de 2026 (noche)', titulo: 'Foco lineal para el incendio forestal', items: [
    'Mapa de contaminación: nuevo «Tipo de foco» con foco lineal (frente de fuego). Busca el centro, la longitud (100 m a 1 km), la altura del humo y un giro de hasta 30° respecto a la perpendicular al viento, y lo dibuja como una línea con su cono.',
    'En «Automático» usa el foco lineal con los vuelos del nuevo escenario «Incendio forestal» de SANT·SIM y el puntual en los demás.'
  ] },
  { v: '1.5', fecha: '17 de diciembre de 2026 (tarde)', titulo: 'Mapa en vivo y viento más fiable', items: [
    'Mapa de contaminación: se actualiza en vivo mientras está abierto y separa los vuelos del registro (reinicios, cambio de escenario o saltos de posición) con un desplegable «Vuelo»; antes los mezclaba y el mapa salía casi vacío.',
    'Viento: usa la velocidad y el rumbo sobre el suelo que da el GPS y la velocidad aérea (TAS) del simulador de vuelo, sin depender del reloj del registro; descarta giros que dan un viento más rápido que el dron (como los 163 km/h).',
    'Mapa más visual: rampa de color amarillo-naranja-rojo-granate, escala lineal o raíz (para el humo disperso) y flechas azules del viento sobre todo el mapa.'
  ] },
  { v: '1.4', fecha: '17 de diciembre de 2026', titulo: 'Viento y mapa de contaminación del dron', items: [
    'Estimación del viento con los giros del dron: GPS (velocidad sobre el suelo) + Pitot (velocidad en el aire); indicador «Viento est.» en el panel de datos.',
    'Botón «🗺 Mapa y viento» en el panel de datos: página HTML descargable con desplegable de objeto de estudio (PM2,5, PM10, PM1, CO₂, temperatura, humedad), capas de altura, cuadrícula ajustada a la traza GPS, perfil vertical, corte a lo largo del viento y celdas más cargadas.',
    'Origen probable del penacho de humo o contaminación (foco, zona probable y cono) con un modelo gaussiano ajustado a las medidas.',
    'Nueva fuente del entorno de vuelo: «Prospección con viento», con vuelta de calibración y pasadas a 45 y 90 m sobre un penacho, y viento configurable.'
  ] },
  { v: '1.3', fecha: '11 de diciembre de 2026', titulo: 'Historial de versiones y nuevas placas', items: [
    'Historial de versiones dentro de la ayuda (esta sección) y número de versión en la pantalla de inicio.',
    'Nueva placa: Arduino Nano V3 (mismo micro que el UNO, con A6 y A7 solo analógicas); los ejemplos del UNO funcionan en ella.',
    'Programación por bloques (botón «🧩 Bloques»): salida, entrada, control, matemáticas, variables y monitor serie; genera C++ legible que se simula y se puede seguir editando como texto.',
    'Botones de la placa funcionales: RESET del UNO y del Nano y RST del ESP32-S3 reinician el programa; BOOT del ESP32-S3 actúa sobre el GPIO0 (digitalRead e interrupciones).',
    'Autocorrección de prácticas: botón «✔ Comprobar» que revisa tabla de verdad, esquema, contadores, protoboard y programa contra el enunciado y explica qué corregir (sin nota).',
    'Guía revisada: la sección «Límites del simulador» estaba desfasada (decía que no había I²C ni interrupciones).'
  ] },
  { v: '1.2', fecha: '10 y 11 de diciembre de 2026 (noche)', titulo: 'Displays, IoT y herramientas de taller', items: [
    'Tira y anillos NeoPixel (WS2812) con la librería Adafruit_NeoPixel; avisa si mandas datos de 3,3 V a una tira de 5 V.',
    'Pantallas LCD I²C de 16×2 y 20×4 a tamaño real, con contraste, caracteres propios y dirección 0x27/0x3F.',
    'Encoder rotativo KY-040 con su secuencia en cuadratura y pulsador.',
    'Relojes DS1307 y DS3231 con RTClib, con pila o sin pila (sin poner en hora); el DS1307 no funciona a 3,3 V.',
    'Resaltado de la red bajo el ratón (agujeros, pines y cables conectados entre sí) con su tensión.',
    'Lista de materiales de la protoboard (Archivo), para copiar o descargar en CSV; también sale en el informe.',
    'PWM ledc y temporizadores por interrupción del ESP32 (núcleos 2.x y 3.x), TimerOne en el UNO y Ticker.',
    'Compartir el proyecto entero en un enlace (Archivo → Compartir por enlace…), sin subirlo a ningún servidor.',
    'Exportar el analizador lógico a VCD para abrirlo con PulseView o GTKWave.',
    'Varias pestañas en el programa (.h con #include, .ino y .cpp), como en el IDE de Arduino.',
    'WiFi y MQTT virtuales en el ESP32: router del aula configurable, bróker con panel para ver y publicar mensajes.',
    'Servidor web del ESP32 (WebServer) con un navegador en el panel: enlaces, formularios, redirecciones y fetch().',
    'Ejemplos nuevos 39 a 46 con su montaje en la protoboard.',
    'Corregido: prototipos de funciones, const char*, char texto[] = "…", PROGMEM, cadenas R"(…)", casts con índice, «//» dentro de una cadena, millis()/1000 con decimales, pull-ups de la OLED a GND y cables de los ejemplos sin color.'
  ] },
  { v: '1.1', fecha: '10 de diciembre de 2026', titulo: 'Programación de la placa más completa', items: [
    'Monitor serie con entrada (Serial.read, parseInt, readStringUntil…) y ajuste de línea.',
    'Interrupciones con attachInterrupt, EEPROM en el UNO y EEPROM/Preferences en el ESP32.',
    'Deshacer y rehacer (Ctrl+Z / Ctrl+Y) en el esquema lógico y en la protoboard, hasta 100 pasos.',
    'char como número (\'a\' vale 97), shiftOut/shiftIn con los registros 74HC595 y 74HC165, y display de 7 segmentos con la placa.',
    'Teclado matricial 4×4 con la librería Keypad (barrido real) y arrays de dos dimensiones.',
    'Display de 4 dígitos multiplexado con persistencia de la visión.',
    'Depurador por líneas: puntos de ruptura, paso a paso, paso por encima, salir de la función y ventana de variables.',
    'Corregido: analogRead no funcionaba en algunos programas.'
  ] },
  { v: '1.0', fecha: 'antes del 10 de diciembre de 2026', titulo: 'Versión de partida', items: [
    'Tablas de verdad y mapas de Karnaugh, esquema lógico, protoboard de 830 puntos con fuente MB102, instrumentos y analizador lógico.',
    'Arduino UNO y ESP32-S3 con sensores y actuadores (I²C y SPI incluidos), PLD (PROM, PLA, PAL, GAL), FPGA Alhambra II, prácticas P1.1–P10.1, informe de práctica y pod del dron eXploraVTOL.'
  ] }
];
root.Versiones = { ACTUAL: LISTA[0].v, LISTA };
})(typeof window !== 'undefined' ? window : globalThis);
