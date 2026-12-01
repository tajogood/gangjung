// landscape.js — 대지 주변 지형·바다·원경 산·식생·주변 건물
// 좌표: E(동, +X) / N(북, -Z), 단위 m, 원점 = 대지 기준점 (location.lat/lng)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distToPolyline(x, y, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

async function loadSDF(c, baseUrl) {
  const img = new Image();
  img.src = new URL(c.src, baseUrl).href;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, img.width, img.height).data;
  const W = img.width, H = img.height, k = c.scale ?? 24, o = c.offset ?? 128;
  const at = (x, y) => data[(y * W + x) * 4];
  return (E, N) => {
    const x = c.affine.x[0] * E + c.affine.x[1] * N + c.affine.x[2];
    const y = c.affine.y[0] * E + c.affine.y[1] * N + c.affine.y[2];
    if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) return -255 * k;
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const v = at(xi, yi) * (1 - fx) * (1 - fy) + at(xi + 1, yi) * fx * (1 - fy) + at(xi, yi + 1) * (1 - fx) * fy + at(xi + 1, yi + 1) * fx * fy;
    return (v - o) * k;
  };
}

async function loadLocalSDF(c, baseUrl) {
  const img = new Image();
  img.src = new URL(c.src, baseUrl).href;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, img.width, img.height).data;
  const W = img.width, H = img.height, k = c.scale ?? 4, o = c.offset ?? 128;
  const at = (x, y) => data[(y * W + x) * 4];
  // 반환: [값(m), 가중치 0~1] — 가장자리 120px 에서 전역 해안선으로 섞임
  return (E, N) => {
    const x = (E - c.x0) / c.mpp, y = (c.y0 - N) / c.mpp;
    if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) return null;
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const v = at(xi, yi) * (1 - fx) * (1 - fy) + at(xi + 1, yi) * fx * (1 - fy) + at(xi, yi + 1) * (1 - fx) * fy + at(xi + 1, yi + 1) * fx * fy;
    const edge = Math.min(x, y, W - 1 - x, H - 1 - y);
    return [(v - o) * k, smooth(0, 120, edge)];
  };
}

