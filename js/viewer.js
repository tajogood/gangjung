import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { Sky } from 'three/addons/Sky.js';
import { GLTFExporter } from 'three/addons/GLTFExporter.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildBuilding } from './building.js';
import { buildLandscape } from './landscape.js';
import { FINISHES, createFinishManager } from './finishes.js';
import { DESIGN_OPTIONS, THEMES, applyDesign } from './design.js';
import { INTERIOR_STYLES, buildInterior, roomView, roomViewAlt, applyFloorLooks } from './interior.js';
import { sunPosition, sunDirection } from './sun.js';
import { buildGarden } from './garden.js';
import { createProjections } from './projection.js';
import { createWalker } from './walk.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const pid = params.get('p');
if (!pid) location.href = './?list';
const base = new URL(`projects/${pid}/`, location.href);
const smoothT = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- 렌더러 ----------
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.55;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.56; // 지상에서 산을 살짝 올려다보는 정도까지만
controls.maxDistance = 80000;
controls.minDistance = 0.8;

const sky = new Sky();
sky.scale.setScalar(300000);
scene.add(sky);
const su = sky.material.uniforms;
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

// 후처리 (실사 모드)
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
const gtao = new GTAOPass(scene, camera, 1, 1);
gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.2, thickness: 2.0, scale: 1.25, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
gtao.blendIntensity = 1.0;
composer.addPass(gtao);
// 빛 효과(가산 혼합) 메시는 AO 계산에서 빼야 검게 뭉개지지 않음
let noAO = null;
const gtaoRender = gtao.render.bind(gtao);
gtao.render = (...a) => {
  if (!noAO) { noAO = []; scene.traverse((o) => { if (o.isMesh || o.isLine) { const m = o.material; if (m && !Array.isArray(m) && m.blending === THREE.AdditiveBlending) noAO.push(o); } }); }
  const prev = noAO.map((o) => o.visible); noAO.forEach((o) => { o.visible = false; });
  gtaoRender(...a);
  noAO.forEach((o, i) => { o.visible = prev[i]; });
};
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.12, 0.5, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const clayMat = new THREE.MeshStandardMaterial({ color: '#f1efea', roughness: 0.92 });

// ---------- 상태 ----------
let garden = null, nightF = 0, proj = null, walker = null;
let spec, model = null, land = null, marker = null, finishes = null, interior = null;
let bounds = new THREE.Box3(), center = new THREE.Vector3(), radius = 30;
const loc = { lat: 37.5665, lng: 126.978, utcOffset: 9 };
const S = { boundary: true, bColor: 'cyan', theme: 'plan', mode: 'sunset', design: {}, finish: {}, istyle: 'photo', furniture: true, cut: 'none', pv: 'v1', proj: false, sv: 2 };

const RENDER_MODES = [
  { id: 'standard', name: '기본 (빠름)', note: '가장 가볍고 빠른 화면입니다.' },
  { id: 'photo', name: '실사 · 맑은 날', post: true, note: '앰비언트 오클루전(그늘 깊이)과 블룸을 켭니다. 사양에 따라 느려질 수 있어요.' },
  { id: 'sunset', name: '선셋 (해 질 녘 조명)', post: true, time: 'sunset', note: '해가 수평선에 걸린 시각. 외벽등·정원등·실내 불빛이 켜지기 시작합니다.' },
  { id: 'bluehour', name: '블루아워 (일몰 20분 뒤)', post: true, time: 'bluehour', note: '해가 진 직후 하늘이 푸르게 남은 시간. 조명이 가장 예쁘게 보여요.' },
  { id: 'golden', name: '실사 · 골든아워', post: true, time: 'golden', note: '해 질 녘 낮은 햇빛으로 시간을 옮깁니다.' },
  { id: 'overcast', name: '실사 · 흐린 날', post: true, weather: 'overcast', note: '그림자가 부드러운 확산광 조명입니다.' },
  { id: 'night', name: '실사 · 야간 조명', post: true, time: 'night', lights: true, note: '해가 진 뒤 실내 조명이 켜집니다. 내부 조명은 인테리어 가구 위치 기준이에요.' },
  { id: 'clay', name: '화이트 모형', post: true, clay: true, note: '재질을 지우고 형태와 그림자만 보는 건축 모형 느낌입니다.' },
];
const mode = () => RENDER_MODES.find((m) => m.id === S.mode) || RENDER_MODES[0];

function planToWorld(x, y, h) { return new THREE.Vector3(x, h, -y).applyMatrix4(model.root.matrixWorld); }
function worldToPlan(v) { const p = v.clone().applyMatrix4(model.root.matrixWorld.clone().invert()); return [+p.x.toFixed(2), +(-p.z).toFixed(2), +p.y.toFixed(2)]; }

