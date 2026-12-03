// NANACAD 3D 작업실 — local STEP/IGES/STL/GLB viewer with measure, section, explode, part tree. Files never leave the browser.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), cv = $('cv'), msg = $('msg');
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85;
renderer.localClippingEnabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05090f);
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight(0xffffff, 0.8); sun.position.set(1, -1.5, 2); scene.add(sun);
const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 1e6); cam.up.set(0, 0, 1);
const ctl = new OrbitControls(cam, cv); ctl.enableDamping = true; ctl.dampingFactor = .1;
const grid = new THREE.GridHelper(1, 40, 0x1d3550, 0x0f1d2e); grid.rotation.x = Math.PI / 2; scene.add(grid);

let root = null, parts = [], base = new Map(), labels = {}, picked = null, B = new THREE.Box3(), R = 1;
const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0); let secAx = 'off';
const gl = new GLTFLoader();
const fmt = n => (Math.abs(n) >= 100 ? n.toFixed(1) : n.toFixed(2));

// ---------- load ----------
let occt = null;
async function getOcct() {
  if (occt) return occt;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = '../viewer/occt/occt-import-js.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  occt = await window.occtimportjs({ locateFile: f => '../viewer/occt/' + f });
  return occt;
}
const metal = c => new THREE.MeshStandardMaterial({ color: c ?? 0xb9c2cc, metalness: .55, roughness: .4, side: THREE.DoubleSide });

async function openFile(f) {
  if (!f) return;
  const ext = f.name.split('.').pop().toLowerCase();
  if (f.size > 80 * 1024 * 1024) { msg.textContent = '80MB 이하 파일만 열 수 있습니다.'; return; }
  msg.textContent = `${f.name} 읽는 중… (이 브라우저 안에서만 처리합니다)`;
  const buf = await f.arrayBuffer(); const obj = new THREE.Group(); let yUp = false;
  try {
    if (ext === 'stl') { const g = new STLLoader().parse(buf); g.computeVertexNormals(); const m = new THREE.Mesh(g, metal()); m.name = f.name; obj.add(m); }
    else if (ext === 'glb') { obj.add((await gl.parseAsync(buf, '')).scene); yUp = true; }
    else if (['step', 'stp', 'iges', 'igs'].includes(ext)) {
      msg.textContent = 'STEP 해석 엔진을 불러오는 중… (처음 한 번 약 3~8MB)';
      const o = await getOcct();
      msg.textContent = `${f.name} 해석 중… 큰 어셈블리는 수십 초 걸릴 수 있습니다`;
      await new Promise(r => setTimeout(r, 30));
      const d = new Uint8Array(buf);
      const res = ext.startsWith('i') ? o.ReadIgesFile(d, null) : o.ReadStepFile(d, null);
      if (!res.success || !res.meshes.length) throw new Error('read');
      res.meshes.forEach((m, i) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(m.attributes.position.array, 3));
        if (m.attributes.normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(m.attributes.normal.array, 3)); else g.computeVertexNormals();
        g.setIndex(new THREE.Uint32BufferAttribute(m.index.array, 1));
        const me = new THREE.Mesh(g, metal(m.color ? new THREE.Color(...m.color) : undefined)); me.name = m.name || `부품 ${i + 1}`; obj.add(me);
      });
    } else { msg.textContent = 'STEP · STP · IGES · STL · GLB 파일만 열 수 있습니다.'; return; }
    labels = {};
    setRoot(obj, yUp, { name: f.name, size: f.size });
    msg.textContent = '파일은 서버로 전송되지 않았습니다.';
  } catch (e) { console.error(e); msg.textContent = '이 파일은 열지 못했습니다. STEP AP214로 다시 내보내거나 STL로 시도해 주세요.'; }
}

async function openSample() {
  msg.textContent = '샘플 장비를 불러오는 중…';
  const [g, j] = await Promise.all([gl.loadAsync('../viewer/gantry.glb'), fetch('../viewer/gantry.json').then(r => r.json())]);
  labels = {}; j.forEach(p => labels[p.n] = p.l);
  setRoot(g.scene, false, { name: '샘플: 갠트리 픽앤플레이스', size: 0 });
  msg.textContent = '샘플은 NANACAD가 모델링한 장비입니다. 내 파일은 왼쪽 위에서 여세요.';
}

