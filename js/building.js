// building.js — 도면(JSON 스펙) → Three.js 건물 모델
// 좌표 규칙: 도면 x = 동(+X), 도면 y = 북(-Z), 높이 = +Y, 단위 m
import * as THREE from 'three';

export const DEFAULT_MATERIALS = {
  wall:   { color: '#e9e5dc', roughness: 0.9 },
  slab:   { color: '#bdb8ae', roughness: 0.9 },
  roof:   { color: '#4a4d52', roughness: 0.7 },
  frame:  { color: '#2b2d30', roughness: 0.4, metalness: 0.6 },
  glass:  { glass: true, color: '#9fb4c4', opacity: 0.35 },
  door:   { color: '#5b4636', roughness: 0.6 },
  ground: { color: '#7d8f62', roughness: 1 },
  lot:    { color: '#c9c3b5', roughness: 1 },
  tree:   { color: '#4f6b3a', roughness: 1 },
  interior: { color: '#f1efea', roughness: 0.9 },
  floor:  { color: '#c9a77c', pattern: 'wood', tile: 1.2, roughness: 0.55 },
  ceiling: { color: '#f6f5f2', roughness: 0.95 },
  deck:   { color: '#a07a55', pattern: 'wood', tile: 1.2, roughness: 0.8 },
  trunk:  { color: '#5a4332', roughness: 1 },
};

// ---------- 텍스처 ----------
function tileOf(d) {
  const t = d.tile ?? 1;
  return Array.isArray(t) ? t : [t, t];
}