// ---------- 태양 ----------
let envTimer = null;
function sunAt(minutes) {
  const [Y, M, D] = $('#date').value.split('-').map(Number);
  return sunPosition(new Date(Date.UTC(Y, M - 1, D, 0, minutes) - loc.utcOffset * 3600e3), loc.lat, loc.lng);
}
function findTime(targetAlt, after = 12 * 60) { // 오후에 고도가 targetAlt(°)로 내려가는 시각
  for (let t = after; t < 23 * 60; t += 5) if (sunAt(t).altitude * 180 / Math.PI < targetAlt) return t;
  return 18 * 60;
}
function updateSun() {
  const t = +$('#time').value;
  const [, M] = $('#date').value.split('-').map(Number);
  const { altitude, azimuth } = sunAt(t);
  $('#timeLabel').textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  $('#sunInfo').textContent = `고도 ${(altitude * 180 / Math.PI).toFixed(1)}° · 방위 ${(azimuth * 180 / Math.PI).toFixed(0)}°`;
  const dir = new THREE.Vector3(...sunDirection(altitude, azimuth));
  const md = mode(), overcast = md.weather === 'overcast';
  su.turbidity.value = overcast ? 18 : 6; su.rayleigh.value = overcast ? 0.6 : 1.6;
  su.mieCoefficient.value = overcast ? 0.03 : 0.004; su.mieDirectionalG.value = overcast ? 0.6 : 0.8;
  su.sunPosition.value.copy(dir);
  skyForEnv.material.uniforms.sunPosition.value.copy(dir);
  for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) skyForEnv.material.uniforms[k].value = su[k].value;
  const day = Math.max(0, Math.sin(altitude));
  sun.intensity = altitude > 0 ? (1.2 + 3.2 * Math.min(1, day * 2)) * (overcast ? 0.12 : 1) : 0;
  sun.color.copy(new THREE.Color(0xffb070).lerp(new THREE.Color(0xfff6ea), Math.min(1, day * 2.5)));
  hemi.intensity = (0.15 + 0.6 * Math.min(1, day * 3)) * (overcast ? 2.2 : 1);
  sun.position.copy(center).addScaledVector(dir, radius * 3);
  sun.target.position.copy(center);
  const night = altitude < -0.05;
  renderer.toneMappingExposure = md.clay ? 0.7 : night ? (md.lights ? 0.9 : 0.3) : overcast ? 0.75 : 0.5;
  if (scene.fog) {
    const haze = new THREE.Color(0x3a4660).lerp(new THREE.Color(0xe6b48a), smoothT(-0.05, 0.08, altitude)).lerp(new THREE.Color(0xbccbd8), smoothT(0.08, 0.35, altitude));
    if (overcast) haze.lerp(new THREE.Color(0xc4c8cc), 0.8);
    if (md.clay) haze.set(0xe9e7e2);
    scene.fog.color.copy(haze);
  }
  if (land) land.setMonth(M);
  // 해가 낮아질수록 실내·외벽·정원 조명이 켜짐 (모드와 무관하게 시각 기준)
  nightF = md.clay ? 0 : smoothT(0.09, -0.07, altitude);
  interior?.setNight(nightF > 0.25);
  garden?.setNight(nightF);
  // 블룸은 조명·불빛만 빛나게 (흰 벽까지 번지지 않도록 문턱을 높게)
  bloom.strength = 0.1 + 0.25 * nightF;
  bloom.threshold = 0.95 - 0.08 * nightF;
  if (!md.clay && nightF > 0.2) renderer.toneMappingExposure = Math.max(renderer.toneMappingExposure, 0.5 + 0.35 * nightF);
  baseExposure = renderer.toneMappingExposure;
  clearTimeout(envTimer);
  envTimer = setTimeout(() => {
    envRT?.dispose(); envRT = pmrem.fromScene(skyScene, 0, 0.1, 2000); scene.environment = envRT.texture;
  }, 60);
}

// ---------- 시점 ----------
function autoViews() {
  const r = radius;
  const v = [{ name: '조감도', eye: [center.x + r * 1.1, center.y + r * 0.9, center.z + r * 1.3] }];
  for (const [n, x, z] of [['남측', 0, 1], ['동측', 1, 0], ['북측', 0, -1], ['서측', -1, 0]]) v.push({ name: n, eye: [center.x + x * r * 1.6, 1.6 + r * 0.12, center.z + z * r * 1.6] });
  v.push({ name: '평면(위)', eye: [center.x, center.y + r * 2.6, center.z + 0.01] });
  return v.map((o) => ({ ...o, world: true, target: [center.x, Math.min(center.y, 3), center.z] }));
}
function goView(v, animate = true) {
  const conv = (p) => (p instanceof THREE.Vector3 ? p.clone() : v.en ? new THREE.Vector3(p[0], p[2], -p[1]) : v.world ? new THREE.Vector3(...p) : planToWorld(...p));
  const eye = conv(v.eye), tgt = conv(v.target);
  camera.fov = v.fov || 45; camera.updateProjectionMatrix();
  if (!animate) { camera.position.copy(eye); controls.target.copy(tgt); return; }
  const e0 = camera.position.clone(), t0 = controls.target.clone(), t = performance.now(), far = eye.distanceTo(e0) > 2000;
  const step = () => {
    const k = Math.min(1, (performance.now() - t) / (far ? 1400 : 800)), s = k * k * (3 - 2 * k);
    camera.position.lerpVectors(e0, eye, s); controls.target.lerpVectors(t0, tgt, s);
    if (k < 1) requestAnimationFrame(step);
  };
  step();
}

// ---------- 모델 (재)구성 ----------
function disposeModel() {
  if (!model) return;
  interior?.dispose();
  scene.remove(model.root);
  model.root.traverse((o) => o.geometry?.dispose());
}
function rebuild() {
  disposeModel();
  model = buildBuilding(applyDesign(spec, S.design), base.href);
  scene.add(model.root);
  model.root.updateMatrixWorld(true);
  finishes = createFinishManager(model);
  Object.entries(S.finish).sort((a, b) => (a[0].startsWith('all') ? -1 : 0) - (b[0].startsWith('all') ? -1 : 0))
    .forEach(([k, id]) => { const [t, slot] = k.split(':'); if (FINISHES[slot] && (t === 'all' || model.buildings[+t])) finishes.set(t, slot, id); });
  buildInteriorNow();
  garden?.dispose(); if (garden) scene.remove(garden.group);
  garden = buildGarden(spec, model); scene.add(garden.group); garden.setNight(nightF);
  proj?.dispose();
  proj = createProjections(renderer, scene, model, interior, base);
  proj?.setVersion(S.pv); proj?.setEnabled(S.proj !== false);
  // 걷는 중에 장면이 다시 만들어져도(모드·버전 변경 등) 같은 자리에서 계속 걷기
  const wasWalking = walker?.active ? walker.state() : null;
  walker?.dispose();
  walker = createWalker({ scene, camera, canvas, model, interior, land, onExit: exitWalk });
  if (wasWalking) { walker.enter(wasWalking.pos, wasWalking.yaw); walker.setFirstPerson(wasWalking.fp); }
  applyCut();
  buildLayers();
  applyMode();
}
function buildInteriorNow() {
  interior?.dispose();
  interior = buildInterior(model, S.istyle, S.pv, base);
  applyFloorLooks(model, S.istyle, S.pv, base);
  interior.setVisible(S.furniture);
  const rs = $('#rooms');
  rs.innerHTML = '<option value="">방을 고르세요</option>' + interior.rooms.map((r, i) => `<option value="${i}">${r.name}</option>`).join('');
  buildRoomCards(); noAO = null;
  walker?.refresh(interior);
  if (focused) focused = model.buildings.find((b) => b.name === focused.name) || null;
  updateSun();
}
function applyCut() {
  model.buildings.forEach((b) => {
    if (b.roof) b.roof.visible = S.cut === 'none';
    b.floors.forEach((f, i) => { f.visible = S.cut !== 'ground' || i === 0; });
    b.group.traverse((o) => { if (o.userData.role === 'roof') o.visible = S.cut === 'none'; });
  });
}
function applyMode() {
  const md = mode();
  const night0 = md.time === 'night', gold = md.time === 'golden';
  if (gold) $('#time').value = findTime(7);
  if (md.time === 'sunset') $('#time').value = findTime(1.2);
  if (md.time === 'bluehour') $('#time').value = Math.min(1380, findTime(0) + 20);
  if (night0) $('#time').value = findTime(-9);
  scene.overrideMaterial = md.clay ? clayMat : null;
  renderPass.overrideMaterial = md.clay ? clayMat : null;
  sky.visible = !md.clay;
  scene.background = md.clay ? new THREE.Color('#e9e7e2') : null;
  $('#rNote').textContent = md.note;
  updateSun();
}

