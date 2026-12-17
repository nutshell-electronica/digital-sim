"""Genera un vuelo de prospección del pod con aspecto real (CSV como el que grabaría el firmware del ESP32).
Uso: python3 vuelo.py salida.csv"""
import math, random, sys
random.seed(7)
D = math.pi / 180
LAT0, LON0, ELEV = 37.91840, -3.71260, 512.0          # despegue (campo abierto ficticio)
K = 111320 * math.cos(LAT0 * D)
WS, WD = 5.2, 250.0                                    # viento real: m/s y de dónde viene
wx, wy = -WS * math.sin(WD * D), -WS * math.cos(WD * D)  # hacia dónde sopla (x este, y norte)
ux, uy = wx / WS, wy / WS                              # unitario a favor del viento
vx_, vy_ = -uy, ux                                     # perpendicular
SRC = (-380 * ux + 60 * vx_, -380 * uy + 60 * vy_)    # foco: 380 m a barlovento del despegue
HS, Q = 18.0, 4.5e6                                    # altura efectiva de emisión, intensidad (unidades arbitrarias)
TAS, KPIT = 22.0, 0.955                                # velocidad aerodinámica y error del Pitot (mide un 4,5 % de menos)

def conc(x, y, z, t):
    dx, dy = x - SRC[0], y - SRC[1]
    mea = 0.10 * math.sin(t / 37.0) + 0.06 * math.sin(t / 11.0)      # meandro del penacho
    a, c = math.cos(mea), math.sin(mea)
    xd = dx * (ux * a - vx_ * c) + dy * (uy * a - vy_ * c); yd = dx * (vx_ * a + ux * c) + dy * (vy_ * a + uy * c)
    if xd < 5: return 0.0
    sy = 0.08 * xd / math.sqrt(1 + 0.0001 * xd); sz = 0.06 * xd / math.sqrt(1 + 0.0015 * xd)
    return Q / (2 * math.pi * WS * sy * sz) * math.exp(-yd * yd / (2 * sy * sy)) * (math.exp(-(z - HS) ** 2 / (2 * sz * sz)) + math.exp(-(z + HS) ** 2 / (2 * sz * sz)))

# plan de vuelo en ejes del viento (a: a favor del viento desde el foco, c: transversal)
def P(a, c): return (SRC[0] + a * ux + c * vx_, SRC[1] + a * uy + c * vy_)
legs = []
for i, (a, z) in enumerate([(160, 45), (280, 45), (420, 45), (420, 90), (280, 90), (160, 90)]):
    c0, c1 = (-260, 260) if i % 2 == 0 else (260, -260)
    legs += [(P(a, c0), z), (P(a, c1), z)]

