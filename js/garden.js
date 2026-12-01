// garden.js — 대지 조경과 야간 조명 연출
// 제주 돌담, 잔디 위 디딤돌, 키 낮은 식재, 외벽 브래킷등(빛 번짐), 정원 볼라드, 해 지면 켜지는 불빛
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/BufferGeometryUtils.js';
import { proceduralTexture } from './building.js';

function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
const WARM = new THREE.Color('#ffc27a');

// 빛 번짐 텍스처: 위아래로 퍼지는 원뿔 + 가운데 핫스팟 (외벽 브래킷등)
function washTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  for (const dir of [-1, 1]) {
    const gr = g.createLinearGradient(0, 128, 0, 128 + dir * 128);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(52, 128); g.lineTo(76, 128); g.lineTo(76 + 40, 128 + dir * 128); g.lineTo(52 - 40, 128 + dir * 128); g.closePath(); g.fill();
  }
  const h = g.createRadialGradient(64, 128, 0, 64, 128, 40);
  h.addColorStop(0, 'rgba(255,255,255,1)'); h.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = h; g.fillRect(0, 0, 128, 256);
  // 가장자리 부드럽게
  g.globalCompositeOperation = 'destination-in';
  const side = g.createLinearGradient(0, 0, 128, 0);
  side.addColorStop(0, 'rgba(0,0,0,0)'); side.addColorStop(0.3, 'rgba(0,0,0,1)'); side.addColorStop(0.7, 'rgba(0,0,0,1)'); side.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = side; g.fillRect(0, 0, 128, 256);
  return new THREE.CanvasTexture(c);
}
function poolTexture() { // 바닥에 떨어지는 둥근 빛
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function rockGeometry(seed) {
  const r = rng(seed);
  // 정점을 합친 뒤 변형해야 면이 갈라지지 않음 (현무암 덩어리)
  let g = new THREE.IcosahedronGeometry(0.24, 1); g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.85 + r() * 0.25;
    p.setXYZ(i, p.getX(i) * k * 1.3, Math.max(-0.22, Math.min(0.22, p.getY(i) * k * 1.05)), p.getZ(i) * k);
  }
  g = g.toNonIndexed(); g.computeVertexNormals(); // 면 단위 음영 → 각진 돌 느낌
  return g;
}

