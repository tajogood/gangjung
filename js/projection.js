// projection.js — 방 실사 사진을 3D 실내에 직접 입히기 (카메라 프로젝션 매핑)
// 사진은 roomView()와 같은 시점(세로 화각 74°, 16:9)에서 만든 것이므로,
// 그 시점에 '프로젝터'를 두고 벽·바닥·가구 표면에 사진을 투사한다.
// 프로젝터에서 가려진 면은 깊이맵으로 걸러 내 이중으로 비치지 않게 한다.
import * as THREE from 'three';
import { roomView } from './interior.js';

const FOV = 74, ASPECT = 16 / 9, NEAR = 0.05, FAR = 40;

const vert = /* glsl */`
  varying vec3 vW; varying vec3 vN;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

// 출력 단계의 ACES 톤매핑을 거꾸로 풀어서, 화면에는 사진 원래 색이 나오게 한다
const frag = /* glsl */`
  uniform sampler2D photo; uniform sampler2D depthMap;
  uniform mat4 projVP; uniform vec3 projPos; uniform float exposure; uniform float dim; uniform float opacity; uniform float useDepth;
  varying vec3 vW; varying vec3 vN;
  float linZ(float d) { float z = d * 2.0 - 1.0; return (2.0 * ${NEAR.toFixed(3)} * ${FAR.toFixed(1)}) / (${FAR.toFixed(1)} + ${NEAR.toFixed(3)} - z * (${FAR.toFixed(1)} - ${NEAR.toFixed(3)})); }
  float invFit(float y) {
    y = clamp(y, 0.0, 0.985);
    float A = 1.0 - 0.983729 * y, B = 0.0245786 - 0.432951 * y, C = -0.000090537 - 0.238081 * y;
    return (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);
  }
  void main() {
    vec4 p = projVP * vec4(vW, 1.0);
    if (p.w <= 0.0) discard;
    vec3 ndc = p.xyz / p.w;
    if (abs(ndc.x) > 1.0 || abs(ndc.y) > 1.0 || ndc.z > 1.0) discard;
    vec2 uv = ndc.xy * 0.5 + 0.5;
    vec3 toP = normalize(projPos - vW);
    float facing = abs(dot(normalize(vN), toP)); // 유리처럼 양면인 얇은 면도 포함 (가려진 면은 깊이맵이 걸러 줌)
    if (facing < 0.06) discard;
    float dScene = linZ(texture2D(depthMap, uv).r), dFrag = linZ(ndc.z * 0.5 + 0.5);
    if (useDepth > 0.5 && dFrag > dScene + 0.04 + dFrag * 0.01) discard;
    vec3 y = texture2D(photo, uv).rgb * dim;
    // 화면 가장자리·비스듬한 면은 살짝 흐리게 섞어 이음매를 줄임
    float edge = smoothstep(1.0, 0.92, max(abs(ndc.x), abs(ndc.y))) * smoothstep(0.06, 0.25, facing);
    mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
    mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
    vec3 v = inverse(OUT) * y;
    v = vec3(invFit(v.r), invFit(v.g), invFit(v.b));
    vec3 c = max(inverse(IN) * v, 0.0) / (exposure / 0.6);
    gl_FragColor = vec4(c, edge * opacity);
  }`;

export function createProjections(renderer, scene, model, interior, baseUrl) {
  const loader = new THREE.TextureLoader();
  const shared = { exposure: { value: 1 }, dim: { value: 1 }, opacity: { value: 1 } };
  const items = [];
  const tmpV = new THREE.Vector3();

  interior.rooms.forEach((room) => {
    if (!Object.keys(room.photos || {}).length) return;
    const b = model.buildings.find((x) => x.name === room.building);
    if (!b) return;
    const { eye, tgt } = roomView(room);
    const cam = new THREE.PerspectiveCamera(FOV, ASPECT, NEAR, FAR);
    cam.position.copy(eye); cam.lookAt(tgt); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const projVP = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    // 방 범위 (가구 그룹 기준 W×D×H, 벽 두께만큼 여유)
    const g = room.group; g.updateWorldMatrix(true, false);
    const box = new THREE.Box3();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [-0.3, room.H + 0.4]) {
      box.expandByPoint(g.localToWorld(tmpV.set(sx * (room.W / 2 + 0.45), y, sz * (room.D / 2 + 0.45))));
    }
    const target = new THREE.WebGLRenderTarget(1024, 576, { depthTexture: new THREE.DepthTexture(1024, 576), samples: 0 });
    const mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, fog: false, toneMapped: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { photo: { value: null }, depthMap: { value: target.depthTexture }, projVP: { value: projVP }, projPos: { value: cam.position.clone() }, useDepth: { value: 1 }, ...shared },
    });
    // 배경판: 방 바로 바깥, 프로젝터 화면 전체에 사진을 깐 판. 3D와 사진의 모양이 다른 곳
    // (사진엔 벽인데 3D엔 문이 뚫린 곳 등)을 사진으로 메운다. 방 안에 있을 때만 보임.
    let far = 0; for (const sx of [0, 1]) for (const sy of [0, 1]) for (const sz of [0, 1]) far = Math.max(far, cam.position.distanceTo(tmpV.set(sx ? box.max.x : box.min.x, sy ? box.max.y : box.min.y, sz ? box.max.z : box.min.z)));
    const D = Math.min(far + 0.2, 25), hh = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * D;
    const bmat = mat.clone(); bmat.uniforms = { ...mat.uniforms, useDepth: { value: 0 } };
    bmat.depthTest = false; bmat.polygonOffset = false;
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(hh * 2 * ASPECT * 1.02, hh * 2 * 1.02), bmat);
    backdrop.position.copy(cam.position).add(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(D));
    backdrop.quaternion.copy(cam.quaternion);
    backdrop.renderOrder = 9; backdrop.visible = false; backdrop.userData.isProj = true; backdrop.raycast = () => {}; backdrop.frustumCulled = false;
    scene.add(backdrop);
    const overlays = [];
    const add = (o) => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.isProj || o.userData.role === 'roof') return;
      const geo = o.geometry; if (!geo?.attributes?.normal) return;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const wb = geo.boundingBox.clone().applyMatrix4(o.matrixWorld);
      if (!wb.intersectsBox(box)) return;
      const ov = new THREE.Mesh(geo, mat);
      ov.userData.isProj = true; ov.raycast = () => {}; ov.renderOrder = 10; ov.frustumCulled = o.frustumCulled;
      // 정적 메시(행렬 자동 갱신 꺼짐)에도 붙도록 월드 행렬을 직접 맞춤
      o.add(ov); ov.matrixAutoUpdate = false; ov.matrixWorldAutoUpdate = false; ov.matrixWorld.copy(o.matrixWorld);
      overlays.push(ov);
    };
    const list = []; b.group.traverse((o) => list.push(o)); list.forEach(add);
    items.push({ room, cam, target, mat, overlays, box, backdrop, ready: false });
  });

  // 프로젝터 시점의 깊이맵: 건물 모델만, 단색 재질로 (하늘·조명 없이) 한 번 렌더
  const depthScene = new THREE.Scene();
  depthScene.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  function bakeDepth(it) {
    const hidden = [];
    // 프로젝션 오버레이와 유리(투명 재질)는 깊이맵에서 빼서 창 너머 면에도 사진이 닿게
    model.root.traverse((o) => { if ((o.userData.isProj || (o.isMesh && [o.material].flat().some((m) => m?.transparent))) && o.visible) { o.visible = false; hidden.push(o); } });
    const shown = [];
    model.root.traverse((o) => { if (!o.visible && !o.userData.isProj && (o.userData.role === 'roof' || model.buildings.some((b) => b.floors.includes(o) || b.roof === o))) { o.visible = true; shown.push(o); } });
    const parent = model.root.parent, prevTarget = renderer.getRenderTarget();
    depthScene.add(model.root);
    renderer.setRenderTarget(it.target); renderer.clear(); renderer.render(depthScene, it.cam);
    renderer.setRenderTarget(prevTarget);
    parent.add(model.root);
    hidden.forEach((o) => { o.visible = true; }); shown.forEach((o) => { o.visible = false; });
    it.ready = true;
  }

  let version = null;
  const texCache = new Map();
  function setVersion(v) {
    version = v;
    items.forEach((it) => {
      const ph = it.room.photos[v] || Object.values(it.room.photos)[0];
      if (!ph) { it.mat.uniforms.photo.value = null; return; }
      const url = new URL(ph.src, baseUrl).href;
      let t = texCache.get(url);
      if (!t) {
        t = loader.load(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
        t.minFilter = THREE.LinearMipmapLinearFilter; texCache.set(url, t);
      }
      it.mat.uniforms.photo.value = t;
    });
    applyVisible();
  }
  let enabled = true;
  function applyVisible() {
    api._act = undefined;
    items.forEach((it) => { const on = enabled && !!it.mat.uniforms.photo.value; it.overlays.forEach((o) => { o.visible = on; }); });
  }
  let baked = false;
  const api = {
    items,
    setVersion,
    setEnabled(on) { enabled = on; applyVisible(); },
    get enabled() { return enabled; },
    // 매 프레임: 첫 프레임에 깊이맵을 굽고, 노출·밤 밝기를 맞춤
    update(exposure, nightF, camPos) {
      // 카메라가 어느 방 안에 있으면 그 방(사진 시점이 가장 가까운 방) 사진만 켬
      let act = null, best = Infinity;
      items.forEach((it) => { if (it.box.containsPoint(camPos)) { const d = it.cam.position.distanceToSquared(camPos); if (d < best) { best = d; act = it; } } });
      if (act !== this._act) {
        this._act = act;
        items.forEach((it) => { const on = enabled && !!it.mat.uniforms.photo.value && (!act || it === act); it.overlays.forEach((o) => { o.visible = on; }); });
      }
      items.forEach((it) => { it.backdrop.visible = enabled && !!it.mat.uniforms.photo.value && it === act; });
      if (!baked) { items.forEach(bakeDepth); baked = true; }
      shared.exposure.value = exposure;
      shared.dim.value = 1 - 0.72 * nightF;
    },
    dispose() {
      items.forEach((it) => { it.overlays.forEach((o) => o.parent?.remove(o)); scene.remove(it.backdrop); it.backdrop.geometry.dispose(); it.mat.dispose(); it.target.dispose(); });
      texCache.forEach((t) => t.dispose());
    },
  };
  return api;
}
