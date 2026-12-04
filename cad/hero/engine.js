// NANACAD hero — holographic turbofan (adapted from V-NATI hologram engine)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const cv = document.getElementById('eng'), host = cv.parentElement, lb = document.getElementById('englb');
const mob = matchMedia('(max-width:900px)').matches;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let W = 1, H = 1, DPR = Math.min(devicePixelRatio || 1, 2);

const renderer = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, premultipliedAlpha: true });
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(0, 0, 12);
const U = { time: { value: 0 }, pr: { value: DPR } };

const HOLO_VS = `varying vec3 vN; varying vec3 vV; varying vec3 vW;
void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vec4 mv = viewMatrix * w;
vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const HOLO_FS = `uniform vec3 uColor; uniform float uOpacity, uTime, uReveal, uBase, uFres;
varying vec3 vN; varying vec3 vV; varying vec3 vW;
void main(){ if (vW.y > uReveal) discard;
float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uFres);
float scan = smoothstep(0.6, 1.0, sin(vW.y * 46.0 - uTime * 5.0) * 0.5 + 0.5) * 0.10;
float band = smoothstep(0.12, 0.0, abs(fract(vW.y * 0.22 - uTime * 0.3) - 0.5)) * 0.22;
float edge = smoothstep(0.22, 0.0, uReveal - vW.y);
float a = clamp((uBase + f * 0.95 + scan + band) * uOpacity + edge * 0.9, 0.0, 1.0);
vec3 c = min(uColor * (0.55 + f * 0.8) + vec3(edge), vec3(1.0));
gl_FragColor = vec4(c * a, a); }`;
const LINE_VS = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const LINE_FS = `uniform vec3 uColor; uniform float uOpacity, uReveal, uTime; varying vec3 vW;
void main(){ if (vW.y > uReveal) discard; float edge = smoothstep(0.22, 0.0, uReveal - vW.y);
float a = clamp(uOpacity * (0.85 + 0.15 * sin(uTime * 3.0 + vW.y * 8.0)) + edge, 0.0, 1.0); gl_FragColor = vec4(min(uColor + vec3(edge), vec3(1.0)) * a, a); }`;

function mkMat(vs, fs, uniforms, side = THREE.FrontSide) {
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side });
  m.premultipliedAlpha = true; return m;
}
const rev = { value: -99 };
const holoMat = (color, o = {}) => mkMat(HOLO_VS, HOLO_FS, { uTime: U.time, uColor: { value: new THREE.Color(color) }, uOpacity: { value: o.opacity ?? 1 }, uReveal: rev, uBase: { value: o.base ?? 0.05 }, uFres: { value: o.fres ?? 2.2 } }, THREE.DoubleSide);
const lineMat = (color, opacity) => mkMat(LINE_VS, LINE_FS, { uTime: U.time, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uReveal: rev });
const withEdges = (mesh, color, opacity = 0.55, angle = 25) => { mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, angle), lineMat(color, opacity))); return mesh; };
function rotor(r0, r1, blades, chord, twist, thick = 0.018) {
  const parts = [];
  for (let i = 0; i < blades; i++) {
    const b = new THREE.BoxGeometry(chord, r1 - r0, thick);
    b.rotateY(twist); b.translate(0, (r0 + r1) / 2, 0); b.rotateX(i / blades * Math.PI * 2); parts.push(b);
  }
  parts.push(new THREE.CylinderGeometry(r0, r0, chord * 1.1, 32).rotateZ(Math.PI / 2));
  return mergeGeometries(parts);
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

// ---- engine ----
const group = new THREE.Group(), P = new THREE.Group(); group.add(P); scene.add(group);
const C = '#7fe9ff', A = '#ffb547';
const mesh = (geo, color, o, e = 0.5) => withEdges(new THREE.Mesh(geo, holoMat(color, o)), color, e);
const stages = [], tags = [];
function tag(text, obj, off, n) {
  const el = document.createElement('div'); el.className = 'plabel';
  el.innerHTML = (n ? `<span class="n">${n}</span>` : '') + text; lb.appendChild(el);
  tags.push({ el, obj, off });
}
const stage = (name, n, obj, x, dx) => { const g = new THREE.Group(); g.add(obj); g.position.x = x; P.add(g); stages.push({ g, x, dx }); tag(name, g, new THREE.Vector3(0, 0.62, 0), n); };
const fan = new THREE.Group();
fan.add(mesh(rotor(0.1, 0.46, 16, 0.14, 0.55, 0.012), C, { base: 0.08 }, 0.45));
fan.add(mesh(new THREE.ConeGeometry(0.12, 0.26, 24).rotateZ(Math.PI / 2).translate(-0.14, 0, 0), C, { base: 0.1 }));
stage('흡입 팬', '01', fan, -1.18, -1.05);
const lpc = mesh(rotor(0.14, 0.42, 26, 0.08, 0.4), C, {}, 0.35); stage('저압 압축기', '02', lpc, -0.78, -0.62);
const hpc = mesh(rotor(0.14, 0.36, 34, 0.07, 0.45), C, {}, 0.35); stage('고압 압축기', '03', hpc, -0.5, -0.24);
const comb = new THREE.Group();
comb.add(mesh(new THREE.TorusGeometry(0.3, 0.09, 14, 48).rotateY(Math.PI / 2), A, { base: 0.1 }, 0.25));
const flame = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 32, 1, true).rotateZ(Math.PI / 2), holoMat(A, { base: 0.5, fres: 1.2 }));
comb.add(flame);
for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const inj = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 8).rotateZ(Math.PI / 2), A, { base: 0.3 }, 0.3); inj.position.set(-0.16, Math.cos(a) * 0.3, Math.sin(a) * 0.3); comb.add(inj); }
stage('연소실', '04', comb, -0.05, 0.2);
const turb = mesh(rotor(0.13, 0.4, 30, 0.08, -0.5), A, { base: 0.08 }, 0.35); stage('터빈', '05', turb, 0.42, 0.62);
const noz = new THREE.Group();
noz.add(mesh(new THREE.CylinderGeometry(0.44, 0.3, 0.5, 40, 1, true).rotateZ(Math.PI / 2), C, { base: 0.04 }, 0.4));
noz.add(mesh(new THREE.ConeGeometry(0.13, 0.36, 24).rotateZ(-Math.PI / 2).translate(0.1, 0, 0), C, { base: 0.08 }));
stage('배기 노즐', '06', noz, 0.95, 1.1);
const shaft = mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 12).rotateZ(Math.PI / 2), C, { base: 0.2 }, 0.3); P.add(shaft);
const shells = [0, Math.PI].map((th, k) => {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.55, 48, 1, true, th, Math.PI).rotateZ(Math.PI / 2), C, { opacity: 0.45, base: 0.01, fres: 3 }, 0.3));
  for (const x of [-1.1, -0.5, 0.2, 0.9]) {
    const rib = new THREE.TorusGeometry(0.56, 0.012, 6, 40, Math.PI).rotateY(Math.PI / 2);
    if (k) rib.rotateX(Math.PI);
    g.add(mesh(rib.translate(x, 0, 0), C, { base: 0.2 }, 0.2));
  }
  P.add(g); return g;
});
const N = mob ? 220 : 380, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), air = [];
for (let i = 0; i < N; i++) air.push({ x: -1.3 + Math.random() * 2.6, r: 0.08 + Math.random() * 0.32, a: Math.random() * Math.PI * 2, v: 0.7 + Math.random() * 0.8 });
const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(pos, 3)); ag.setAttribute('color', new THREE.BufferAttribute(col, 3));
const airPts = new THREE.Points(ag, mkMat(
  `attribute vec3 color; varying vec3 vC; varying vec3 vW; uniform float uPR; void main(){ vC=color; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vec4 mv=viewMatrix*w; gl_PointSize=2.2*uPR*(12.0/-mv.z); gl_Position=projectionMatrix*mv; }`,
  `uniform float uReveal, uOpacity; varying vec3 vC; varying vec3 vW; void main(){ if(vW.y>uReveal) discard; float d=length(gl_PointCoord-0.5); if(d>0.5) discard; float a=smoothstep(0.5,0.1,d)*uOpacity; gl_FragColor=vec4(vC*a,a); }`,
  { uReveal: rev, uPR: U.pr, uOpacity: { value: 0.9 } }));
P.add(airPts);
P.rotation.set(0.35, -0.55, 0.08);

// ---- layout ----
let scale = 1;
function size() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  W = w; H = h; renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  const wpp = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / H;
  // engine length ≈ 2.6 units (5 when exploded) → fit to screen width
  scale = clamp((W * (mob ? 1.1 : 0.6)) / (4.6 / wpp * 1), 0.4, 3) ;
  scale = Math.min(scale, (H * (mob ? 0.34 : 0.62)) / (1.6 / wpp));
    group.position.y = mob ? (H * 0.5 - 380) * wpp : 0.03 * H * wpp;
}
addEventListener('resize', size); size();

// ---- interaction ----
let drag = null, spinV = 0, tiltV = 0, explode = 0, target = 0, autoT = 0, scrolled = false;
cv.addEventListener('pointerdown', (e) => { if (mob) return; drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', (e) => { if (!drag) return; spinV = (e.clientX - drag.x) * 0.012; tiltV = (e.clientY - drag.y) * 0.008; P.rotation.y += spinV; P.rotation.x = clamp(P.rotation.x + tiltV, -0.6, 1.1); drag = { x: e.clientX, y: e.clientY }; });
cv.addEventListener('pointerup', () => { drag = null; });
addEventListener('scroll', () => { scrolled = scrollY > 20; }, { passive: true });
let vis = true; new IntersectionObserver((es) => { vis = es[0].isIntersecting; }).observe(host);

const _v = new THREE.Vector3();
function updateTags() {
  group.updateMatrixWorld(true);
  const a = clamp((explode - 0.45) * 3, 0, 1) * (rev.value > 50 ? 1 : 0);
  for (const t of tags) {
    t.el.style.opacity = a.toFixed(2);
    if (a <= 0) continue;
    t.obj.localToWorld(_v.copy(t.off)); _v.project(camera);
    t.el.style.transform = `translate(${((_v.x + 1) / 2 * W + 8).toFixed(1)}px, ${((1 - _v.y) / 2 * H - 10).toFixed(1)}px)`;
  }
}
const read = document.getElementById('engRead');
let last = performance.now(), revT = 0, t0 = last;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!vis) return;
  U.time.value = now / 1000;
  if (revT < 1) { revT = Math.min(1, revT + dt * 0.7); const span = 1.6 * scale + 0.5; rev.value = revT >= 1 ? 99 : group.position.y - span + span * 2 * (1 - Math.pow(1 - revT, 2)); }
  // explode: scroll drives it; at top it breathes on its own (assembled ↔ exploded)
  const hp = clamp(scrollY / (host.clientHeight * 0.5), 0, 1);
  if (scrolled) target = hp;
  else { autoT += dt; const c = (autoT % 9) / 9; target = c < 0.3 ? 0 : c < 0.5 ? (c - 0.3) / 0.2 : c < 0.85 ? 1 : 1 - (c - 0.85) / 0.15; }
  explode = still ? target : damp(explode, target, 4, dt);
  for (const s of stages) s.g.position.x = s.x + s.dx * explode;
  shells[0].position.y = 0.95 * explode; shells[1].position.y = -0.95 * explode;
  shaft.scale.x = 1 + explode * 0.9;
  group.scale.setScalar(scale * (1 - 0.3 * explode));
  airPts.material.uniforms.uOpacity.value = 0.9 * (1 - explode);
  if (!drag && !still) { P.rotation.y += 0.16 * dt + spinV * 0.9; spinV *= 0.9; }
  if (!still) {
    const w = dt * 7;
    fan.rotation.x += w * 0.6; lpc.rotation.x += w; hpc.rotation.x += w * 1.3; turb.rotation.x -= w * 1.2;
    flame.material.uniforms.uOpacity.value = 0.8 + Math.sin(now / 60) * 0.12 + Math.random() * 0.1;
    air.forEach((p, i) => {
      p.x += p.v * dt * (p.x > -0.1 ? 2.4 : 1.2); p.a += dt * 3; if (p.x > 1.35) p.x = -1.3;
      const sq = p.x < -0.1 ? 1 - (p.x + 1.3) * 0.25 : 0.75 - (p.x + 0.1) * 0.2;
      pos[i * 3] = p.x; pos[i * 3 + 1] = Math.cos(p.a) * p.r * sq; pos[i * 3 + 2] = Math.sin(p.a) * p.r * sq;
      const hot = clamp((p.x + 0.2) * 3, 0, 1);
      col[i * 3] = lerp(0.5, 1, hot); col[i * 3 + 1] = lerp(0.9, 0.7, hot); col[i * 3 + 2] = lerp(1, 0.28, hot);
    });
    ag.attributes.position.needsUpdate = true; ag.attributes.color.needsUpdate = true;
  }
  if (read) read.textContent = `EXPLODE ${String(Math.round(explode * 100)).padStart(3, '0')}% · ROT ${String(Math.round(((P.rotation.y * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, '0')}°`;
  renderer.render(scene, camera);
  updateTags();
}
requestAnimationFrame(frame);
document.documentElement.classList.add('eng-on');
