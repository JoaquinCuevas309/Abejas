// Lógica de seguridad del robot. Es la misma que firmware/mano/control.h:
// pruebas/compara.mjs ejecuta las dos con las mismas entradas y exige el mismo resultado.
export const CANALES = 13;
export const ESTADO = { ARRANQUE: 0, LISTO: 1, ACERCAMIENTO: 2, ACTIVO: 3, PAUSA: 4, PARO: 5 };
export const NOMBRES = ['Arranque', 'Listo', 'Acercamiento', 'Activo', 'Pausa', 'Paro'];
export const SIN_SENAL_MS = 200;

const llena = v => Array(CANALES).fill(v);
// canales 0 a 6: de 0 (abierto) a 1 (cerrado). Canales 7 a 12: grados.
export const CONFIG_BRAZO = {
  min: [0, 0, 0, 0, 0, 0, 0, -70, -40, -90, -150, -20, -150],
  max: [1, 1, 1, 1, 1, 1, 1, 70, 40, 90, 0, 120, 150],
  vel: [3, 3, 3, 3, 3, 3, 3, 120, 120, 120, 70, 70, 70],        // por segundo, en Activo
  lento: [.8, .8, .8, .8, .8, .8, .8, 20, 20, 20, 15, 15, 15],  // en Acercamiento
  tol: [.05, .05, .05, .05, .05, .05, .05, 5, 5, 5, 5, 5, 5],
};

export class Control {
  constructor(config = CONFIG_BRAZO, inicio = llena(0)) {
    this.c = config; this.salida = [...inicio]; this.estado = ESTADO.ARRANQUE; this.soltado = false;
  }
  get potencia() { return this.estado !== ESTADO.ARRANQUE && this.estado !== ESTADO.PARO; }
  // e: {objetivo[13], permiso, mano, edad (ms desde el último mensaje), paro, falla, reinicio, listo}
  paso(e, dt) {
    const E = ESTADO, c = this.c;
    const senal = e.edad <= SIN_SENAL_MS, permiso = e.permiso && e.mano && senal;
    // Hay que soltar el permiso y volver a darlo después de cada pausa.
    if (senal && !e.permiso) this.soltado = true;
    if (e.paro || e.falla) { this.estado = E.PARO; this.soltado = false; return this.estado; }
    if (this.estado === E.PARO) { if (e.reinicio) this.estado = E.ARRANQUE; return this.estado; }
    if (this.estado === E.ARRANQUE) { if (e.listo) this.estado = E.LISTO; return this.estado; }
    if (this.estado === E.LISTO || this.estado === E.PAUSA) {
      if (permiso && this.soltado) { this.estado = E.ACERCAMIENTO; this.soltado = false; }
      return this.estado;
    }
    if (!permiso) { this.estado = E.PAUSA; return this.estado; }
    const v = this.estado === E.ACTIVO ? c.vel : c.lento;
    let cerca = true;
    for (let i = 0; i < CANALES; i++) {
      const o = e.objetivo[i];
      if (!Number.isFinite(o)) { this.estado = E.PAUSA; return this.estado; }
    }
    for (let i = 0; i < CANALES; i++) {
      const meta = Math.min(c.max[i], Math.max(c.min[i], e.objetivo[i]));
      const d = meta - this.salida[i], m = v[i] * dt / 1000;
      this.salida[i] += Math.min(m, Math.max(-m, d));
      if (Math.abs(meta - this.salida[i]) > c.tol[i]) cerca = false;
    }
    if (this.estado === E.ACERCAMIENTO && cerca) this.estado = E.ACTIVO;
    return this.estado;
  }
}
