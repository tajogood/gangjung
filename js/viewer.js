import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { Sky } from 'three/addons/Sky.js';
import { GLTFExporter } from 'three/addons/GLTFExporter.js';
import { buildBuilding } from './building.js';
import { buildLandscape } from './landscape.js';
import { FINISHES, createFinishManager } from './finishes.js';
import { sunPosition, sunDirection } from './sun.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const pid = params.get('p');
if (!pid) location.href = './';
const base = new URL(`projects/${pid}/`, location.href);

// ---------- 렌더러 ----------
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.55;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.maxDistance = 80000;

const sky = new Sky();
sky.scale.setScalar(300000);
scene.add(sky);
const su = sky.material.uniforms;
su.turbidity.value = 6; su.rayleigh.value = 1.6; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.8;

const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x6b5f4a, 0.6);
scene.add(hemi);

const pmrem = new THREE.PMREMGenerator(renderer);
const skyScene = new THREE.Scene();
const skyForEnv = new Sky();
skyForEnv.scale.setScalar(1000);
skyScene.add(skyForEnv);
let envRT = null;

// ---------- 상태 ----------
let spec, model, land = null, marker = null, finishes = null, bounds = new THREE.Box3(), center = new THREE.Vector3(), radius = 30;
const loc = { lat: 37.5665, lng: 126.978, utcOffset: 9 };

function planToWorld(x, y, h) {
  return new THREE.Vector3(x, h, -y).applyMatrix4(model.root.matrixWorld);
}
function worldToPlan(v) {
  const p = v.clone().applyMatrix4(model.root.matrixWorld.clone().invert());
  return [+p.x.toFixed(2), +(-p.z).toFixed(2), +p.y.toFixed(2)];
}

// ---------- 태양 ----------
const smoothT = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let envTimer = null;
function updateSun() {
  const dateStr = $('#date').value;
  const t = +$('#time').value; // 분
  const [Y, M, D] = dateStr.split('-').map(Number);
  const utc = Date.UTC(Y, M - 1, D, 0, t) - loc.utcOffset * 3600e3;
  const { altitude, azimuth } = sunPosition(new Date(utc), loc.lat, loc.lng);
  $('#timeLabel').textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  $('#sunInfo').textContent = `고도 ${(altitude * 180 / Math.PI).toFixed(1)}° · 방위 ${(azimuth * 180 / Math.PI).toFixed(0)}°`;
  const [dx, dy, dz] = sunDirection(altitude, azimuth);
  const dir = new THREE.Vector3(dx, dy, dz);
  su.sunPosition.value.copy(dir);
  skyForEnv.material.uniforms.sunPosition.value.copy(dir);
  for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG'])
    skyForEnv.material.uniforms[k].value = su[k].value;
  const day = Math.max(0, Math.sin(altitude));
  sun.intensity = altitude > 0 ? 1.2 + 3.2 * Math.min(1, day * 2) : 0;
  const warm = new THREE.Color(0xffb070).lerp(new THREE.Color(0xfff6ea), Math.min(1, day * 2.5));
  sun.color.copy(warm);
  hemi.intensity = 0.15 + 0.6 * Math.min(1, day * 3);
  sun.position.copy(center).addScaledVector(dir, radius * 3);
  sun.target.position.copy(center);
  renderer.toneMappingExposure = altitude > 0 ? 0.5 : 0.25;
  if (scene.fog) {
    const haze = new THREE.Color(0x3a4660).lerp(new THREE.Color(0xe6b48a), smoothT(-0.05, 0.08, altitude)).lerp(new THREE.Color(0xbccbd8), smoothT(0.08, 0.35, altitude));
    scene.fog.color.copy(haze);
  }
  if (land) land.setMonth(M);
  clearTimeout(envTimer);
  envTimer = setTimeout(() => {
    envRT?.dispose();
    envRT = pmrem.fromScene(skyScene, 0, 0.1, 2000);
    scene.environment = envRT.texture;
  }, 60);
}

// ---------- 시점 ----------
function autoViews() {
  const r = radius;
  const v = [{ name: '조감도', eye: [center.x + r * 1.1, center.y + r * 0.9, center.z + r * 1.3] }];
  const dirs = [['남측', 0, 1], ['동측', 1, 0], ['북측', 0, -1], ['서측', -1, 0]];
  for (const [n, x, z] of dirs) v.push({ name: n, eye: [center.x + x * r * 1.6, 1.6 + r * 0.12, center.z + z * r * 1.6] });
  v.push({ name: '평면(위)', eye: [center.x, center.y + r * 2.6, center.z + 0.01] });
  return v.map((o) => ({ ...o, world: true, target: [center.x, Math.min(center.y, 3), center.z] }));
}

