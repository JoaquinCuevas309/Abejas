import * as T from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import cargaMujoco from './lib/mujoco.js';
import { ETAPAS, crea, Mundo, PAR_BRAZO } from './modelo.js';
import { Control, ESTADO, NOMBRES } from './control.js';
import { Maestro, Red } from './maestro.js';
import { objetivo, duracion } from './guion.js';
import { canales, Pinza, marco, Filtro, medidas, RANGO } from './manos.js';
import { Real } from './real.js';

const $ = i => document.getElementById(i), P = new URLSearchParams(location.search);
// ---------- carga ----------
async function baja(url, hecho) {
  const r = await fetch(url); if (!r.ok) throw Error(`${url}: ${r.status}`);
  const total = +r.headers.get('content-length') || 0, l = r.body.getReader(), t = []; let n = 0;
  for (;;) { const { done, value } = await l.read(); if (done) break; t.push(value); n += value.length; hecho(n, total); }
  const b = new Uint8Array(n); let k = 0; for (const x of t) { b.set(x, k); k += x.length; } return b;
}
let mj, mallas = {};
try {
  const wasm = await baja('./lib/mujoco.wasm', n => { $('barra').value = Math.min(.95, n / 6143410); $('carga').textContent = `Cargando la física: ${(n / 1e6).toFixed(1)} de 6.1 MB`; });
  const [m, { piezas, datos }] = await Promise.all([cargaMujoco({ wasmBinary: wasm.buffer }), fetch('./mallas.json').then(r => r.json())]);
  mj = m;
  const bin = Uint8Array.from(atob(datos), c => c.charCodeAt(0)).buffer;
  for (const [k, { desde, vertices: n }] of Object.entries(piezas)) {
    const g = mallas[k] = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(bin, desde, n * 3), 3));
    g.setAttribute('normal', new T.BufferAttribute(new Int8Array(bin, desde + n * 12, n * 3), 3, true));
  }
} catch (e) { $('carga').textContent = `No se pudo cargar el simulador (${e.message}). Recarga la página.`; $('barra').hidden = true; throw e; }

// ---------- escena ----------
const lienzo = $('c'), R = new T.WebGLRenderer({ canvas: lienzo, antialias: true });
R.setPixelRatio(Math.min(2, devicePixelRatio)); R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.xr.enabled = true; R.xr.setFoveation(1);
const escena = new T.Scene(); escena.background = new T.Color(0x16358f);
const cam = new T.PerspectiveCamera(42, 1, .01, 20), ROBOT = 5; cam.layers.enable(ROBOT);
escena.add(new T.HemisphereLight(0xffffff, 0x8a93b8, 1.5));
const sol = new T.DirectionalLight(0xfff4e6, 1.75); sol.castShadow = true; sol.shadow.mapSize.set(1024, 1024); sol.shadow.bias = -.0006; sol.shadow.normalBias = .004; sol.shadow.radius = 4;
Object.assign(sol.shadow.camera, { left: -.6, right: .6, top: .6, bottom: -.6, near: .1, far: 3 }); sol.shadow.camera.layers.enable(ROBOT);
// raiz lleva los ejes del robot (z arriba) a los de la pantalla y la RV (y arriba)
const raiz = new T.Group(); raiz.rotation.x = -Math.PI / 2; const sitio = new T.Group(); sitio.add(raiz); escena.add(sitio);
sol.position.set(-.5, -.1, 1.3); sol.target.position.set(0, .28, 0); raiz.add(sol, sol.target);
const mat = new Map(), material = c => mat.get(c) || (mat.set(c, new T.MeshStandardMaterial({ color: c, roughness: .55, metalness: c === 0xb9bec4 ? .5 : .02 })), mat.get(c));
const mesa = new T.Mesh(new T.BoxGeometry(.9, .80, .03), new T.MeshStandardMaterial({ color: 0xf2f0ea, roughness: .9 })); mesa.position.set(0, .30, -.0152); mesa.receiveShadow = true; raiz.add(mesa);
const robot = new T.Group(); raiz.add(robot);