function setRoot(obj, yUp, file) {
  if (root) { scene.remove(root); root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }
  clearMeasure(); picked = null;
  root = new THREE.Group(); const holder = new THREE.Group(); holder.add(obj);
  if (yUp) holder.rotation.x = Math.PI / 2;
  root.add(holder); scene.add(root); root.updateMatrixWorld(true);
  parts = []; base.clear();
  obj.traverse(o => { if (o.isMesh) { if (!o.material.isMeshStandardMaterial) o.material = metal(); else { o.material = o.material.clone(); o.material.side = THREE.DoubleSide; } parts.push(o); } });
  B.setFromObject(root); R = B.getSize(new THREE.Vector3()).length() / 2 || 1;
  const C = B.getCenter(new THREE.Vector3());
  for (const o of parts) {
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    const inv = new THREE.Matrix4().copy(o.parent.matrixWorld).invert();
    const dirLocal = c.clone().sub(C).applyMatrix3(new THREE.Matrix3().setFromMatrix4(inv));
    base.set(o, { p: o.position.clone(), d: dirLocal });
  }
  grid.scale.setScalar(R * 4); grid.position.set(C.x, C.y, B.min.z - R * 0.002);
  $('rExp').value = 0; setSec('off'); $('drop').hidden = true; $('tool').hidden = false;
  fillInfo(file); fillTree(); view('iso');
}

// ---------- info & tree ----------
function volArea(o) {
  const g = o.geometry, p = g.attributes.position, idx = g.index; let v = 0, a = 0;
  const A = new THREE.Vector3(), Bv = new THREE.Vector3(), Cv = new THREE.Vector3(), t = new THREE.Vector3();
  const n = idx ? idx.count : p.count;
  for (let i = 0; i < n; i += 3) {
    const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
    A.fromBufferAttribute(p, i0); Bv.fromBufferAttribute(p, i1); Cv.fromBufferAttribute(p, i2);
    v += A.dot(t.copy(Bv).cross(Cv)) / 6;
    a += t.copy(Bv).sub(A).cross(Cv.clone().sub(A)).length() / 2;
  }
  return [Math.abs(v), a];
}
function fillInfo(file) {
  const s = B.getSize(new THREE.Vector3()); let tri = 0, vol = 0, area = 0;
  for (const o of parts) { tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; const [v, a] = volArea(o); vol += v; area += a; }
  const rows = [['파일', file.name], ['크기', file.size ? (file.size / 1048576).toFixed(1) + ' MB' : '—'], ['부품 수', parts.length + '개'], ['삼각형', Math.round(tri).toLocaleString()],
    ['외형 X', fmt(s.x)], ['외형 Y', fmt(s.y)], ['외형 Z', fmt(s.z)], ['부피 (참고)', fmt(vol / 1000) + ' cm³'], ['표면적 (참고)', fmt(area / 100) + ' cm²']];
  $('info').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd title="${String(v).replace(/"/g, '')}">${String(v).replace(/</g, '&lt;').slice(0, 28)}</dd>`).join('') + '<dt></dt><dd class="small">단위: 파일 단위(대부분 mm)</dd>';
}
function fillTree() {
  const ul = $('tree'); ul.innerHTML = ''; $('pc').textContent = parts.length + '개';
  parts.slice(0, 800).forEach((o, i) => {
    const li = document.createElement('li'); li.dataset.i = i;
    li.innerHTML = `<input type="checkbox" checked aria-label="표시"><span></span>`;
    li.querySelector('span').textContent = labels[o.name] || o.name || `부품 ${i + 1}`;
    li.querySelector('input').addEventListener('change', e => { o.visible = e.target.checked; });
    li.addEventListener('click', e => { if (e.target.tagName !== 'INPUT') select(o); });
    li.addEventListener('dblclick', () => focusOn(o));
    ul.appendChild(li);
  });
  if (parts.length > 800) ul.insertAdjacentHTML('beforeend', `<li class="small">… 외 ${parts.length - 800}개</li>`);
}
function select(o) {
  if (picked) picked.material.emissive.setHex(0);
  picked = o; document.querySelectorAll('#tree li.sel').forEach(l => l.classList.remove('sel'));
  if (!o) return;
  o.material.emissive.setHex(0x0b4f66);
  const li = $('tree').querySelector(`li[data-i="${parts.indexOf(o)}"]`); if (li) { li.classList.add('sel'); li.scrollIntoView({ block: 'nearest' }); }
  const s = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
  msg.textContent = `${labels[o.name] || o.name} · 외형 ${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)} (두 번 누르면 확대)`;
}
function focusOn(o) {
  const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2 || R;
  const dir = cam.position.clone().sub(ctl.target).normalize();
  ctl.target.copy(c); cam.position.copy(c).add(dir.multiplyScalar(r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.2));
}

