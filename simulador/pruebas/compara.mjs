// Da las mismas entradas a control.js y a control.h (compilado con g++) y compara paso por paso.
import { spawnSync } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import assert from 'node:assert/strict';
import { Control, ESTADO as E } from '../control.js';
const exe = join(mkdtempSync(join(tmpdir(), 'abejas-')), 'compara'), src = new URL('../../firmware/pruebas/compara.cpp', import.meta.url).pathname;
const g = spawnSync('g++', ['-std=c++17', '-Wall', '-O1', '-o', exe, src], { encoding: 'utf8' }); assert.equal(g.status, 0, g.stderr);
let s = 42; const az = () => (s = s * 16807 % 2147483647) / 2147483647, pasos = []; let e = { permiso: false, mano: true, paro: false, falla: false, reinicio: false, listo: false, edad: 0, objetivo: Array(13).fill(0) };
for (let i = 0; i < 60000; i++) {
  const c = (p, k, v) => { if (az() < p) e = { ...e, [k]: v }; }; c(.02, 'permiso', az() < .85); c(.01, 'mano', az() < .9); c(.01, 'edad', az() < .8 ? Math.floor(az() * 200) : 150 + Math.floor(az() * 200)); c(e.paro ? .2 : .002, 'paro', !e.paro); c(e.falla ? .2 : .001, 'falla', !e.falla); c(.1, 'reinicio', az() < .5); c(.1, 'listo', az() < .9);
  if (az() < .03) e = { ...e, objetivo: Array.from({ length: 13 }, (_, i) => +(i < 7 ? az() * 1.4 - .2 : az() * 360 - 180).toFixed(4)) }; if (az() < .0005) e = { ...e, objetivo: e.objetivo.map((v, i) => i === 3 ? NaN : v) };
  pasos.push({ dt: 10 + Math.floor(az() * 20), ...e });
}
const r = spawnSync(exe, { input: pasos.map(p => [p.dt, p.edad, ...['permiso', 'mano', 'paro', 'falla', 'reinicio', 'listo'].map(k => +p[k]), ...p.objetivo.map(v => Number.isNaN(v) ? 'nan' : v)].join(' ')).join('\n'), encoding: 'utf8', maxBuffer: 1e8 }).stdout.trim().split('\n');
const js = new Control(), vistos = {}; let antes = js.estado, sal = [...js.salida];
pasos.forEach((p, i) => {
  js.paso(p, p.dt); const c = r[i].split(' ').map(Number); assert.equal(c[0], js.estado, `paso ${i}`); js.salida.forEach((v, k) => assert(Math.abs(v - c[k + 1]) < .01, `paso ${i} canal ${k}: ${v} y ${c[k + 1]}`)); vistos[`${antes}>${js.estado}`] = 1;
  // Reglas que nunca se deben romper
  const movio = js.salida.some((v, k) => v !== sal[k]); if (movio) assert([E.ACERCAMIENTO, E.ACTIVO].includes(js.estado) && p.permiso && p.mano && p.edad <= 200 && !p.paro && !p.falla, `se movió sin permiso en ${i}`);
  js.salida.forEach((v, k) => assert(v >= js.c.min[k] && v <= js.c.max[k] && Math.abs(v - sal[k]) <= js.c.vel[k] * p.dt / 1000 + 1e-9)); if (p.paro || p.falla) assert.equal(js.estado, E.PARO); assert(!(antes === E.PAUSA && js.estado === E.ACTIVO));
  antes = js.estado; sal = [...js.salida];
});
assert.equal(r.length, pasos.length); console.log('control: bien,', pasos.length, 'pasos iguales en JavaScript y C++;', Object.keys(vistos).filter(k => k[0] !== k[2]).length, 'cambios de estado distintos probados');