// cámara del robot y su pantalla, con retraso de verdad: se guardan los cuadros y se muestran después
const camR = new T.PerspectiveCamera(48, 4 / 3, .02, 4); camR.layers.enable(ROBOT); raiz.add(camR);
const cuadros = Array.from({ length: 12 }, () => ({ rt: new T.WebGLRenderTarget(400, 300, { samples: 2 }), t: -1 })); let kCuadro = 0, tCuadro = 0;
const pantalla = new T.Mesh(new T.PlaneGeometry(.32, .24), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); pantalla.rotation.x = Math.PI / 2; raiz.add(pantalla);
const marcoP = new T.Mesh(new T.BoxGeometry(.34, .26, .01), material(0x24292f)); marcoP.position.z = -.006; pantalla.add(marcoP);
const lienzoReal = document.createElement('canvas'); lienzoReal.width = 640; lienzoReal.height = 480; const texReal = new T.CanvasTexture(lienzoReal); texReal.colorSpace = T.SRGBColorSpace; let hayReal = false;
const poste = new T.Mesh(new T.CylinderGeometry(.006, .006, 1), material(0xb9bec4)); poste.rotation.x = Math.PI / 2; const barra = new T.Mesh(poste.geometry, poste.material); raiz.add(poste, barra);
const cuerpoCam = new T.Mesh(new T.BoxGeometry(.034, .024, .026), material(0x24292f)); camR.add(cuerpoCam); cuerpoCam.position.z = .03;

