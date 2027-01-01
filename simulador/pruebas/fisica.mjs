// Ejecuta la demostración de cada etapa y comprueba el resultado. Uso: node pruebas/fisica.mjs [etapa] [carga]
import cargaMujoco from '../lib/mujoco.js';
import { crea, Mundo, META } from '../modelo.js';
import { Control, ESTADO } from '../control.js';
import { objetivo, duracion } from '../guion.js';
const mj = await cargaMujoco(), ver = process.argv.includes('-v'), num = process.argv.slice(2).filter(a => !isNaN(a)).map(Number);
const casos = num.length ? [num] : [[1], [4, .05], [4, .1], [5, .25], [5, .5], [5, 1], [6, .25], [6, .5], [6, 1]];
let mal = 0;
for (const [etapa, carga] of casos) {
  const def = crea(etapa, { carga }), w = new Mundo(mj, def), c = new Control(def.config, def.inicio), z0 = w.objeto?.[2] ?? 0;
  let arriba = 0, maxPar = [0, 0, 0, 0, 0, 0], sujeto = null, f5 = null, t0 = performance.now(), T = duracion(etapa) + .5, pasos = 0;
  for (let t = -.1; t < T; t += .02) {
    const o = objetivo(etapa, Math.max(0, t));
    c.paso({ objetivo: o, permiso: t > 0, mano: true, edad: 0, paro: false, falla: false, reinicio: false, listo: true }, 20);
    w.ordena(c.salida); w.paso(10); pasos += 10;
    if (etapa >= 4) { arriba = Math.max(arriba, w.objeto[2] - z0); if (etapa === 6) w.pares().forEach((p, i) => maxPar[i] = Math.max(maxPar[i], Math.abs(p))); }
    if (t > (etapa === 1 ? 4.8 : 8.7) && !sujeto) { sujeto = w.objeto ? w.objeto[2] - z0 : 1; f5 = w.fuerzas(); f5.ang = w.angulos('indice'); }
    if (ver && Math.round(t * 50) % 50 === 0) console.log(t.toFixed(1), c.estado, w.objeto?.map(x => +x.toFixed(3)), JSON.stringify(w.fuerzas(), (k, x) => typeof x === 'number' ? +x.toFixed(1) : x), w.angulos('indice').map(Math.round).join('/'), 'pulgar', w.angulos('pulgar').map(Math.round).join('/'));
  }
  const ms = (performance.now() - t0) / pasos, fin = w.objeto;
  const ok = etapa === 1 ? f5.indice?.filter(x => x > .2).length >= 3 : etapa === 6 ? sujeto > .05 && Math.hypot(fin[0] - META[0], fin[1] - META[1]) < .05 : sujeto > .06 && fin[2] < z0 + .01;
  if (!ok) mal++;
  console.log(ok ? 'BIEN' : 'FALLA', `etapa ${etapa}`, carga ? `${carga * 1000} g` : '', etapa > 3 ? `sostenido a ${(sujeto * 1000).toFixed(0)} mm, final ${fin.map(x => (x * 1000).toFixed(0))}` : `ángulos ${f5.ang.map(Math.round)}`, JSON.stringify(f5, (k, x) => typeof x === 'number' ? +x.toFixed(1) : x), etapa === 6 ? `pares ${maxPar.map(x => x.toFixed(1))}` : '', `${ms.toFixed(3)} ms/paso`);
  w.borra();
}
process.exitCode = mal ? 1 : 0;
