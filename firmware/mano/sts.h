// Protocolo de los servos Feetech STS3215 por el bus serie.
// Registros tomados de las tablas publicadas en los paquetes st3215 (crates.io) y st3215 (PyPI).
#pragma once
#include <cstdint>
#include <cstddef>

enum Registro : uint8_t { R_ID = 5, R_MIN = 9, R_MAX = 11, R_TEMP_MAX = 13, R_PAR_MAX = 16, R_MODO = 33, R_PAR_ON = 40, R_ACEL = 41, R_META = 42, R_PAR_LIMITE = 48, R_CANDADO = 55, R_POSICION = 56 };
struct Lectura { uint16_t posicion = 0; int carga = 0; float tension = 0; int temperatura = 0; uint8_t errores = 0; };

template <class Puerto> class Sts {
 public:
  Sts(Puerto &p, uint32_t (*ms)()) : p(p), ms(ms) {}
  bool ping(uint8_t id) { uint8_t r; return manda(id, 1, nullptr, 0) && responde(id, &r, 0); }
  bool escribe(uint8_t id, uint8_t reg, const uint8_t *d, uint8_t n) {
    uint8_t b[16]; if (n > 15) return false; b[0] = reg; for (int i = 0; i < n; i++) b[i + 1] = d[i];
    return manda(id, 3, b, n + 1) && responde(id, nullptr, 0);
  }
  bool escribe8(uint8_t id, uint8_t reg, uint8_t v) { return escribe(id, reg, &v, 1); }
  bool escribe16(uint8_t id, uint8_t reg, uint16_t v) { const uint8_t d[2] = {uint8_t(v), uint8_t(v >> 8)}; return escribe(id, reg, d, 2); }
  bool lee(uint8_t id, uint8_t reg, uint8_t *d, uint8_t n) { const uint8_t b[2] = {reg, n}; return manda(id, 2, b, 2) && responde(id, d, n); }
  bool lee16(uint8_t id, uint8_t reg, uint16_t &v) { uint8_t d[2]; if (!lee(id, reg, d, 2)) return false; v = d[0] | d[1] << 8; return true; }
  // posición 0 a 4095, velocidad en pasos por segundo
  bool mueve(uint8_t id, uint16_t pos, uint16_t vel) { const uint8_t d[6] = {uint8_t(pos), uint8_t(pos >> 8), 0, 0, uint8_t(vel), uint8_t(vel >> 8)}; return escribe(id, R_META, d, 6); }
  bool mide(uint8_t id, Lectura &l) {
    uint8_t d[10]; if (!lee(id, R_POSICION, d, 10)) return false;
    l.posicion = (d[0] | d[1] << 8) & 0x0fff; const int c = d[4] | d[5] << 8; l.carga = (c & 1023) * (c & 1024 ? -1 : 1);
    l.tension = d[6] / 10.f; l.temperatura = d[7]; l.errores = d[9]; return true;
  }
 private:
  Puerto &p; uint32_t (*ms)();
  bool manda(uint8_t id, uint8_t inst, const uint8_t *d, uint8_t n) {
    while (p.available()) p.read();
    uint8_t b[24] = {255, 255, id, uint8_t(n + 2), inst}, s = id + n + 2 + inst; for (int i = 0; i < n; i++) { b[5 + i] = d[i]; s += d[i]; }
    b[5 + n] = ~s; return p.write(b, 6 + n) == size_t(6 + n);
  }
  bool responde(uint8_t id, uint8_t *d, uint8_t n) { // FF FF id largo error datos suma
    const uint32_t t = ms(); int k = 0; uint8_t s = 0; const int total = 6 + n;
    while (ms() - t < 6) {
      if (!p.available()) continue;
      const uint8_t x = p.read();
      if (k < 2) { k = x == 255 ? k + 1 : 0; continue; }
      if (k == 2) { if (x == 255) continue; if (x != id) return false; } else if (k == 3 && x != n + 2) return false;
      if (k == total - 1) return uint8_t(~s) == x;
      s += x; if (k >= 5 && d) d[k - 5] = x; k++;
    }
    return false;
  }
};