function geometria(v) {
  if (v.malla) return mallas[v.malla];
  const [a, b, c] = v.tam;
  if (v.tipo === 'cil') { const g = new T.CylinderGeometry(a, a, b, 40); if (v.eje === 'x') g.rotateZ(Math.PI / 2); else if (v.eje === 'z') g.rotateX(Math.PI / 2); return g; }
  if (v.tipo === 'anillo') return new T.RingGeometry(a, b, 48);
  const r = v.radio || 0; if (!r) return new T.BoxGeometry(a, b, c);
  const s = new T.Shape(), x = a / 2 - r, y = b / 2 - r, e = Math.min(r * .4, .002);
  s.absarc(x, y, r - e, 0, Math.PI / 2); s.absarc(-x, y, r - e, Math.PI / 2, Math.PI); s.absarc(-x, -y, r - e, Math.PI, Math.PI * 1.5); s.absarc(x, -y, r - e, Math.PI * 1.5, Math.PI * 2);
  const g = new T.ExtrudeGeometry(s, { depth: c - 2 * e, bevelSize: e, bevelThickness: e, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -c / 2 + e); return g;
}

// ---------- etapa ----------
let w, def, control, maestro, red = new Red(), etapa = 0, cargaG = 500, partes = [], propias = [];
const demo = { si: false, t: 0 }, mando = { mano: 0, pulgar: .85, x: 0, y: 0, z: 0, giro: 0 };
let permiso = false, paro = false, reinicio = false, ahora = 0, tMsg = 0, tCtl = 0, resto = 0, antes = null, corteEn = 0, calib = null, lento = 0, tRegreso = 0, reinicioReal = 0;
let rango = RANGO; try { rango = JSON.parse(localStorage.getItem('abejas-rango-2')) || RANGO; } catch { /* sin memoria: rango normal */ }

function pon(n, { demoSi = demo.si } = {}) {
  w?.borra(); propias.forEach(g => g.dispose()); propias = []; robot.clear(); partes = [];
  const nueva = n !== etapa; etapa = n; if (nueva && n >= 4) cargaG = n === 4 ? 100 : 500;
  def = crea(n, { carga: cargaG / 1000 }); w = new Mundo(mj, def); control = new Control(def.config, def.inicio); maestro = new Maestro(n); red.cola = []; red.ultimo = null; red.corte = 0;
  const g = {};
  for (const v of def.visuales) {
    const geo = geometria(v); if (!geo) continue; if (!v.malla) propias.push(geo);
    const m = new T.Mesh(geo, material(v.color)); m.castShadow = v.tipo !== 'anillo'; m.receiveShadow = true; if (v.pos) m.position.set(...v.pos); if (v.escala) m.scale.setScalar(v.escala); if (v.tipo === 'anillo') m.material.side = T.DoubleSide;
    if (!g[v.body]) { g[v.body] = new T.Group(); robot.add(g[v.body]); const id = w.cuerpo(v.body); if (id > 0) partes.push([id, g[v.body]]); } g[v.body].add(m);
  }
  robot.traverse(o => o.layers.set(ROBOT));
  const c = n <= 3 ? [[-.12, .14, .36], [-.01, .33, .09]] : [[-.20, .02, .48], [-.04, .38, .10]];
  camR.position.set(...c[0]); camR.lookAt(raiz.localToWorld(new T.Vector3(...c[1])));
  { const [x, y, z] = c[0]; poste.position.set(x, .68, z / 2); poste.scale.y = z; barra.position.set(x, (.68 + y) / 2, z); barra.scale.y = .68 - y; }
  pantalla.position.set(n <= 3 ? .28 : .31, .56, n <= 3 ? .18 : .30);
  Object.assign(mando, { mano: 0, pulgar: .85, x: 0, y: 0, z: 0, giro: 0 }); permiso = false; paro = false; demo.si = demoSi; demo.t = 0; tRegreso = ahora + 200; corteEn = 0; $('nota').textContent = '';
  $('titulo').textContent = `${n}. ${ETAPAS[n - 1].nombre}`; $('meta').textContent = ETAPAS[n - 1].meta;
  document.querySelectorAll('#etapas button').forEach((b, i) => b.setAttribute('aria-pressed', i + 1 === n));
  if (nueva) { if (!R.xr.isPresenting) encuadra();  }
  pintaMando(); copia(); botones(); panelSucio = true;
}
const orb = new OrbitControls(cam, lienzo); orb.enableDamping = true; orb.maxPolarAngle = 1.65; orb.minDistance = .15; orb.maxDistance = 2;
function encuadra() {
  const c = etapa <= 3 ? [[-.20, -.10, .24], [.03, .36, .10]] : etapa < 6 ? [[-.42, -.16, .42], [.02, .36, .13]] : [[-.56, -.28, .50], [.03, .26, .13]];
  const k = Math.max(1, 1.15 / cam.aspect), q = raiz.localToWorld(new T.Vector3(...c[1])), p = raiz.localToWorld(new T.Vector3(...c[0]));
  orb.target.copy(q); cam.position.copy(q).add(p.sub(q).multiplyScalar(k)); orb.update();
}
function copia() { const p = w.d.xpos, q = w.d.xquat; for (const [i, g] of partes) { g.position.set(p[3*i], p[3*i+1], p[3*i+2]); g.quaternion.set(q[4*i+1], q[4*i+2], q[4*i+3], q[4*i]); } }

// ---------- manos en RV ----------
const bolas = new T.InstancedMesh(new T.SphereGeometry(.0065, 10, 8), new T.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: .55 }), 50); bolas.count = 0; bolas.frustumCulled = false; bolas.setColorAt(0, new T.Color(0xffffff)); escena.add(bolas);
const pinzaIzq = new Pinza(), filtros = Array.from({ length: 10 }, (_, i) => new Filtro(i < 7 ? 2 : 1.6, i < 7 ? 1.5 : 8)), v3 = new T.Vector3(), m4 = new T.Matrix4(), q4 = new T.Quaternion(), COLOR = { libre: new T.Color(0xffffff), si: new T.Color(0x7dffa0) };
let rvPermiso = false, rvMano = false, rv = null, colocado = false, yaw0 = 0, sobrePanel = [false, false];
function leeRV(frame, dt) {
  const ref = R.xr.getReferenceSpace(), ses = R.xr.getSession(); rvMano = false; let izq = false, n = 0;
  if (!colocado) { // la mesa aparece frente a ti, a la altura de tus manos
    const p = frame.getViewerPose(ref); if (p) { const { position: a, orientation: o } = p.transform; yaw0 = new T.Euler().setFromQuaternion(q4.set(o.x, o.y, o.z, o.w), 'YXZ').y; sitio.rotation.y = yaw0; sitio.position.set(a.x, Math.max(.55, a.y - .52), a.z).add(v3.set(0, 0, -.12).applyAxisAngle(new T.Vector3(0, 1, 0), yaw0)); sitio.updateMatrixWorld(true); colocado = true; }
  }
  for (const s of ses.inputSources) {
    const der = s.handedness === 'right';
    if (s.hand) {
      const L = []; for (const j of s.hand.values()) { const p = frame.getJointPose(j, ref); if (!p) break; const a = p.transform.position; v3.set(a.x, a.y, a.z); m4.makeTranslation(v3); bolas.setMatrixAt(n, m4); bolas.setColorAt(n++, !der && rvPermiso ? COLOR.si : COLOR.libre); raiz.worldToLocal(v3); L.push([v3.x, v3.y, v3.z]); }
      if (L.length !== 25) continue;
      if (der) { rvMano = true; rv = { dedos: canales(L, rango), p: L[0], R: marco(L), crudo: medidas(L) }; } else izq = pinzaIzq.lee(L) && !sobrePanel[0];
    } else if (s.gamepad) {
      const b = s.gamepad.buttons;
      if (!der) izq = ((b[1]?.pressed || b[0]?.pressed) && !sobrePanel[0]) || false;
      else { const p = s.gripSpace && frame.getPose(s.gripSpace, ref); if (p) { const { position: a, orientation: o } = p.transform; v3.set(a.x, a.y, a.z); raiz.worldToLocal(v3); m4.makeRotationFromQuaternion(raiz.getWorldQuaternion(new T.Quaternion()).invert().multiply(q4.set(o.x, o.y, o.z, o.w))); const e = m4.elements, g = b[0]?.value || 0; rvMano = true; rv = { dedos: [g, g, g, g, g, .85, g * .6], p: [v3.x, v3.y, v3.z], R: [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]] }; } }
    }
  }
  bolas.count = n; bolas.instanceMatrix.needsUpdate = true; bolas.instanceColor.needsUpdate = true;
  if (rvMano) { rv.dedos = rv.dedos.map((x, i) => filtros[i].pasa(x, dt)); rv.p = rv.p.map((x, i) => filtros[7 + i].pasa(x, dt)); if (calib) calibra(dt); }
  rvPermiso = izq;
}
function calibra(dt) {
  if (!rv.crudo) return; calib.t += dt; const puno = calib.t > 3; if (calib.t % 3 > 1.5) { const k = puno ? 'puno' : 'abierta', s = calib[k] ||= [0, Array(6).fill(0)]; s[0]++; rv.crudo.forEach((v, i) => s[1][i] += v); }
  const txt = puno ? 'Haz un puño' : 'Abre la mano derecha'; if (calib.txt !== txt) { calib.txt = txt; panelSucio = true; }
  if (calib.t > 6) {
    const m = k => calib[k][1].map(v => v / calib[k][0]), a = m('abierta'), p = m('puno');
    const ok = a.slice(0, 5).every((v, i) => p[i] - v > .4); if (ok) { a[5] = RANGO.abierta[5]; p[5] = RANGO.puno[5]; rango = { abierta: a.map((v, i) => v + .08 * (p[i] - v)), puno: p.map((v, i) => v - .08 * (v - a[i])) }; try { localStorage.setItem('abejas-rango-2', JSON.stringify(rango)); } catch { /* vale para esta sesión */ } }
    nota(ok ? 'Mano calibrada.' : 'No se notó la diferencia entre abrir y cerrar. Repite la calibración.'); calib = null;
  }
}