export function proceduralTexture(kind, color = '#cccccc') {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const base = new THREE.Color(color);
  const shade = (k) => {
    const x = base.clone().multiplyScalar(k);
    return `rgb(${Math.min(255, x.r * 255) | 0},${Math.min(255, x.g * 255) | 0},${Math.min(255, x.b * 255) | 0})`;
  };
  g.fillStyle = shade(1);
  g.fillRect(0, 0, 512, 512);
  const noise = (amt, n = 9000) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = shade(1 + (Math.random() - 0.5) * amt);
      g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
  };
  if (kind === 'brick') {
    // 1 타일 = 4단 × 2장 (tile 값으로 실제 크기 조절)
    const rows = 8, bw = 256, bh = 512 / rows;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? bw / 2 : 0;
      for (let x = -bw; x < 512 + bw; x += bw) {
        g.fillStyle = shade(0.85 + Math.random() * 0.3);
        g.fillRect(x + off + 4, r * bh + 4, bw - 8, bh - 8);
      }
    }
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = '#b9b2a6';
    g.fillRect(0, 0, 512, 512);
    g.globalCompositeOperation = 'source-over';
    noise(0.15);
  } else if (kind === 'siding' || kind === 'wood') {
    const n = kind === 'siding' ? 8 : 6;
    for (let i = 0; i < n; i++) {
      g.fillStyle = shade(0.9 + Math.random() * 0.2);
      g.fillRect(0, (i * 512) / n, 512, 512 / n - 4);
      g.fillStyle = shade(0.55);
      g.fillRect(0, ((i + 1) * 512) / n - 4, 512, 4);
    }
    if (kind === 'wood') for (let i = 0; i < 400; i++) {
      g.strokeStyle = shade(0.8 + Math.random() * 0.15);
      g.beginPath();
      const y = Math.random() * 512;
      g.moveTo(0, y); g.bezierCurveTo(170, y + 6, 340, y - 6, 512, y);
      g.stroke();
    }
  } else if (kind === 'panel') {
    noise(0.06);
    g.strokeStyle = shade(0.6);
    g.lineWidth = 6;
    g.strokeRect(3, 3, 506, 506);
  } else if (kind === 'tile') {
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) {
      g.fillStyle = shade(0.92 + Math.random() * 0.12);
      g.fillRect(x * 128 + 3, y * 128 + 3, 122, 122);
    }
  } else if (kind === 'basalt') {
    // 제주 현무암 판석 (600x300 줄눈 쌓기 기준, tile 1.2m) + 기공
    const cols = 2, rows = 4, w = 512 / cols, h = 512 / rows;
    g.fillStyle = shade(0.55); g.fillRect(0, 0, 512, 512);
    for (let r = 0; r < rows; r++) for (let c = -1; c < cols + 1; c++) {
      const off = r % 2 ? w / 2 : 0;
      g.fillStyle = shade(0.85 + Math.random() * 0.3);
      g.fillRect(c * w + off + 3, r * h + 3, w - 6, h - 6);
    }
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * 512, y = Math.random() * 512, rr = Math.random() * 2.6 + 0.6;
      g.fillStyle = shade(0.35 + Math.random() * 0.25);
      g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill();
    }
    noise(0.25, 14000);
  } else if (kind === 'seam') {
    // 금속 거멀접기(스탠딩심) 판넬, 8줄 / tile
    for (let i = 0; i < 8; i++) {
      const x0 = i * 64;
      const gr = g.createLinearGradient(x0, 0, x0 + 64, 0);
      gr.addColorStop(0, shade(1.12)); gr.addColorStop(0.5, shade(0.98)); gr.addColorStop(1, shade(0.86));
      g.fillStyle = gr; g.fillRect(x0, 0, 64, 512);
      g.fillStyle = shade(0.6); g.fillRect(x0 + 61, 0, 3, 512);
      g.fillStyle = shade(1.25); g.fillRect(x0, 0, 2, 512);
    }
    noise(0.04, 6000);
  } else if (kind === 'louver') {
    for (let i = 0; i < 16; i++) {
      g.fillStyle = shade(0.9 + Math.random() * 0.2); g.fillRect(i * 32 + 2, 0, 22, 512);
      g.fillStyle = shade(0.35); g.fillRect(i * 32 + 24, 0, 8, 512);
    }
  } else if (kind === 'grass') {
    for (let i = 0; i < 26000; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      g.strokeStyle = shade(0.7 + Math.random() * 0.55);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 3, y - 3 - Math.random() * 5); g.stroke();
    }
  } else if (kind === 'herringbone') {
    g.fillStyle = shade(0.6); g.fillRect(0, 0, 512, 512);
    const bw = 32, bl = 128;
    for (let y = -bl; y < 512 + bl; y += bw) for (let x = -bl; x < 512 + bl; x += bw * 2) {
      const yy = y + (x / (bw * 2)) * bw;
      g.save(); g.translate(x, yy);
      g.fillStyle = shade(0.85 + Math.random() * 0.3); g.fillRect(1, 1, bl - 2, bw - 2);
      g.fillStyle = shade(0.85 + Math.random() * 0.3); g.fillRect(bl - bw + 1, bw + 1, bw - 2, bl - 2);
      g.restore();
    }
    noise(0.08, 8000);
  } else if (kind === 'terrazzo') {
    noise(0.04, 8000);
    for (let i = 0; i < 1400; i++) {
      const c = [0.55, 0.7, 1.15, 0.4][i % 4];
      g.fillStyle = shade(c + Math.random() * 0.1);
      g.beginPath();
      const x = Math.random() * 512, y = Math.random() * 512, r = Math.random() * 5 + 1;
      g.ellipse(x, y, r, r * (0.5 + Math.random() * 0.5), Math.random() * 3, 0, 7); g.fill();
    }
  } else if (kind === 'rooftile') {
    const rows = 8, h = 512 / rows;
    for (let r = 0; r < rows; r++) for (let c = -1; c < 9; c++) {
      const off = r % 2 ? 32 : 0, x = c * 64 + off, y = r * h;
      const gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, shade(0.75)); gr.addColorStop(0.7, shade(1.05)); gr.addColorStop(1, shade(0.6));
      g.fillStyle = gr; g.fillRect(x + 1, y, 62, h - 2);
    }
  } else if (kind === 'woodpanel') {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = shade(0.88 + Math.random() * 0.22); g.fillRect(i * 64, 0, 62, 512);
      g.fillStyle = shade(0.55); g.fillRect(i * 64 + 62, 0, 2, 512);
    }
    for (let i = 0; i < 500; i++) {
      g.strokeStyle = shade(0.8 + Math.random() * 0.15);
      g.beginPath(); const x = Math.random() * 512; g.moveTo(x, 0); g.bezierCurveTo(x + 5, 170, x - 5, 340, x, 512); g.stroke();
    }
  } else if (kind === 'rug') {
    g.fillStyle = shade(0.8); g.fillRect(0, 0, 512, 512);
    g.strokeStyle = shade(1.2); g.lineWidth = 18; g.strokeRect(30, 30, 452, 452);
    g.lineWidth = 4; g.strokeRect(60, 60, 392, 392);
    noise(0.12, 30000);
  } else if (kind === 'stone') {
    for (let i = 0; i < 60; i++) {
      g.fillStyle = shade(0.8 + Math.random() * 0.35);
      g.fillRect(Math.random() * 512, Math.random() * 512, 60 + Math.random() * 120, 40 + Math.random() * 60);
    }
    noise(0.2);
  } else {
    // concrete / plaster 등
    noise(kind === 'concrete' ? 0.12 : 0.05, 20000);
    if (kind === 'concrete') {
      g.fillStyle = shade(0.75);
      [[128, 128], [384, 128], [128, 384], [384, 384]].forEach(([x, y]) => {
        g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill();
      });
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeMaterials(spec, baseUrl) {
  const defs = { ...DEFAULT_MATERIALS, ...(spec.materials || {}) };
  const loader = new THREE.TextureLoader();
  const mats = {};
  for (const [name, d] of Object.entries(defs)) {
    let m;
    if (d.glass) {
      m = new THREE.MeshPhysicalMaterial({
        color: d.color || '#9fb4c4', roughness: 0.04, metalness: 0.1,
        transparent: true, opacity: d.opacity ?? 0.35, envMapIntensity: 2,
        side: THREE.DoubleSide, depthWrite: false,
      });
    } else {
      m = new THREE.MeshStandardMaterial({
        color: d.color || '#cccccc', roughness: d.roughness ?? 0.85, metalness: d.metalness ?? 0,
      });
    }
    let tex = null;
    if (d.texture) {
      tex = loader.load(new URL(d.texture, baseUrl).href);
      tex.colorSpace = THREE.SRGBColorSpace;
      m.color.set(d.tint || '#ffffff');
    } else if (d.pattern) {
      tex = proceduralTexture(d.pattern, d.color);
      m.color.set('#ffffff');
    }
    if (tex) {
      const [tu, tv] = tileOf(d);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1 / tu, 1 / tv);
      tex.anisotropy = 8;
      m.map = tex;
    }
    m.name = name;
    mats[name] = m;
  }
  // 정의 안 된 재질 이름을 써도 깨지지 않도록
  return new Proxy(mats, { get: (o, k) => o[k] || o.wall });
}

// ---------- 기본 도형 ----------
// 박스 UV를 미터 단위로 맞춰 텍스처가 늘어나지 않게 함
function box(w, h, d, mat, ox = 0, oy = 0) { // mat: 재질 1개 또는 6면 배열
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i;
    let u = uv.getX(k) * dims[f][0], v = uv.getY(k) * dims[f][1];
    if (f >= 4 || f <= 1) v += oy;
    if (f >= 4) u += ox;
    uv.setXY(k, u, v);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function polygonShape(outline, holes = []) {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  holes.forEach((h) => s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))));
  return s;
}

