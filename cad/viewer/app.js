// NANACAD web 3D viewer — real CAD parts (GLB from the same model as the STEP samples) + local file preview
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const box = document.getElementById('v3d'), cv = document.getElementById('v3dc');
const ui = { exp: document.getElementById('vExp'), sec: document.getElementById('vSec'), info: document.getElementById('vInfo'),
  tabs: [...document.querySelectorAll('#vTabs button')], file: document.getElementById('vFile'), drop: document.getElementById('vDrop'),
  reset: document.getElementById('vReset'), msg: document.getElementById('vMsg'), gate: document.getElementById('vGate'), stat: document.getElementById('vStat') };
const mob = matchMedia('(max-width:900px)').matches;

const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.78;
renderer.localClippingEnabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05090f);
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
const key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(1, 2, 1.5); scene.add(key);
const cam = new THREE.PerspectiveCamera(35, 1, 0.5, 20000);
const ctl = new OrbitControls(cam, cv); ctl.enableDamping = true; ctl.dampingFactor = .08; ctl.autoRotate = true; ctl.autoRotateSpeed = .8;
ctl.enabled = !mob;
const grid = new THREE.GridHelper(2000, 80, 0x1d3550, 0x0f1d2e); scene.add(grid);

const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);   // section planes (world space)
const clip2 = new THREE.Plane(new THREE.Vector3(0, -1, 0), 20.5); // planetary: cut above mid-gear height
let root = null, parts = [], meta = {}, base = new Map(), cur = 'planetary', picked = null;
const cache = {};
const gl = new GLTFLoader();

function frame(obj) {
  const b = new THREE.Box3().setFromObject(obj), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
  const r = s.length() / 2;
  grid.position.y = b.min.y - 0.5; grid.scale.setScalar(Math.max(.2, r / 600));
  ctl.target.copy(c);
  const d = r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * (mob ? 1.25 : 1.05);
  cam.position.copy(c).add((cur === 'planetary' ? new THREE.Vector3(.3, 1.05, 1) : new THREE.Vector3(.75, .55, 1)).normalize().multiplyScalar(d));
  cam.near = d / 100; cam.far = d * 20; cam.updateProjectionMatrix(); ctl.update();
}
function setRoot(obj, m, zUp) {
  if (root) scene.remove(root);
  root = new THREE.Group(); root.add(obj);
  if (zUp) root.rotation.x = -Math.PI / 2;        // CAD Z-up -> viewer Y-up
  scene.add(root); parts = []; base.clear(); meta = m || {}; picked = null; ui.info.textContent = '부품을 누르면 이름이 보입니다';
  obj.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.side = THREE.DoubleSide; o.material.envMapIntensity = .7; if (/^housing/.test(o.material.name)) { o.material.metalness = .3; o.material.roughness = .6; } parts.push(o); base.set(o, o.position.clone()); } });
  applyExplode(); applySection(); frame(root);
}
function applyExplode() {
  const t = +ui.exp.value / 100, e = t * t * (3 - 2 * t);
  for (const o of parts) { const v = meta[o.name]?.e; const b = base.get(o); if (!v || !b) continue; o.position.set(b.x + v[0] * e, b.y + v[1] * e, b.z + v[2] * e); }
}
function applySection() {
  const on = ui.sec.checked && cur !== 'file';
  // planes are in world space; for Z-up models the CAD -Y half faces the camera
  clip.normal.set(0, 0, -1); clip.constant = cur === 'gantry' ? -150 : 0;
  const pl = cur === 'planetary' ? [clip, clip2] : [clip];
  for (const o of parts) { o.material.clippingPlanes = on ? pl : null; o.material.clipIntersection = cur === 'planetary'; o.material.needsUpdate = true; }
}
async function loadModel(k) {
  cur = k; ui.tabs.forEach(b => b.classList.toggle('on', b.dataset.k === k));
  ui.exp.value = 0; ui.sec.checked = k === 'planetary'; ctl.autoRotate = true;
  ui.stat.textContent = '불러오는 중…';
  if (!cache[k]) {
    const [g, j] = await Promise.all([gl.loadAsync(`viewer/${k}.glb`), fetch(`viewer/${k}.json`).then(r => r.json())]);
    const m = {}; j.forEach(p => m[p.n] = p); cache[k] = { scene: g.scene, meta: m };
  }
  setRoot(cache[k].scene, cache[k].meta, true);
  ui.stat.textContent = k === 'planetary' ? '유성기어 감속기 · 부품 22개 · STEP 샘플과 같은 모델' : '갠트리 픽앤플레이스 · 부품 66종 · 구매품은 단순 형상으로 바꾼 STEP 샘플과 같은 모델';
}