// ---------- panel en RV ----------
const cP = document.createElement('canvas'); cP.width = 1024; cP.height = 640; const ctx = cP.getContext('2d'), tP = new T.CanvasTexture(cP); tP.colorSpace = T.SRGBColorSpace; let panelSucio = true, tPanel = 0, zonas = [];
const panel = new T.Mesh(new T.PlaneGeometry(.48, .30), new T.MeshBasicMaterial({ map: tP, toneMapped: false })); panel.rotation.x = Math.PI / 2; panel.position.set(-.24, .60, .30); panel.visible = false; raiz.add(panel);
function pintaPanel() {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1024, 640); zonas = [];
  const t = (s, x, y, px, c = '#10203f', w = 600) => { ctx.font = `${w} ${px}px Barlow, Arial`; ctx.fillStyle = c; ctx.fillText(s, x, y); };
  const b = (s, x, y, an, f, si, color) => { ctx.fillStyle = color || (si ? '#1b45b8' : '#e4ebfa'); ctx.beginPath(); ctx.roundRect(x, y, an, 76, 10); ctx.fill(); t(s, x + 20, y + 50, 34, si || color ? '#fff' : '#10203f'); zonas.push([x, y, an, 76, f]); };
  t(calib ? calib.txt || 'Calibrando' : `${etapa}. ${ETAPAS[etapa - 1].nombre}`, 32, 70, 54);
  const e = control.estado; ctx.fillStyle = ['#e4ebfa', '#e4ebfa', '#ffdf9e', '#bfe8c9', '#ffdf9e', '#d3271b'][e]; ctx.beginPath(); ctx.roundRect(700, 22, 292, 64, 32); ctx.fill(); t(NOMBRES[e], 726, 66, 36, e === 5 ? '#fff' : '#10203f');
  const l = ETAPAS[etapa - 1].meta.split(' '); let s = '', y = 124; for (const p of l) { if ((s + p).length > 54) { t(s, 32, y, 32, '#10203f', 400); y += 38; s = ''; } s += p + ' '; } t(s, 32, y, 32, '#10203f', 400);
  t(rvPermiso ? 'Permiso dado: el robot te sigue' : 'Junta pulgar e índice de la mano izquierda para moverlo', 32, 222, 32, rvPermiso ? '#14702f' : '#b3340f');
  for (let i = 0; i < 6; i++) b(String(i + 1), 32 + i * 92, 252, 76, () => pon(i + 1, { demoSi: false }), etapa === i + 1);
  b(demo.si ? 'Detener demo' : 'Demostración', 600, 252, 392, alternaDemo, demo.si);
  b('Calibrar mano', 32, 346, 290, () => { calib = { t: 0 }; }); b('Reiniciar', 340, 346, 220, () => pon(etapa, { demoSi: false })); b('Solo cámara', 600, 346, 250, () => solo(!soloCam), soloCam);
  b('Cortar señal 1 s', 32, 440, 320, corta); if (etapa >= 4) b(`Carga: ${cargaG} g`, 370, 440, 290, () => { const o = [50, 100, 250, 500, 1000]; cargaG = o[(o.indexOf(cargaG) + 1) % o.length]; pon(etapa, { demoSi: false }); });
  b(paro ? 'Quitar paro' : 'PARO', 760, 440, 232, alternaParo, false, '#d3271b');
  t($('nota').textContent.slice(0, 58), 32, 585, 32, '#10203f', 400); tP.needsUpdate = true; panelSucio = false;
}
const rayo = new T.Raycaster(), mandos = [0, 1].map(i => {
  const c = R.xr.getController(i); const l = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, -1)]), new T.LineBasicMaterial({ color: 0xffb091 })); l.visible = false; c.add(l); escena.add(c); c.userData = { l };
  c.addEventListener('connected', e => { c.userData.lado = e.data.handedness; c.userData.gamepad = e.data.gamepad; }); c.addEventListener('disconnected', () => { c.userData.lado = null; l.visible = false; });
  c.addEventListener('selectstart', () => { const z = c.userData.zona; if (z && control.estado !== ESTADO.ACTIVO) { z[4](); panelSucio = true; } });
  return c;
});
function apunta() {
  for (const c of mandos) {
    const u = c.userData; u.zona = null; if (!u.lado) continue; c.updateMatrixWorld();
    rayo.ray.origin.setFromMatrixPosition(c.matrixWorld); rayo.ray.direction.set(0, 0, -1).transformDirection(c.matrixWorld); const h = rayo.intersectObject(panel)[0]; u.l.visible = !!h;
    if (h) { u.l.scale.z = h.distance; const x = h.uv.x * 1024, y = (1 - h.uv.y) * 640; u.zona = zonas.find(z => x > z[0] && x < z[0] + z[2] && y > z[1] && y < z[1] + z[3]); }
    sobrePanel[u.lado === 'left' ? 0 : 1] = !!u.zona;
  }
}