export async function buildLandscape(L, loc, baseUrl, extraAvoid = []) {
  const lat0 = loc.lat, lng0 = loc.lng;
  const toEN = (lat, lng) => [(lng - lng0) * 111320 * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * 110574];
  const group = new THREE.Group();
  group.name = 'landscape';

  // ---------- 섬(해안선) ----------
  // 해안선: 지도에서 만든 거리장(coast) 이 있으면 사용, 없으면 타원 근사(island)
  const isl = L.island || { centerLat: lat0 + 0.1, centerLng: lng0, a: 30000, rotation: 0 };
  const rot = ((isl.rotation ?? 0) * Math.PI) / 180, cr = Math.cos(rot), sr = Math.sin(rot);
  let inland;
  if (L.coast) inland = await loadSDF(L.coast, baseUrl);
  if (L.coast && L.coastLocal) {
    const glob = inland, loc2 = await loadLocalSDF(L.coastLocal, baseUrl);
    inland = (E, N) => {
      const r = loc2(E, N), gv = glob(E, N);
      if (!r) return gv;
      const lv = r[0] >= 508 ? Math.max(r[0], gv) : r[0]; // 지역 거리장 범위(±512m) 밖은 전역값
      return lv * r[1] + gv * (1 - r[1]);
    };
  } else if (!L.coast) {
    const [cE, cN] = toEN(isl.centerLat, isl.centerLng), a = isl.a;
    const toUV = (E, N) => { const dx = E - cE, dy = N - cN; return [dx * cr + dy * sr, -dx * sr + dy * cr]; };
    const [u0, v0] = toUV(0, -(L.siteCoastDistance ?? 800));
    const b = Math.abs(v0) / Math.sqrt(Math.max(0.01, 1 - (u0 / a) ** 2));
    inland = (E, N) => { const [u, v] = toUV(E, N); return (1 - Math.hypot(u / a, v / b)) * b; };
  }

  // ---------- 산 ----------
  const shield = (L.peaks || []).find((p) => p.shape === 'shield');
  const [sE, sN] = shield ? toEN(shield.lat, shield.lng) : [0, 1e9];
  const shieldH = (E, N) => {
    if (!shield) return 0;
    const dx = E - sE, dy = N - sN;
    const u = dx * cr + dy * sr, v = -dx * sr + dy * cr;
    const r = Math.hypot(u / (shield.elongation ?? 2), v);
    const R = shield.radius ?? 15500, top = shield.dome ?? 260;
    const body = (shield.height - top) * Math.pow(Math.max(0, 1 - r / R), shield.power ?? 2);
    return body + top * Math.exp(-((Math.hypot(dx, dy) / 1600) ** 2));
  };
  const baseH = (E, N) => {
    const d = inland(E, N);
    if (d < 0) return Math.max(-60, d * 0.03 - 1);
    return Math.max(shieldH(E, N) * smooth(0, 1500, d), Math.min(d * 0.03, 25));
  };
  const bumps = (L.peaks || []).filter((p) => p.shape !== 'shield').map((p) => {
    const [E, N] = toEN(p.lat, p.lng);
    return { E, N, r: p.radius ?? 400, A: Math.max(0, p.height - baseH(E, N)) };
  });
  const absH = (E, N) => {
    let h = baseH(E, N);
    for (const k of bumps) {
      const dd = (E - k.E) ** 2 + (N - k.N) ** 2;
      if (dd < 9 * k.r * k.r) h += k.A * Math.exp(-dd / (k.r * k.r));
    }
    return h;
  };
  const Hsite = absH(0, 0);
  const R0 = L.flatRadius ?? 230, R1 = L.blendRadius ?? 470;
  const heightAt = (E, N) => {
    const d = Math.hypot(E, N);
    if (d < R0) return -0.15;
    return -0.15 + (absH(E, N) - Hsite + 0.15) * smooth(R0, R1, d);
  };

  // ---------- 지형 메쉬 ----------
  const axis = (neg, pos, nNeg, nPos, p = 2.6) => {
    const out = [];
    for (let i = nNeg; i > 0; i--) out.push(-neg * Math.pow(i / nNeg, p));
    for (let i = 0; i <= nPos; i++) out.push(pos * Math.pow(i / nPos, p));
    return out;
  };
  const xs = axis(45000, 52000, 170, 190), ns = axis(7000, 42000, 70, 230);
  const nx = xs.length, nz = ns.length;
  const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
  const meta = new Float32Array(nx * nz * 3); // abs height, inland, noise
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, E = xs[i], N = ns[j];
    pos[k * 3] = E; pos[k * 3 + 1] = heightAt(E, N); pos[k * 3 + 2] = -N;
    meta[k * 3] = absH(E, N); meta[k * 3 + 1] = inland(E, N);
    meta[k * 3 + 2] = vnoise(E / 260, N / 260) * 0.6 + vnoise(E / 60, N / 60) * 0.4;
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a0 = j * nx + i, a1 = a0 + 1, b0 = a0 + nx, b1 = b0 + 1;
    idx.push(a0, a1, b0, a1, b1, b0);
  }
  const tgeo = new THREE.BufferGeometry();
  tgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tgeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  tgeo.setIndex(idx);
  tgeo.computeVertexNormals();
  const terrain = new THREE.Mesh(tgeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  terrain.receiveShadow = true;
  terrain.name = 'terrain';
  group.add(terrain);

  const C = (h) => new THREE.Color(h);
  const cField = [C('#7d8d4f'), C('#62763f'), C('#94915f'), C('#55693a')];
  const cForest = C('#3f5636'), cAlpine = C('#6e6266'), cRock = C('#3a3733'), cSnow = C('#f2f3f5'), cSea = C('#2b3d47');
  const tmp = new THREE.Color();
  function colorize(month) {
    const snowLine = [1500, 1550, 1650, 1800, 9999, 9999, 9999, 9999, 9999, 9999, 1850, 1600][month - 1];
    for (let k = 0; k < nx * nz; k++) {
      const h = meta[k * 3], d = meta[k * 3 + 1], n = meta[k * 3 + 2];
      if (d < 0) tmp.copy(cSea);
      else if (d < 25) tmp.copy(cRock);
      else {
        const fi = Math.min(3, Math.floor(n * 4));
        tmp.copy(cField[fi]).lerp(cField[(fi + 1) % 4], (n * 4) % 1 * 0.5);
        tmp.lerp(cForest, smooth(250, 700, h) * (0.65 + n * 0.3));
        tmp.lerp(cAlpine, smooth(1250, 1600, h));
        tmp.lerp(cSnow, smooth(snowLine - 60, snowLine + 120, h + (n - 0.5) * 120));
      }
      col[k * 3] = tmp.r; col[k * 3 + 1] = tmp.g; col[k * 3 + 2] = tmp.b;
    }
    tgeo.attributes.color.needsUpdate = true;
  }
  colorize(new Date().getMonth() + 1);

  // ---------- 바다 ----------
  const nc = document.createElement('canvas');
  nc.width = nc.height = 256;
  { const g = nc.getContext('2d'), im = g.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const f = (s) => vnoise((x / 256) * s, (y / 256) * s);
      const hx = f(8) + 0.5 * f(16), hy = f(8 + 0.37) + 0.5 * f(16.3);
      const o = (y * 256 + x) * 4;
      im.data[o] = 128 + (hx - 0.75) * 120; im.data[o + 1] = 128 + (hy - 0.75) * 120; im.data[o + 2] = 255; im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0); }
  const ntex = new THREE.CanvasTexture(nc);
  ntex.wrapS = ntex.wrapT = THREE.RepeatWrapping;
  ntex.repeat.set(9000, 9000);
  const seaMat = new THREE.MeshStandardMaterial({ color: L.seaColor || '#1b4a6b', roughness: 0.18, metalness: 0.05, normalMap: ntex, normalScale: new THREE.Vector2(0.18, 0.18), envMapIntensity: 0.9 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(400000, 400000), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -Hsite + 0.4;
  sea.name = 'sea';
  group.add(sea);

  // ---------- 항공사진 바닥 ----------
  if (L.aerial) {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = img.width; cv.height = img.height;
      const g = cv.getContext('2d');
      g.drawImage(img, 0, 0);
      // 대지 주변은 풀밭으로 (항공사진은 가까이서 보면 뭉개지므로)
      if (extraAvoid.length) {
        const [cx, cy] = L.aerial.center, [sw, sh] = L.aerial.size;
        const toPx = ([E, N]) => [((E - (cx - sw / 2)) / sw) * img.width, (((cy + sh / 2) - N) / sh) * img.height];
        const ppm = img.width / sw;
        g.save();
        g.filter = `blur(${Math.round(8 * ppm)}px)`;
        g.fillStyle = g.strokeStyle = L.aerial.lotColor || '#7f8c58';
        g.lineWidth = (L.aerial.lotHalo ?? 22) * ppm;
        g.lineJoin = 'round';
        for (const poly of extraAvoid) {
          g.beginPath();
          poly.forEach((p, i) => { const [x, y] = toPx(p); i ? g.lineTo(x, y) : g.moveTo(x, y); });
          g.closePath(); g.fill(); g.stroke();
        }
        g.restore();
      }
      // 가장자리 페이드
      const fw = Math.min(img.width, img.height) * 0.16;
      g.globalCompositeOperation = 'destination-in';
      const mask = (x0, y0, x1, y1) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); return gr; };
      g.fillStyle = mask(0, 0, fw, 0); g.fillRect(0, 0, img.width, img.height);
      g.fillStyle = mask(img.width, 0, img.width - fw, 0); g.fillRect(0, 0, img.width, img.height);
      g.fillStyle = mask(0, 0, 0, fw); g.fillRect(0, 0, img.width, img.height);
      g.fillStyle = mask(0, img.height, 0, img.height - fw); g.fillRect(0, 0, img.width, img.height);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      aerialMat.map = tex;
      aerialMat.needsUpdate = true;
      aerialMesh.visible = true;
      { const raw = new THREE.Texture(img); raw.needsUpdate = true; setCapTex('near', raw); }
    };
    img.src = new URL(L.aerial.src, baseUrl).href;
    const aerialMat = new THREE.MeshStandardMaterial({ transparent: true, roughness: 1, depthWrite: false, color: L.aerial.tint || '#ffffff' });
    const aerialMesh = new THREE.Mesh(new THREE.PlaneGeometry(L.aerial.size[0], L.aerial.size[1]), aerialMat);
    aerialMat.polygonOffset = true; aerialMat.polygonOffsetFactor = -4; aerialMat.polygonOffsetUnits = -4;
    aerialMesh.rotation.x = -Math.PI / 2;
    aerialMesh.position.set(L.aerial.center[0], -0.06, -L.aerial.center[1]);
    aerialMesh.receiveShadow = true;
    aerialMesh.visible = false;
    aerialMesh.renderOrder = -1;
    aerialMesh.name = 'aerial';
    group.add(aerialMesh);
  }

  // ---------- 중경 항공사진 (지형 위에 덮기, 바다는 투명) ----------
  if (L.aerialMid) {
    const A = L.aerialMid, [w, h] = A.size, nxs = 180, nys = 160;
    const g = new THREE.PlaneGeometry(w, h, nxs, nys);
    g.rotateX(-Math.PI / 2);
    const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const E = pa.getX(i) + A.center[0], N = -pa.getZ(i) + A.center[1];
      const d = Math.hypot(E, N);
      pa.setXYZ(i, E, heightAt(E, N) + (d < R0 ? 0.04 : 0.3), -N);
    }
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, visible: false });
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true; mesh.renderOrder = -2; mesh.name = 'aerialMid';
    group.add(mesh);
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = img.width; cv.height = img.height;
      const c2 = cv.getContext('2d');
      c2.drawImage(img, 0, 0);
      const fw = Math.min(img.width, img.height) * 0.12; // 가장자리 페이드
      c2.globalCompositeOperation = 'destination-in';
      const grad = (x0, y0, x1, y1) => { const gr = c2.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); return gr; };
      for (const [a0, b0, a1, b1] of [[0, 0, fw, 0], [img.width, 0, img.width - fw, 0], [0, 0, 0, fw], [0, img.height, 0, img.height - fw]]) { c2.fillStyle = grad(a0, b0, a1, b1); c2.fillRect(0, 0, img.width, img.height); }
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      mat.map = tex; mat.visible = true; mat.needsUpdate = true;
      { const raw = new THREE.Texture(img); raw.needsUpdate = true; setCapTex('mid', raw); }
    };
    img.src = new URL(A.src, baseUrl).href;
  }

  // ---------- 하천 ----------
  const streams = L.streams || [];
  for (const s of streams) {
    const pts = s.path, w = s.width ?? 6;
    const vtx = [], ind = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[Math.min(i, pts.length - 1)], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
      let dx = q[0] - o[0], dy = q[1] - o[1]; const l = Math.hypot(dx, dy); dx /= l; dy /= l;
      const y = heightAt(p[0], p[1]) + 0.05;
      vtx.push(p[0] - dy * w / 2, y, -(p[1] + dx * w / 2), p[0] + dy * w / 2, y, -(p[1] - dx * w / 2));
      if (i < pts.length - 1) { const k = i * 2; ind.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vtx, 3));
    g.setIndex(ind); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#36566a', roughness: 0.1, metalness: 0.1 }));
    group.add(m);
  }

  // ---------- 주변 건물 ----------
  const ctxMats = {
    white: new THREE.MeshStandardMaterial({ color: '#eceae4', roughness: 0.85 }),
    cream: new THREE.MeshStandardMaterial({ color: '#ddd5c4', roughness: 0.9 }),
    grey: new THREE.MeshStandardMaterial({ color: '#a7a7a2', roughness: 0.9 }),
    greenhouse: new THREE.MeshStandardMaterial({ color: '#e3ebee', roughness: 0.3, metalness: 0.05, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false }),
    glass: new THREE.MeshStandardMaterial({ color: '#33424c', roughness: 0.12, metalness: 0.4 }),
  };
  // 지붕에 항공사진을 투영 (지붕 색이 위성사진과 같게)
  const capMats = { near: new THREE.MeshStandardMaterial({ color: '#dcdcdc', roughness: 0.7 }), mid: new THREE.MeshStandardMaterial({ color: '#dcdcdc', roughness: 0.7 }) };
  const capInfo = { near: L.aerial, mid: L.aerialMid };
  const setCapTex = (which, tex) => {
    const A = capInfo[which]; if (!A) return;
    const t = tex.clone(); t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1 / A.size[0], 1 / A.size[1]);
    t.offset.set(-(A.center[0] - A.size[0] / 2) / A.size[0], -(A.center[1] - A.size[1] / 2) / A.size[1]);
    capMats[which].map = t; capMats[which].color.set('#ffffff'); capMats[which].needsUpdate = true;
  };
  const inNear = (E, N) => L.aerial && Math.abs(E - L.aerial.center[0]) < L.aerial.size[0] / 2 - 8 && Math.abs(N - L.aerial.center[1]) < L.aerial.size[1] / 2 - 8;
  const capGeo = (outline, y) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([E, N]) => new THREE.Vector2(E, N))));
    g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
    return g;
  };
  const roofMat = (c) => ctxMats['r' + c] || (ctxMats['r' + c] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
  const avoid = [...extraAvoid];
  const extrudeEN = (outline, y, h, mat) => {
    const shape = new THREE.Shape(outline.map(([E, N]) => new THREE.Vector2(E, N)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.position.y = y;
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const cg = new THREE.Group(); cg.name = 'context'; group.add(cg);
  { // 하우스는 수백 동이라 하나의 지오메트리로 합침
    const geos = [], caps = { near: [], mid: [] };
    for (const gh of L.greenhouses || []) {
      const shape = new THREE.Shape(gh.outline.map(([E, N]) => new THREE.Vector2(E, N)));
      const h = gh.height ?? 3.8, y0 = Math.min(...gh.outline.map((p) => heightAt(...p))) - 0.1;
      const gg = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
      gg.rotateX(-Math.PI / 2); gg.translate(0, y0, 0);
      geos.push(gg);
      const cx = gh.outline.reduce((a, p) => a + p[0], 0) / gh.outline.length, cy = gh.outline.reduce((a, p) => a + p[1], 0) / gh.outline.length;
      caps[inNear(cx, cy) ? 'near' : 'mid'].push(capGeo(gh.outline, y0 + h + 0.03));
      avoid.push(gh.outline);
    }
    if (geos.length) {
      const m = new THREE.Mesh(mergeGeometries(geos), ctxMats.greenhouse);
      m.castShadow = m.receiveShadow = true; m.name = 'greenhouses';
      cg.add(m);
      for (const k of ['near', 'mid']) if (caps[k].length) { const cm = new THREE.Mesh(mergeGeometries(caps[k]), capMats[k]); cm.receiveShadow = true; cg.add(cm); }
      geos.forEach((x) => x.dispose());
    }
  }
  for (const bd of L.buildings || []) {
    const y = heightAt(...bd.outline[0]);
    if (bd.z != null) { // 캐노피처럼 떠 있는 판 + 기둥
      cg.add(extrudeEN(bd.outline, y + bd.z, bd.thick ?? 0.6, ctxMats[bd.material || 'white']));
      for (const [E, N] of bd.outline) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, bd.z, 8), ctxMats.grey); c.position.set(E * 0.9 + bd.outline[0][0] * 0.1, y + bd.z / 2, -(N * 0.9 + bd.outline[0][1] * 0.1)); c.castShadow = true; cg.add(c); }
      continue;
    }
    cg.add(extrudeEN(bd.outline, y, bd.height, ctxMats[bd.material || 'white']));
    { const cx = bd.outline.reduce((a, p) => a + p[0], 0) / bd.outline.length, cy = bd.outline.reduce((a, p) => a + p[1], 0) / bd.outline.length;
      const cm = new THREE.Mesh(capGeo(bd.outline, y + bd.height + 0.03), capMats[inNear(cx, cy) ? 'near' : 'mid']); cm.receiveShadow = true; cg.add(cm); }
    if (bd.windows) { // 창 띠
      for (let f = 0; f < Math.floor(bd.height / 3.2); f++) { // 층마다 얇은 창 띠
        const band = extrudeEN(bd.outline, y + 1.1 + f * 3.2, 0.9, ctxMats.glass);
        const c = band.geometry.boundingBox || (band.geometry.computeBoundingBox(), band.geometry.boundingBox);
        const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2;
        band.geometry.translate(-cx, 0, -cz); band.position.x = cx; band.position.z = cz; band.scale.set(1.004, 1, 1.004);
        cg.add(band);
      }
    }
    avoid.push(bd.outline);
  }
  // 박공지붕 집
  const prism = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]), { depth: 1, bevelEnabled: false });
  prism.translate(0, 0, -0.5);
  const unitBox = new THREE.BoxGeometry(1, 1, 1); unitBox.translate(0, 0.5, 0);
  const houses = [...(L.houses || [])];

  // ---------- 무작위 원경 마을·하우스 ----------
  const R = rng(L.seed ?? 7);
  const okLand = (E, N, margin = 30) => {
    if (inland(E, N) < margin) return false;
    if (Math.hypot(E, N) < 45) return false;
    for (const s of streams) if (distToPolyline(E, N, s.path) < (s.forest ?? 40)) return false;
    for (const r of L.roads || []) if (distToPolyline(E, N, r.path) < (r.width ?? 8) / 2 + 4) return false;
    for (const p of avoid) if (pointInPoly(E, N, p)) return false;
    return true;
  };
  for (const v of L.villages || []) {
    for (let i = 0, tries = 0; i < v.count && tries < v.count * 6; tries++) {
      const ang = R() * Math.PI * 2, rr = v.radius * Math.sqrt(R());
      const E = v.at[0] + Math.cos(ang) * rr, N = v.at[1] + Math.sin(ang) * rr;
      if (!okLand(E, N)) continue;
      const kind = v.kind || 'house';
      if (kind === 'apartment') houses.push({ at: [E, N], size: [30 + R() * 15, 14, 25 + R() * 30], rot: (v.rot ?? 0) + (R() - 0.5) * 10, roof: 'flat', material: 'white' });
      else if (kind === 'greenhouse') houses.push({ at: [E, N], size: [30 + R() * 40, 10 + R() * 14, 3.5], rot: (v.rot ?? 0) + (R() - 0.5) * 30, roof: 'flat', material: 'greenhouse' });
      else {
        const roofs = ['#c8642f', '#c8642f', '#3d6c95', '#7b7f80', null, null];
        const rc = roofs[Math.floor(R() * roofs.length)];
        houses.push({ at: [E, N], size: [8 + R() * 10, 6 + R() * 5, 3 + R() * 4], rot: (v.rot ?? 0) + (R() - 0.5) * 40, roof: rc ? 'gable' : 'flat', roofColor: rc, material: R() < 0.7 ? 'white' : 'cream' });
      }
      i++;
    }
  }
  // 인스턴싱으로 집 그리기 (재질별)
  const byMat = {}, roofsBy = {};
  for (const h of houses) {
    (byMat[h.material || 'white'] ||= []).push(h);
    if (h.roof === 'gable') (roofsBy[h.roofColor || '#c8642f'] ||= []).push(h);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
  for (const [mat, list] of Object.entries(byMat)) {
    const im = new THREE.InstancedMesh(unitBox, ctxMats[mat] || ctxMats.white, list.length);
    list.forEach((h, i) => {
      q.setFromAxisAngle(up, ((h.rot ?? 0) * Math.PI) / 180);
      p3.set(h.at[0], heightAt(...h.at) - 0.3, -h.at[1]);
      im.setMatrixAt(i, m4.compose(p3, q, sc.set(h.size[0], h.size[2] + 0.3, h.size[1])));
    });
    im.castShadow = im.receiveShadow = true;
    cg.add(im);
  }
  for (const [c, list] of Object.entries(roofsBy)) {
    const im = new THREE.InstancedMesh(prism, roofMat(c), list.length);
    list.forEach((h, i) => {
      q.setFromAxisAngle(up, ((h.rot ?? 0) * Math.PI) / 180 + Math.PI / 2);
      p3.set(h.at[0], heightAt(...h.at) + h.size[2], -h.at[1]);
      im.setMatrixAt(i, m4.compose(p3, q, sc.set(h.size[1] + 0.6, h.size[1] * 0.32, h.size[0] + 0.6)));
    });
    im.castShadow = true;
    cg.add(im);
  }

  // ---------- 식생 ----------
  const kinds = makeTreeKinds();
  const inst = { broadleaf: [], pine: [], palm: [], shrub: [] };
  const addTree = (kind, E, N, s) => inst[kind].push([E, N, s, R() * Math.PI * 2]);
  for (const s of streams) { // 하천 숲
    for (let i = 0; i < (s.trees ?? 900); i++) {
      const k = Math.floor(R() * (s.path.length - 1)), t = R();
      const [ax, ay] = s.path[k], [bx, by] = s.path[k + 1];
      let E = ax + (bx - ax) * t, N = ay + (by - ay) * t;
      const off = (R() - 0.5) * 2 * (s.forest ?? 40);
      const l = Math.hypot(bx - ax, by - ay); E += (-(by - ay) / l) * off; N += ((bx - ax) / l) * off;
      if (Math.abs(off) < (s.width ?? 6) / 2 + 2 || inland(E, N) < 5) continue;
      if (avoid.some((p) => pointInPoly(E, N, p))) continue;
      addTree(R() < 0.45 ? 'pine' : 'broadleaf', E, N, 0.9 + R() * 0.8);
    }
  }
  const sc0 = L.scatter || {};
  for (let i = 0; i < (sc0.trees ?? 2500); i++) {
    const rr = 120 + Math.pow(R(), 1.6) * (sc0.radius ?? 3000), ang = R() * Math.PI * 2;
    const E = Math.cos(ang) * rr, N = Math.sin(ang) * rr;
    if (!okLand(E, N, 15)) continue;
    const u = R();
    addTree(u < 0.12 ? 'palm' : u < 0.45 ? 'pine' : 'broadleaf', E, N, 0.7 + R() * 0.8);
  }
  for (let i = 0; i < (sc0.shrubs ?? 1500); i++) {
    const rr = 45 + R() * 400, ang = R() * Math.PI * 2;
    const E = Math.cos(ang) * rr, N = Math.sin(ang) * rr;
    if (!okLand(E, N, 15)) continue;
    addTree('shrub', E, N, 0.6 + R() * 1.2);
  }
  for (const pc of L.palms || []) { // 야자수 군락 [E,N,개수,반경]
    const [E0, N0, n = 1, rad = 0] = pc;
    for (let i = 0; i < n; i++) addTree('palm', E0 + (R() - 0.5) * 2 * rad, N0 + (R() - 0.5) * 2 * rad, 0.85 + R() * 0.4);
  }
  for (const t of L.trees || []) addTree(t[2] || 'broadleaf', t[0], t[1], t[3] || 1);

  const tint = new THREE.Color();
  for (const [kind, list] of Object.entries(inst)) {
    if (!list.length) continue;
    for (const part of kinds[kind]) {
      const im = new THREE.InstancedMesh(part.geo, part.mat, list.length);
      list.forEach(([E, N, s, r], i) => {
        q.setFromAxisAngle(up, r);
        p3.set(E, heightAt(E, N), -N);
        im.setMatrixAt(i, m4.compose(p3, q, sc.set(s, s * (0.85 + hash2(E, N) * 0.3), s)));
        if (part.vary) im.setColorAt(i, tint.set(part.mat.color).multiplyScalar(0.8 + hash2(N, E) * 0.4));
      });
      if (part.vary) { part.mat.userData.baseColor = part.mat.color.getHex(); part.mat.color.set('#ffffff'); }
      im.castShadow = true; im.receiveShadow = true;
      im.name = kind;
      group.add(im);
    }
  }

  return {
    group, heightAt, Hsite,
    setMonth: (m) => colorize(m),
    update: (dt) => { ntex.offset.x += dt * 0.004; ntex.offset.y += dt * 0.0025; },
    toEN,
  };
}