// ---------- views ----------
function view(v) {
  const C = B.getCenter(new THREE.Vector3());
  const dirs = { iso: [1, -1.2, .9], front: [0, -1, 0], top: [0, -0.0001, 1], right: [1, 0, 0] };
  const d = R / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.08;
  cam.position.copy(C).add(new THREE.Vector3(...dirs[v]).normalize().multiplyScalar(d));
  cam.near = d / 200; cam.far = d * 40; cam.updateProjectionMatrix(); ctl.target.copy(C); ctl.update();
}

// ---------- explode & section ----------
function applyExplode() {
  const t = +$('rExp').value / 100, e = t * t * (3 - 2 * t) * 1.3;
  for (const o of parts) { const b = base.get(o); o.position.copy(b.p).addScaledVector(b.d, e); }
  updateMarks();
}
function setSec(a) {
  secAx = a; document.querySelectorAll('#secAx button').forEach(b => b.classList.toggle('on', b.dataset.a === a));
  $('rSec').disabled = a === 'off'; applySection();
}
function applySection() {
  const on = secAx !== 'off';
  if (on) {
    const k = { x: 'x', y: 'y', z: 'z' }[secAx], t = +$('rSec').value / 100;
    const pos = B.min[k] + (B.max[k] - B.min[k]) * t;
    clip.normal.set(k === 'x' ? -1 : 0, k === 'y' ? -1 : 0, k === 'z' ? -1 : 0); clip.constant = pos;
  }
  for (const o of parts) { o.material.clippingPlanes = on ? [clip] : null; o.material.needsUpdate = true; }
}