// ---------- 대지 경계: 빛의 벽 ----------
const BOUNDARY_COLORS = { cyan: '#5ee7ff', gold: '#ffc861', red: '#ff5a4f', green: '#7dff9a', white: '#ffffff' };
let boundary = null;
function glowTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 256, 0, 0); // 아래(밝음) → 위(투명)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.08, 'rgba(255,255,255,0.75)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  for (let x = 0; x < 64; x += 8) { g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x, 0, 2, 256); } // 은은한 세로결
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t;
}
function buildBoundary() {
  noAO = null;
  const out = spec.site?.outline;
  if (!out?.length) return null;
  const pts = out.map(([x, y]) => planToWorld(x, y, 0));
  const col = new THREE.Color(BOUNDARY_COLORS[S.bColor] || BOUNDARY_COLORS.cyan);
  const common = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false };
  const g = new THREE.Group(); g.name = 'boundary';
  // 벽 (높이 1 → 프레임마다 scale.y 로 조절)
  const pos = [], uv = [], idx = [];
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], L = a.distanceTo(b), k = pos.length / 3;
    pos.push(a.x, 0, a.z, b.x, 0, b.z, b.x, 1, b.z, a.x, 1, a.z);
    uv.push(acc / 8, 0, (acc + L) / 8, 0, (acc + L) / 8, 1, acc / 8, 1);
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    acc += L;
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  wg.setIndex(idx);
  const wallMat = new THREE.MeshBasicMaterial({ ...common, color: col, map: glowTexture(), opacity: 0.8 });
  const wall = new THREE.Mesh(wg, wallMat); wall.renderOrder = 10; g.add(wall);
  // 위로 올라가는 스캔 띠
  const scanMat = new THREE.MeshBasicMaterial({ ...common, color: col, opacity: 0.6 });
  const scanGeo = wg.clone();
  const sp = scanGeo.attributes.position; for (let i = 0; i < sp.count; i++) sp.setY(i, sp.getY(i) * 0.04);
  const scan = new THREE.Mesh(scanGeo, scanMat); scan.renderOrder = 11; g.add(scan);
  // 바닥 빛줄
  const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map((p) => p.clone().setY(0.06))), new THREE.LineBasicMaterial({ ...common, color: col }));
  g.add(line);
  // 꼭짓점 광선 기둥
  const beamMat = new THREE.MeshBasicMaterial({ ...common, color: col, map: glowTexture(), opacity: 0.9 });
  const beams = new THREE.Group();
  for (const p of pts) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1, 8, 1, true), beamMat);
    m.geometry.translate(0, 0.5, 0); m.position.copy(p); m.renderOrder = 12; beams.add(m);
  }
  g.add(beams);
  scene.add(g);
  return { group: g, wall, scan, beams, mats: [wallMat, scanMat, beamMat, line.material] };
}
function setBoundaryColor(name) {
  S.bColor = name;
  if (boundary) boundary.mats.forEach((m) => m.color.set(BOUNDARY_COLORS[name]));
}
function updateBoundary(t) {
  if (!boundary) return;
  const vis = S.boundary !== false && !mode().clay;
  boundary.group.visible = vis;
  if (!vis) return;
  const d = camera.position.distanceTo(center);
  const H = Math.max(5, d * 0.035); // 멀수록 높게
  boundary.wall.scale.y = H;
  boundary.beams.children.forEach((b) => { b.scale.set(1 + d * 0.004, H * 2.2, 1 + d * 0.004); });
  const ph = (t * 0.35) % 1; // 스캔 띠: 아래 → 위
  boundary.scan.position.y = ph * H * 0.9;
  // 가까이 오면 은은하게 (정원 안에서 시야를 가리지 않도록)
  const fade = Math.min(1, Math.max(0.12, (d - 18) / 60));
  boundary.scan.material.opacity = 0.55 * (1 - ph) * fade;
  boundary.mats.forEach((m, i) => { m.userData.base ??= m.opacity; m.opacity = (i === 0 ? 0.85 + 0.15 * Math.sin(t * 2.2) : m.userData.base) * fade; });
}

// ---------- 상태 저장 ----------
function saveHash() {
  history.replaceState(null, '', '#s=' + encodeURIComponent(JSON.stringify(S)));
}
function loadHash() {
  const m = location.hash.match(/s=([^&]+)/);
  if (!m) return;
  try {
    const h = JSON.parse(decodeURIComponent(m[1]));
    // 예전 링크(sv 없음)에 남은 인테리어 설정은 무시 → 새 '실사 사진 기반' 재질이 바로 보이게
    if (!h.sv) { delete h.istyle; delete h.proj; delete h.theme; delete h.design; delete h.finish; }
    Object.assign(S, h);
  } catch (e) { console.warn(e); }
}

// ---------- UI ----------
const optsHtml = (list) => list.map((o) => `<option value="${o.id}">${o.name}</option>`).join('');
const targetHtml = () => '<option value="all">전체 동</option>' + model.buildings.map((b, i) => `<option value="${i}">${b.name}</option>`).join('');
const cur = (store, t, k, def) => store[`${t}:${k}`] ?? store[`all:${k}`] ?? def;
const ui = { design: {}, ext: {}, int: {} };