function goView(v, animate = true) {
  const conv = (p) => (v.en ? new THREE.Vector3(p[0], p[2], -p[1]) : v.world ? new THREE.Vector3(...p) : planToWorld(...p));
  const eye = conv(v.eye), tgt = conv(v.target);
  camera.fov = v.fov || 45;
  camera.updateProjectionMatrix();
  if (!animate) { camera.position.copy(eye); controls.target.copy(tgt); return; }
  const e0 = camera.position.clone(), t0 = controls.target.clone(), t = performance.now();
  const far = eye.distanceTo(e0) > 2000;
  const step = () => {
    const k = Math.min(1, (performance.now() - t) / (far ? 1400 : 700)), s = k * k * (3 - 2 * k);
    camera.position.lerpVectors(e0, eye, s);
    controls.target.lerpVectors(t0, tgt, s);
    if (k < 1) requestAnimationFrame(step);
  };
  step();
}

// ---------- UI ----------
function buildUI() {
  $('#title').textContent = spec.name || pid;
  $('#addr').textContent = spec.location?.address || '';
  if (spec.location?.lat) {
    $('#map').href = `https://map.kakao.com/link/map/${encodeURIComponent(spec.name || '')},${spec.location.lat},${spec.location.lng}`;
  } else $('#map').hidden = true;

  const views = [...(spec.views || []), ...autoViews()];
  const vb = $('#views');
  views.forEach((v) => {
    const b = document.createElement('button');
    b.textContent = v.name;
    b.onclick = () => goView(v);
    vb.append(b);
  });

  // 동/층 토글
  const lb = $('#layers');
  model.buildings.forEach((b) => {
    const row = document.createElement('div');
    row.className = 'layerRow';
    const name = document.createElement('label');
    name.innerHTML = `<input type="checkbox" checked> <b>${b.name}</b>`;
    name.querySelector('input').onchange = (e) => { b.group.visible = e.target.checked; };
    row.append(name);
    const items = [...b.floors.map((f) => [f.name, f])];
    if (b.roof) items.push(['지붕', b.roof]);
    items.forEach(([n, obj]) => {
      const l = document.createElement('label');
      l.className = 'sub';
      l.innerHTML = `<input type="checkbox" checked> ${n}`;
      l.querySelector('input').onchange = (e) => { obj.visible = e.target.checked; };
      row.append(l);
    });
    lb.append(row);
  });

  // 참고 이미지 (도면/사진) 오버레이
  const refs = spec.references || [];
  const rl = $('#refs');
  if (!refs.length) $('#refsBox').hidden = true;
  refs.forEach((r) => {
    const img = document.createElement('img');
    img.src = new URL(r.src, base).href;
    img.title = r.title || '';
    img.loading = 'lazy';
    img.onclick = () => {
      $('#overlay').hidden = false;
      $('#overlayImg').src = img.src;
      $('#overlayTitle').textContent = r.title || '';
      if (r.view) { const v = views.find((x) => x.name === r.view); if (v) goView(v); }
    };
    rl.append(img);
  });
  $('#opacity').oninput = (e) => { $('#overlayImg').style.opacity = e.target.value; };
  $('#closeOverlay').onclick = () => { $('#overlay').hidden = true; };

  // 날짜/시간
  const now = new Date();
  $('#date').value = spec.render?.date || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  $('#time').value = spec.render?.minutes ?? 14 * 60;
  $('#date').oninput = updateSun;
  $('#time').oninput = updateSun;
  document.querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = () => {
      const [m, d] = b.dataset.preset.split('-');
      $('#date').value = `${$('#date').value.slice(0, 4)}-${m}-${d}`;
      updateSun();
    };
  });

  // 마감재 선택
  finishes = createFinishManager(model);
  const tSel = $('#fTarget');
  tSel.innerHTML = '<option value="all">전체 동</option>' + model.buildings.map((b, i) => `<option value="${i}">${b.name}</option>`).join('');
  const slotSel = {};
  for (const [slot, def] of Object.entries(FINISHES)) {
    const row = document.createElement('label');
    row.className = 'row';
    row.innerHTML = `<span>${def.label}</span><select data-slot="${slot}">${def.options.map((o) => `<option value="${o.id}">${o.name}</option>`).join('')}</select>`;
    const sel = row.querySelector('select');
    sel.onchange = () => { finishes.set(tSel.value, slot, sel.value); saveHash(); };
    slotSel[slot] = sel;
    $('#fSlots').append(row);
  }
  const refresh = () => { for (const s of Object.keys(slotSel)) slotSel[s].value = finishes.current(tSel.value, s); };
  tSel.onchange = refresh;
  const saveHash = () => {
    const h = Object.entries(finishes.state).map(([k, v]) => `${k}=${v}`).join(';');
    history.replaceState(null, '', h ? `#f=${h}` : location.pathname + location.search);
  };
  // 초기값: spec.finishes → URL 해시 순서로 적용
  const init = Object.entries(spec.finishes || {}).map(([slot, id]) => [`all:${slot}`, id]);
  const m = location.hash.match(/f=([^&]+)/);
  if (m) decodeURIComponent(m[1]).split(';').forEach((kv) => { const [k, v] = kv.split('='); if (k && v) init.push([k, v]); });
  init.sort((a, b) => (a[0].startsWith('all') ? -1 : 0) - (b[0].startsWith('all') ? -1 : 0));
  for (const [k, v] of init) { const [t, slot] = k.split(':'); if (FINISHES[slot]) finishes.set(t, slot, v); }
  refresh();
  $('#fReset').onclick = () => {
    for (const slot of Object.keys(FINISHES)) finishes.set('all', slot, FINISHES[slot].options[0].id);
    for (const k of Object.keys(finishes.state)) delete finishes.state[k];
    refresh(); saveHash();
  };
  window.__setFinish = (t, slot, id) => { finishes.set(t, slot, id); refresh(); };

  $('#shot').onclick = screenshot;
  $('#glb').onclick = exportGLB;
  $('#copyView').onclick = () => {
    const v = { name: '새 시점', eye: worldToPlan(camera.position), target: worldToPlan(controls.target), fov: camera.fov };
    const txt = JSON.stringify(v);
    navigator.clipboard?.writeText(txt);
    $('#toast').textContent = '현재 시점을 복사했어요: ' + txt;
    $('#toast').hidden = false;
    setTimeout(() => { $('#toast').hidden = true; }, 4000);
  };
  $('#togglePanel').onclick = () => document.body.classList.toggle('panelHidden');
}