// ---------- picking & measure ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null, measuring = false, mp = [], marks = [];
function hitAt(e) {
  const r = cv.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, cam);
  return ray.intersectObjects(parts.filter(o => o.visible), false).find(h => !(secAx !== 'off' && clip.distanceToPoint(h.point) < 0));
}
function snap(h, e) {
  const g = h.object.geometry, p = g.attributes.position, f = h.face, r = cv.getBoundingClientRect();
  let best = null, bd = 14;
  for (const i of [f.a, f.b, f.c]) {
    const w = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(h.object.matrixWorld);
    const s = w.clone().project(cam); const sx = (s.x + 1) / 2 * r.width + r.left, sy = (1 - s.y) / 2 * r.height + r.top;
    const dd = Math.hypot(sx - e.clientX, sy - e.clientY); if (dd < bd) { bd = dd; best = w; }
  }
  return { p: best || h.point.clone(), snapped: !!best };
}
function addDot(p) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(R * 0.006, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb547, depthTest: false }));
  m.position.copy(p); m.renderOrder = 10; scene.add(m); marks.push(m);
}
let lbl = null;
function clearMeasure() {
  marks.forEach(m => { scene.remove(m); m.geometry.dispose(); }); marks = []; mp = [];
  if (lbl) { lbl.remove(); lbl = null; }
  $('meas').innerHTML = measuring ? '첫 번째 점을 누르세요.' : '위의 <b style="font-size:13px;color:var(--tx)">거리 측정</b>을 켜고 모델 위 두 점을 누르세요. 모서리 근처를 누르면 꼭짓점에 붙습니다.';
}
function updateMarks() { if (lbl && mp.length === 2) placeLabel(); }
function placeLabel() {
  const mid = mp[0].clone().add(mp[1]).multiplyScalar(.5).project(cam);
  lbl.style.left = ((mid.x + 1) / 2 * cv.clientWidth) + 'px'; lbl.style.top = ((1 - mid.y) / 2 * cv.clientHeight) + 'px';
  lbl.hidden = mid.z > 1;
}
cv.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
cv.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6 || !root) return;
  const h = hitAt(e);
  if (measuring) {
    if (!h) return;
    if (mp.length === 2) clearMeasure();
    const s = snap(h, e); mp.push(s.p); addDot(s.p);
    if (mp.length === 1) $('meas').textContent = `첫 점${s.snapped ? '(꼭짓점)' : ''}을 찍었습니다. 두 번째 점을 누르세요.`;
    else {
      const d = mp[1].clone().sub(mp[0]);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(mp), new THREE.LineBasicMaterial({ color: 0xffb547, depthTest: false }));
      line.renderOrder = 10; scene.add(line); marks.push(line);
      $('meas').innerHTML = `거리 <b>${fmt(d.length())}</b><br>ΔX ${fmt(Math.abs(d.x))} · ΔY ${fmt(Math.abs(d.y))} · ΔZ ${fmt(Math.abs(d.z))}`;
      lbl = document.createElement('div'); lbl.className = 'lbl'; lbl.textContent = fmt(d.length()); stage.appendChild(lbl); placeLabel();
    }
    return;
  }
  select(h ? h.object : null);
  if (!h) msg.textContent = '';
});

// ---------- UI ----------
const fin = $('fIn');
['bOpen', 'bOpen2'].forEach(id => $(id).addEventListener('click', () => fin.click()));
['bSample', 'bSample2'].forEach(id => $(id).addEventListener('click', () => openSample().catch(() => msg.textContent = '샘플을 불러오지 못했습니다.')));
fin.addEventListener('change', e => { openFile(e.target.files[0]); fin.value = ''; });
['dragenter', 'dragover'].forEach(t => stage.addEventListener(t, e => { e.preventDefault(); $('drop').classList.add('on'); }));
['dragleave', 'drop'].forEach(t => stage.addEventListener(t, e => { e.preventDefault(); $('drop').classList.remove('on'); }));
stage.addEventListener('drop', e => openFile(e.dataTransfer.files[0]));
document.querySelectorAll('#tool [data-v]').forEach(b => b.addEventListener('click', () => view(b.dataset.v)));
$('bMeasure').addEventListener('click', () => { measuring = !measuring; $('bMeasure').classList.toggle('on', measuring); clearMeasure(); if (measuring) select(null); cv.style.cursor = measuring ? 'crosshair' : ''; });
$('bClear').addEventListener('click', clearMeasure);
$('bWire').addEventListener('click', () => { const on = !$('bWire').classList.contains('on'); $('bWire').classList.toggle('on', on); parts.forEach(o => o.material.wireframe = on); });
$('bShot').addEventListener('click', () => { const a = document.createElement('a'); a.download = 'nanacad-3d.png'; a.href = cv.toDataURL('image/png'); a.click(); });
$('rExp').addEventListener('input', applyExplode);
$('rSec').addEventListener('input', applySection);
document.querySelectorAll('#secAx button').forEach(b => b.addEventListener('click', () => setSec(b.dataset.a)));

function size() { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
addEventListener('resize', size); size();
renderer.setAnimationLoop(() => { ctl.update(); renderer.render(scene, cam); if (lbl) placeLabel(); });
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); msg.textContent = '그래픽 메모리가 부족해 멈췄습니다. 새로고침해 주세요.'; });
if (matchMedia('(max-width:1000px)').matches) msg.textContent = '휴대폰에서는 작은 파일만 권합니다. 큰 STEP은 PC에서 열어 주세요.';
