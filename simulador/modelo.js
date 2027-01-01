// Modelo físico (MuJoCo) de cada etapa. Unidades: metros, kilos, newtons.
import { BRAZO, AGARRE, directa, inversa, aCanales, deCanales } from './cinematica.js';
import { CONFIG_BRAZO } from './control.js';

export const ETAPAS = [
  { n: 1, nombre: 'Dedo', meta: 'Cierra sobre el tubo y mira cuánta fuerza hace cada falange.' },
  { n: 2, nombre: 'Dedo con RV', meta: 'Mueve tu índice. Corta la señal y comprueba que el dedo se queda quieto.' },
  { n: 3, nombre: 'Cámara', meta: 'Mueve el dedo mirando solo la pantalla, con el retraso del video.' },
  { n: 4, nombre: 'Pinza', meta: 'Levanta el cubo con pulgar e índice, y suéltalo.' },
  { n: 5, nombre: 'Mano', meta: 'Rodea la botella con toda la mano y levántala.' },
  { n: 6, nombre: 'Brazo', meta: 'Lleva la botella hasta el círculo.' },
];
// Datos del dedo v2. Los brazos son la distancia del hilo al eje de cada junta.
export const DEDO = { largos: [.032, .024, .022, .028], limites: [68, 60, 52, 47], brazos: [.0066, .005, .0037, .0037], anchos: [.02, .018, .0176, .016], masas: [.013, .010, .008, .009] };
export const SERVO = { par: .6, carrete: .011, friccion: .4 };       // N·m, m, pérdida supuesta del hilo
export const TENSION = SERVO.par / SERVO.carrete * (1 - SERVO.friccion);
export const PAR_BRAZO = [5.9, 14.7, 9.8, 2.94, 2.94, 2.94];          // par de bloqueo supuesto, N·m
export const RESORTE = 4.9;                                           // ayuda del resorte del hombro, N·m
export const ROCE = .6;
const CREMA = 0xece7dc, NARANJA = 0xf26b3a, OSCURO = 0x24292f, METAL = 0xb9bec4, AZUL = 0x2f6bff;
const rad = g => g * Math.PI / 180, f = v => +v.toFixed(6), v3 = a => a.map(f).join(' ');

function dedo(v, id, { pos, ejes = '1 0 0 0 1 0', escala = 1, pulgar = false }) {
  const usa = pulgar ? [0, 1, 3] : [0, 1, 2, 3], mallas = ['proximal', 'media', 'intermedia', 'distal'];
  let xml = '', cierre = '', z = null, tendon = '', carrera = 0;
  usa.forEach((k, i) => {
    const L = DEDO.largos[k] * escala, w = DEDO.anchos[k] * escala / 2, n = `${id}${i}`, ultimo = i === usa.length - 1;
    // El pulgar salta una falange: la punta se apoya en la media.
    xml += `<body name="${n}" pos="${z === null ? v3(pos) : `0 0 ${f(z)}`}" ${z === null ? `xyaxes="${ejes}"` : ''}>
<joint name="j${n}" axis="1 0 0" range="0 ${DEDO.limites[k]}" stiffness=".012" springref="-25" damping=".004" armature="2e-5" frictionloss=".002"/>
<geom class="${ultimo ? 'punta' : 'hueso'}" type="box" size="${f(w)} ${f(.0084 * escala)} ${f((ultimo ? .020 * escala : L) / 2)}" pos="0 ${f(-.0003)} ${f((ultimo ? .020 * escala : L) / 2)}" mass="${f(DEDO.masas[k] * escala)}"/>`;
    if (ultimo) xml += `<geom class="punta" type="capsule" size="${f(.0082 * escala)}" fromto="${f(-.0035 * escala)} 0 ${f(.0195 * escala)} ${f(.0035 * escala)} 0 ${f(.0195 * escala)}" mass=".001"/><site name="p${id}" pos="0 ${f(-.008 * escala)} ${f(.018 * escala)}"/>`;
    v.push({ body: n, malla: mallas[k], escala, color: CREMA });
    if (ultimo) v.push({ body: n, malla: 'yema', escala, color: NARANJA });
    tendon += `<joint joint="j${n}" coef="${DEDO.brazos[k]}"/>`; carrera += DEDO.brazos[k] * rad(DEDO.limites[k]);
    cierre += '</body>'; z = L;
  });
  return {
    xml: xml + cierre, tendon: `<fixed name="t${id}">${tendon}</fixed>`,
    actuador: `<general name="a${id}" tendon="t${id}" gainprm="9000" biastype="affine" biasprm="0 -9000 -25" forcelimited="true" forcerange="0 ${f(TENSION)}" ctrlrange="-.001 .03"/>`,
    carrera: carrera + .004, // el hilo sigue jalando cuando el dedo ya topó
  };
}

