// Convierte lo que haces en los 13 objetivos del robot, y simula la red con su retraso.
import { directa, inversa, por, tras, aCanales, deCanales } from './cinematica.js';

export class Maestro {
  constructor(etapa) { this.etapa = etapa; this.ref = null; }
  // Al dar permiso, tu mano y la del robot quedan emparejadas donde estén: el robot no salta.
  engancha(p, R, salida) {
    this.ref = { p, R, salida: [...salida] };
    if (this.etapa === 6) { this.q = deCanales(salida.slice(7)); this.ref.robot = directa(this.q); }
  }
  // dedos: 7 valores; p y R: posición (m) y giro de tu muñeca, en los ejes del robot
  objetivo(dedos, p, R, salida) {
    if (!this.ref) this.engancha(p, R, salida);
    const r = this.ref, d = p.map((v, i) => v - r.p[i]);
    if (this.etapa <= 3) return [...dedos, 0, 0, 0, 0, 0, 0];
    if (this.etapa < 6) return [...dedos, ...d.map((v, i) => r.salida[7 + i] + v * 1000), 0, 0, 0];
    const meta = r.robot.p.map((v, i) => v + d[i]);
    meta[2] = Math.max(.07, meta[2]); // el centro de la palma no baja más, para no golpear la mesa
    this.q = inversa(meta, por(por(R, tras(r.R)), r.robot.R), this.q, 8);
    return [...dedos, ...aCanales(this.q)];
  }
}
export class Red {
  constructor() { this.ida = 35; this.cola = []; this.ultimo = null; this.corte = 0; }
  manda(t, m) { if (t >= this.corte) this.cola.push([t + this.ida, t, m]); }
  recibe(t) { while (this.cola.length && this.cola[0][0] <= t) { const [l, , m] = this.cola.shift(); this.ultimo = { m, l }; } return { m: this.ultimo?.m, edad: this.ultimo ? t - this.ultimo.l : 1e6 }; }
}