// ---------- picking ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null;
cv.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
cv.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6 || !ctl.enabled) return;
  const r = cv.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, cam);
  const hit = ray.intersectObjects(parts, false).find(h => { const pl = h.object.material.clippingPlanes; if (!pl) return true; const out = pl.map(q => q.distanceToPoint(h.point) < 0); return h.object.material.clipIntersection ? !out.every(Boolean) : !out.some(Boolean); });
  if (picked) picked.material.emissive.setHex(0x000000);
  picked = hit ? hit.object : null;
  if (picked) { picked.material.emissive.setHex(0x0b4f66); ui.info.innerHTML = `<b>${meta[picked.name]?.l || picked.name}</b><small>${picked.name}</small>`; }
  else ui.info.textContent = '부품을 누르면 이름이 보입니다';
  ctl.autoRotate = false;
});

// ---------- local file preview (never uploaded) ----------
let occt = null;
async function getOcct() {
  if (occt) return occt;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'viewer/occt/occt-import-js.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  occt = await window.occtimportjs({ locateFile: f => 'viewer/occt/' + f });
  return occt;
}
async function openFile(f) {
  if (!f) return;
  const ext = f.name.split('.').pop().toLowerCase();
  if (f.size > 60 * 1024 * 1024) { ui.msg.textContent = '60MB 이하 파일만 미리볼 수 있습니다.'; return; }
  cur = 'file'; ui.tabs.forEach(b => b.classList.toggle('on', b.dataset.k === 'file'));
  ui.msg.textContent = `${f.name} 여는 중… (이 브라우저 안에서만 처리합니다)`;
  const buf = await f.arrayBuffer(); let obj = new THREE.Group(), zUp = true;
  const mat = () => new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: .6, roughness: .38 });
  try {
    if (ext === 'stl') { const g = new STLLoader().parse(buf); g.computeVertexNormals(); obj.add(new THREE.Mesh(g, mat())); }
    else if (ext === 'glb' || ext === 'gltf') { obj = (await gl.parseAsync(buf, '')).scene; zUp = false; }
    else if (['step', 'stp', 'iges', 'igs'].includes(ext)) {
      ui.msg.textContent = 'STEP 해석 엔진을 불러오는 중… (처음 한 번 약 3~8MB, 와이파이를 권합니다)';
      const o = await getOcct(); const d = new Uint8Array(buf);
      const res = ext.startsWith('i') ? o.ReadIgesFile(d, null) : o.ReadStepFile(d, null);
      if (!res.success) throw new Error('read');
      res.meshes.forEach(m => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(m.attributes.position.array, 3));
        if (m.attributes.normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(m.attributes.normal.array, 3)); else g.computeVertexNormals();
        g.setIndex(new THREE.Uint32BufferAttribute(m.index.array, 1));
        const mm = mat(); if (m.color) mm.color.setRGB(...m.color);
        const me = new THREE.Mesh(g, mm); me.name = m.name || ''; obj.add(me);
      });
    } else { ui.msg.textContent = 'STEP·STP·IGES·STL·GLB 파일만 열 수 있습니다.'; return; }
    const m = {}; obj.traverse(o => { if (o.isMesh) m[o.name] = { l: o.name || f.name }; });
    setRoot(obj, m, zUp);
    const b = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
    ui.stat.textContent = `${f.name} · 외형 약 ${b.x.toFixed(0)} × ${b.z.toFixed(0)} × ${b.y.toFixed(0)} (파일 단위)`;
    ui.msg.textContent = '파일은 서버로 전송되지 않았습니다. 견적이 필요하면 아래 폼에서 요청해 주세요.';
  } catch (e) { ui.msg.textContent = '이 파일은 열지 못했습니다. 다른 형식(STEP AP214, STL)으로 다시 시도해 주세요.'; }
}
ui.file.addEventListener('change', e => openFile(e.target.files[0]));
['dragenter', 'dragover'].forEach(t => box.addEventListener(t, e => { e.preventDefault(); ui.drop.classList.add('on'); }));
['dragleave', 'drop'].forEach(t => box.addEventListener(t, e => { e.preventDefault(); ui.drop.classList.remove('on'); }));
box.addEventListener('drop', e => openFile(e.dataTransfer.files[0]));

ui.tabs.forEach(b => b.addEventListener('click', () => b.dataset.k === 'file' ? ui.file.click() : loadModel(b.dataset.k)));
ui.exp.addEventListener('input', () => { applyExplode(); ctl.autoRotate = false; });
ui.sec.addEventListener('change', applySection);
ui.reset.addEventListener('click', () => { ui.exp.value = 0; applyExplode(); root && frame(root); });
const unlock = () => { ctl.enabled = true; ui.gate.hidden = true; cv.style.touchAction = 'none'; };
if (window.__v3dTap) unlock(); else ui.gate.addEventListener('click', unlock);

function size() { const w = box.clientWidth, h = cv.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
addEventListener('resize', size); size();
let vis = true; new IntersectionObserver(es => vis = es[0].isIntersecting).observe(box);
renderer.setAnimationLoop(() => { if (!vis) return; ctl.update(); renderer.render(scene, cam); });
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); ui.stat.textContent = '그래픽 메모리가 부족해 뷰어를 멈췄습니다. 새로고침해 주세요.'; });
loadModel('planetary').catch(() => ui.stat.textContent = '모델을 불러오지 못했습니다.');