function mano(v, dedos, conPulgar) {
  const X = [.045, .015, -.015, -.045], Z = [.092, .096, .091, .083], E = [1, 1, 1, .87], ids = ['indice', 'medio', 'anular', 'menique'];
  const d = {}, usa = dedos.map(i => ids[i]);
  let a = '', b = '';
  dedos.forEach(i => { d[ids[i]] = dedo(v, ids[i], { pos: [X[i], 0, Z[i]], escala: E[i] }); if (i < 2) a += d[ids[i]].xml; else b += d[ids[i]].xml; });
  if (conPulgar) d.pulgar = dedo(v, 'pulgar', { pos: [.010, 0, 0], ejes: '0 -1 0 0 0 -1', pulgar: true });
  v.push({ body: 'mano', tipo: 'caja', pos: [.029, .004, .046], tam: [.060, .024, .078], color: CREMA, radio: .006 },
    { body: 'mano', tipo: 'caja', pos: [.029, .0175, .046], tam: [.044, .004, .056], color: OSCURO, radio: .001 },
    { body: 'mano', tipo: 'cil', pos: [0, .003, .002], tam: [.019, .026], color: METAL });
  dedos.forEach(i => v.push({ body: i < 2 ? 'mano' : 'arco', tipo: 'caja', pos: [X[i], .002, Z[i] - .008], tam: [.0265, .021, .022], color: CREMA, radio: .004 }));
  v.push({ body: 'arco', tipo: 'caja', pos: [-.031, .004, .044], tam: [.056, .024, .070], color: CREMA, radio: .006 });
  if (conPulgar) v.push({ body: 'opone', tipo: 'cil', pos: [0, 0, 0], tam: [.011, .030], color: METAL }, { body: 'opone', tipo: 'caja', pos: [.006, 0, 0], tam: [.014, .026, .020], color: CREMA, radio: .003 });
  const xml = `<geom class="hueso" type="box" size=".030 .012 .039" pos=".029 .004 .046" mass=".085"/><site name="agarre" pos="${v3(AGARRE)}"/>
${a}<body name="arco"><joint name="jarco" axis="0 0 1" range="0 20" damping=".02" armature="1e-4"/>
<geom class="hueso" type="box" size=".028 .012 .036" pos="-.031 .004 .044" mass=".065"/>${b}</body>
${conPulgar ? `<body name="opone" pos=".047 -.012 .026"><joint name="jopone" axis="0 0 -1" range="0 105" damping=".02" armature="1e-4"/><geom type="sphere" size=".008" mass=".012" contype="0" conaffinity="0"/>${d.pulgar.xml}</body>` : ''}`;
  return {
    xml, tendones: Object.values(d).map(x => x.tendon).join(''), carreras: d,
    actuadores: Object.values(d).map(x => x.actuador).join('') + `<position name="aarco" joint="jarco" kp="6" kv=".15" forcerange="-1.5 1.5"/>` + (conPulgar ? '<position name="aopone" joint="jopone" kp="5" kv=".12" forcerange="-1.2 1.2"/>' : ''),
    ids: usa,
  };
}