// 평면 다각형을 z에서 높이 h만큼 돌출
function extrudePlan(outline, z, h, mat, holes = []) {
  const geo = new THREE.ExtrudeGeometry(polygonShape(outline, holes), { depth: h, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.y = z;
  m.castShadow = m.receiveShadow = true;
  return m;
}

// ---------- 벽 + 개구부 ----------
function buildWall(w, H, mats, defaults, opts = {}) {
  const [x1, y1] = w.from, [x2, y2] = w.to;
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy);
  const t = w.thickness ?? defaults.wallThickness;
  H = w.height ?? H;
  const g = new THREE.Group();
  g.position.set(x1, 0, -y1);
  g.rotation.y = Math.atan2(dy, dx);
  const exMat = mats[w.material || 'wall'], inMat = mats[w.interiorMaterial || 'interior'];
  // 외벽이면 바깥면=외장, 안쪽면=실내마감 / 칸막이벽이면 양면 실내마감
  let mat = exMat;
  const isExterior = opts.exteriorOnly || w.exterior || (!w.interior && t >= (defaults.exteriorMin ?? 0.25));
  if (opts.exteriorOnly) mat = exMat;
  else if (!isExterior) mat = inMat;
  else if (opts.center) {
    const nx = dy / L, ny = -dx / L; // 오른쪽 법선 = 로컬 +z
    const s = (opts.center[0] - (x1 + dx / 2)) * nx + (opts.center[1] - (y1 + dy / 2)) * ny;
    mat = s > 0 ? [exMat, exMat, exMat, exMat, inMat, exMat] : [exMat, exMat, exMat, exMat, exMat, inMat];
  }
  const ext = w.extend === false ? 0 : t / 2; // 모서리 겹침
  const ops = (w.openings || []).map((o) => {
    const type = o.type || 'window';
    return {
      ...o, type,
      sill: o.sill ?? (type === 'window' ? 0.9 : 0),
      height: o.height ?? (type === 'window' ? 1.2 : 2.1),
      offset: o.offset ?? (L - o.width) / 2,
    };
  }).sort((a, b) => a.offset - b.offset);

  const seg = (a, b, y0, y1) => {
    if (b - a < 1e-3 || y1 - y0 < 1e-3) return;
    const m = box(b - a, y1 - y0, t, mat, a, y0);
    m.position.set((a + b) / 2, (y0 + y1) / 2, 0);
    g.add(m);
  };
  let cur = -ext;
  for (const o of ops) {
    const a = o.offset, b = o.offset + o.width;
    seg(cur, a, 0, H);
    seg(a, b, 0, o.sill);
    seg(a, b, Math.min(H, o.sill + o.height), H);
    addOpening(g, o, t, mats);
    cur = Math.max(cur, b);
  }
  seg(cur, L + ext, 0, H);
  return g;
}

function addOpening(g, o, t, mats) {
  if (o.type === 'opening') return; // 뚫린 개구부
  const a = o.offset, b = a + o.width, y0 = o.sill, y1 = o.sill + o.height;
  const fw = o.frameWidth ?? 0.06, fd = Math.min(0.1, t * 0.6);
  const fm = mats[o.frameMaterial || 'frame'];
  const z = (o.inset ?? 0) * t;
  const add = (m, x, y) => { m.position.set(x, y, z); g.add(m); };
  const cx = (a + b) / 2, cy = (y0 + y1) / 2, w = o.width, h = o.height;
  add(box(w, fw, fd, fm), cx, y1 - fw / 2);
  if (o.type === 'window') add(box(w, fw, fd, fm), cx, y0 + fw / 2);
  add(box(fw, h, fd, fm), a + fw / 2, cy);
  add(box(fw, h, fd, fm), b - fw / 2, cy);
  // 문·바닥까지 내려오는 창은 걸어서 지나갈 수 있게 표시 (걷기 모드 충돌에서 제외)
  const passable = o.type === 'door' || (o.sill ?? 0) < 0.25;
  if (passable) g.children.slice(o.type === 'window' ? -4 : -3).forEach((m) => { m.userData.passable = true; });
  const n = o.mullions ?? (o.type === 'window' && w > 1.8 ? Math.round(w / 1.2) - 1 : 0);
  for (let i = 1; i <= n; i++) { const mm = box(fw * 0.7, h, fd, fm); mm.userData.passable = passable; add(mm, a + (w * i) / (n + 1), cy); }
  if (o.transom) add(box(w, fw * 0.7, fd, fm), cx, y0 + h * o.transom);

  const innerW = w - 2 * fw, innerH = o.type === 'window' ? h - 2 * fw : h - fw;
  const innerY = o.type === 'window' ? cy : y0 + innerH / 2;
  if (o.type === 'door' && !o.glass) {
    const leaf = box(innerW, innerH, 0.05, mats[o.material || 'door']);
    leaf.userData.passable = true;
    add(leaf, cx, innerY);
  } else {
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), mats[o.material || 'glass']);
    gl.renderOrder = 2; gl.userData.passable = passable; gl.userData.glass = true;
    add(gl, cx, innerY);
  }
}

