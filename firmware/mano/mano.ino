// Programa del ESP32 para la mano con servos STS3215.
// Recibe órdenes firmadas por WiFi, aplica los estados de seguridad y mueve solo los dedos calibrados.
// El botón físico de paro corta los 12 V de los servos y no depende de este programa.
#include <WiFi.h>
#include <WiFiUdp.h>
#include <Preferences.h>
#include <esp_random.h>
#include "config.h"
#include "control.h"
#include "paquete.h"
#include "sts.h"

constexpr uint16_t PUERTO = 4210, PASOS_VUELTA = 4096;
constexpr uint16_t PAR = 204;              // 0.1 %: 0.6 N·m de los 2.94 N·m del servo de 30 kg·cm
constexpr int RECORRIDO_MAX = 140 * PASOS_VUELTA / 360;
constexpr int TEMP_MAX = 60;
constexpr float TENSION_MIN = 10.0f, TENSION_MAX = 13.0f;

struct Dedo { int16_t abierto = 0, cerrado = 0; bool listo = false; Lectura l; uint8_t fallos = 0; };
Dedo dedos[7];
Control control;
Entrada entrada;
Sts<HardwareSerial> bus(Serial1, [] { return uint32_t(millis()); });
WiFiUDP udp;
Preferences memoria;
uint32_t sesion, ultimoNumero = 0, ultimoMensaje = 0, numeroEstado = 0, proximo = 0;
IPAddress pc; uint16_t puertoPc = 0;
bool hayMensaje = false, conPar = false, calibrando = false, suelto = false; int falla = 0; String linea; int elegido = -1;
// falla: 0 nada, 1 servo no responde, 2 temperatura, 3 tensión, 4 error del servo, 5 servo no acepta la configuración

bool instalado(int i) { return ID_SERVO[i] != 0; }
bool todoCalibrado() { bool hay = false; for (int i = 0; i < 7; i++) if (instalado(i)) { if (!dedos[i].listo) return false; hay = true; } return hay; }

bool potencia(bool si) {
  bool ok = true;
  for (int i = 0; i < 7; i++) if (instalado(i)) {
    const uint8_t id = ID_SERVO[i];
    if (si) { // la meta se iguala a la posición actual antes de dar fuerza, para que no salte
      uint16_t p; ok &= bus.lee16(id, R_POSICION, p) && bus.escribe16(id, R_PAR_LIMITE, PAR) && bus.mueve(id, p & 0x0fff, 300);
      if (ok && dedos[i].listo) control.salida[i] = constrain(float(int(p & 0x0fff) - dedos[i].abierto) / (dedos[i].cerrado - dedos[i].abierto), 0.f, 1.f);
      ok &= ok && bus.escribe8(id, R_PAR_ON, 1);
    } else ok &= bus.escribe8(id, R_PAR_ON, 0);
  }
  return ok;
}

void guarda(int i) { char k[3] = {'d', char('0' + i), 0}; const int16_t v[2] = {dedos[i].abierto, dedos[i].cerrado}; memoria.putBytes(k, v, 4); }
bool validos(int a, int c) { const int r = abs(c - a); return a >= 100 && a <= 3995 && c >= 100 && c <= 3995 && r >= 200 && r <= RECORRIDO_MAX; }

