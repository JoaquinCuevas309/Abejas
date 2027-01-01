// Mano inventada con huesos de tamaño humano: comprueba que doblar los dedos sube los canales.
import { canales, medidas, Pinza, marco, Filtro } from '../manos.js';
import { directa, inversa, LIMITES } from '../cinematica.js';
import { Maestro } from '../maestro.js';
import { Q0 } from '../modelo.js';
import assert from 'node:assert/strict';
export function mano(c, { pinza = false } = {}) { // c: cierre 0..1; z = dedos, y = dorso, x = hacia el pulgar
  const P = [[0, 0, 0]], t = c * 1.1;
  const m = [.022, -.008, .03], d = (a, b) => [Math.cos(a) * Math.cos(b), -Math.sin(b) * .9, Math.sin(a) * Math.cos(b)]; let p = m; P.push(p);
  [[.9, .1], [.95 + t * .5, .15 + t], [1 + t, .2 + t * 1.3]].forEach(([a, b], i) => { const v = d(a, b), L = [.042, .032, .026][i]; p = p.map((x, k) => x + v[k] * L); P.push(p); });
  [[.026, .09], [.004, .092], [-.016, .087], [-.034, .078]].forEach(([x, L0], i) => {
    P.push([x * .7, 0, .02]); let q = [x, 0, L0], a = 0; P.push(q); [.042, .026, .022].forEach((L, k) => { a += .08 + c * [1.4, 1.7, 1.1][k]; q = [q[0], q[1] - Math.sin(a) * L * (i === 3 ? .8 : 1), q[2] + Math.cos(a) * L * (i === 3 ? .8 : 1)]; P.push(q); });
  });
  if (pinza) P[4] = P[9].map((v, i) => v + [0, -.008, 0][i]); return P;
}
if (process.argv[1].endsWith('manos.mjs')) {
  const a = canales(mano(0)), m = canales(mano(.5)), p = canales(mano(1));
  for (let i = 0; i < 5; i++) { assert(a[i] < .12, `abierta ${i} ${a}`); assert(p[i] > .9, `puño ${i} ${p}`); assert(m[i] > a[i] && m[i] < p[i], `a la mitad ${i}`); }
  const z = canales(mano(.25, { pinza: true })); assert(z[0] === 1 && z[1] === 1 && z[5] > .8 && z[3] < .6, `pinza ${z}`);
  const q = new Pinza(); assert(q.lee(mano(.25, { pinza: true })) && !q.lee(mano(0)));
  const M = marco(mano(0)); assert(Math.abs(M[8] - 1) < .05 && Math.abs(M[4] - 1) < .05);
  const f = new Filtro(); f.pasa(0, .014); let y = 0; for (let i = 0; i < 40; i++) y = f.pasa(1, .014); assert(y > .95);
  // La cinemática inversa regresa a la misma postura desde posiciones cercanas.
  let peor = 0, n = 0, s = 7; const az = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 300; k++) { const a0 = LIMITES.map(([l, h]) => l + (h - l) * (.15 + .7 * az())), d = directa(a0), i = inversa(d.p, d.R, a0.map(v => v + (az() - .5) * .3), 60), e = directa(i); const err = Math.hypot(...e.p.map((v, j) => v - d.p[j])); peor = Math.max(peor, err); if (err < .002) n++; }
  assert(n >= 290, `cinemática: ${n} de 300`);
  // Al dar permiso el brazo no salta, y luego copia un movimiento de 5 cm.
  const ms = new Maestro(6), sal = [...Array(7).fill(0), ...[Q0[4], Q0[5], Q0[3], Q0[2], Q0[1], Q0[0]].map(v => v * 180 / Math.PI)], I = [1,0,0,0,1,0,0,0,1]; ms.engancha([1, 2, 1], I, sal);
  const o = ms.objetivo(Array(7).fill(0), [1, 2, 1], I, sal); o.forEach((v, i) => assert(Math.abs(v - sal[i]) < .5));
  let u; for (let i = 0; i < 10; i++) u = ms.objetivo(Array(7).fill(0), [1, 2, 1.05], I, sal); const P1 = directa(ms.q).p, P0 = directa(Q0).p; assert(Math.abs(P1[2] - P0[2] - .05) < .003);
  console.log('manos y cinemática: bien', `(${n} de 300 posturas, peor error ${(peor * 1000).toFixed(1)} mm)`);
}