function makeSelect(container, label, options, onChange) {
  const row = document.createElement('label');
  row.className = 'row';
  row.innerHTML = `<span>${label}</span><select>${optsHtml(options)}</select>`;
  const sel = row.querySelector('select');
  sel.onchange = () => onChange(sel.value);
  container.append(row);
  return sel;
}
function setStore(store, target, key, id) {
  if (target === 'all') for (const k of Object.keys(store)) if (k.endsWith(':' + key)) delete store[k];
  store[`${target}:${key}`] = id;
}
function refreshSelects() {
  const dt = $('#dTarget').value || 'all', it = $('#iTarget').value || 'all';
  for (const [k, sel] of Object.entries(ui.design)) sel.value = cur(S.design, dt, k, 'plan');
  for (const [k, sel] of Object.entries(ui.ext)) sel.value = cur(S.finish, dt, k, FINISHES[k].options[0].id);
  for (const [k, sel] of Object.entries(ui.int)) sel.value = cur(S.finish, it, k, FINISHES[k].options[0].id);
  $('#theme').value = S.theme; $('#iStyle').value = S.istyle; $('#iShow').checked = S.furniture;
  $('#rMode').value = S.mode; $('#cutaway').value = S.cut;
}
function markCustom() { S.theme = 'custom'; if (![...$('#theme').options].some((o) => o.value === 'custom')) $('#theme').insertAdjacentHTML('beforeend', '<option value="custom">사용자 조합</option>'); }

function busy(fn) {
  $('#busy').hidden = false;
  setTimeout(() => { try { fn(); } finally { $('#busy').hidden = true; } }, 20);
}
function applyTheme(id) {
  const th = THEMES.find((t) => t.id === id);
  if (!th) return;
  S.theme = id;
  S.design = Object.fromEntries(Object.entries(th.design).map(([k, v]) => [`all:${k}`, v]));
  S.finish = Object.fromEntries(Object.entries(th.finishes).map(([k, v]) => [`all:${k}`, v]));
  S.istyle = th.interior;
  busy(() => { rebuild(); refreshSelects(); saveHash(); });
}

function buildUI() {
  $('#title').textContent = spec.name || pid;
  // 원안 / 변경안 전환
  if (spec.variants?.length > 1) {
    const vb = document.createElement('div'); vb.id = 'variants';
    vb.innerHTML = spec.variants.map((v) => `<a href="viewer.html?p=${v.id}" class="${v.id === pid ? 'on' : ''}">${v.name}</a>`).join('');
    $('#map').before(vb);
  }
  $('#addr').textContent = spec.location?.address || '';
  if (spec.location?.address) $('#map').href = `https://map.naver.com/p/search/${encodeURIComponent(spec.location.address)}`;
  else $('#map').hidden = true;

  // 탭
  document.querySelectorAll('.tabs button').forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.tab').forEach((t) => { t.hidden = t.id !== 'tab-' + b.dataset.tab; });
    };
  });

  // 설계 탭
  $('#theme').innerHTML = optsHtml(THEMES);
  $('#theme').onchange = (e) => { if (e.target.value !== 'custom') applyTheme(e.target.value); };
  $('#dTarget').innerHTML = targetHtml(); $('#iTarget').innerHTML = targetHtml();
  $('#dTarget').onchange = refreshSelects; $('#iTarget').onchange = refreshSelects;
  for (const [k, def] of Object.entries(DESIGN_OPTIONS)) {
    ui.design[k] = makeSelect($('#designSlots'), def.label, def.options, (id) => {
      setStore(S.design, $('#dTarget').value, k, id); markCustom();
      busy(() => { rebuild(); refreshSelects(); saveHash(); });
    });
  }
  for (const [k, def] of Object.entries(FINISHES)) {
    const box = def.interior ? $('#intSlots') : $('#extSlots'), tSel = def.interior ? '#iTarget' : '#dTarget';
    (def.interior ? ui.int : ui.ext)[k] = makeSelect(box, def.label, def.options, (id) => {
      const t = $(tSel).value;
      setStore(S.finish, t, k, id); finishes.set(t, k, id); markCustom(); saveHash();
    });
  }
  $('#resetAll').onclick = () => applyTheme('plan');

  // 인테리어 탭
  $('#iStyle').innerHTML = Object.entries(INTERIOR_STYLES).map(([id, s]) => `<option value="${id}">${s.name}</option>`).join('');
  $('#iStyle').onchange = (e) => { S.istyle = e.target.value; markCustom(); busy(() => { buildInteriorNow(); saveHash(); }); };
  $('#iShow').onchange = (e) => { S.furniture = e.target.checked; interior.setVisible(S.furniture); saveHash(); };
  $('#rooms').onchange = (e) => {
    const r = interior.rooms[+e.target.value];
    if (!r) return;
    const { eye, tgt } = roomView(r);
    goView({ eye, target: tgt, fov: 74 });
  };
  $('#cutaway').onchange = (e) => setCutMode(e.target.value);
  $('#fbFloors').onclick = (e) => { const c = e.target.dataset.c; if (c) setCutMode(c); };
  $('#fbClose').onclick = () => { focused = null; showFocusBar(); setCutMode('none'); goView(spec.views?.[0] || views[0]); };
  $('#rbClose').onclick = () => { $('#roomBox').hidden = true; };
  $('#rbVer').onclick = (e) => { const v = e.target.dataset.v; if (v) setPhotoVersion(v); };
  $('#fbWalk').onclick = () => startWalk();
  $('#walkStart').onclick = () => { $('#hero').classList.add('out'); startWalk(); };
  // 나가기: 걷기 상태가 꼬여도 항상 화면을 원래대로
  $('#walkExit').onclick = (e) => { e.stopPropagation(); if (walker?.active) walker.exit(); else exitWalk(camera.position.clone()); };
  $('#walkView').onclick = () => walker?.setFirstPerson(!walker.firstPerson);
  $('#fbProj').onclick = () => { S.proj = S.proj === false; proj?.setEnabled(S.proj); saveHash(); refreshCards(); };
  $('#fbVer').onclick = (e) => { const v = e.target.dataset.v; if (v) setPhotoVersion(v); };
  addEventListener('keydown', (e) => { if ($('#roomBox').hidden) return; if (e.key === 'Escape') $('#roomBox').hidden = true; if (e.key === 'ArrowRight') $('#rbNext').click(); if (e.key === 'ArrowLeft') $('#rbPrev').click(); });
  $('#roomBox').onclick = (e) => { if (e.target.id === 'roomBox') $('#roomBox').hidden = true; };

  // 렌더 탭
  $('#rMode').innerHTML = optsHtml(RENDER_MODES);
  $('#rMode').onchange = (e) => { S.mode = e.target.value; applyMode(); saveHash(); };
  const now = new Date();
  $('#date').value = spec.render?.date || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  $('#time').value = spec.render?.minutes ?? 14 * 60;
  $('#date').oninput = updateSun; $('#time').oninput = updateSun;
  document.querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = () => { const [m, d] = b.dataset.preset.split('-'); $('#date').value = `${$('#date').value.slice(0, 4)}-${m}-${d}`; updateSun(); };
  });
  $('#shot').onclick = screenshot;
  $('#glb').onclick = exportGLB;

  // 보기 탭
  const views = [...(spec.views || []), ...autoViews()];
  views.forEach((v) => { const b = document.createElement('button'); b.textContent = v.name; b.onclick = () => goView(v); $('#views').append(b); });
  $('#copyView').onclick = () => {
    const txt = JSON.stringify({ name: '새 시점', eye: worldToPlan(camera.position), target: worldToPlan(controls.target), fov: camera.fov });
    navigator.clipboard?.writeText(txt);
    toast('현재 시점을 복사했어요: ' + txt);
  };
  const refs = spec.references || [];
  if (!refs.length) $('#refsBox').hidden = true;
  refs.forEach((r) => {
    const img = document.createElement('img');
    img.src = new URL(r.src, base).href; img.title = r.title || ''; img.loading = 'lazy';
    img.onclick = () => {
      $('#overlay').hidden = false; $('#overlayImg').src = img.src; $('#overlayTitle').textContent = r.title || '';
      if (r.view) { const v = views.find((x) => x.name === r.view); if (v) goView(v); }
    };
    $('#refs').append(img);
  });
  $('#opacity').oninput = (e) => { $('#overlayImg').style.opacity = e.target.value; };
  $('#closeOverlay').onclick = () => { $('#overlay').hidden = true; };
  $('#togglePanel').onclick = () => document.body.classList.toggle('panelHidden');
  $('#bShow').checked = S.boundary !== false;
  $('#bShow').onchange = (e) => { S.boundary = e.target.checked; saveHash(); };
  $('#bColor').innerHTML = [['cyan', '시안'], ['gold', '골드'], ['red', '레드'], ['green', '그린'], ['white', '화이트']].map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
  $('#bColor').value = S.bColor || 'cyan';
  $('#bColor').onchange = (e) => { setBoundaryColor(e.target.value); saveHash(); };
  return views;
}
function buildLayers() {
  const lb = $('#layers');
  lb.innerHTML = '';
  model.buildings.forEach((b) => {
    const row = document.createElement('div');
    row.className = 'layerRow';
    const name = document.createElement('label');
    name.innerHTML = `<input type="checkbox" checked> <b>${b.name}</b>`;
    name.querySelector('input').onchange = (e) => { b.group.visible = e.target.checked; };
    row.append(name);
    [...b.floors.map((f) => [f.name, f]), ...(b.roof ? [['지붕', b.roof]] : [])].forEach(([n, obj]) => {
      const l = document.createElement('label');
      l.className = 'sub';
      l.innerHTML = `<input type="checkbox" ${obj.visible ? 'checked' : ''}> ${n}`;
      l.querySelector('input').onchange = (e) => { obj.visible = e.target.checked; };
      row.append(l);
    });
    lb.append(row);
  });
}
function toast(t) { $('#toast').textContent = t; $('#toast').hidden = false; setTimeout(() => { $('#toast').hidden = true; }, 4000); }