void ayuda() {
  Serial.println(F("\nCalibración (con el brazo pausado):\n  elige N   escoge el canal N (1 = índice)\n  + o -     mueve 2 grados\n  abierto   guarda esta posición como dedo abierto\n  cerrado   guarda esta posición como dedo cerrado\n  suelta    quita la fuerza\n  numero N  cambia el número del único servo conectado\n  estado    muestra lecturas\n  fin       termina la calibración"));
}
void comando(String s) {
  s.trim(); if (!s.length()) return;
  if (s == "estado") { for (int i = 0; i < 7; i++) if (instalado(i)) { auto &d = dedos[i]; bus.mide(ID_SERVO[i], d.l); Serial.printf("canal %d servo %d: pos %u, %d C, %.1f V, abierto %d, cerrado %d, %s\n", i, ID_SERVO[i], d.l.posicion, d.l.temperatura, d.l.tension, d.abierto, d.cerrado, d.listo ? "calibrado" : "SIN CALIBRAR"); } Serial.printf("estado %d, falla %d, WiFi %s\n", control.estado, falla, WiFi.localIP().toString().c_str()); return; }
  if (control.estado == ACTIVO || control.estado == ACERCAMIENTO) { Serial.println(F("Primero suelta el permiso en los lentes.")); return; }
  if (s.startsWith("numero ")) {
    const int n = s.substring(7).toInt(); int hay = 0, viejo = 0; for (int i = 1; i < 20; i++) if (bus.ping(i)) { hay++; viejo = i; }
    if (n < 1 || n > 250 || hay != 1) { Serial.printf("Conecta un solo servo y usa un número de 1 a 250. Encontré %d.\n", hay); return; }
    const bool ok = bus.escribe8(viejo, R_CANDADO, 0) && bus.escribe8(viejo, R_ID, n); bus.escribe8(n, R_CANDADO, 1); Serial.println(ok && bus.ping(n) ? F("Listo.") : F("No se pudo cambiar.")); return;
  }
  if (s.startsWith("elige ")) { const int n = s.substring(6).toInt(); if (n < 0 || n > 6 || !instalado(n)) { Serial.println(F("Ese canal no tiene servo en config.h.")); return; } elegido = n; calibrando = true; suelto = false; dedos[n].listo = false; if (!conPar) conPar = potencia(true); Serial.println(conPar ? F("Mueve con + y -.") : F("El servo no responde.")); return; }
  if (s == "fin") { calibrando = suelto = false; elegido = -1; potencia(false); conPar = false; Serial.println(todoCalibrado() ? F("Listo para usarse.") : F("Falta calibrar.")); return; }
  if (elegido < 0) { ayuda(); return; }
  const uint8_t id = ID_SERVO[elegido]; auto &d = dedos[elegido]; uint16_t p;
  if (!bus.lee16(id, R_POSICION, p)) { Serial.println(F("El servo no responde.")); return; } p &= 0x0fff;
  if (s[0] == '+' || s[0] == '-') {
    if (suelto) { suelto = false; Serial.println(F("Sosteniendo.")); return; }
    const int n = int(p) + (s[0] == '+' ? 23 : -23); if (n < 100 || n > 3995) { Serial.println(F("Llegaste al límite del servo. Gira el plato un cuarto de vuelta y vuelve a montarlo.")); return; } bus.mueve(id, n, 300); Serial.println(n); }
  else if (s == "suelta") { suelto = true; Serial.println(F("Sin fuerza. Usa + o - para volver a sostener.")); }
  else if (s == "abierto") { d.abierto = p; d.cerrado = 0; d.listo = false; Serial.println(F("Abierto guardado. Ahora cierra poco a poco.")); }
  else if (s == "cerrado") { if (!validos(d.abierto, p)) { Serial.printf("Recorrido no válido: %d grados. Debe estar entre 18 y 140.\n", abs(int(p) - d.abierto) * 360 / PASOS_VUELTA); return; } d.cerrado = p; d.listo = true; guarda(elegido); Serial.println(F("Dedo calibrado.")); }
  else ayuda();
}

