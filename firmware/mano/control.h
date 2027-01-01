// Estados de seguridad del robot. Misma lógica que simulador/control.js.
// Sin dependencias de Arduino: simulador/pruebas/compara.mjs la ejecuta en la computadora.
#pragma once
#include <cmath>
#include <cstdint>

constexpr int CANALES = 13;
constexpr uint32_t SIN_SENAL_MS = 200;
enum Estado : uint8_t { ARRANQUE, LISTO, ACERCAMIENTO, ACTIVO, PAUSA, PARO };

struct Config {
  // canales 0 a 6: de 0 (abierto) a 1 (cerrado). Canales 7 a 12: grados.
  float min[CANALES] = {0, 0, 0, 0, 0, 0, 0, -70, -40, -90, -150, -20, -150};
  float max[CANALES] = {1, 1, 1, 1, 1, 1, 1, 70, 40, 90, 0, 120, 150};
  float vel[CANALES] = {3, 3, 3, 3, 3, 3, 3, 120, 120, 120, 70, 70, 70};
  float lento[CANALES] = {.8f, .8f, .8f, .8f, .8f, .8f, .8f, 20, 20, 20, 15, 15, 15};
  float tol[CANALES] = {.05f, .05f, .05f, .05f, .05f, .05f, .05f, 5, 5, 5, 5, 5, 5};
};

struct Entrada {
  float objetivo[CANALES] = {};
  bool permiso = false, mano = false;  // pinza izquierda sostenida; los lentes ven la mano derecha
  uint32_t edad = 1000000;             // ms desde el último mensaje válido
  bool paro = false, falla = false, reinicio = false, listo = false;
};

class Control {
 public:
  Config c;
  float salida[CANALES] = {};
  Estado estado = ARRANQUE;

  bool potencia() const { return estado != ARRANQUE && estado != PARO; }

  Estado paso(const Entrada &e, uint32_t dt) {
    const bool senal = e.edad <= SIN_SENAL_MS, permiso = e.permiso && e.mano && senal;
    // Hay que soltar el permiso y volver a darlo después de cada pausa.
    if (senal && !e.permiso) soltado = true;
    if (e.paro || e.falla) { soltado = false; return estado = PARO; }
    switch (estado) {
      case PARO: if (e.reinicio) estado = ARRANQUE; return estado;
      case ARRANQUE: if (e.listo) estado = LISTO; return estado;
      case LISTO:
      case PAUSA: if (permiso && soltado) { estado = ACERCAMIENTO; soltado = false; } return estado;
      default: break;
    }
    if (!permiso) return estado = PAUSA;
    for (float o : e.objetivo) if (!std::isfinite(o)) return estado = PAUSA;
    const float *v = estado == ACTIVO ? c.vel : c.lento;
    bool cerca = true;
    for (int i = 0; i < CANALES; i++) {
      const float meta = std::fmin(c.max[i], std::fmax(c.min[i], e.objetivo[i]));
      const float m = v[i] * dt / 1000.f, d = meta - salida[i];
      salida[i] += std::fmin(m, std::fmax(-m, d));
      if (std::fabs(meta - salida[i]) > c.tol[i]) cerca = false;
    }
    if (estado == ACERCAMIENTO && cerca) estado = ACTIVO;
    return estado;
  }

 private:
  bool soltado = false;
};