const CARRO = { min: [-.12, -.16, -.06], max: [.22, .14, .28] }; // recorrido del soporte de prueba, m
export const INICIO_CARRO = [.09, 0, 0];
export const CUBO = [-.037, .341];
export const META = [.16, .36];
export const Q0 = inversa([.085, .37, .125], directa([0, 0, 0, 0, 0, 0]).R, [-.3, 1, -1.7, 0, .7, .3], 300);

export function crea(etapa, { carga = etapa === 4 ? .1 : .5 } = {}) {
  const v = []; let cuerpo = '', tend = '', act = '', carreras = {}, objeto = null, config = { ...CONFIG_BRAZO }, inicio = Array(13).fill(0);
  if (etapa <= 3) {
    // marco del dedo: x = eje de las juntas, -y = lado de la palma, z = hacia la punta
    const d = dedo(v, 'indice', { pos: [0, 0, .082] });
    for (const m of ['base', 'servo', 'carrete', 'tapa']) v.push({ body: 'banco', malla: m, color: m === 'servo' ? OSCURO : m === 'carrete' ? METAL : m === 'tapa' ? AZUL : CREMA });
    v.push({ body: 'tubo', tipo: 'cil', eje: 'x', pos: [0, 0, 0], tam: [.016, .1], color: AZUL },
      { body: 'banco', tipo: 'caja', pos: [-.058, -.031, .045], tam: [.008, .03, .09], color: METAL, radio: .002 }, { body: 'banco', tipo: 'caja', pos: [.058, -.031, .045], tam: [.008, .03, .09], color: METAL, radio: .002 });
    cuerpo = `<body name="banco" pos="0 .32 0" xyaxes="0 -1 0 1 0 0"><geom type="box" size=".045 .045 .026" pos="0 .009 .026" mass=".2"/>
<body name="tubo" pos="0 -.031 .078"><geom name="objeto" class="objeto" type="cylinder" size=".016 .05" quat=".70710678 0 .70710678 0"/></body>${d.xml}</body>`;
    tend = d.tendon; act = d.actuador; carreras = { indice: d };
  } else {
    const m = mano(v, etapa === 4 ? [0] : [0, 1, 2, 3], true);
    tend = m.tendones; act = m.actuadores; carreras = m.carreras;
    if (etapa < 6) {
      const s = ['x', 'y', 'z'].map((e, i) => `<joint name="s${e}" type="slide" axis="${[0, 1, 2].map(k => +(k === i)).join(' ')}" range="${CARRO.min[i]} ${CARRO.max[i]}" damping="25" armature=".5"/>`).join('');
      cuerpo = `<body name="carro" pos="0 .24 .09"><joint name="sx" type="slide" axis="1 0 0" range="${CARRO.min[0]} ${CARRO.max[0]}" damping="25" armature=".5"/>${s.slice(s.indexOf('<joint name="sy"'))}<geom type="sphere" size=".01" mass=".2" contype="0" conaffinity="0"/><body name="mano" xyaxes="0 0 1 1 0 0">${m.xml}</body></body>`;
      act += ['x', 'y', 'z'].map(e => `<position name="as${e}" joint="s${e}" kp="3000" kv="120" forcerange="-60 60"/>`).join('');
      v.push({ body: 'carro', tipo: 'caja', pos: [.0, -.03, 0], tam: [.05, .06, .05], color: METAL, radio: .006 }, { body: 'carro', tipo: 'cil', eje: 'z', pos: [0, -.045, .2], tam: [.008, .4], color: METAL });
      for (let i = 0; i < 3; i++) {
        const c = 7 + i; for (const k of ['min', 'max', 'vel', 'lento', 'tol']) config[k] = [...config[k]];
        config.min[c] = CARRO.min[i] * 1000; config.max[c] = CARRO.max[i] * 1000; config.vel[c] = 400; config.lento[c] = 80; config.tol[c] = 10; inicio[c] = INICIO_CARRO[i] * 1000;
      }
    } else {
      const j = (n, e, a, b, k, par, ar) => `<joint name="${n}" axis="${e}" range="${a} ${b}" damping="${k * .03}" armature="${ar}"/>`;
      cuerpo = `<geom type="cylinder" size=".05 .05" pos="0 0 .05"/><body name="base" pos="0 0 ${BRAZO.base}">${j('q0', '0 0 1', -150, 150, 20, 0, .05)}<geom type="cylinder" size=".04 .03" pos="0 0 -.045" mass=".3" contype="0" conaffinity="0"/>
<body name="superior">${j('q1', '1 0 0', -20, 120, 20, 0, .06)}<geom class="brazo" type="capsule" size=".024" fromto="0 .03 0 0 .22 0" mass=".35"/><geom class="brazo" type="sphere" size=".02" pos="0 .25 0" mass=".16"/>
<body name="codo" pos="0 ${BRAZO.superior} 0">${j('q2', '1 0 0', -150, 0, 15, 0, .04)}<geom class="brazo" type="capsule" size=".026" fromto="0 .03 0 0 .12 0" mass=".3"/>
<body name="antebrazo" pos="0 .1 0">${j('q3', '0 1 0', -90, 90, 8, 0, .01)}<geom class="brazo" type="capsule" size=".022" fromto="0 .01 0 0 .07 0" mass=".335"/>
<body name="muneca" pos="0 ${f(BRAZO.antebrazo - .1)} 0">${j('q4', '1 0 0', -70, 70, 8, 0, .01)}<geom type="sphere" size=".014" mass=".03" contype="0" conaffinity="0"/>
<body name="palma">${j('q5', '0 0 1', -40, 40, 8, 0, .01)}<geom type="sphere" size=".012" mass=".02" contype="0" conaffinity="0"/>
<body name="mano" xyaxes="0 0 1 1 0 0">${m.xml}</body></body></body></body></body></body></body>`;
      act += [800, 900, 700, 150, 150, 150].map((kp, i) => `<position name="aq${i}" joint="q${i}" kp="${kp}" kv="${f(kp * .045)}" forcerange="${-PAR_BRAZO[i]} ${PAR_BRAZO[i]}"/>`).join('');
      v.push({ body: 'mundo', tipo: 'cil', eje: 'z', pos: [0, 0, .008], tam: [.095, .016], color: METAL }, { body: 'mundo', tipo: 'cil', eje: 'z', pos: [0, 0, .06], tam: [.05, .1], color: CREMA },
        { body: 'base', tipo: 'cil', eje: 'z', pos: [0, 0, -.045], tam: [.044, .04], color: OSCURO }, { body: 'base', tipo: 'caja', pos: [-.036, 0, -.006], tam: [.010, .052, .066], color: CREMA, radio: .004 }, { body: 'base', tipo: 'caja', pos: [.036, 0, -.006], tam: [.010, .052, .066], color: CREMA, radio: .004 },
        { body: 'superior', tipo: 'cil', eje: 'x', pos: [0, 0, 0], tam: [.027, .06], color: OSCURO }, { body: 'superior', tipo: 'caja', pos: [0, .125, 0], tam: [.040, .205, .044], color: CREMA, radio: .012 }, { body: 'superior', tipo: 'caja', pos: [0, .125, 0], tam: [.042, .12, .018], color: AZUL, radio: .004 },
        { body: 'codo', tipo: 'cil', eje: 'x', pos: [0, 0, 0], tam: [.024, .062], color: OSCURO }, { body: 'codo', tipo: 'caja', pos: [0, .055, 0], tam: [.050, .085, .050], color: CREMA, radio: .012 },
        { body: 'antebrazo', tipo: 'cil', eje: 'y', pos: [0, .004, 0], tam: [.027, .016], color: METAL }, { body: 'antebrazo', tipo: 'caja', pos: [0, .052, 0], tam: [.046, .084, .046], color: CREMA, radio: .012 }, { body: 'antebrazo', tipo: 'caja', pos: [0, .048, 0], tam: [.048, .050, .026], color: OSCURO, radio: .003 },
        { body: 'muneca', tipo: 'cil', eje: 'x', pos: [0, 0, 0], tam: [.014, .046], color: OSCURO }, { body: 'mundo', tipo: 'anillo', pos: [META[0], META[1], .001], tam: [.05, .058], color: NARANJA });
      aCanales(Q0).forEach((g, i) => inicio[7 + i] = g);
    }
    const esCubo = etapa === 4, h = esCubo ? .015 : .085;
    objeto = { carga, pos: esCubo ? [...CUBO, .1 + h] : etapa === 5 ? [.02, .342, h] : [-.045, .385, h], alto: h };
    if (esCubo) v.push({ body: 'objeto', tipo: 'caja', pos: [0, 0, 0], tam: [.03, .03, .03], color: AZUL, radio: .003 }, { body: 'mundo', tipo: 'caja', pos: [-.0315, CUBO[1], .05], tam: [.087, .08, .1], color: METAL, radio: .004 });
    else v.push({ body: 'objeto', tipo: 'cil', eje: 'z', pos: [0, 0, -.008], tam: [.031, .154], color: AZUL }, { body: 'objeto', tipo: 'cil', eje: 'z', pos: [0, 0, .077], tam: [.016, .016], color: NARANJA }, { body: 'objeto', tipo: 'cil', eje: 'z', pos: [0, 0, 0], tam: [.0314, .05], color: 0xffffff });
    if (esCubo) cuerpo += `<geom type="box" size=".0435 .04 .05" pos="${v3([-.0315, CUBO[1], .05])}"/>`;
    cuerpo += `<body name="objeto" pos="${v3(objeto.pos)}"><freejoint/><geom name="objeto" class="objeto" type="${esCubo ? 'box' : 'cylinder'}" size="${esCubo ? '.015 .015 .015' : `.031 ${h}`}" mass="${carga}"/></body>`;
  }
  const xml = `<mujoco model="abejas${etapa}"><compiler angle="degree" autolimits="true"/>
<option timestep=".002" integrator="implicitfast" cone="elliptic" impratio="10" iterations="30" noslip_iterations="3"/>
<default><geom friction="${ROCE} .005 .0002" condim="4" solref=".006 1"/>
<default class="hueso"><geom contype="0" conaffinity="1"/></default><default class="punta"><geom contype="2" conaffinity="3"/></default>
<default class="brazo"><geom contype="0" conaffinity="1"/></default><default class="objeto"><geom contype="1" conaffinity="1"/></default></default>
<worldbody><geom name="mesa" type="plane" size="1 1 .1"/>${cuerpo}</worldbody><tendon>${tend}</tendon><actuator>${act}</actuator></mujoco>`;
  return { etapa, xml, visuales: v, carreras, objeto, config, inicio, carga };
}