function screenshot() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const pr = renderer.getPixelRatio();
  renderer.setPixelRatio(Math.max(2, pr));
  renderer.setSize(w, h, false);
  renderer.render(scene, camera);
  canvas.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${pid}-${$('#date').value}-${$('#timeLabel').textContent.replace(':', '')}.png`;
    a.click();
    renderer.setPixelRatio(pr);
    resize();
  });
}

function exportGLB() {
  new GLTFExporter().parse(model.root, (buf) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }));
    a.download = `${pid}.glb`;
    a.click();
  }, console.error, { binary: true });
}

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- 시작 ----------
async function init() {
  spec = await (await fetch(new URL('building.json', base))).json();
  document.title = `${spec.name || pid} · 3D`;
  Object.assign(loc, spec.location || {});
  model = buildBuilding(spec, base.href);
  scene.add(model.root);
  model.root.updateMatrixWorld(true);
  if (spec.landscape) {
    const lot = (spec.site?.outline || []).map(([x, y]) => { const w = planToWorld(x, y, 0); return [w.x, -w.z]; });
    land = await buildLandscape(spec.landscape, loc, base.href, lot.length ? [lot] : []);
    scene.add(land.group);
    scene.fog = new THREE.FogExp2(0xbccbd8, spec.landscape.haze ?? 5.5e-5);
    marker = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 16), new THREE.MeshBasicMaterial({ color: 0xe5483b, fog: false }));
    marker.rotation.x = Math.PI;
    scene.add(marker);
  }

  // 건물만으로 범위 계산 (지면 제외)
  bounds.makeEmpty();
  model.buildings.forEach((b) => bounds.expandByObject(b.group));
  bounds.getCenter(center);
  radius = Math.max(8, bounds.getSize(new THREE.Vector3()).length() / 2);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -radius * 1.6; sc.right = sc.top = radius * 1.6;
  sc.near = 0.5; sc.far = radius * 8;
  sc.updateProjectionMatrix();
  controls.target.copy(center);

  buildUI();
  resize();
  goView(spec.views?.[0] || autoViews()[0], false);
  updateSun();
  $('#loading').hidden = true;
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    controls.update();
    if (land) {
      land.update(dt);
      scene.fog.density = (spec.landscape.haze ?? 5.5e-5) * 2500 / (2500 + Math.max(0, camera.position.y) * 4);
    }
    if (marker) { // 멀리서 볼 때 대지 위치 표시
      const d = camera.position.distanceTo(center);
      marker.visible = d > 1500;
      const s = d * 0.03;
      marker.scale.setScalar(s);
      marker.position.set(center.x, 10 + s * 0.7 + s * 0.4, center.z);
    }
    renderer.render(scene, camera);
  });
  window.__ready = true;
}
init().catch((e) => {
  console.error(e);
  $('#loading').textContent = '불러오기 실패: ' + e.message;
});