// ---------- 지붕 ----------
function bbox2(pts) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

function triPrism(pts2, depth, mat) {
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts2.map(([u, v]) => new THREE.Vector2(u, v))), { depth, bevelEnabled: false });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

function buildRoof(roof, outline, top, mats, defaults) {
  const g = new THREE.Group();
  g.name = 'roof';
  const type = roof.type || 'flat';
  const out = roof.outline || outline;
  const th = roof.thickness ?? (type === 'flat' ? 0.3 : 0.18);
  const rmat = mats[roof.material || 'roof'];
  const wmat = mats[roof.wallMaterial || 'wall'];
  const t = defaults.wallThickness;

  if (type === 'flat') {
    // 슬래브 옆면은 외벽 마감, 윗면만 지붕 마감
    g.add(extrudePlan(out, top, th, wmat));
    const cap = extrudePlan(out, top + th, 0.012, rmat);
    cap.castShadow = false;
    g.add(cap);
    const ph = roof.parapet ?? 0.6;
    if (ph > 0) {
      for (let i = 0; i < out.length; i++) {
        const w = { from: out[i], to: out[(i + 1) % out.length], thickness: roof.parapetThickness ?? 0.2, material: roof.wallMaterial || 'wall' };
        const p = buildWall(w, ph, mats, defaults, { exteriorOnly: true });
        p.position.y = top + th;
        g.add(p);
      }
    }
    if (roof.overhang) {
      // 처마 슬래브 (바깥으로 내민 얇은 판)
      const b = bbox2(out), o = roof.overhang;
      const ring = [[b.minX - o, b.minY - o], [b.maxX + o, b.minY - o], [b.maxX + o, b.maxY + o], [b.minX - o, b.maxY + o]];
      g.add(extrudePlan(ring, top + th - 0.15, 0.15, rmat));
    }
    return g;
  }

  const b = bbox2(out);
  const ov = roof.overhang ?? 0.5;
  const p = ((roof.pitch ?? 30) * Math.PI) / 180;
  const tanP = Math.tan(p);
  const ridgeX = (roof.ridge || (b.maxX - b.minX >= b.maxY - b.minY ? 'x' : 'y')) === 'x';

  if (type === 'gable') {
    if (ridgeX) {
      const cy = (b.minY + b.maxY) / 2, half = (b.maxY - b.minY) / 2, rise = half * tanP;
      const run = half + ov, len = run / Math.cos(p), Lr = b.maxX - b.minX + 2 * ov;
      const cxm = (b.minX + b.maxX) / 2;
      for (const s of [1, -1]) { // s=1 남쪽(도면 y 작은 쪽)
        const plate = box(Lr, th, len, rmat);
        plate.rotation.x = s * p;
        const d = run / 2;
        plate.position.set(cxm, top + rise - d * tanP + th / 2 / Math.cos(p), -(cy - s * d));
        g.add(plate);
      }
      for (const x of [b.minX, b.maxX]) {
        const tri = triPrism([[b.minY, 0], [b.maxY, 0], [cy, rise]], t, wmat);
        tri.rotation.y = Math.PI / 2;
        tri.position.set(x - t / 2, top, 0);
        g.add(tri);
      }
    } else {
      const cx = (b.minX + b.maxX) / 2, half = (b.maxX - b.minX) / 2, rise = half * tanP;
      const run = half + ov, len = run / Math.cos(p), Lr = b.maxY - b.minY + 2 * ov;
      const cym = (b.minY + b.maxY) / 2;
      for (const s of [1, -1]) { // s=1 동쪽
        const plate = box(len, th, Lr, rmat);
        plate.rotation.z = -s * p;
        const d = run / 2;
        plate.position.set(cx + s * d, top + rise - d * tanP + th / 2 / Math.cos(p), -cym);
        g.add(plate);
      }
      for (const y of [b.minY, b.maxY]) {
        const tri = triPrism([[b.minX, 0], [b.maxX, 0], [cx, rise]], t, wmat);
        tri.position.set(0, top, -y - t / 2);
        g.add(tri);
      }
    }
    return g;
  }

  if (type === 'shed') {
    // high: 높은 쪽 방향 (north/south/east/west)
    const high = roof.high || 'north';
    const alongY = high === 'north' || high === 'south';
    const span = alongY ? b.maxY - b.minY : b.maxX - b.minX;
    const rise = span * tanP, run = span + 2 * ov, len = run / Math.cos(p);
    const Lr = (alongY ? b.maxX - b.minX : b.maxY - b.minY) + 2 * ov;
    const cxm = (b.minX + b.maxX) / 2, cym = (b.minY + b.maxY) / 2;
    const plate = alongY ? box(Lr, th, len, rmat) : box(len, th, Lr, rmat);
    const midH = top + rise / 2 + th / 2 / Math.cos(p);
    plate.position.set(cxm, midH, -cym);
    if (high === 'north') plate.rotation.x = p;
    if (high === 'south') plate.rotation.x = -p;
    if (high === 'east') plate.rotation.z = p;
    if (high === 'west') plate.rotation.z = -p;
    g.add(plate);
    // 옆면 삼각형
    if (alongY) {
      const pts = high === 'north' ? [[b.minY, 0], [b.maxY, 0], [b.maxY, rise]] : [[b.minY, 0], [b.maxY, 0], [b.minY, rise]];
      for (const x of [b.minX, b.maxX]) {
        const tri = triPrism(pts, t, wmat);
        tri.rotation.y = Math.PI / 2;
        tri.position.set(x - t / 2, top, 0);
        g.add(tri);
      }
    } else {
      const pts = high === 'east' ? [[b.minX, 0], [b.maxX, 0], [b.maxX, rise]] : [[b.minX, 0], [b.maxX, 0], [b.minX, rise]];
      for (const y of [b.minY, b.maxY]) {
        const tri = triPrism(pts, t, wmat);
        tri.position.set(0, top, -y - t / 2);
        g.add(tri);
      }
    }
    // 높은 쪽 벽 채움
    const hb = alongY
      ? { from: high === 'north' ? [b.minX, b.maxY] : [b.minX, b.minY], to: high === 'north' ? [b.maxX, b.maxY] : [b.maxX, b.minY] }
      : { from: high === 'east' ? [b.maxX, b.minY] : [b.minX, b.minY], to: high === 'east' ? [b.maxX, b.maxY] : [b.minX, b.maxY] };
    const hw = buildWall({ ...hb, thickness: t, material: roof.wallMaterial || 'wall' }, rise, mats, defaults, { exteriorOnly: true });
    hw.position.y += top;
    g.add(hw);
    return g;
  }
  console.warn('알 수 없는 지붕 타입', type);
  return g;
}