void recibe() {
  for (int n; (n = udp.parsePacket()) > 0;) {
    uint8_t b[LARGO + 1]; const int l = udp.read(b, sizeof b); Orden o;
    if (!leeOrden(CLAVE_ROBOT, b, n == l ? l : 0, sesion, ultimoNumero, o)) continue;
    ultimoNumero = o.numero; ultimoMensaje = millis(); hayMensaje = true; pc = udp.remoteIP(); puertoPc = udp.remotePort();
    entrada.permiso = o.banderas & F_PERMISO; entrada.mano = o.banderas & F_MANO; entrada.paro = o.banderas & F_PARO; if (o.banderas & F_REINICIO) entrada.reinicio = true;
    for (int i = 0; i < 7; i++) entrada.objetivo[i] = o.objetivo[i];
    // Los canales del brazo (7 a 12) se ignoran hasta que existan sus servos.
  }
}
void informa() {
  uint8_t b[LARGO] = {'A', 'B', 'J', '2'}; pon32(b + 4, sesion); pon32(b + 8, ++numeroEstado); b[12] = control.estado; b[13] = falla ? falla : calibrando ? 20 : !todoCalibrado() ? 21 : 0;
  const uint32_t edad = hayMensaje ? min<uint32_t>(65535, millis() - ultimoMensaje) : 65535; b[14] = edad; b[15] = edad >> 8; float v = 0;
  for (int i = 0; i < 7; i++) { auto &d = dedos[i]; b[16 + i] = instalado(i) ? uint8_t(control.salida[i] * 250) : 255; b[23 + i] = d.l.temperatura; b[31 + i] = min(100, abs(d.l.carga) / 10); if (instalado(i)) v = d.l.tension; }
  b[30] = v * 10; firma(CLAVE_ROBOT, b, FIRMADO, b + FIRMADO);
  udp.beginPacket(puertoPc ? pc : IPAddress(255, 255, 255, 255), puertoPc ? puertoPc : PUERTO + 1); udp.write(b, LARGO); udp.endPacket();
}
void vigila() { // un servo por ciclo
  static int i = 0; for (int k = 0; k < 7; k++) { i = (i + 1) % 7; if (instalado(i)) break; } if (!instalado(i)) return; auto &d = dedos[i];
  if (!bus.mide(ID_SERVO[i], d.l)) { if (++d.fallos >= 5) falla = 1; return; } d.fallos = 0;
  if (d.l.temperatura >= TEMP_MAX) falla = 2; else if (d.l.tension < TENSION_MIN || d.l.tension > TENSION_MAX) falla = 3; else if (d.l.errores & ~0x20) falla = 4; // 0x20 = sobrecarga: se espera al apretar
}

void setup() {
  Serial.begin(115200); Serial1.begin(1000000, SERIAL_8N1, PIN_RX, PIN_TX);
  if (PIN_PARO >= 0) pinMode(PIN_PARO, INPUT_PULLUP);
  sesion = esp_random(); delay(500); memoria.begin("abejas");
  for (int i = 0; i < 7; i++) if (instalado(i)) {
    const uint8_t id = ID_SERVO[i]; if (!bus.escribe8(id, R_PAR_ON, 0) || !bus.escribe16(id, R_PAR_LIMITE, PAR)) falla = 5;
    char k[3] = {'d', char('0' + i), 0}; int16_t v[2] = {}; if (memoria.getBytes(k, v, 4) == 4 && validos(v[0], v[1])) { dedos[i].abierto = v[0]; dedos[i].cerrado = v[1]; dedos[i].listo = true; }
  }
  WiFi.mode(WIFI_STA); WiFi.setSleep(false); WiFi.begin(WIFI_RED, WIFI_CLAVE); udp.begin(PUERTO); ayuda();
}
void loop() {
  recibe();
  while (Serial.available()) { const char c = Serial.read(); if (c == '\n') { comando(linea); linea = ""; } else if (linea.length() < 40 && c != '\r') linea += c; }
  const uint32_t t = millis(); if (int32_t(t - proximo) < 0) return;
  const uint32_t dt = min<uint32_t>(40, t - proximo + 20); proximo = t + 20; // 50 veces por segundo
  vigila();
  if (entrada.reinicio && control.estado == PARO && falla && !entrada.paro) { falla = 0; for (auto &d : dedos) d.fallos = 0; }
  entrada.edad = hayMensaje ? t - ultimoMensaje : 1000000; entrada.falla = falla != 0; entrada.listo = todoCalibrado() && !calibrando;
  const bool boton = PIN_PARO >= 0 && digitalRead(PIN_PARO) == HIGH, paroRemoto = entrada.paro; entrada.paro = paroRemoto || boton;
  if (calibrando) { entrada.permiso = false; if (falla || entrada.paro) { calibrando = suelto = false; elegido = -1; } }
  control.paso(entrada, dt); entrada.paro = paroRemoto; if (control.estado != PARO) entrada.reinicio = false;
  const bool quiere = calibrando ? !suelto : control.potencia();
  if (quiere != conPar) { if (potencia(quiere)) conPar = quiere; else if (quiere) falla = 1; }
  if (control.estado == ACERCAMIENTO || control.estado == ACTIVO) for (int i = 0; i < 7; i++) if (instalado(i) && dedos[i].listo) {
    auto &d = dedos[i]; bus.mueve(ID_SERVO[i], d.abierto + lroundf(control.salida[i] * (d.cerrado - d.abierto)), 2400);
  }
  static int k = 0; if (++k % 5 == 0 && WiFi.status() == WL_CONNECTED) informa();
}