function render() {
  if (mode().post) composer.render(); else renderer.render(scene, camera);
}
function screenshot() {
  const pr = renderer.getPixelRatio();
  renderer.setPixelRatio(Math.max(2, pr)); resize();
  render();
  canvas.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${pid}-${S.theme}-${S.mode}-${$('#timeLabel').textContent.replace(':', '')}.png`;
    a.click();
    renderer.setPixelRatio(pr); resize();
  });
}
function exportGLB() {
  new GLTFExporter().parse(model.root, (buf) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }));
    a.download = `${pid}.glb`; a.click();
  }, console.error, { binary: true });
}
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- 첫 화면 (히어로) ----------
let heroTimer = null, heroIdx = 0;
function setupHero(views) {
  const H = spec.hero || {}, gal = spec.gallery || [];
  if (!gal.length) { $('#hero').classList.add('out'); return; }
  $('#hBrand').textContent = H.title || spec.name; $('#hAddr').textContent = spec.location?.address || '';
  $('#hTitle').textContent = H.title || spec.name; $('#hKicker').textContent = H.kicker || '';
  $('#hText').textContent = H.text || ''; $('#hLoc').textContent = spec.location?.address || '';
  $('#hStats').innerHTML = (H.stats || []).map(([v, u, l]) => `<div><b>${v}</b><sup>${u}</sup><span>${l}</span></div>`).join('');
  $('#slides').innerHTML = gal.map((g) => `<img src="${new URL(g.src, base).href}" alt="${g.title}">`).join('');
  $('#hDots').innerHTML = gal.map((_, i) => `<button aria-label="${i + 1}"></button>`).join('');
  $('#hNav').innerHTML = '<button data-a="photos" class="on">사진</button><button data-a="3d">3D 둘러보기</button><button data-a="map">지도</button>';
  const imgs = [...document.querySelectorAll('#slides img')], dots = [...document.querySelectorAll('#hDots button')];
  const show = (i) => {
    heroIdx = (i + gal.length) % gal.length;
    imgs.forEach((im, k) => im.classList.toggle('on', k === heroIdx));
    dots.forEach((d, k) => d.classList.toggle('on', k === heroIdx));
    $('#hCaption').textContent = gal[heroIdx].title;
  };
  const play = () => { clearInterval(heroTimer); heroTimer = setInterval(() => show(heroIdx + 1), 6000); };
  dots.forEach((d, i) => { d.onclick = () => { show(i); play(); }; });
  show(0); play();
  const enter = () => {
    clearInterval(heroTimer);
    $('#hero').classList.add('out');
    const g = gal[heroIdx];
    if (g.mode) { S.mode = g.mode; $('#rMode').value = g.mode; applyMode(); }
    const v = views.find((x) => x.name === g.view) || views[0];
    goView(v);
    $('#hint').hidden = false; setTimeout(() => { $('#hint').hidden = true; }, 6000);
  };
  $('#enter3d').onclick = enter;
  $('#hNav').onclick = (e) => {
    const a = e.target.dataset.a;
    if (a === '3d') enter();
    if (a === 'map') window.open($('#map').href, '_blank');
  };
  $('#openHero').onclick = () => { $('#hero').classList.remove('out'); play(); };
  if (/s=/.test(location.hash)) { $('#hero').classList.add('out'); clearInterval(heroTimer); } // 공유 링크로 들어오면 바로 3D
}

// ---------- 동 클릭 → 가운데로 확대 + 층별 내부 보기 ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downAt = null, focused = null;
const shown = (o) => { while (o) { if (!o.visible) return false; o = o.parent; } return true; };
const ownerOf = (obj) => model.buildings.find((x) => { let o = obj; while (o) { if (o === x.group) return true; o = o.parent; } return false; });
canvas.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6 || !model || walker?.active) return;
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(model.buildings.map((b) => b.group), true).find((h) => shown(h.object));
  const b = hit && ownerOf(hit.object);
  if (b) focusBuilding(b);
});

function focusBuilding(b, animate = true) {
  focused = b;
  const box = new THREE.Box3().setFromObject(b.group);
  const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  const rad = Math.max(sz.x, sz.z, sz.y * 1.4) * 0.5 * 1.15;
  const inside = S.cut !== 'none';
  if (inside) c.y = b.group.position.y + (S.cut === 'ground' || b.floors.length < 2 ? 0.5 : b.floors[1].position.y + 0.5);
  // 지금 보던 방향은 유지하고, 내부 보기면 더 위에서 내려다보도록
  const dir = camera.position.clone().sub(controls.target); dir.y = 0;
  if (dir.lengthSq() < 1e-6) dir.set(1, 0, 1);
  dir.normalize();
  const elev = THREE.MathUtils.degToRad(inside ? 58 : 32);
  const fov = 45, aspect = Math.min(camera.aspect, 1.6);
  const dist = rad / Math.sin(THREE.MathUtils.degToRad(fov / 2)) / Math.min(1, aspect) * 1.05;
  const eye = c.clone().addScaledVector(dir, Math.cos(elev) * dist); eye.y = c.y + Math.sin(elev) * dist;
  goView({ eye, target: c, fov }, animate);
  showFocusBar();
}

function showFocusBar() {
  const bar = $('#focusBar');
  if (!focused) { bar.hidden = true; return; }
  bar.hidden = false;
  $('#fbName').textContent = focused.name;
  const two = focused.floors.length > 1;
  $('#fbFloors').innerHTML = [['none', '외관'], ['ground', two ? '1층 내부' : '내부'], ...(two ? [['roof', '2층 내부']] : [])]
    .map(([v, t]) => `<button data-c="${v}" class="${(S.cut === v || (!two && v === 'ground' && S.cut === 'roof')) ? 'on' : ''}">${t}</button>`).join('');
}
function setCutMode(c) {
  S.cut = c; $('#cutaway').value = c; applyCut(); saveHash();
  if (focused) focusBuilding(focused); else showFocusBar();
}

// ---------- 방 사진 카드 (1안/2안 선택) ----------
const cardBox = () => $('#roomCards');
let cards = [];
const versions = () => (spec.photoVersions || []).filter((v) => interior?.rooms.some((r) => r.photos[v.id]));
const photoOf = (r, v = S.pv) => r.photos[v] || Object.values(r.photos)[0] || null;
function buildRoomCards() {
  cardBox().innerHTML = '';
  cards = interior.rooms.map((r, i) => {
    const el = document.createElement('button');
    el.onclick = (e) => { if (e.target.dataset.photo) openRoom(i); else enterRoom(i); };
    cardBox().appendChild(el);
    return { el, r, p: new THREE.Vector3() };
  });
  refreshCards();
}
function refreshCards() {
  const onWall = S.proj !== false;
  cards.forEach(({ el, r }) => {
    const ph = photoOf(r), nm = r.name.replace(r.building, '').trim() || r.name;
    el.className = 'rlabel'; el.innerHTML = `<span>${nm}</span><b>들어가기</b>` + (ph ? `<i data-photo="1" title="실사 사진 보기">사진</i>` : '');
  });
  $('#fbProj').classList.toggle('on', onWall);
  const vs = versions();
  $('#fbVer').hidden = vs.length < 2;
  $('#fbVer').innerHTML = vs.map((v) => `<button data-v="${v.id}" class="${S.pv === v.id ? 'on' : ''}">${v.name}</button>`).join('');
}
function setPhotoVersion(v) { S.pv = v; saveHash(); proj?.setVersion(v); if (INTERIOR_STYLES[S.istyle]?.photo) buildInteriorNow(); refreshCards(); if (!$('#roomBox').hidden && openIdx != null) openRoom(openIdx); }
function updateRoomCards() {
  // 방 안에 들어가 있으면(카메라가 동 안) 라벨은 숨김
  const inside = focused && (focused.box ??= new THREE.Box3().setFromObject(focused.group)).containsPoint(camera.position);
  // 방 안 + 사진 입히기 중이면 그 동의 유리는 숨김 (사진에 이미 창이 그려져 있음)
  const hideGlass = !!(inside && S.proj !== false);
  if (focused && focused.glassHidden !== hideGlass) {
    focused.glass ??= (() => { const a = []; focused.group.traverse((o) => { if (o.isMesh && !o.userData.isProj && [o.material].flat().some((m) => m?.transparent)) a.push(o); }); return a; })();
    focused.glass.forEach((o) => { o.material = [o.material].flat().length > 1 ? o.material : o.material; o.visible = !hideGlass; });
    focused.glassHidden = hideGlass;
  }
  const on = focused && S.cut !== 'none' && !inside;
  cardBox().hidden = !on;
  if (!on) return;
  const two = focused.floors.length > 1;
  const fl = S.cut === 'ground' || !two ? 0 : 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  cards.forEach((c) => {
    const vis = c.r.building === focused.name && c.r.floor === fl;
    if (vis) { c.r.group.getWorldPosition(c.p); c.p.y += 1.4; c.p.project(camera); }
    const ok = vis && c.p.z < 1 && Math.abs(c.p.x) < 1.1 && Math.abs(c.p.y) < 1.1;
    c.el.style.display = ok ? '' : 'none';
    if (ok) c.el.style.transform = `translate(${(c.p.x * 0.5 + 0.5) * w}px, ${(-c.p.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
  });
}
// ---------- 걸어서 보기 ----------
let walkPrev = null, baseExposure = 0.5;
// 실내 보조광: 사진처럼 따뜻하고 고르게 (걷기 중 실내에서만 켜짐)
const indoorFill = new THREE.HemisphereLight(0xfff0dc, 0xa07c58, 0); scene.add(indoorFill);
const coarse = matchMedia('(pointer:coarse)').matches;
function startWalk() {
  if (!walker) return;
  let start = null, facing = null;
  const b = focused || model.buildings[0];
  const rooms = interior.rooms.filter((r) => r.building === b.name);
  // 지금 방 안에 있으면 그 자리, 아니면 그 동 1층 첫 방(데크 제외) 가운데
  const here = rooms.find((r) => { const bb = new THREE.Box3().setFromObject(r.group).expandByScalar(0.6); return bb.containsPoint(camera.position); });
  const r0 = here || rooms.filter((r) => r.floor === 0 && r.type !== 'deck').sort((a, b) => b.W * b.D - a.W * a.D)[0] || rooms[0];
  if (r0) {
    start = r0.group.getWorldPosition(new THREE.Vector3());
    const { eye, tgt } = roomView(r0); const d = tgt.clone().sub(eye); facing = Math.atan2(-d.x, -d.z);
  } else start = center.clone();
  S.cut = 'none'; $('#cutaway').value = 'none'; applyCut();
  controls.enabled = false;
  // 해 질 녘·밤이면 실내가 어둡고 번져 보이므로, 걷는 동안은 낮 실사 모드로 (나가면 되돌림)
  // 모드는 그대로(그냥 볼 때와 같은 화면), 실내 노출·보조광만 맞춤. 기본(빠름) 모드면 실사로
  walkPrev = { mode: S.mode };
  if (S.mode === 'standard') { S.mode = 'photo'; $('#rMode').value = 'photo'; applyMode(); }
  walker.enter(start, facing);
  buildWalkRooms(focused || b);
  if (coarse) gtao.enabled = false; // 휴대폰: 그늘 계산(AO)의 자글자글한 노이즈를 끄고 부드럽게
  $('#walkHud').hidden = false;
  toast('WASD·방향키로 이동, 드래그로 둘러보기 · Shift 달리기 · V 1인칭 · Esc 나가기');
}
// 걷기 중 방 이동 버튼 (같은 동 방들, 다른 동은 아래에)
function buildWalkRooms(b) {
  const box = $('#walkRooms'); box.innerHTML = '';
  const add = (r, i) => { const el = document.createElement('button'); el.textContent = r.name.replace(r.building, '').trim() || r.name; el.onclick = () => walkTo(i); box.appendChild(el); };
  interior.rooms.forEach((r, i) => { if (r.building === b.name) add(r, i); });
  const other = document.createElement('select');
  other.innerHTML = '<option value="">다른 동으로…</option>' + model.buildings.filter((x) => x.name !== b.name).map((x) => `<option>${x.name}</option>`).join('') + '<option value="__out">마당으로</option>';
  other.onchange = (e) => {
    const v = e.target.value; e.target.value = '';
    if (v === '__out') { walker.teleport(center.clone(), null); return; }
    const nb = model.buildings.find((x) => x.name === v); focused = nb;
    const i = interior.rooms.findIndex((r) => r.building === v && r.type !== 'deck');
    if (i >= 0) walkTo(i); buildWalkRooms(nb);
  };
  box.appendChild(other);
}
function walkTo(i) {
  const r = interior.rooms[i]; const { eye, tgt } = roomView(r); const d = tgt.clone().sub(eye);
  walker.teleport(r.group.getWorldPosition(new THREE.Vector3()), Math.atan2(-d.x, -d.z));
}
function exitWalk(p) {
  $('#walkHud').hidden = true;
  document.body.classList.remove('walking');
  if (walkPrev && walkPrev.mode !== S.mode) { S.mode = walkPrev.mode; $('#rMode').value = S.mode; applyMode(); }
  walkPrev = null;
  gtao.enabled = true; renderer.toneMappingExposure = baseExposure; indoorFill.intensity = 0; scene.environmentIntensity = 1;
  controls.enabled = true;
  controls.target.copy(p).add(new THREE.Vector3(0, 1.2, 0));
  camera.fov = 45; camera.updateProjectionMatrix();
  showFocusBar();
}

function enterRoom(i) {
  const r = interior.rooms[i];
  const { eye, tgt } = roomView(r);
  // 사진을 찍은 바로 그 자리로 들어가면 3D가 사진과 겹쳐 보임 (방 안에서는 천장·지붕을 되살림)
  if (S.cut !== 'none') { S.cut = 'none'; $('#cutaway').value = 'none'; applyCut(); showFocusBar(); }
  goView({ eye, target: tgt, fov: 74 });
  toast(`${r.name} — 사진을 만든 시점이에요. 드래그하면 둘러볼 수 있어요.`);
}
let openIdx = null;
function openRoom(i) {
  openIdx = i;
  const r = interior.rooms[i], ph = photoOf(r);
  $('#rbTitle').textContent = r.name;
  $('#rbSize').textContent = `${r.W.toFixed(1)} × ${r.D.toFixed(1)} m · 천장 ${r.H.toFixed(1)} m`;
  $('#rbImg').innerHTML = ph ? `<img src="${new URL(ph.src, base).href}" alt="${r.name}">` : '<div class="noimg">이 방의 실사 사진은 아직 없어요.<br>3D로 들어가서 둘러볼 수 있어요.</div>';
  const vs = versions();
  $('#rbVer').innerHTML = vs.length > 1 ? vs.map((v) => `<button data-v="${v.id}" class="${S.pv === v.id ? 'on' : ''}" ${r.photos[v.id] ? '' : 'disabled'}>${v.name}</button>`).join('') : '';
  $('#rbPrev').onclick = () => openRoom((i - 1 + interior.rooms.length) % interior.rooms.length);
  $('#rbNext').onclick = () => openRoom((i + 1) % interior.rooms.length);
  $('#rbGo').onclick = () => {
    $('#roomBox').hidden = true;
    const { eye, tgt } = roomView(r);
    goView({ eye, target: tgt, fov: 74 });
  };
  $('#roomBox').hidden = false;
}


// ---------- 카메라 한계: 땅속으로 들어가거나 땅 밑에서 올려다보지 않게 ----------
const EYE_MIN = 1.2;      // 지면 위 최소 눈높이 (m)
const TARGET_MAX = 400;   // 바라보는 점의 최대 높이 (지면 기준)
const PAN_LIMIT = 6000;   // 대지에서 바라보는 점이 벗어날 수 있는 거리
function groundAt(x, z) {
  if (!land) return 0;
  return Math.max(land.heightAt(x, -z), -land.Hsite + 0.4); // 바다 위에서는 해수면
}
function keepAboveGround() {
  const t = controls.target, c = camera.position;
  // 바라보는 점: 지면 아래로 못 내려가고, 대지에서 너무 멀리 끌려가지 않게
  const tg = groundAt(t.x, t.z);
  t.y = Math.min(Math.max(t.y, tg + 0.2), tg + TARGET_MAX);
  const off = new THREE.Vector3(t.x - center.x, 0, t.z - center.z);
  if (off.length() > PAN_LIMIT) { off.setLength(PAN_LIMIT); const dx = center.x + off.x - t.x, dz = center.z + off.z - t.z; t.x += dx; t.z += dz; c.x += dx; c.z += dz; }
  // 카메라: 지면 + 눈높이 아래로 못 내려감 (주변 몇 점도 확인해 경사면에 파묻히지 않게)
  let g = groundAt(c.x, c.z);
  for (const [dx, dz] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) g = Math.max(g, groundAt(c.x + dx, c.z + dz));
  if (c.y < g + EYE_MIN) c.y = g + EYE_MIN;
  // 카메라가 바라보는 점보다 너무 아래면(땅 밑에서 올려다보는 각) 살짝 들어 올림
  const horiz = Math.hypot(c.x - t.x, c.z - t.z);
  if (c.y < t.y - horiz * 0.6) c.y = t.y - horiz * 0.6;
}

// ---------- 시작 ----------
async function init() {
  spec = await (await fetch(new URL('building.json', base))).json();
  document.title = `${spec.name || pid} · 3D`;
  Object.assign(loc, spec.location || {});
  S.finish = Object.fromEntries(Object.entries(spec.finishes || {}).map(([k, v]) => [`all:${k}`, v]));
  loadHash();

  model = buildBuilding(applyDesign(spec, S.design), base.href); // 범위 계산용 1차 구성
  scene.add(model.root); model.root.updateMatrixWorld(true);
  bounds.makeEmpty();
  model.buildings.forEach((b) => bounds.expandByObject(b.group));
  bounds.getCenter(center);
  radius = Math.max(8, bounds.getSize(new THREE.Vector3()).length() / 2);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -radius * 1.6; sc.right = sc.top = radius * 1.6; sc.near = 0.5; sc.far = radius * 8;
  sc.updateProjectionMatrix();
  controls.target.copy(center);

  if (spec.landscape) {
    const lot = (spec.site?.outline || []).map(([x, y]) => { const w = planToWorld(x, y, 0); return [w.x, -w.z]; });
    land = await buildLandscape(spec.landscape, loc, base.href, lot.length ? [lot] : []);
    scene.add(land.group);
    scene.fog = new THREE.FogExp2(0xbccbd8, spec.landscape.haze ?? 5.5e-5);
    marker = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 16), new THREE.MeshBasicMaterial({ color: 0xe5483b, fog: false }));
    marker.rotation.x = Math.PI;
    scene.add(marker);
  }

  const views = buildUI();
  setupHero(views);
  rebuild();
  boundary = buildBoundary();
  refreshSelects();
  resize();
  goView(spec.views?.[0] || views[0], false);
  $('#loading').hidden = true;

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    if (walker?.active) {
      walker.update(dt); if (camera.near !== 0.05) { camera.near = 0.05; camera.updateProjectionMatrix(); }
      // 실내에서는 사진처럼 실내 밝기에 노출을 맞춤 (창밖은 조금 밝게 날아감)
      const want = baseExposure * (walker.indoor ? 1.5 : 1.1), k = Math.min(1, dt * 3);
      renderer.toneMappingExposure += (want - renderer.toneMappingExposure) * k;
      indoorFill.intensity += ((walker.indoor ? 1.6 : 0) - indoorFill.intensity) * k;
      scene.environmentIntensity += ((walker.indoor ? 0.55 : 1) - scene.environmentIntensity) * k;
    }
    else { controls.update(); keepAboveGround(); }
    // 가까이선 작은 near, 멀리선 큰 near (깊이 정밀도 확보)
    const d = camera.position.distanceTo(controls.target);
    const near = walker?.active ? 0.05 : Math.min(30, Math.max(0.03, Math.max(d * 0.002, camera.position.y * 0.004)));
    if (Math.abs(near - camera.near) / camera.near > 0.05) { camera.near = near; camera.updateProjectionMatrix(); }
    if (land) {
      land.update(dt);
      scene.fog.density = (spec.landscape.haze ?? 5.5e-5) * (mode().weather === 'overcast' ? 2.2 : 1) * 2500 / (2500 + Math.max(0, camera.position.y) * 4);
    }
    updateRoomCards();
    proj?.update(renderer.toneMappingExposure, nightF, camera.position);
    if (marker) {
      const dm = camera.position.distanceTo(center), s = dm * 0.03;
      marker.visible = dm > 1500; marker.scale.setScalar(s);
      marker.position.set(center.x, 10 + s * 1.1, center.z);
    }
    updateBoundary(clock.elapsedTime);
    render();
  });
  window.__S = S; window.__dbg = () => ({ model, land, camera, scene, THREE, renderer, interior, garden, proj });
  window.__api = { applyTheme, setMode: (m) => { S.mode = m; applyMode(); }, rooms: () => interior.rooms.map((r) => r.name),
    enterRoom: (i) => enterRoom(i), walk: () => startWalk(), walker: () => walker,
    viewAlt: (i, kind) => { // 참고 이미지용: 방 i를 시점 kind로 (top은 그 층만 남기고 지붕·위층 숨김)
      const r = interior.rooms[i], b = model.buildings.find((x) => x.name === r.building), v = roomViewAlt(r, kind);
      S.cut = kind === 'top' ? (r.floor === 0 && b.floors.length > 1 ? 'ground' : 'roof') : 'none'; applyCut();
      goView({ eye: v.eye, target: v.tgt, fov: v.fov }, false);
    }, setProj: (on) => { S.proj = on; proj?.setEnabled(on); refreshCards(); },
    goRoom: (i) => { const { eye, tgt } = roomView(interior.rooms[i]); goView({ eye, target: tgt, fov: 74 }, false); },
    setCut: (c) => setCutMode(c), focus: (n) => focusBuilding(model.buildings.find((b) => b.name === n)), setTime: (m) => { $('#time').value = m; updateSun(); } };
  window.__ready = true;
}
init().catch((e) => { console.error(e); $('#loading').textContent = '불러오기 실패: ' + e.message; });