// ---------- acciones ----------
let soloCam = false;
const nota = s => { $('nota').textContent = s; panelSucio = true; };
function solo(si) { soloCam = si; si ? cam.layers.disable(ROBOT) : cam.layers.enable(ROBOT); $('solo').setAttribute('aria-pressed', si); panelSucio = true; }
function alternaDemo() { if (!demo.si) pon(etapa, { demoSi: true }); else { demo.si = false; permiso = false; } botones(); }
function alternaParo() { if (!paro) { paro = true; demo.si = false; permiso = false; nota(etapa === 6 ? 'Sin potencia: el brazo cae. Por eso nadie debe estar debajo.' : 'Sin potencia: los dedos se aflojan.'); } else { paro = false; reinicio = true; reinicioReal = ahora + 400; red.ultimo = null; nota(''); } botones(); }
function corta() { red.corte = ahora + 1000; if ([2, 3].includes(control.estado)) corteEn = ahora; nota('Señal cortada…'); }
function botones() { $('demo').textContent = demo.si ? 'Detener demostración' : 'Ver demostración'; $('permiso').textContent = permiso ? 'Quitar permiso' : 'Dar permiso'; $('permiso').setAttribute('aria-pressed', permiso); $('paro').textContent = paro ? 'Quitar paro' : 'Paro'; panelSucio = true; }
$('etapas').innerHTML = ETAPAS.map(e => `<button data-n="${e.n}">${e.n} ${e.nombre}</button>`).join(''); $('etapas').onclick = e => { const n = +e.target.dataset.n; if (n) pon(n, { demoSi: true }); botones(); };
$('demo').onclick = alternaDemo; $('paro').onclick = alternaParo; $('corte').onclick = corta; $('solo').onclick = () => solo(!soloCam); $('otra').onclick = () => { pon(etapa, { demoSi: false }); botones(); };
const daPermiso = () => { if (demo.si) { demo.si = false; pon(etapa, { demoSi: false }); } permiso = !permiso; botones(); }; $('permiso').onclick = daPermiso;
addEventListener('keydown', e => { if (e.code === 'Space' && !e.repeat && !/INPUT|BUTTON|SELECT/.test(e.target.tagName)) { e.preventDefault(); daPermiso(); } });
const retrasos = () => { $('oVideo').textContent = `${$('video').value} ms`; $('oIda').textContent = `${$('ida').value} ms`; red.ida = +$('ida').value; }; $('video').oninput = $('ida').oninput = retrasos; retrasos();
function pintaMando() {
  const F = [['mano', 'Cerrar', 0, 1, .01]]; if (etapa >= 4) F.push(['pulgar', 'Pulgar frente a la palma', 0, 1, .01], ['x', 'Izquierda y derecha', -.25, .25, .002], ['y', 'Atrás y adelante', -.25, .2, .002], ['z', 'Abajo y arriba', -.12, .3, .002]); if (etapa === 6) F.push(['giro', 'Girar la muñeca', -1.3, 1.3, .01]);
  $('mando').innerHTML = '<h3>Mover a mano</h3>' + F.map(([k, n, a, b, s]) => `<label>${n}<input type="range" data-k="${k}" id="m-${k}" min="${a}" max="${b}" step="${s}" value="${mando[k]}"></label>`).join('') + (etapa >= 4 ? `<label>Peso del objeto<select id="peso">${[50, 100, 250, 500, 1000].map(g => `<option value="${g}"${g === cargaG ? ' selected' : ''}>${g} g</option>`).join('')}</select></label>` : '');
  const p = $('peso'); if (p) p.onchange = () => { cargaG = +p.value; pon(etapa); botones(); };
}
$('mando').oninput = e => { const k = e.target.dataset.k; if (k) { mando[k] = +e.target.value; if (demo.si) { demo.si = false; nota('Demostración detenida. Da permiso para mover el robot.'); botones(); } } };

