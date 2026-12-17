# Formato del CSV de vuelo para «Mapa y viento»

Ficha para grabar vuelos reales (o generados) y abrirlos en el mapa de contaminación y viento de DIGITAL-SIM.

Autor: José Luis Guerrero Marín · DIGITAL-SIM · Equipos Microprogramables

## Dónde se abre

- **Visor en blanco:** https://nutshell-electronica.github.io/digital-sim/visor.html (también se descarga desde «🗺 Mapa y viento» → «⬇ Visor en blanco»). Pulsa «📂 Cargar CSV» o arrastra el archivo a la página. Funciona sin internet una vez descargado.
- **Dentro de DIGITAL-SIM:** abre el simulador con `?dron=1`, y en el panel «▤ Datos» pulsa «📂 Cargar CSV». El vuelo sustituye al registro, que queda en pausa, y desde ahí van «🗺 Mapa y viento», «⬇ Informe PDF» y las gráficas.
- **Archivo de prueba:** [`ejemplos/vuelo_pod_ejemplo.csv`](../ejemplos/vuelo_pod_ejemplo.csv). Es un vuelo **generado** con los defectos de los sensores reales (ver más abajo).

## Reglas del archivo

- Primera fila (sin contar comentarios): cabeceras. El orden de las columnas da igual y las que no se conocen se ignoran.
- Separador `,` con punto decimal (lo normal en un microcontrolador) o `;` con coma decimal (lo que exporta DIGITAL-SIM y abre bien Excel en español).
- Las líneas que empiezan por `#` son comentarios (útiles para apuntar el firmware, la fecha o el sitio).
- Casilla vacía = sin dato. Sin GPS válido deja `lat` y `lon` vacías o a 0 y `fix` a 0.
- Una fila por segundo. Se admiten más, pero el análisis está pensado para 1 Hz.

## Columnas

| Clave | Unidad | Obligatoria | Qué es y de dónde sale |
|---|---|---|---|
| `t` | s | recomendable | Tiempo desde el arranque (`millis()/1000`). Si falta, se supone una fila por segundo. También vale una hora `hh:mm:ss` o fecha ISO |
| `lat`, `lon` | grados | **sí** | Posición del GPS (7 decimales ≈ 1 cm; con 5 ya va bien) |
| `agl` | m | **sí** (o `alt`) | Altura sobre el despegue. Mejor con el barómetro (BME280) que con el GPS |
| `alt` | m | no | Altitud del GPS sobre el nivel del mar. Si no hay `agl`, se usa `alt` menos la del despegue |
| `pm25` | µg/m³ | **sí** (una de las cuatro) | PM2,5 del PMS5003 (valores «atmosféricos», `PM_AE_UG_2_5`) |
| `pm10`, `pm1` | µg/m³ | no | PM10 y PM1 del PMS5003 |
| `co2` | ppm | no | CO₂ del SCD41 (lento: ver avisos) |
| `ias` | km/h | para el viento | Velocidad indicada del Pitot. El visor la pasa a TAS con `p` y `T` |
| `tas` | km/h | no | Velocidad verdadera, si la da la controladora. Si está, se usa en vez de `ias` |
| `gs` | km/h | para el viento | Velocidad sobre el suelo del GPS (`gps.speed.kmph()`) |
| `hdg` | ° | para el viento | **Derrota** del GPS (`gps.course.deg()`), no el rumbo de la brújula. Si faltan `gs` o `hdg` se calculan con las posiciones, con más ruido |
| `T` | °C | recomendable | Temperatura del BME280 (para la densidad del aire) |
| `p` | hPa | recomendable | Presión del BME280 (si viene en Pa se detecta sola) |
| `RH` | % | no | Humedad relativa |
| `vz` | m/s | no | Velocidad vertical (se descuenta de la TAS) |
| `sats`, `fix` | – | no | Satélites y 1/0 según haya posición válida |
| `pit`, `rol` | ° | no | Cabeceo y alabeo |
| `bv`, `bi`, `bat` | V, A, % | no | Batería |
| `ws`, `wd` | m/s, ° | no | Viento «de verdad» (de una estación o del simulador) para compararlo con el estimado |
| `ph`, `scn` | texto | no | Fase del vuelo y escenario. Si `scn` contiene «incendio», el mapa usa el foco lineal |

