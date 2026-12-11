/* WiFi y MQTT virtuales para el ESP32 (librerías WiFi.h y PubSubClient).
   - Hay un router del aula (nombre, contraseña y cobertura se cambian en el panel «WiFi y MQTT») y dos redes vecinas con clave desconocida.
   - WiFi.begin tarda ~1,5 s en conectar; con la contraseña mal da WL_CONNECT_FAILED y con un nombre que no existe, WL_NO_SSID_AVAIL.
   - El bróker MQTT es local: el panel muestra lo que publica la placa y deja publicar mensajes hacia ella (con comodines + y # al suscribirse).
   - Si el programa no llama a client.loop() en 15 s (keepalive), el bróker corta la conexión, como el de verdad.
   - El Arduino UNO no tiene WiFi: WiFi.status() devuelve WL_NO_SHIELD.
   Se engancha a mcu.js con M.pre y M.rhook. */
(function (root) {
'use strict';
const M = root.Mcu; if (!M || !M.pre || !M.rhook || !M.McuCtl) return;
M.NET_DEF = { ssid: 'AULA-EMI', pass: 'microprogramables', rssi: -58 };
M.NET_NEIGH = [{ ssid: 'MOVISTAR_8A31', rssi: -81, ch: 6 }, { ssid: 'DIGI_5G_2F7C', rssi: -88, ch: 36 }];

M.pre.push((code) => code
  .replace(/\bWiFiClient(?:Secure)?\s+(\w+)\s*;/g, 'const $1 = {};')
  .replace(/\bPubSubClient\s+(\w+)\s*\(\s*(\w+)\s*\)\s*;/g, 'const $1 = __mqtt($2);').replace(/\bPubSubClient\s+(\w+)\s*;/g, 'const $1 = __mqtt(null);')
  .replace(/\bIPAddress\s+(\w+)\s*\(([^)]*)\)\s*;/g, 'let $1 = __ip($2);').replace(/\bIPAddress\s+(\w+)\s*=/g, 'let $1 =').replace(/\bIPAddress\s+(\w+)\s*;/g, 'let $1 = __ip(0, 0, 0, 0);'));

const ip = (a, b, c, d) => { if (typeof a === 'string') return ip(...a.split('.').map(Number)); const o = [a, b, c, d].map(x => (+x || 0) & 255); return { o, toString: () => o.join('.'), 0: o[0], 1: o[1], 2: o[2], 3: o[3] }; };
const match = (filt, topic) => { const f = filt.split('/'), t = topic.split('/'); for (let i = 0; i < f.length; i++) { if (f[i] === '#') return true; if (i >= t.length) return false; if (f[i] !== '+' && f[i] !== t[i]) return false; } return f.length === t.length; };
const txt = (x) => typeof x === 'string' ? x : Array.isArray(x) ? x.map(c => String.fromCharCode(+c)).join('').replace(/\0[\s\S]*$/, '') : x == null ? '' : String(x);

M.rhook.push((R, me) => {
  const UNO = me.board === 'UNO', st = me.store || {};
  const cfg = () => Object.assign({}, M.NET_DEF, st.net || {});
  const W = me.wifi = { st: 0, t0: 0, ssid: '', ok: false, mac: '24:6F:28:' + [0x1A, 0x3C, 0x5E].map(x => x.toString(16).toUpperCase()).join(':'), host: 'esp32s3', lost: false };
  me.mq = me.mq || { log: [], inbox: [], retained: {} };
  const now = () => me.t;
  const up = () => { const c = cfg(); return c.rssi > -95; };
  /* estado de la conexión, recalculado al consultarlo */
  const cut = () => { const q = me.mq.cli; if (q && q.ok) { q.ok = false; q.st = -3; me.mq.log.push({ t: now(), d: 'sis', m: `${q.id || 'esp32'} desconectado: se ha perdido el WiFi` }); } };
  const upd = () => { if (UNO || !W.begun) return;
    const c = cfg();
    if (W.ok) { if (!up() || W.ssid !== c.ssid || W.pass !== c.pass) { W.ok = false; W.st = 5; W.lost = true; cut(); } return; }
    if (W.st === 6 || W.st === 0) { const dt = now() - W.t0; const nb = M.NET_NEIGH.some(n => n.ssid === W.ssid);
      if (W.ssid === c.ssid && up()) { if (W.pass === c.pass) { if (dt >= 1.5) { W.ok = true; W.st = 3; W.ip = ip(192, 168, 1, 37); } } else if (dt >= 3) W.st = 4; }
      else if (nb) { if (dt >= 3) W.st = 4; } else if (dt >= 2) W.st = 1; } };
  Object.assign(R, {
    WL_NO_SHIELD: 255, WL_IDLE_STATUS: 0, WL_NO_SSID_AVAIL: 1, WL_SCAN_COMPLETED: 2, WL_CONNECTED: 3, WL_CONNECT_FAILED: 4, WL_CONNECTION_LOST: 5, WL_DISCONNECTED: 6,
    WIFI_STA: 1, WIFI_AP: 2, WIFI_AP_STA: 3, WIFI_OFF: 0, WIFI_SCAN_RUNNING: -1, WIFI_SCAN_FAILED: -2,
    WIFI_AUTH_OPEN: 0, WIFI_AUTH_WPA2_PSK: 3,
    __ip: ip,
    WiFi: {
      mode: () => true, setHostname: (h) => { W.host = txt(h); return true; }, getHostname: () => W.host, setSleep: () => true, setAutoReconnect: () => true, persistent: () => { },
      begin: (s, p) => { if (UNO) { me.note('El Arduino UNO no tiene WiFi: para conectarte a una red usa el ESP32.'); return 255; } cut(); W.begun = true; W.ssid = txt(s); W.pass = p === undefined ? '' : txt(p); W.t0 = now(); W.ok = false; W.st = 6; W.lost = false; return 6; },
      status: () => { if (UNO) return 255; upd(); return W.st; },
      isConnected: () => { upd(); return !!W.ok; },
      disconnect: () => { cut(); W.ok = false; W.st = 6; W.begun = false; return true; },
      reconnect: () => { if (!W.ssid) return false; R.WiFi.begin(W.ssid, W.pass); return true; },
      localIP: () => { upd(); return W.ok ? W.ip : ip(0, 0, 0, 0); }, gatewayIP: () => W.ok ? ip(192, 168, 1, 1) : ip(0, 0, 0, 0), subnetMask: () => ip(255, 255, 255, 0), dnsIP: () => W.ok ? ip(192, 168, 1, 1) : ip(0, 0, 0, 0),
      macAddress: () => W.mac, SSID: (i) => { if (i !== undefined) return (W.scan && W.scan[i] && W.scan[i].ssid) || ''; upd(); return W.ok ? W.ssid : ''; },
      RSSI: (i) => { if (i !== undefined) return (W.scan && W.scan[i] && W.scan[i].rssi) || 0; upd(); return W.ok ? Math.round(cfg().rssi + (Math.random() * 4 - 2)) : 0; },
      encryptionType: (i) => { const n = W.scan && W.scan[i]; return n ? (n.open ? 0 : 3) : 0; }, channel: (i) => { const n = W.scan && W.scan[i]; return n ? n.ch : (W.ok ? 11 : 0); },
      scanNetworks: () => { if (UNO) return -2; const c = cfg(), l = M.NET_NEIGH.map(n => Object.assign({}, n)); if (up()) l.push({ ssid: c.ssid, rssi: c.rssi, ch: 11, open: !c.pass }); l.sort((a, b) => b.rssi - a.rssi); W.scan = l.map(n => Object.assign(n, { rssi: Math.round(n.rssi + Math.random() * 4 - 2) })); return W.scan.length; },
      scanDelete: () => { W.scan = null; }
    },
    /* PubSubClient */
    __mqtt: (cli) => { const q = { srv: '', port: 1883, cb: null, ok: false, st: -1, subs: [], last: 0, id: '', ka: 15, cli };
      const drop = (code) => { if (q.ok) { q.ok = false; me.mq.log.push({ t: now(), d: 'sis', m: `${q.id || 'esp32'} desconectado (${code === -3 ? 'sin client.loop() en ' + q.ka + ' s o sin WiFi' : 'motivo ' + code})` }); } q.st = code; };
      const alive = () => { if (!q.ok) return false; if (!W.ok) { drop(-3); return false; } if (now() - q.last > q.ka * 1.5) { drop(-3); return false; } return true; };
      const o = {
        setServer: (h, p) => { q.srv = h && h.o ? String(h) : txt(h); q.port = +p || 1883; return o; }, setCallback: (fn) => { q.cb = fn; return o; }, setClient: (c) => { q.cli = c; return o; },
        setKeepAlive: (s) => { q.ka = +s || 15; return o; }, setSocketTimeout: () => o, setBufferSize: () => true,
        connect: (id, user, pass) => { upd(); q.id = txt(id); if (UNO || !W.ok) { q.st = -2; return false; } if (!q.srv) { q.st = -2; me.note('MQTT: llama a client.setServer(servidor, 1883) antes de connect().'); return false; }
          if (q.port !== 1883) { q.st = -2; me.note(`MQTT: el bróker del aula escucha en el puerto 1883 (no en el ${q.port}).`); return false; }
          q.ok = true; q.st = 0; q.last = now(); me.mq.log.push({ t: now(), d: 'sis', m: `${q.id || 'esp32'} conectado a ${q.srv}:${q.port}` }); return true; },
        connected: () => alive(), state: () => { alive(); return q.st; }, disconnect: () => { drop(-1); },
        publish: (t, p, ret) => { if (!alive()) return false; const topic = txt(t), m = typeof ret === 'number' && typeof p !== 'string' && !Array.isArray(p) ? String(p) : txt(p);
          if (ret === true) me.mq.retained[topic] = m; me.mq.log.push({ t: now(), d: 'out', topic, m, ret: ret === true });
          if (me.mq.log.length > 400) me.mq.log.splice(0, me.mq.log.length - 400);
          if (q.subs.some(f => match(f, topic))) me.mq.inbox.push({ topic, m }); return true; },
        subscribe: (t) => { if (!alive()) return false; const f = txt(t); if (!q.subs.includes(f)) q.subs.push(f); me.mq.log.push({ t: now(), d: 'sis', m: 'suscrito a ' + f });
          for (const k in me.mq.retained) if (match(f, k)) me.mq.inbox.push({ topic: k, m: me.mq.retained[k] }); return true; },
        unsubscribe: (t) => { const f = txt(t); q.subs = q.subs.filter(x => x !== f); return true; },
        loop: () => { if (!alive()) return false; q.last = now(); let n = 0;
          while (me.mq.inbox.length && n++ < 20) { const x = me.mq.inbox.shift(); if (!q.subs.some(f => match(f, x.topic))) continue;
            if (q.cb) { const bytes = Array.from(new TextEncoder().encode(x.m)), fn = q.cb; me.runIsr(() => fn(x.topic, bytes, bytes.length)); if (!me.running) break; } }
          return true; }
      };
      me.mq.cli = q; return o; }
  });
  /* el panel publica hacia la placa */
  me.mqSend = (topic, m, ret) => { topic = String(topic).trim(); if (!topic) return 'Escribe un tema (topic).'; if (/[+#]/.test(topic)) return 'Para publicar, el tema no puede llevar + ni #.';
    if (ret) me.mq.retained[topic] = m; me.mq.log.push({ t: me.t, d: 'in', topic, m, ret: !!ret }); const q = me.mq.cli;
    if (q && q.ok && q.subs.some(f => match(f, topic))) me.mq.inbox.push({ topic, m }); return ''; };
});
M.mqttMatch = match;

/* ---------- ejemplo 45 ---------- */
M.EXAMPLE_LIST.push({ id: 'mqtt', wifi: true, title: '45 · WiFi y MQTT (ESP32): pulsador y LED desde el panel', code: (p) => `// El ESP32 se conecta al WiFi del aula y al bróker MQTT.
// · Cada vez que pulsas el pulsador (GPIO${p.B}) publica en  emi/mesa1/pulsador
// · Si publicas ON u OFF en  emi/mesa1/led  desde el panel «WiFi y MQTT», el LED del GPIO${p.L} obedece.
// La red, la contraseña y la cobertura del router se cambian en ese panel: prueba con una contraseña mal o sin cobertura.
#include <WiFi.h>
#include <PubSubClient.h>

const char* ssid = "AULA-EMI";
const char* password = "microprogramables";
const char* broker = "broker.emi.local";

const int LED = ${p.L};
const int BOTON = ${p.B};

WiFiClient espClient;
PubSubClient client(espClient);
int pulsaciones = 0;
int antes = HIGH;

void callback(char* topic, byte* payload, unsigned int length) {
  String msg = "";
  for (unsigned int i = 0; i < length; i++) msg += (char)payload[i];
  Serial.print("Llega [");
  Serial.print(topic);
  Serial.print("] ");
  Serial.println(msg);
  if (msg == "ON") digitalWrite(LED, HIGH);
  if (msg == "OFF") digitalWrite(LED, LOW);
}

void conectarWiFi() {
  Serial.print("Conectando a ");
  Serial.println(ssid);
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
    if (WiFi.status() == WL_CONNECT_FAILED) { Serial.println(" contraseña incorrecta"); return; }
    if (WiFi.status() == WL_NO_SSID_AVAIL) { Serial.println(" no encuentro la red"); return; }
  }
  Serial.println();
  Serial.print("Conectado. IP: ");
  Serial.println(WiFi.localIP());
}

void conectarMQTT() {
  while (!client.connected()) {
    Serial.print("Conectando al broker... ");
    if (client.connect("esp32-mesa1")) {
      Serial.println("OK");
      client.subscribe("emi/mesa1/led");
    } else {
      Serial.print("fallo, estado ");
      Serial.println(client.state());
      delay(2000);
      return;
    }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  pinMode(BOTON, INPUT_PULLUP);
  conectarWiFi();
  client.setServer(broker, 1883);
  client.setCallback(callback);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) { conectarWiFi(); return; }
  if (!client.connected()) conectarMQTT();
  client.loop();
  int ahora = digitalRead(BOTON);
  if (antes == HIGH && ahora == LOW) {
    pulsaciones++;
    client.publish("emi/mesa1/pulsador", String(pulsaciones).c_str());
    Serial.print("Publicado: ");
    Serial.println(pulsaciones);
  }
  antes = ahora;
  delay(20);
}
` });
const ec0 = M.exampleCircuit;
M.exampleCircuit = (id, bd) => id === 'mqtt' ? ec0('pulsador', bd) : ec0(id, bd);
})(typeof window !== 'undefined' ? window : globalThis);