dt, t = 0.1, 0.0
x = y = 0.0; z = 0.0; hd = 70.0; mode = 'up'; wp = 0; circ = 0.0; vz = 0.0; bat = 25.1
st = {'pm': 6.0, 'co2': 421.0, 'co2o': 421.0, 'buf': []}
rows = []; nxt = 0.0; t_co2 = 0.0
while True:
    # --- guiado ---
    if mode == 'up':                     # despegue vertical (multirrotor)
        vz = 3.0 if z < 60 else 0; air = 0.0; turn = 0
        gx, gy = wx * 0.15, wy * 0.15      # en estacionario apenas deriva
        if z >= 60: mode = 'circ'
    elif mode == 'circ':                 # vuelta de calibración a 10 °/s
        air = TAS; turn = 10.0; circ += turn * dt; vz = 0
        if circ >= 400: mode = 'legs'
    elif mode == 'legs':
        (tx, ty), tz = legs[wp]
        brg = math.atan2(tx - x, ty - y) / D
        # rumbo de aire que compensa la deriva para seguir la recta hacia el punto
        bx, by = math.sin(brg * D), math.cos(brg * D); cross = wx * by - wy * bx
        wca = math.asin(max(-0.9, min(0.9, cross / TAS))) / D
        want = brg + wca; err = (want - hd + 540) % 360 - 180
        turn = max(-12, min(12, err * 0.8)); air = TAS
        vz = max(-2.5, min(2.5, (tz - z) * 0.3))
        if math.hypot(tx - x, ty - y) < 40: wp += 1
        if wp >= len(legs): mode = 'home'
    elif mode == 'home':
        brg = math.atan2(-x, -y) / D; err = (brg - hd + 540) % 360 - 180
        turn = max(-12, min(12, err * 0.8)); air = TAS; vz = max(-2.5, min(2.5, (60 - z) * 0.3))
        if math.hypot(x, y) < 30: mode = 'down'
    else:                                 # aterrizaje vertical
        air = 0.0; turn = 0; vz = -2.0 if z > 0.3 else 0
        if z <= 0.3 and t > 0: pass
    hd = (hd + turn * dt) % 360
    if mode in ('up', 'down'):
        gx, gy = wx * 0.15 - x * 0.2, wy * 0.15 - y * 0.2
    else:
        gx, gy = air * math.sin(hd * D) + wx, air * math.cos(hd * D) + wy
    x += gx * dt; y += gy * dt; z = max(0.0, z + vz * dt); t += dt
    # --- sensor de partículas: retardo de transporte 2,5 s + respuesta de primer orden (1,2 s) ---
    true = 7.0 + conc(x, y, z, t) * math.exp(random.gauss(0, 0.25))
    st['buf'].append(true); delay = int(2.5 / dt)
    seen = st['buf'][-delay - 1] if len(st['buf']) > delay else 7.0
    st['pm'] += (seen - st['pm']) * dt / 1.2
    co2true = 421 + 0.9 * (true - 7)
    st['co2'] += (co2true - st['co2']) * dt / 60.0           # SCD41: tau ~ 60 s
    if t - t_co2 >= 5: st['co2o'] = st['co2']; t_co2 = t     # dato nuevo cada 5 s
    cur = 34.0 if mode in ('up', 'down') else 11.5 + 0.2 * abs(turn)
    bat -= cur * dt / 3600 * 0.55
    if t >= nxt:
        nxt += 1.0
        if random.random() < 0.006: continue                  # fila perdida (escritura en la SD)
        agl = z + random.gauss(0, 0.25); alt = ELEV + z + random.gauss(0, 0.8)
        lat = LAT0 + (y + random.gauss(0, 0.9)) / 111320; lon = LON0 + (x + random.gauss(0, 0.9)) / K
        gsp = math.hypot(gx, gy) + random.gauss(0, 0.15); crs = (math.atan2(gx, gy) / D + random.gauss(0, 1.2)) % 360
        p = 1013.25 * (1 - 2.25577e-5 * (ELEV + z)) ** 5.25588 - 1.2 + random.gauss(0, 0.03)
        T = 14.2 - 0.0065 * z + random.gauss(0, 0.08) + 0.004 * (true - 7)
        rho = p * 100 / (287.05 * (T + 273.15))
        ias = max(0.0, air * KPIT * math.sqrt(rho / 1.225) + random.gauss(0, 0.35)) * 3.6
        if air == 0: ias = max(0.0, random.gauss(1.5, 1.0))   # el Pitot en estacionario solo ve ruido
        pm25 = max(0, round(st['pm'] * (1 + random.gauss(0, 0.04)) + random.gauss(0, 0.8)))
        sats = 6 if t < 4 else random.choice([13, 14, 14, 15])
        fix = 0 if t < 4 else 1
        rows.append(dict(t=round(t, 1), lat=f'{lat:.7f}' if fix else '', lon=f'{lon:.7f}' if fix else '', alt=f'{alt:.1f}', agl=f'{agl:.1f}', ias=f'{ias:.1f}',
            gs=f'{gsp*3.6:.1f}', hdg=f'{crs:.0f}', pit=f'{(vz*2 + random.gauss(0, 1)):.1f}', rol=f'{(max(-35, min(35, turn * 2.6)) + random.gauss(0, 1.5)):.1f}',
            T=f'{T:.2f}', RH=f'{61.5 + random.gauss(0, 0.4):.1f}', p=f'{p:.2f}', co2=f'{st["co2o"]:.0f}', pm1=round(pm25 * 0.66), pm25=pm25, pm10=round(pm25 * 1.32 + random.gauss(0, 1)),
            sats=sats, fix=fix, bv=f'{bat:.2f}', bi=f'{cur + random.gauss(0, 0.4):.1f}'))
    if mode == 'down' and z <= 0.3: break
    if t > 3000: break
hdr = list(rows[0].keys())
with open(sys.argv[1], 'w', newline='') as f:
    f.write('# pod eXploraVTOL · firmware pod_esp32 1.0 · vuelo de ejemplo GENERADO (datos sintéticos con defectos reales de los sensores)\n')
    f.write(f'# viento real del ejemplo: {WS*3.6:.0f} km/h del {WD:.0f}° · foco a 380 m a barlovento del despegue · retardo del PMS5003 ~3,5 s · Pitot un 4,5 % bajo\n')
    f.write(','.join(hdr) + '\n')
    for r in rows: f.write(','.join(str(r[k]) for k in hdr) + '\n')
sx, sy = SRC; print(len(rows), 'filas', f'{t:.0f} s', 'foco', LAT0 + sy / 111320, LON0 + sx / K, 'max pm25', max(r['pm25'] for r in rows))
