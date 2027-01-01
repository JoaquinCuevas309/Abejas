// Demostración automática de cada etapa. Las pruebas de física usan estos mismos pasos.
import { inversa, directa, aCanales } from './cinematica.js';
import { Q0, META, INICIO_CARRO } from './modelo.js';
const ABIERTA = [0, 0, 0, 0, 0, 1, 0], PRE = [0, 0, 0, 0, 0, .85, 0], PINZA = [1, 1, 0, 0, 0, .85, 0], CERRADA = [1, 1, 1, 1, 1, 1, .6];
// Cada punto: [segundo, mano, posición]. Entre puntos se avanza en línea recta.
const R0 = directa(Q0).R, P0 = directa(Q0).p;
export const GUION = {
  1: [[0, [0]], [1, [0]], [3, [1]], [5, [1]], [6.5, [0]], [7.5, [0]]],
  4: [[0, PRE, INICIO_CARRO], [1.5, PRE, [.035, 0, -.02]], [2, PRE, [.035, 0, -.02]], [3.2, PINZA, [.035, 0, -.02]], [4, PINZA, [.035, 0, -.02]], [6, PINZA, [.035, 0, .08]], [9, PINZA, [.035, 0, .08]], [11, PINZA, [.035, 0, -.018]], [12, PRE, [.035, 0, -.018]], [13.5, PRE, INICIO_CARRO]],
  5: [[0, ABIERTA, INICIO_CARRO], [1.5, ABIERTA, [.055, 0, 0]], [3, CERRADA, [.055, 0, 0]], [4, CERRADA, [.055, 0, 0]], [6, CERRADA, [.055, 0, .12]], [9, CERRADA, [.055, 0, .12]], [11, CERRADA, [.055, 0, .002]], [12, ABIERTA, [.055, 0, .002]], [13.5, ABIERTA, INICIO_CARRO]],
  6: [[0, ABIERTA, P0], [2, ABIERTA, [-.045, .385, .10]], [3.5, CERRADA, [-.045, .385, .10]], [4.3, CERRADA, [-.045, .385, .10]], [6, CERRADA, [-.045, .385, .20]], [9, CERRADA, [META[0], META[1], .20]], [11, CERRADA, [META[0], META[1], .103]], [12.2, ABIERTA, [META[0], META[1], .103]], [14, ABIERTA, [META[0] + .09, META[1] - .03, .14]], [15, ABIERTA, [META[0] + .09, META[1] - .03, .14]]],
};
GUION[2] = GUION[3] = GUION[1];
export const duracion = e => GUION[e].at(-1)[0];
let q = [...Q0];
export function objetivo(etapa, t) {
  const g = GUION[etapa]; let i = g.findIndex(p => p[0] > t); if (i < 0) i = g.length - 1; if (i < 1) i = 1;
  const a = g[i - 1], b = g[i], u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))), s = u * u * (3 - 2 * u), mez = (x, y) => x.map((v, k) => v + (y[k] - v) * s);
  const m = mez(a[1], b[1]); if (etapa <= 3) return [0, m[0], ...Array(11).fill(0)];
  const p = mez(a[2], b[2]); if (etapa < 6) return [...m, ...p.map(v => v * 1000), 0, 0, 0];
  if (t < .05) q = [...Q0]; q = inversa(p, R0, q, 20); return [...m, ...aCanales(q)];
}