export function buildGarden(spec, model) {
  const G = spec.garden || {};
  const root = new THREE.Group(); root.name = 'garden';
  const toW = (x, y, h = 0) => new THREE.Vector3(x, h, -y).applyMatrix4(model.root.matrixWorld);
  const R = rng(G.seed ?? 5);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3();
  const glowMats = [], emissiveMats = [], lights = [];
  const additive = (map, color = WARM) => {
    const m = new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, side: THREE.DoubleSide });
    glowMats.push(m); return m;
  };
  const washTex = washTexture(), poolTex = poolTexture();

  // 건물 바닥 점유 영역 (식재 피하기)
  const bboxes = model.buildings.map((b) => new THREE.Box3().setFromObject(b.group).expandByScalar(1.2));
  const nearBuilding = (p) => bboxes.some((bb) => bb.containsPoint(new THREE.Vector3(p.x, 1, p.z)));

  // ---------- 제주 돌담 ----------
  if (G.wall?.path?.length > 1) {
    const pts = G.wall.path.map(([x, y]) => toW(x, y));
    const geos = [rockGeometry(11), rockGeometry(23), rockGeometry(37)];
    // 돌마다 회갈색 톤을 조금씩 달리 (UV 없는 지오메트리라 텍스처 대신 인스턴스 색)
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, envMapIntensity: 0.6, flatShading: true });
    const tones = (spec.exterior?.stoneTones || ['#5b5650', '#4d4945', '#68625a', '#55514d', '#625a50']).map((c) => new THREE.Color(c));
    const inst = [[], [], []];
    const H = G.wall.height ?? 1.1;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = a.distanceTo(b), dir = b.clone().sub(a).normalize();
      const nrm = new THREE.Vector3(-dir.z, 0, dir.x), ang = Math.atan2(-dir.z, dir.x);
      const rows = Math.max(2, Math.round(H / 0.33));
      for (let r = 0; r < rows; r++) {
        const step = 0.42, off = (r % 2) * step / 2;
        for (let d = off; d < L; d += step * (0.85 + R() * 0.3)) {
          const p = a.clone().addScaledVector(dir, d).addScaledVector(nrm, (R() - 0.5) * 0.12);
          p.y = 0.16 + r * (H - 0.2) / (rows - 1 || 1) + (R() - 0.5) * 0.05;
          const s = (r === 0 ? 1.15 : r === rows - 1 ? 0.85 : 1) * (0.8 + R() * 0.45);
          e.set((R() - 0.5) * 0.5, ang + (R() - 0.5) * 0.8, (R() - 0.5) * 0.5); q.setFromEuler(e);
          inst[Math.floor(R() * 3)].push(m4.compose(p, q, sc.set(s, s, s * (0.9 + R() * 0.4))).clone());
        }
      }
    }
    inst.forEach((list, k) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geos[k], mat, list.length);
      list.forEach((mm, i) => { im.setMatrixAt(i, mm); if (k >= 0 && tones) im.setColorAt(i, tones[Math.floor(R() * tones.length)]); });
      im.castShadow = im.receiveShadow = true; im.name = 'stonewall';
      root.add(im);
    });
  }

  // ---------- 디딤돌 길 + 볼라드 ----------
  const pathPts = [];
  if (G.paths?.length) {
    const stoneGeo = new THREE.CylinderGeometry(0.34, 0.36, 0.06, 9);
    stoneGeo.scale(1.25, 1, 0.85);
    const stoneMat = new THREE.MeshStandardMaterial({ color: spec.exterior?.pathStone || '#c9c5bd', roughness: 0.9, map: (() => { const t = proceduralTexture('concrete', '#c4c0b8'); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })() });
    const stones = [], bol = [];
    for (const path of G.paths) {
      const P = path.map(([x, y]) => toW(x, y, 0));
      const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
      const L = curve.getLength(), n = Math.floor(L / 0.72);
      for (let i = 0; i <= n; i++) {
        const t = i / n, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
        pathPts.push(p);
        const nrm = new THREE.Vector3(-tan.z, 0, tan.x);
        p.addScaledVector(nrm, (R() - 0.5) * 0.12); p.y = 0.02;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-tan.z, tan.x) + Math.PI / 2 + (R() - 0.5) * 0.35);
        stones.push(m4.compose(p, q, sc.set(0.9 + R() * 0.25, 1, 0.9 + R() * 0.25)).clone());
        if (i % 7 === 3) bol.push(p.clone().addScaledVector(nrm, (i % 14 === 3 ? 1 : -1) * 0.75));
      }
    }
    const im = new THREE.InstancedMesh(stoneGeo, stoneMat, stones.length);
    stones.forEach((mm, i) => im.setMatrixAt(i, mm)); im.receiveShadow = true; root.add(im);
    // 볼라드 (낮은 기둥등)
    const bGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.65, 10); bGeo.translate(0, 0.325, 0);
    const capGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.08, 10); capGeo.translate(0, 0.6, 0);
    const bMat = new THREE.MeshStandardMaterial({ color: '#2a2b2d', roughness: 0.5, metalness: 0.6 });
    const capMat = new THREE.MeshStandardMaterial({ color: '#33302b', emissive: WARM, emissiveIntensity: 0 }); emissiveMats.push(capMat);
    const poolGeo = new THREE.PlaneGeometry(3.2, 3.2); poolGeo.rotateX(-Math.PI / 2);
    const poolMat = additive(poolTex);
    for (const p of bol) {
      const b = new THREE.Mesh(bGeo, bMat); b.position.copy(p); b.castShadow = true; root.add(b);
      const c = new THREE.Mesh(capGeo, capMat); c.position.copy(p); root.add(c);
      const pool = new THREE.Mesh(poolGeo, poolMat); pool.position.copy(p).setY(0.04); pool.renderOrder = 5; root.add(pool);
    }
  }
  const nearPath = (p) => pathPts.some((s) => (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < 1.2);

  // ---------- 키 낮은 식재 (돌담 안쪽) + 작은 야자수 ----------
  if (G.wall?.path?.length > 1 && G.planting !== false) {
    const lot = (spec.site?.outline || []).map(([x, y]) => toW(x, y));
    let area = 0; for (let i = 0; i < lot.length; i++) { const a = lot[i], b = lot[(i + 1) % lot.length]; area += a.x * b.z - b.x * a.z; }
    const inwardSign = area > 0 ? -1 : 1;
    const shrubGeo = new THREE.IcosahedronGeometry(0.55, 1); shrubGeo.scale(1.3, 0.75, 1.2); shrubGeo.translate(0, 0.35, 0);
    const grassBlades = [];
    for (let i = 0; i < 14; i++) { const c = new THREE.ConeGeometry(0.05, 1.3, 4); c.translate(0, 0.65, 0); c.rotateZ((Math.random() - 0.5) * 0.7); c.rotateY(i * 0.45); grassBlades.push(c); }
    const grassGeo = mergeGeometries(grassBlades);
    const plumeGeo = (() => { // 억새 이삭: 가는 원뿔 여러 개를 살짝 벌려서
      const parts = [];
      for (let k = 0; k < 5; k++) {
        const c = new THREE.ConeGeometry(0.05, 0.55, 5); c.translate(0, 0.27, 0);
        c.rotateZ((k - 2) * 0.16); c.rotateY(k * 1.3); c.translate(0, 0.85, 0); parts.push(c.toNonIndexed());
      }
      const pos = new Float32Array(parts.reduce((n, c) => n + c.attributes.position.array.length, 0));
      let o = 0; parts.forEach((c) => { pos.set(c.attributes.position.array, o); o += c.attributes.position.array.length; });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
    })();
    const shrubMat = new THREE.MeshStandardMaterial({ color: '#4f6f37', roughness: 0.95 });
    const shrub2Mat = new THREE.MeshStandardMaterial({ color: '#6a7e3c', roughness: 0.95 });
    const grassMat = new THREE.MeshStandardMaterial({ color: '#8d8a55', roughness: 0.95 });
    const plumeMat = new THREE.MeshStandardMaterial({ color: '#e3d7b5', roughness: 1 });
    const shrubs = [], shrubs2 = [], grasses = [], palms = [];
    const path = G.wall.path.map(([x, y]) => toW(x, y));
    let acc = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], L = a.distanceTo(b), dir = b.clone().sub(a).normalize();
      const nrm = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(inwardSign);
      for (let d = 0.8; d < L - 0.4; d += 1.3 + R() * 0.9) {
        const p = a.clone().addScaledVector(dir, d).addScaledVector(nrm, 1.0 + R() * 0.5);
        if (nearBuilding(p) || nearPath(p)) continue;
        const u = R();
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.28);
        const s = 0.7 + R() * 0.6;
        const mm = m4.compose(p, q, sc.set(s, s, s)).clone();
        (u < 0.45 ? shrubs : u < 0.7 ? shrubs2 : grasses).push(mm);
        if ((acc + d) % 17 < 1.6 && R() < 0.8) palms.push(a.clone().addScaledVector(dir, d).addScaledVector(nrm, 2.0));
      }
      acc += L;
    }
    const add = (geo, mat, list) => { if (!list.length) return; const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((mm, i) => im.setMatrixAt(i, mm)); im.castShadow = im.receiveShadow = true; root.add(im); };
    add(shrubGeo, shrubMat, shrubs); add(shrubGeo, shrub2Mat, shrubs2); add(grassGeo, grassMat, grasses); add(plumeGeo, plumeMat, grasses);
    // 작은 야자수 (3~4m) — 시야를 가리지 않게 담장 쪽에만
    const trunk = new THREE.CylinderGeometry(0.1, 0.15, 3.2, 7); trunk.translate(0, 1.6, 0);
    const fronds = [];
    for (let i = 0; i < 9; i++) {
      const f = new THREE.PlaneGeometry(0.55, 1.9, 1, 3); f.translate(0, 0.95, 0);
      const pa = f.attributes.position; for (let k = 0; k < pa.count; k++) { const y = pa.getY(k); pa.setZ(k, -0.28 * y * y); }
      f.rotateX(-Math.PI / 2 + 0.6); f.rotateY((i / 9) * Math.PI * 2); f.translate(0, 3.2, 0); fronds.push(f);
    }
    const frondGeo = mergeGeometries(fronds); frondGeo.computeVertexNormals();
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7a6a55', roughness: 0.95 });
    const frondMat = new THREE.MeshStandardMaterial({ color: '#5f7a3a', roughness: 0.9, side: THREE.DoubleSide });
    const pal = palms.filter((p) => !nearBuilding(p)).map((p) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.28); const s = 0.85 + R() * 0.3; return m4.compose(p, q, sc.set(s, s, s)).clone(); });
    add(trunk, trunkMat, pal); add(frondGeo, frondMat, pal);
    // 야자수 업라이트
    const upMat = additive(poolTex);
    const upGeo = new THREE.PlaneGeometry(2.4, 2.4); upGeo.rotateX(-Math.PI / 2);
    pal.forEach((mm) => { const p = new THREE.Vector3().setFromMatrixPosition(mm); const g = new THREE.Mesh(upGeo, upMat); g.position.copy(p).setY(0.05); g.renderOrder = 5; root.add(g); });
  }

  // ---------- 외벽 브래킷등 + 빛 번짐 ----------
  const washMat = additive(washTex);
  const sconceGeo = new THREE.BoxGeometry(0.1, 0.22, 0.09);
  const sconceMat = new THREE.MeshStandardMaterial({ color: '#2b2b2b', emissive: WARM, emissiveIntensity: 0, roughness: 0.4, metalness: 0.5 }); emissiveMats.push(sconceMat);
  const washGeo = new THREE.PlaneGeometry(1.5, 3.4);
  model.buildings.forEach((b) => {
    b.group.updateWorldMatrix(true, true);
    b.spec.floors.forEach((f, fi) => {
      const slab = f.slab ?? 0.25, H = f.height - slab;
      if (H < 2.4) return;
      const out = f.outline || [];
      const cx = out.reduce((a, p) => a + p[0], 0) / (out.length || 1), cy = out.reduce((a, p) => a + p[1], 0) / (out.length || 1);
      const fgroup = b.floors[fi];
      for (const w of f.walls || []) {
        if ((w.thickness ?? 0.2) < 0.25) continue;
        const [x1, y1] = w.from, [x2, y2] = w.to, dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy);
        if (L < 2) continue;
        let nx = dy / L, ny = -dx / L; // 오른쪽 법선
        if ((cx - (x1 + dx / 2)) * nx + (cy - (y1 + dy / 2)) * ny > 0) { nx = -nx; ny = -ny; } // 바깥쪽으로
        const ops = (w.openings || []).map((o) => [o.offset ?? (L - o.width) / 2, (o.offset ?? (L - o.width) / 2) + o.width]).sort((p, q2) => p[0] - q2[0]);
        const solids = []; let cur = 0;
        for (const [a, bb] of ops) { if (a - cur > 1.6) solids.push([cur, a]); cur = Math.max(cur, bb); }
        if (L - cur > 1.6) solids.push([cur, L]);
        for (const [a, bb] of solids) {
          const n = bb - a > 7 ? 2 : 1;
          for (let k = 0; k < n; k++) {
            const d = a + (bb - a) * (k + 1) / (n + 1);
            const px = x1 + dx / L * d + nx * ((w.thickness ?? 0.3) / 2 + 0.05), py = y1 + dy / L * d + ny * ((w.thickness ?? 0.3) / 2 + 0.05);
            const hy = slab + Math.min(2.4, H - 0.6);
            const s = new THREE.Mesh(sconceGeo, sconceMat);
            s.position.set(px, hy, -py); s.rotation.y = Math.atan2(nx, -ny);
            fgroup.add(s);
            const wash = new THREE.Mesh(washGeo, washMat);
            wash.position.set(px + nx * 0.01, hy, -(py + ny * 0.01));
            wash.rotation.y = Math.atan2(nx, -ny); // 평면 정면(+z)을 바깥쪽으로
            wash.renderOrder = 6;
            fgroup.add(wash);
          }
        }
      }
    });
  });

  return {
    group: root,
    // f: 0(낮) ~ 1(밤)
    setNight(f) {
      const v = Math.max(0, Math.min(1, f));
      glowMats.forEach((m) => { m.opacity = v * (m === washMat ? 0.75 : 0.9); });
      emissiveMats.forEach((m) => { m.emissiveIntensity = v * 3; });
      root.visible = true;
    },
    dispose() {
      root.traverse((o) => o.geometry?.dispose?.());
      model.buildings.forEach((b) => b.floors.forEach((fg) => {
        [...fg.children].forEach((c) => { if (c.material === washMat || c.material === sconceMat) fg.remove(c); });
      }));
    },
  };
}