// ---------- ciclo ----------
const identidad = [1, 0, 0, 0, 1, 0, 0, 0, 1]; let permisoAntes = false, ultima = null;
function cerebro(dt) { // lo que haría el servidor, 50 veces por segundo
  let o, p, visible = true;
  if (demo.si) {
    const e = control.estado; p = ahora > tRegreso; if (e === ESTADO.PAUSA && p && red.corte < ahora) { tRegreso = ahora + 120; p = false; }
    if (e === ESTADO.ACERCAMIENTO || e === ESTADO.ACTIVO) demo.t += dt; if (demo.t > duracion(etapa) + 1) { pon(etapa, { demoSi: true }); return; }
    o = objetivo(etapa, demo.t);
  } else {
    const enRV = R.xr.isPresenting; visible = enRV ? rvMano : true; p = enRV ? rvPermiso : permiso;
    const d = enRV ? rv?.dedos : [mando.mano, mando.mano, mando.mano, mando.mano, mando.mano, mando.pulgar, mando.mano * .6];
    const pos = enRV ? rv?.p : [mando.x, mando.y, mando.z], c = Math.cos(mando.giro), s = Math.sin(mando.giro), giro = enRV ? rv?.R : [c, 0, s, 0, 1, 0, -s, 0, c];
    if (!d) { o = [...control.salida]; visible = false; }
    else { if (p && !permisoAntes) maestro.engancha(pos, giro || identidad, control.salida); o = p ? maestro.objetivo(d, pos, giro || identidad, control.salida) : [...d, ...control.salida.slice(7)]; }
  }
  permisoAntes = p; ultima = { objetivo: o, permiso: p, mano: visible }; red.manda(ahora, ultima);
  // El robot real solo acepta el permiso de tus manos en RV, nunca el de la demostración ni el de los botones.
  const conManos = R.xr.isPresenting && !demo.si; real.manda({ permiso: conManos && p, mano: conManos && visible, objetivo: o, paro, reinicio: ahora < reinicioReal });
}
function avanza(dt) {
  const ms = dt * 1000; resto += ms; let pasos = 0;
  while (resto >= 2 && pasos < 20) {
    resto -= 2; ahora += 2; pasos++;
    if (ahora >= tMsg) { tMsg = ahora + 20; cerebro(.02); }
    if (ahora >= tCtl) {
      tCtl = ahora + 20; const { m, edad } = red.recibe(ahora), e0 = control.estado;
      control.paso({ objetivo: m?.objetivo || control.salida, permiso: !!m?.permiso, mano: !!m?.mano, edad, paro, falla: false, reinicio, listo: true }, 20); if (control.estado !== ESTADO.PARO) reinicio = false;
      if (e0 !== control.estado) { panelSucio = true; if (corteEn && control.estado === ESTADO.PAUSA) { nota(`El robot se detuvo ${ahora - corteEn} ms después del corte. Hay que volver a dar permiso.`); corteEn = 0; if (!demo.si) { permiso = false; botones(); } } }
      w.apaga(!control.potencia && control.estado === ESTADO.PARO); w.ordena(control.salida);
    }
    w.paso(1);
  }
  lento = lento * .95 + (resto > 2 ? .05 : 0); if (resto > 40) resto = 0; // si el equipo no alcanza, el tiempo simulado va más lento en vez de acumularse
}
const NOM = { pulgar: 'Pulgar', indice: 'Índice', medio: 'Medio', anular: 'Anular', menique: 'Meñique' }, ART = ['Base', 'Hombro', 'Codo', 'Giro', 'Muñeca', 'Muñeca lat.'];
let tMed = 0, picos = [0, 0, 0, 0, 0, 0];
function mide() {
  const f = w.fuerzas(), fila = (n, u, t, alto) => `<div class="med"><span>${n}</span><i><b class="${alto ? 'alto' : ''}" style="width:${Math.min(100, u * 100)}%"></b></i><span>${t}</span></div>`;
  let h = Object.keys(def.carreras).map(k => { const s = (f[k] || []).reduce((a, b) => a + b, 0); return fila(NOM[k], s / 25, `${s.toFixed(1)} N`); }).join('');
  if (etapa <= 3) h += `<small>Falanges que aprietan: ${(f.indice || []).filter(x => x > .2).length} de 4</small>`;
  if (w.objeto) h += `<small>${etapa === 4 ? 'Cubo' : 'Botella'} de ${cargaG} g, a ${Math.max(0, (w.objeto[2] - def.objeto.pos[2]) * 100).toFixed(1)} cm de su apoyo</small>`;
  if (etapa === 6) { const p = w.pares(); h += '<small>Parte de su fuerza máxima que usa cada servo. Arriba de 50 % se calienta.</small>' + p.map((x, i) => { picos[i] = Math.max(picos[i] * .97, Math.abs(x)); const u = picos[i] / PAR_BRAZO[i]; return fila(ART[i], u, `${Math.round(u * 100)} %`, u > .5); }).join(''); }
  if (lento > .3) h += '<small>Este equipo no alcanza el tiempo real: la simulación va más lenta.</small>';
  $('medidas').innerHTML = h; const e = $('estado'); e.textContent = NOMBRES[control.estado]; e.dataset.e = control.estado;
}
function video(t) {
  if (hayReal) { pantalla.material.map = texReal; return; }
  if (t - tCuadro >= 50) {
    tCuadro = t; const k = cuadros[kCuadro = (kCuadro + 1) % cuadros.length], xr = R.xr.enabled, rt = R.getRenderTarget(), vis = [pantalla.visible, panel.visible, bolas.visible]; k.t = t;
    R.xr.enabled = false; pantalla.visible = panel.visible = bolas.visible = cuerpoCam.visible = false; R.shadowMap.autoUpdate = false; R.setRenderTarget(k.rt); R.render(escena, camR); R.setRenderTarget(rt); R.shadowMap.autoUpdate = true; R.xr.enabled = xr;
    [pantalla.visible, panel.visible, bolas.visible] = vis; cuerpoCam.visible = !xr || !R.xr.isPresenting;
  }
  const r = +$('video').value; let m = null; for (const k of cuadros) if (k.t >= 0 && t - k.t >= r && (!m || k.t > m.t)) m = k; if (m && pantalla.material.map !== m.rt.texture) { const a = !pantalla.material.map; pantalla.material.map = m.rt.texture; if (a) pantalla.material.needsUpdate = true; }
}
const real = new Real(b => { lienzoReal.getContext('2d').drawImage(b, 0, 0, 640, 480); b.close(); texReal.needsUpdate = true; if (!hayReal) { hayReal = true; pantalla.material.map = texReal; pantalla.material.needsUpdate = true; } });
Real.hay().then(si => { $('real').hidden = !si; }); $('conecta').onclick = () => { if (real.ws) { real.cierra(); hayReal = false; $('realEstado').textContent = 'Desconectado.'; $('conecta').textContent = 'Conectar'; } else { real.conecta($('pin').value, s => $('realEstado').textContent = s); $('conecta').textContent = 'Desconectar'; } };

