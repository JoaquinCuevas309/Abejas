// Lee entradas por línea y escribe el estado y las salidas de control.h. Lo usa simulador/pruebas/compara.mjs.
#include <cstdio>
#include "../mano/control.h"
int main() {
  Control c; Entrada e; unsigned dt; int b[6];
  while (std::scanf("%u %u %d %d %d %d %d %d", &dt, &e.edad, b, b + 1, b + 2, b + 3, b + 4, b + 5) == 8) {
    for (float &o : e.objetivo) if (std::scanf("%f", &o) != 1) return 1;
    e.permiso = b[0]; e.mano = b[1]; e.paro = b[2]; e.falla = b[3]; e.reinicio = b[4]; e.listo = b[5];
    std::printf("%d", c.paso(e, dt)); for (float s : c.salida) std::printf(" %.5f", s); std::puts("");
  }
}
