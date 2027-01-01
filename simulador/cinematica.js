// Cinemática del brazo. Mundo: x derecha, y adelante, z arriba, en metros.
// q = [base, hombro, codo, giro, muñeca arriba/abajo, muñeca a los lados] en radianes.
export const BRAZO = { base: .18, superior: .25, antebrazo: .22, mano: .11 };
export const AGARRE = [0, -.035, .11]; // centro de agarre en el marco de la mano
const EJES = ['z', 'x', 'x', 'y', 'x', 'z'];
const TRAMOS = [[0, 0, BRAZO.base], [0, 0, 0], [0, BRAZO.superior, 0], [0, .1, 0], [0, BRAZO.antebrazo - .1, 0], [0, 0, 0]];
export const LIMITES = [[-150, 150], [-20, 120], [-150, 0], [-90, 90], [-70, 70], [-40, 40]].map(l => l.map(g => g * Math.PI / 180));

export const por = (A, B) => { const R = Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[3*i+j] = A[3*i]*B[j] + A[3*i+1]*B[3+j] + A[3*i+2]*B[6+j]; return R; };
export const aplica = (A, v) => [0, 1, 2].map(i => A[3*i]*v[0] + A[3*i+1]*v[1] + A[3*i+2]*v[2]);
export const tras = A => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
const cruz = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const gira = (e, t) => { const c = Math.cos(t), s = Math.sin(t); return e === 'x' ? [1,0,0, 0,c,-s, 0,s,c] : e === 'y' ? [c,0,s, 0,1,0, -s,0,c] : [c,-s,0, s,c,0, 0,0,1]; };
const MANO = [0,1,0, 0,0,1, 1,0,0]; // columnas: x→arriba, y→derecha, z→adelante
export const identidad = () => [1,0,0, 0,1,0, 0,0,1];

export function directa(q) {
  let R = identidad(), p = [0, 0, 0]; const ejes = [], centros = [];
  for (let i = 0; i < 6; i++) {
    const t = aplica(R, TRAMOS[i]); p = p.map((v, k) => v + t[k]); centros.push(p);
    ejes.push(aplica(R, EJES[i] === 'x' ? [1,0,0] : EJES[i] === 'y' ? [0,1,0] : [0,0,1]));
    R = por(R, gira(EJES[i], q[i]));
  }
  R = por(R, MANO); const t = aplica(R, AGARRE);
  return { p: p.map((v, k) => v + t[k]), R, ejes, centros };
}
// vector de giro que lleva B hasta A
export function giroEntre(A, B) {
  const D = por(A, tras(B)), c = Math.max(-1, Math.min(1, (D[0] + D[4] + D[8] - 1) / 2)), t = Math.acos(c);
  const v = [D[7] - D[5], D[2] - D[6], D[3] - D[1]], s = 2 * Math.sin(t);
  return t < 1e-5 ? [0, 0, 0] : v.map(x => x * t / (Math.abs(s) < 1e-4 ? 1e-4 : s));
}
function resuelve(A, b) { // Gauss 6x6
  const n = b.length, M = A.map((f, i) => [...f, b[i]]);
  for (let i = 0; i < n; i++) {
    let k = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[k][i])) k = j;
    [M[i], M[k]] = [M[k], M[i]];
    for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; for (let c = i; c <= n; c++) M[j][c] -= f * M[i][c]; }
  }
  const x = Array(n); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}
const PESO = .12; // un radián de error de giro cuenta como 12 cm
export function inversa(p, R, q0, vueltas = 12) {
  let q = [...q0];
  for (let n = 0; n < vueltas; n++) {
    const d = directa(q), w = giroEntre(R, d.R);
    let e = [...p.map((v, k) => v - d.p[k]), ...w.map(v => v * PESO)];
    const largo = Math.hypot(...e); if (largo < 2e-4) break;
    if (largo > .08) e = e.map(v => v * .08 / largo);
    const J = Array.from({ length: 6 }, () => Array(6));
    for (let i = 0; i < 6; i++) { const l = cruz(d.ejes[i], d.p.map((v, k) => v - d.centros[i][k])); for (let k = 0; k < 3; k++) { J[k][i] = l[k]; J[k + 3][i] = d.ejes[i][k] * PESO; } }
    const A = J.map((f, i) => J.map((g, j) => f.reduce((s, v, k) => s + v * g[k], 0) + (i === j ? 4e-4 : 0)));
    const y = resuelve(A, e);
    q = q.map((v, i) => Math.max(LIMITES[i][0], Math.min(LIMITES[i][1], v + J.reduce((s, f, k) => s + f[i] * y[k], 0))));
  }
  return q;
}
export const G = 180 / Math.PI;
// canales 7..12 del mensaje: muñeca vertical, muñeca lateral, giro, codo, hombro, base
export const aCanales = q => [q[4], q[5], q[3], q[2], q[1], q[0]].map(v => v * G);
export const deCanales = c => [c[5], c[4], c[3], c[2], c[0], c[1]].map(v => v / G);
