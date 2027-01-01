// De los 25 puntos de la mano que dan los lentes a los canales 0 a 6.
export const PUNTOS = ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  ...['index', 'middle', 'ring', 'pinky'].flatMap(d => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(p => `${d}-finger-${p}`))];
const resta = (a, b) => a.map((v, i) => v - b[i]), largo = a => Math.hypot(...a), punto = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cruz = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const uni = a => { const l = largo(a) || 1; return a.map(v => v / l); };
const angulo = (a, b) => Math.acos(Math.max(-1, Math.min(1, punto(uni(a), uni(b)))));
const tope = v => Math.min(1, Math.max(0, v));
export const dist = (a, b) => largo(resta(a, b));

// P: lista de 25 posiciones [x,y,z] en metros, en el orden de PUNTOS.
export function medidas(P) {
  const dobla = b => angulo(resta(P[b + 1], P[b]), resta(P[b + 2], P[b + 1])) + angulo(resta(P[b + 2], P[b + 1]), resta(P[b + 3], P[b + 2])) + angulo(resta(P[b + 3], P[b + 2]), resta(P[b + 4], P[b + 3]));
  const ancho = dist(P[6], P[21]) || .07; // nudillo del índice al del meñique
  const pulgar = angulo(resta(P[2], P[1]), resta(P[3], P[2])) + angulo(resta(P[3], P[2]), resta(P[4], P[3]));
  const opone = 1 - dist(P[4], P[21]) / (1.6 * ancho);               // la punta del pulgar va hacia el meñique
  return [pulgar, dobla(5), dobla(10), dobla(15), dobla(20), opone];
}
export const RANGO = { abierta: [.25, .35, .35, .35, .4, -.25], puno: [1.3, 3.6, 3.8, 3.7, 3.5, .35] };
export function canales(P, rango = RANGO) {
  const m = medidas(P).map((v, i) => tope((v - rango.abierta[i]) / Math.max(.2, rango.puno[i] - rango.abierta[i])));
  m[5] = .7 + .3 * m[5]; // el pulgar espera ya frente a la palma: si girara mientras cierra, tiraría el objeto
  m.push(.3 * (m[3] + m[4])); // los lentes casi no ven el hueco de la palma: se deduce del anular y el meñique
  // Al juntar pulgar e índice, los dedos reales casi no se doblan: aquí se pide cerrar por la distancia.
  const pinza = tope((.055 - dist(P[4], P[9])) / .035);
  m[0] = Math.max(m[0], pinza); m[1] = Math.max(m[1], pinza);
  if (pinza > 0) m[5] = Math.max(m[5], .85 * pinza);
  return m;
}
// Pinza usada como permiso: cierra a 2 cm y solo suelta al pasar de 4 cm, para que no parpadee.
export class Pinza { constructor() { this.si = false; } lee(P) { const d = dist(P[4], P[9]); return this.si = d < (this.si ? .04 : .02); } }
// Base de la muñeca: x derecha de la palma, para medir cuánto giró desde que diste permiso.
export function marco(P) {
  const z = uni(resta(P[11], P[0])), t = resta(P[6], P[21]), y = uni(cruz(z, t)), x = cruz(y, z);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}
// Filtro One Euro: quita el temblor cuando vas lento y casi no retrasa cuando vas rápido.
export class Filtro {
  constructor(corte = 1.5, beta = .6) { this.c = corte; this.b = beta; this.x = null; this.v = 0; }
  pasa(x, dt) {
    if (this.x === null || dt <= 0) { this.x ??= x; return this.x; }
    const a = f => 1 / (1 + 1 / (2 * Math.PI * f * dt)), v = (x - this.x) / dt; this.v += a(1) * (v - this.v);
    return this.x += a(this.c + this.b * Math.abs(this.v)) * (x - this.x);
  }
}
