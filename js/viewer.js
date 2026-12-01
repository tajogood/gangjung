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
import { INTERIOR_STYLES, buildInterior, roomView } from './interior.js';
import { sunPosition, sunDirection } from './sun.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const pid = params.get('p');
if (!pid) location.href = './';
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
controls.maxPolarAngle = Math.PI * 0.6; // 지상에서 산을 올려다보는 시점 허용
controls.maxDistance = 80000;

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
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.12, 0.5, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const clayMat = new THREE.MeshStandardMaterial({ color: '#f1efea', roughness: 0.92 });

// ---------- 상태 ----------
let spec, model = null, land = null, marker = null, finishes = null, interior = null;
let bounds = new THREE.Box3(), center = new THREE.Vector3(), radius = 30;
const loc = { lat: 37.5665, lng: 126.978, utcOffset: 9 };
const S = { theme: 'plan', design: {}, finish: {}, istyle: 'modern', furniture: true, mode: 'standard', cut: 'none' };

const RENDER_MODES = [
  { id: 'standard', name: '기본 (빠름)', note: '가장 가볍고 빠른 화면입니다.' },
  { id: 'photo', name: '실사 · 맑은 날', post: true, note: '앰비언트 오클루전(그늘 깊이)과 블룸을 켭니다. 사양에 따라 느려질 수 있어요.' },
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
  interior?.setNight(!!md.lights && altitude < 0.02);
  bloom.strength = md.lights && night ? 0.55 : 0.12;
  bloom.threshold = md.lights && night ? 0.6 : 0.92;
  clearTimeout(envTimer);
  envTimer = setTimeout(() => { envRT?.dispose(); envRT = pmrem.fromScene(skyScene, 0, 0.1, 2000); scene.environment = envRT.texture; }, 60);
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
  applyCut();
  buildLayers();
  applyMode();
}
function buildInteriorNow() {
  interior?.dispose();
  interior = buildInterior(model, S.istyle);
  interior.setVisible(S.furniture);
  const rs = $('#rooms');
  rs.innerHTML = '<option value="">방을 고르세요</option>' + interior.rooms.map((r, i) => `<option value="${i}">${r.name}</option>`).join('');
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
  if (night0) $('#time').value = findTime(-9);
  scene.overrideMaterial = md.clay ? clayMat : null;
  renderPass.overrideMaterial = md.clay ? clayMat : null;
  sky.visible = !md.clay;
  scene.background = md.clay ? new THREE.Color('#e9e7e2') : null;
  $('#rNote').textContent = md.note;
  updateSun();
}

// ---------- 상태 저장 ----------
function saveHash() {
  history.replaceState(null, '', '#s=' + encodeURIComponent(JSON.stringify(S)));
}
function loadHash() {
  const m = location.hash.match(/s=([^&]+)/);
  if (!m) return;
  try { Object.assign(S, JSON.parse(decodeURIComponent(m[1]))); } catch (e) { console.warn(e); }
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
  $('#cutaway').onchange = (e) => { S.cut = e.target.value; applyCut(); saveHash(); };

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
  rebuild();
  refreshSelects();
  resize();
  goView(spec.views?.[0] || views[0], false);
  $('#loading').hidden = true;

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    controls.update();
    // 가까이선 작은 near, 멀리선 큰 near (깊이 정밀도 확보)
    const d = camera.position.distanceTo(controls.target);
    const near = Math.min(30, Math.max(0.03, Math.max(d * 0.002, camera.position.y * 0.004)));
    if (Math.abs(near - camera.near) / camera.near > 0.05) { camera.near = near; camera.updateProjectionMatrix(); }
    if (land) {
      land.update(dt);
      scene.fog.density = (spec.landscape.haze ?? 5.5e-5) * (mode().weather === 'overcast' ? 2.2 : 1) * 2500 / (2500 + Math.max(0, camera.position.y) * 4);
    }
    if (marker) {
      const dm = camera.position.distanceTo(center), s = dm * 0.03;
      marker.visible = dm > 1500; marker.scale.setScalar(s);
      marker.position.set(center.x, 10 + s * 1.1, center.z);
    }
    render();
  });
  window.__S = S; window.__dbg = () => ({ model, land, camera, scene, THREE });
  window.__api = { applyTheme, setMode: (m) => { S.mode = m; applyMode(); }, rooms: () => interior.rooms.map((r) => r.name),
    goRoom: (i) => { const { eye, tgt } = roomView(interior.rooms[i]); goView({ eye, target: tgt, fov: 74 }, false); },
    setCut: (c) => { S.cut = c; applyCut(); }, setTime: (m) => { $('#time').value = m; updateSun(); } };
  window.__ready = true;
}
init().catch((e) => { console.error(e); $('#loading').textContent = '불러오기 실패: ' + e.message; });
