// photo.js — 포토 렌더 (GPU 패스트레이싱, three-gpu-pathtracer)
// 처음 쓸 때만 불러온다. 카메라가 멈추면 샘플을 쌓아 점점 사실적으로 정밀해진다.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

let lib = null;
async function load() {
  if (!lib) lib = await import('three-gpu-pathtracer');
  return lib;
}

// Sky 셰이더를 큐브맵으로 찍어 equirect(HDR) 텍스처로 변환 — 패스트레이서 환경광/배경
function skyToEquirect(renderer, skyScene, cap = 60) {
  const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(1, 100000, cubeRT);
  cubeCam.update(renderer, skyScene);
  const W = 1024, H = 512;
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType });
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { cube: { value: cubeRT.texture }, cap: { value: cap } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform samplerCube cube; uniform float cap; varying vec2 vUv;
      void main(){
        float th = (vUv.x - 0.5) * 6.28318530718, la = (vUv.y - 0.5) * 3.14159265359;
        vec3 d = vec3(cos(th) * cos(la), sin(la), sin(th) * cos(la));
        vec3 c = textureCube(cube, d).rgb;
        if (d.y < 0.0) c = mix(c, vec3(0.18, 0.2, 0.2) * max(0.2, c.g * 2.0), smoothstep(0.0, -0.15, d.y)); // 지평선 아래는 어둡게
        gl_FragColor = vec4(min(c, vec3(cap)), 1.0);
      }`,
    depthTest: false, depthWrite: false,
  }));
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  quad.render(renderer);
  const buf = new Float32Array(W * H * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf);
  renderer.setRenderTarget(prev);
  quad.material.dispose(); quad.dispose(); rt.dispose(); cubeRT.dispose();
  const tex = new THREE.DataTexture(buf, W, H, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export async function createPhotoRenderer({ renderer, scene, camera, skyScene, sun, hideDuring, center, onStatus }) {
  const { WebGLPathTracer } = await load();
  const pt = new WebGLPathTracer(renderer);
  pt.tiles.set(2, 2);
  pt.renderDelay = 250;
  pt.fadeDuration = 400;
  pt.minSamples = 3;
  pt.renderScale = Math.min(1, 1.5 / renderer.getPixelRatio());
  pt.bounces = 6;
  pt.transmissiveBounces = 8;
  pt.filterGlossyFactor = 0.5;
  pt.dynamicLowRes = true;
  pt.lowResScale = 0.35;
  pt.textureSize.set(1024, 1024);

  const MAX = 600;
  let env = null, saved = null, ready = false, ptScene = null, sunCopy = null;
  pt.rasterizeSceneCallback = () => renderer.render(scene, camera); // 카메라 이동 중에는 원래 장면을 빠르게 그림

  // 그룹(다중 재질)을 메쉬 단위로 쪼개고 인덱스를 없앤 복제 — 재질이 섞이지 않게
  function splitGroups(geo, mats) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!Array.isArray(mats)) return [[g, mats]];
    const out = [];
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count: (geo.index || geo.attributes.position).count, materialIndex: 0 }];
    for (const gr of groups) {
      const m = mats[gr.materialIndex]; if (!m) continue;
      const sub = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(g.attributes)) {
        sub.setAttribute(name, new THREE.BufferAttribute(a.array.slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize, a.normalized));
      }
      out.push([sub, m]);
    }
    return out;
  }
  function flatten() {
    const s2 = new THREE.Scene();
    scene.traverseVisible((o) => {
      if (o.isInstancedMesh) {
        if (!o.userData.ptCopy) return;
        const c = new THREE.InstancedMesh(o.geometry, o.material, o.count);
        c.instanceMatrix = o.instanceMatrix; c.count = o.count;
        c.matrixAutoUpdate = false; c.matrix.copy(o.matrixWorld);
        s2.add(c); return;
      }
      if (o.isMesh) {
        const mats = o.material;
        if (!mats || (Array.isArray(mats) ? mats : [mats]).some((m) => m.isShaderMaterial || m.isMeshBasicMaterial || m.isPointsMaterial)) return;
        for (const [g, m] of splitGroups(o.geometry, mats)) {
          if (!Array.isArray(mats)) g.clearGroups?.();
          const c = new THREE.Mesh(g, m);
          c.matrixAutoUpdate = false; c.matrix.copy(o.matrixWorld);
          s2.add(c);
        }
      } else if (o.isPointLight && o.intensity > 0) {
        const L = o.clone(); L.matrixAutoUpdate = false; L.matrix.copy(o.matrixWorld); s2.add(L);
      }
    });
    sunCopy = new THREE.DirectionalLight();
    s2.add(sunCopy, sunCopy.target);
    syncSun();
    return s2;
  }
  function syncSun() {
    if (!sunCopy) return;
    sunCopy.color.copy(sun.color); sunCopy.intensity = sun.intensity;
    sunCopy.position.copy(sun.position); sunCopy.target.position.copy(sun.target.position);
    sunCopy.updateMatrixWorld(); sunCopy.target.updateMatrixWorld();
  }

  function applyEnv() {
    env?.dispose();
    env = skyToEquirect(renderer, skyScene);
    scene.environment = env;
    scene.background = env;
  }

  // 멀리 있는 인스턴스(나무·마을)는 빼고 가까운 것만 복제해 BVH 를 가볍게
  function nearInstances(radius) {
    const out = [];
    const m4 = new THREE.Matrix4(), p = new THREE.Vector3();
    scene.traverse((o) => {
      if (!o.isInstancedMesh || !o.visible || o.userData.ptCopy) return;
      const keep = [];
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld);
        if (p.distanceTo(center) < radius) keep.push(i);
      }
      // 인스턴스별 색은 패스트레이서가 인스턴스마다 재질을 만들어 재질 수가 폭증하므로, 종류별 단일 재질로 대체
      let mat = o.material;
      if (o.instanceColor && !Array.isArray(mat)) {
        mat = mat.userData.ptMat || (mat.userData.ptMat = mat.clone());
        if (mat.userData.baseColor != null) mat.color.setHex(mat.userData.baseColor);
      }
      const c = new THREE.InstancedMesh(o.geometry, mat, Math.max(1, keep.length));
      keep.forEach((idx, k) => { o.getMatrixAt(idx, m4); c.setMatrixAt(k, m4); });
      c.count = keep.length;
      c.matrixAutoUpdate = false; c.matrix.copy(o.matrixWorld); c.matrixWorld.copy(o.matrixWorld);
      c.userData.ptCopy = true; c.userData.orig = o;
      out.push(c);
    });
    return out;
  }

  async function build() {
    ready = false;
    onStatus?.('포토 렌더 준비 중… (장면 분석)');
    applyEnv();
    if (ptScene) { ptScene.environment = env; ptScene.background = env; }
    // 패스트레이싱 장면에서 뺄 것: 하늘 셰이더, 빛의 벽, 마커, 먼 인스턴스 원본
    const copies = nearInstances(650);
    await new Promise((r) => setTimeout(r, 60)); // 상태 문구가 먼저 그려지도록
    copies.forEach((c) => { c.userData.orig.visible = false; scene.add(c); });
    const hidden = hideDuring().filter((o) => o.visible);
    hidden.forEach((o) => { o.visible = false; });
    try {
      ptScene = flatten();
      ptScene.environment = env; ptScene.background = env;
      pt.setScene(ptScene, camera);
    } finally {
      hidden.forEach((o) => { o.visible = true; });
      copies.forEach((c) => { c.userData.orig.visible = true; scene.remove(c); });
    }
    ready = true;
    onStatus?.('렌더링 중…');
  }

  return {
    async start() {
      saved = { env: scene.environment, bg: scene.background };
      await build();
    },
    stop() {
      ready = false;
      scene.environment = saved?.env ?? scene.environment;
      scene.background = saved?.bg ?? null;
      env?.dispose(); env = null;
      onStatus?.('');
    },
    rebuild: build,
    lightsChanged() { if (!ready) return; applyEnv(); syncSun(); pt.updateEnvironment(); pt.updateLights(); },
    materialsChanged() { if (ready) build(); },
    cameraChanged() { if (ready) pt.updateCamera(); },
    render() {
      if (!ready) { renderer.render(scene, camera); return; }
      if (pt.samples < MAX) pt.renderSample();
      else pt.pausePathTracing = true;
      const n = Math.floor(pt.samples);
      onStatus?.(n < MAX ? `포토 렌더 · 샘플 ${n} / ${MAX} — 카메라를 멈추면 점점 선명해져요` : `포토 렌더 완료 · 샘플 ${MAX}`);
    },
    resetPause() { pt.pausePathTracing = false; },
    get samples() { return pt.samples; },
    get pt() { return pt; },
    dispose() { pt.dispose?.(); env?.dispose(); },
  };
}