function mideLienzo() { if (R.xr.isPresenting) return; const a = lienzo.parentElement.clientWidth, b = lienzo.parentElement.clientHeight; R.setSize(a, b, false); const q = cam.aspect; cam.aspect = a / b; cam.updateProjectionMatrix(); if (etapa && Math.abs(q - cam.aspect) > .2) encuadra(); }
const obs = new ResizeObserver(mideLienzo); obs.observe(lienzo.parentElement); mideLienzo();
function cuadro(t, frame) {
  const dt = antes === null ? 0 : Math.min(.05, (t - antes) / 1000); antes = t; const enRV = R.xr.isPresenting;
  if (enRV && frame) { leeRV(frame, dt); apunta(); } else orb.update();
  poste.visible = barra.visible = cuerpoCam.visible = !enRV; // en RV quedarían pegados a tu cara
  avanza(dt); copia(); if (t > tMed) { tMed = t + 120; mide(); }
  if (enRV) { if (panelSucio || t > tPanel) { tPanel = t + 500; pintaPanel(); } }
  video(t); R.render(escena, cam);
}
// ---------- RV ----------
if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then(si => { $('rv').hidden = !si; if (!si) $('rvNota').textContent = 'Para RV, abre esta página en el navegador de tus lentes.'; }).catch(() => { $('rvNota').textContent = 'Aquí no se puede abrir la RV. Para usar los lentes, sigue simulador/LEEME.md del repositorio.'; });
else $('rvNota').textContent = 'Para RV, abre esta página en el navegador de tus lentes.';
$('rv').onclick = async () => {
  try {
    const s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
    R.xr.setReferenceSpaceType('local-floor'); await R.xr.setSession(s); colocado = false; panel.visible = true; demo.si = false; permiso = false; pon(etapa, { demoSi: false }); botones();
    s.addEventListener('end', () => { panel.visible = false; bolas.count = 0; sitio.position.set(0, 0, 0); sitio.rotation.y = 0; rvPermiso = rvMano = false; antes = null; mideLienzo(); encuadra(); });
    s.addEventListener('visibilitychange', () => { if (s.visibilityState !== 'visible') rvPermiso = rvMano = false; });
  } catch (e) { nota(`No se pudo entrar en RV: ${e.message}`); }
};
pon(Math.min(6, Math.max(1, +P.get('etapa') || +location.hash.slice(7) || 6)), { demoSi: true }); botones(); $('aviso').remove();
R.setAnimationLoop(cuadro);
self.abejas = { salta(s) { for (let i = 0; i < s * 50; i++) avanza(.02); copia(); mide(); }, get w() { return w; }, get control() { return control; }, get etapa() { return etapa; }, pon, demo, solo, get rvPermiso() { return rvPermiso; }, get rv() { return rv; }, get ahora() { return ahora; }, sitio, raiz };