// ---------- 부가 요소 ----------
function buildExtra(e, mats) {
  const mat = mats[e.material || 'wall'];
  if (e.type === 'box') {
    const [w, d, h] = e.size;
    const m = box(w, h, d, mat);
    const [x, y] = e.at;
    m.position.set(x, (e.z ?? 0) + h / 2, -y);
    m.rotation.y = ((e.rotation ?? 0) * Math.PI) / 180;
    return m;
  }
  if (e.type === 'cylinder') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(e.radius ?? 0.15, e.radius ?? 0.15, e.height, 24), mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(e.at[0], (e.z ?? 0) + e.height / 2, -e.at[1]);
    return m;
  }
  if (e.type === 'extrude') return extrudePlan(e.outline, e.z ?? 0, e.height ?? 0.2, mat, e.holes);
  if (e.type === 'railing') {
    // from→to 난간 (유리 or 바)
    const g = new THREE.Group();
    const w = buildWall({ from: e.from, to: e.to, thickness: 0.02, material: e.material || 'glass', extend: false }, e.height ?? 1.1, mats, { wallThickness: 0.02 }, { exteriorOnly: true });
    w.position.y = e.z ?? 0;
    g.add(w);
    return g;
  }
  if (e.type === 'stairs') {
    // at=시작점, dir=방향(도 단위, 0=동쪽), 계단 수, 폭
    const g = new THREE.Group();
    const n = e.steps ?? 10, rh = e.riser ?? 0.18, tr = e.tread ?? 0.27, wd = e.width ?? 1.0;
    for (let i = 0; i < n; i++) {
      const s = box(tr, rh * (i + 1), wd, mat);
      s.position.set(tr * (i + 0.5), (rh * (i + 1)) / 2, 0);
      g.add(s);
    }
    g.position.set(e.at[0], e.z ?? 0, -e.at[1]);
    g.rotation.y = ((e.dir ?? 0) * Math.PI) / 180;
    return g;
  }
  return null;
}