// ---------- envoltura de MuJoCo ----------
const DEDOS = ['pulgar', 'indice', 'medio', 'anular', 'menique'];
export class Mundo {
  constructor(mj, def) {
    this.mj = mj; this.def = def; this.m = mj.MjModel.from_xml_string(def.xml); this.d = new mj.MjData(this.m);
    const T = mj.mjtObj, id = (t, n) => mj.mj_name2id(this.m, t.value, n);
    this.cuerpo = n => id(T.mjOBJ_BODY, n);
    this.act = {}; for (const n of [...DEDOS, 'opone', 'arco', 'sx', 'sy', 'sz', 'q0', 'q1', 'q2', 'q3', 'q4', 'q5']) { const k = id(T.mjOBJ_ACTUATOR, 'a' + n); if (k >= 0) this.act[n] = k; }
    this.dof = {}; this.adr = {}; for (let i = 0; i < 6; i++) { const k = id(T.mjOBJ_JOINT, 'q' + i); if (k >= 0) { this.dof[i] = this.m.jnt_dofadr[k]; this.adr[i] = this.m.jnt_qposadr[k]; } }
    for (const e of ['sx', 'sy', 'sz']) { const k = id(T.mjOBJ_JOINT, e); if (k >= 0) this.adr[e] = this.m.jnt_qposadr[k]; }
    const k = id(T.mjOBJ_GEOM, 'objeto'); this.geomObjeto = k; this.idObjeto = this.cuerpo('objeto');
    this.dedoDe = {}; for (const n of DEDOS) for (let i = 0; i < 4; i++) { const b = this.cuerpo(n + i); if (b > 0) this.dedoDe[b] = [n, i]; }
    this.buf = new mj.DoubleBuffer(6);
    if (def.etapa === 6) { Q0.forEach((v, i) => this.d.qpos[this.adr[i]] = v); }
    if (def.etapa === 4 || def.etapa === 5) ['sx', 'sy', 'sz'].forEach((e, i) => this.d.qpos[this.adr[e]] = INICIO_CARRO[i]);
    this.ordena(def.inicio); mj.mj_forward(this.m, this.d);
  }
  ordena(s) { // s: las 13 salidas del control
    const c = this.d.ctrl, a = this.act, def = this.def;
    DEDOS.forEach((n, i) => { if (n in a) c[a[n]] = -.001 + s[i] * (def.carreras[n].carrera + .001); });
    if ('opone' in a) c[a.opone] = s[5] * 105 * Math.PI / 180;
    if ('arco' in a) c[a.arco] = s[6] * 20 * Math.PI / 180;
    if ('sx' in a) ['sx', 'sy', 'sz'].forEach((e, i) => c[a[e]] = s[7 + i] / 1000);
    if ('q0' in a) deCanales(s.slice(7)).forEach((q, i) => c[a['q' + i]] = q);
  }
  paso(n = 1) {
    for (let i = 0; i < n; i++) { if (0 in this.dof) this.d.qfrc_applied[this.dof[1]] = RESORTE * Math.cos(this.d.qpos[this.adr[1]]); this.mj.mj_step(this.m, this.d); }
  }
  apaga(si) { // sin potencia: los servos dejan de sostener
    const g = this.m.actuator_gainprm, b = this.m.actuator_biasprm; if (!this.g0) { this.g0 = Float64Array.from(g); this.b0 = Float64Array.from(b); }
    if (si === this.apagado) return; this.apagado = si;
    for (let i = 0; i < g.length; i++) g[i] = si ? 0 : this.g0[i]; for (let i = 0; i < b.length; i++) b[i] = si ? 0 : this.b0[i];
  }
  fuerzas() { // fuerza normal de cada falange sobre el objeto, en N
    const r = {}, { m, d, mj } = this, n = d.ncon, cs = d.contact; r.mesa = 0;
    for (let i = 0; i < n; i++) {
      const c = cs.get(i), a = c.geom1, b = c.geom2; c.delete?.();
      const otro = a === this.geomObjeto ? b : b === this.geomObjeto ? a : -1; if (otro < 0) continue;
      mj.mj_contactForce(m, d, i, this.buf); const N = this.buf.GetView()[0], q = this.dedoDe[m.geom_bodyid[otro]];
      if (q) (r[q[0]] ??= [0, 0, 0, 0])[q[1]] += N; else if (m.geom_bodyid[otro] === 0) r.mesa += N; else r.palma = (r.palma || 0) + N;
    }
    cs.delete?.(); return r;
  }
  pares() { return [0, 1, 2, 3, 4, 5].map(i => this.d.actuator_force[this.act['q' + i]]); }
  get objeto() { const k = 3 * this.idObjeto; return this.idObjeto > 0 ? Array.from(this.d.xpos.subarray(k, k + 3)) : null; }
  angulos(n) { const r = []; for (let i = 0; i < 4; i++) { const j = this.mj.mj_name2id(this.m, this.mj.mjtObj.mjOBJ_JOINT.value, `j${n}${i}`); if (j >= 0) r.push(this.d.qpos[this.m.jnt_qposadr[j]] * 180 / Math.PI); } return r; }
  borra() { this.buf.delete(); this.d.delete(); this.m.delete(); }
}