También se entienden las cabeceras que exporta DIGITAL-SIM («latitud (°)», «PM2,5 (µg/m³)»…), el formato antiguo del pod (`t_s`, `ias_kmh`, `temp_C`, `pres_hPa`…) y nombres en inglés (`latitude`, `airspeed`, `groundspeed`, `course`…). Si una velocidad viene en m/s y la cabecera lo dice (`gs (m/s)` o `gs_ms`), se convierte.

Ejemplo mínimo:

```
# pod eXploraVTOL · firmware pod_esp32 1.0
t,lat,lon,alt,agl,ias,gs,hdg,T,RH,p,co2,pm1,pm25,pm10,sats,fix
61.0,37.9178420,-3.7119310,572.4,60.3,72.1,90.4,21,13.83,61.3,945.12,436,4,6,8,14,1
62.0,37.9180160,-3.7118350,572.6,60.1,71.8,90.6,23,13.84,61.2,945.13,436,4,6,7,14,1
```

## Qué hay que hacer en vuelo para que salga bien

1. **Vuelta de calibración** al principio: un giro completo (360°) a velocidad y altura constantes. De ahí salen el viento y el error del Pitot.
2. **Pasadas transversales al viento**, a sotavento del foco que se busca, a varias distancias y al menos dos alturas. Mejor en un sentido y en el contrario (sirve para ajustar el retardo).
3. Velocidad constante en cada pasada y giros amplios entre ellas.

## Avisos de los sensores reales

- **Retardo del PMS5003.** Da la medida con unos segundos de retraso (aire que recorre el tubo, ventilador y promedio interno). A 25 m/s, cada segundo son 25 m. En el mapa, el desplegable «Retardo del PM» lo corrige: sube el valor hasta que las pasadas de ida y las de vuelta pongan el máximo en el mismo sitio. En el vuelo de ejemplo, sin corregir el foco sale a unos 220 m del real, y con 3 s sale a unos 60 m.
- **Toma de aire del PMS.** A 90 km/h el aire de frente y el chorro de las hélices alteran lo que entra. Ponlo en una caja con la entrada lateral y lejos de las hélices. Con humedad por encima del 70 % da lecturas altas (las gotas cuentan como partículas).
- **CO₂ del SCD41.** Mide cada 5 s y tarda alrededor de un minuto en llegar al valor real. En vuelo rápido el penacho sale borrado: úsalo como fondo, no para localizar el foco.
- **Pitot.** Necesita cero al arrancar (quieto y sin viento). El visor calcula además un factor de corrección con la vuelta completa. En multirrotor (sin Pitot útil) el viento no se puede estimar así: usa el viento de la controladora o de una estación.
- **GPS.** A 1 Hz basta; a 5 Hz las derrotas en los giros salen más limpias. Espera al fix antes de despegar.

## Firmware

- [`ejemplos/pod_esp32/pod_esp32.ino`](../ejemplos/pod_esp32/pod_esp32.ino): pod completo para ESP32-S3 (BME280, SCD41, MS4525DO, PMS5003, GPS y microSD) que graba exactamente estas columnas, un archivo `vuelo_NNN.csv` por encendido. **No está compilado ni probado en una placa todavía.**
- El ejemplo «POD COMPLETO» del simulador (protoboard → ESP32-S3) graba ya las mismas columnas en `/vuelo.csv` de la tarjeta virtual: se descarga con «⬇ SD» y se abre en el visor.
- Alternativa con controladora ArduPilot o PX4: la posición, la velocidad aerodinámica y la actitud salen de la controladora por MAVLink, y el pod solo añade partículas y CO₂. Hay que convertir su registro a estas columnas.

## Legalidad

Volar cerca de un incendio real está prohibido para particulares: el espacio aéreo queda reservado a los medios de extinción. Para practicar, usa humo controlado (bengalas de humo o una quema autorizada) en una zona y una categoría de vuelo permitidas por AESA.

## Generar vuelos de prueba

[`ejemplos/generar_vuelo_ejemplo.py`](../ejemplos/generar_vuelo_ejemplo.py) crea un vuelo con viento y foco conocidos y con los defectos de los sensores: retardo del PMS (2,5 s más una respuesta de 1,2 s), CO₂ lento, Pitot un 4,5 % bajo, ruido del GPS y alguna fila perdida. Cambia el viento, el foco o el plan de vuelo arriba del archivo y ejecuta `python3 generar_vuelo_ejemplo.py salida.csv`.