function buildTree(x, y, h, mats) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * h / 5, 0.12 * h / 5, h * 0.4, 8), mats.trunk);
  trunk.position.y = h * 0.2;
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(h * 0.32, 1), mats.tree);
  crown.position.y = h * 0.62;
  crown.scale.y = 1.15;
  [trunk, crown].forEach((m) => { m.castShadow = m.receiveShadow = true; g.add(m); });
  g.position.set(x, 0, -y);
  return g;
}

// ---------- 한 동 ----------
function buildOne(b, mats, defaults) {
  const group = new THREE.Group();
  group.name = b.name || 'building';
  const floorGroups = [];
  let elev = b.baseElevation ?? 0;
  let lastOutline = null;
  for (const f of b.floors || []) {
    if (f.elevation != null) elev = f.elevation;
    const fg = new THREE.Group();
    fg.name = f.name || `${floorGroups.length + 1}F`;
    fg.position.y = elev;
    const slab = f.slab ?? 0.25;
    if (f.outline && slab > 0) fg.add(extrudePlan(f.outline, 0, slab, mats[f.slabMaterial || 'slab'], f.voids));
    if (f.outline) {
      const fl = extrudePlan(f.floorOutline || f.outline, slab + 0.001, 0.007, mats[f.floorMaterial || 'floor'], f.voids);
      fl.castShadow = false; fl.name = 'floorFinish'; fg.add(fl);
      if (floorGroups.length > 0) {
        const cl = extrudePlan(f.outline, -0.008, 0.006, mats.ceiling, f.voids);
        cl.castShadow = false; cl.name = 'ceiling'; fg.add(cl);
      }
    }
    const pts = (f.outline || []);
    const center = pts.length ? [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] : null;
    const wallG = new THREE.Group();
    wallG.position.y = slab;
    (f.walls || []).forEach((w) => wallG.add(buildWall(w, f.height - slab, mats, defaults, { center: f.center || center })));
    fg.add(wallG);
    (f.extras || []).forEach((e) => {
      const m = buildExtra(e, mats); if (!m) return;
      if (e.role) m.userData.role = e.role;
      fg.add(m);
      if (e.role === 'roof' && e.type === 'extrude') { // 옥상 슬래브 밑 천장
        const cl = extrudePlan(e.outline, (e.z ?? 0) - 0.008, 0.006, mats.ceiling); cl.castShadow = false; cl.userData.role = 'roof'; fg.add(cl);
      }
    });
    group.add(fg);
    floorGroups.push(fg);
    if (f.outline) lastOutline = f.outline;
    elev += f.height;
  }
  let roofGroup = null;
  if (b.roof && (b.roof.outline || lastOutline)) {
    roofGroup = buildRoof(b.roof, lastOutline, elev, mats, defaults);
    const cl = extrudePlan(b.roof.outline || lastOutline, elev - 0.008, 0.006, mats.ceiling);
    cl.castShadow = false; roofGroup.add(cl);
    group.add(roofGroup);
  }
  (b.extras || []).forEach((e) => { const m = buildExtra(e, mats); if (m) group.add(m); });
  const [px, py] = b.position || [0, 0];
  group.position.set(px, 0, -py);
  group.rotation.y = ((b.rotation ?? 0) * Math.PI) / 180; // 도면상 반시계(+) 회전
  return { name: group.name, group, floors: floorGroups, roof: roofGroup, top: elev, spec: b };
}