function makeTreeKinds() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, ...o });
  const trunkMat = M('#5a4636');
  const bl = (() => {
    const t = new THREE.CylinderGeometry(0.12, 0.2, 2.2, 6); t.translate(0, 1.1, 0);
    const c1 = new THREE.IcosahedronGeometry(1.7, 1); c1.scale(1, 0.85, 1); c1.translate(0, 3.4, 0);
    const c2 = new THREE.IcosahedronGeometry(1.2, 1); c2.translate(0.8, 4.1, 0.4);
    return [{ geo: t, mat: trunkMat }, { geo: mergeGeometries([c1, c2]), mat: M('#4c6a35'), vary: true }];
  })();
  const pine = (() => {
    const t = new THREE.CylinderGeometry(0.14, 0.24, 5, 6); t.translate(0, 2.5, 0);
    const c1 = new THREE.DodecahedronGeometry(1.8, 0); c1.scale(1.3, 0.55, 1.1); c1.translate(0, 5.2, 0);
    const c2 = new THREE.DodecahedronGeometry(1.4, 0); c2.scale(1.2, 0.5, 1); c2.translate(-0.6, 4.2, 0.5);
    const c3 = new THREE.DodecahedronGeometry(1.1, 0); c3.scale(1.2, 0.5, 1); c3.translate(0.7, 6.0, -0.3);
    return [{ geo: t, mat: trunkMat }, { geo: mergeGeometries([c1, c2, c3]), mat: M('#2f472b'), vary: true }];
  })();
  const palm = (() => {
    const t = new THREE.CylinderGeometry(0.17, 0.26, 7.5, 7); t.translate(0, 3.75, 0);
    const skirt = new THREE.ConeGeometry(0.75, 1.6, 8, 1, true); skirt.translate(0, 6.8, 0);
    const fronds = [];
    for (let i = 0; i < 11; i++) {
      const f = new THREE.PlaneGeometry(0.9, 3.0, 1, 3);
      f.translate(0, 1.5, 0);
      const pa = f.attributes.position; // 끝으로 갈수록 처지게
      for (let k = 0; k < pa.count; k++) { const y = pa.getY(k); pa.setZ(k, -0.25 * y * y); }
      f.rotateX(-Math.PI / 2 + 0.55 + (i % 3) * 0.18);
      f.rotateY((i / 11) * Math.PI * 2);
      f.translate(0, 7.5, 0);
      fronds.push(f);
    }
    const fg = mergeGeometries(fronds); fg.computeVertexNormals();
    return [{ geo: t, mat: M('#6e6152') }, { geo: skirt, mat: M('#8c7b5c', { side: THREE.DoubleSide }) },
      { geo: fg, mat: M('#66733f', { side: THREE.DoubleSide }), vary: true }];
  })();
  const shrub = (() => {
    const g = new THREE.IcosahedronGeometry(1, 1); g.scale(1.4, 0.75, 1.3); g.translate(0, 0.45, 0);
    return [{ geo: g, mat: M('#5d7a3c'), vary: true }];
  })();
  return { broadleaf: bl, pine, palm, shrub };
}