// ---------- 메인 ----------
// spec.buildings 가 있으면 여러 동을 한 대지에 배치, 없으면 spec 자체를 한 동으로 취급
export function buildBuilding(spec, baseUrl) {
  const mats = makeMaterials(spec, baseUrl);
  const defaults = { wallThickness: 0.2, ...(spec.defaults || {}) };
  const root = new THREE.Group();
  root.name = spec.name || 'project';

  // 대지
  const site = spec.site || {};
  const ground = spec.landscape ? null : new THREE.Mesh(new THREE.CircleGeometry(site.groundRadius ?? 400, 64), mats[site.groundMaterial || 'ground']);
  if (ground) {
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    ground.name = 'ground';
    root.add(ground);
  }
  if (site.outline) {
    const lot = extrudePlan(site.outline, -0.02, 0.03, mats[site.lotMaterial || 'lot']);
    lot.castShadow = false;
    root.add(lot);
  }
  (site.areas || []).forEach((a) => {
    const m = extrudePlan(a.outline, a.z ?? -0.01, a.height ?? 0.05, mats[a.material || 'lot']);
    m.castShadow = false;
    root.add(m);
  });
  (site.trees || []).forEach(([x, y, h = 5]) => root.add(buildTree(x, y, h, mats)));
  (site.extras || []).forEach((e) => { const m = buildExtra(e, mats); if (m) root.add(m); });

  const list = spec.buildings || [spec];
  const buildings = list.map((b) => {
    const r = buildOne(b, mats, defaults);
    root.add(r.group);
    return r;
  });

  // northAngle: 도면 위쪽 기준으로 진북이 시계방향 몇 도에 있는가 (배치도 방위표 기준)
  const na = spec.location?.northAngle ?? 0;
  root.rotation.y = (na * Math.PI) / 180;

  return { root, buildings, materials: mats };
}
