// interior.js — 방 데이터로 가구 자동 배치 + 실내 조명
// room: { floor, name, type, rect: [x0,y0,x1,y1] (동 좌표), facing: 'n'|'e'|'s'|'w' (창/조망 방향) }
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';
import { proceduralTexture } from './building.js';

export const INTERIOR_STYLES = {
  photo:      { name: '실사 사진 기반', photo: true, wood: '#d8c7ad', fabric: '#e4e1da', fabric2: '#3a3d40', metal: '#1e1f21', accent: '#c9a46a', rug: '#cfc8bb', counter: '#efede8', cabinet: '#f2f0eb' },
  modern:     { name: '모던 화이트',   wood: '#d8c7ad', fabric: '#e4e1da', fabric2: '#3a3d40', metal: '#1e1f21', accent: '#c9a46a', rug: '#cfc8bb', counter: '#efede8', cabinet: '#f2f0eb' },
  natural:    { name: '내추럴 우드',   wood: '#a87b4f', fabric: '#d7cab2', fabric2: '#7b8a63', metal: '#3a3530', accent: '#c28a4a', rug: '#cbb796', counter: '#e8e1d3', cabinet: '#b78b5d' },
  scandi:     { name: '북유럽',       wood: '#e2cda6', fabric: '#a3a9ad', fabric2: '#e8e4dc', metal: '#2a2a2a', accent: '#d29c62', rug: '#ece8e0', counter: '#f4f2ee', cabinet: '#f0ece4' },
  industrial: { name: '인더스트리얼', wood: '#5e4331', fabric: '#6d4a32', fabric2: '#4a4c4e', metal: '#151617', accent: '#9c6b3c', rug: '#4b4a47', counter: '#55585a', cabinet: '#2c2e30' },
  luxury:     { name: '다크 럭셔리',   wood: '#3a2a20', fabric: '#30363c', fabric2: '#8c7a63', metal: '#b08d57', accent: '#b08d57', rug: '#5c5249', counter: '#2a2826', cabinet: '#3a2a20' },
  resort:     { name: '리조트',       wood: '#9b6c42', fabric: '#efe8d9', fabric2: '#c9a87a', metal: '#7b5a3c', accent: '#c4a174', rug: '#d9caab', counter: '#ede6d8', cabinet: '#a77a4f' },
  minimal:    { name: '미니멀 그레이', wood: '#bfb6a8', fabric: '#9b9a97', fabric2: '#d6d4cf', metal: '#2b2c2e', accent: '#6b6e70', rug: '#c4c1bb', counter: '#e6e4df', cabinet: '#d8d6d1' },
};

const FACING = { n: 0, e: -Math.PI / 2, s: Math.PI, w: Math.PI / 2 };

function makeMats(st) {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
  const woodTex = proceduralTexture('wood', st.wood); woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  const rugTex = proceduralTexture('rug', st.rug);
  return {
    wood: new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.55 }),
    fabric: M(st.fabric, { roughness: 0.95 }), fabric2: M(st.fabric2, { roughness: 0.95 }),
    metal: M(st.metal, { roughness: 0.35, metalness: 0.8 }), accent: M(st.accent, { roughness: 0.5, metalness: 0.3 }),
    rug: new THREE.MeshStandardMaterial({ map: rugTex, roughness: 1 }),
    counter: M(st.counter, { roughness: 0.25 }), cabinet: M(st.cabinet, { roughness: 0.5 }),
    white: M('#f4f3f0', { roughness: 0.9 }), dark: M('#1b1c1e', { roughness: 0.3 }), screen: M('#0e1114', { roughness: 0.15, metalness: 0.4 }),
    pot: M('#8a7f73', { roughness: 0.9 }), leaf: M('#4a6a36', { roughness: 0.9 }), leaf2: M('#5e7f3e', { roughness: 0.9 }),
    shade: new THREE.MeshStandardMaterial({ color: '#f3e9d6', roughness: 0.8, emissive: '#ffd59a', emissiveIntensity: 0 }),
    books: ['#7a3b2e', '#2f4a5e', '#c9a46a', '#d9d4c7', '#3d5a3a', '#8b8f93'].map((c) => M(c)),
  };
}

// ---------- 가구 조각 (앞면이 -z, 즉 방의 facing 쪽) ----------
function rbox(w, h, d, mat, r = 0.04) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)), mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function bx(w, h, d, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const at = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };

function legs(g, w, d, h, mat, inset = 0.05, r = 0.02) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8), mat);
    l.castShadow = true;
    g.add(at(l, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)));
  }
}
function sofa(M, w = 2.2, d = 0.92) {
  const g = new THREE.Group();
  g.add(at(rbox(w, 0.24, d, M.fabric, 0.05), 0, 0.27, 0));
  g.add(at(rbox(w, 0.5, 0.22, M.fabric, 0.07), 0, 0.6, d / 2 - 0.11));
  for (const s of [-1, 1]) g.add(at(rbox(0.18, 0.36, d, M.fabric, 0.06), s * (w / 2 - 0.09), 0.5, 0));
  const n = w > 1.6 ? 3 : 1, cw = (w - 0.4) / n;
  for (let i = 0; i < n; i++) g.add(at(rbox(cw - 0.03, 0.14, d - 0.3, M.fabric, 0.06), -w / 2 + 0.2 + cw * (i + 0.5), 0.46, -0.08));
  for (let i = 0; i < 2; i++) g.add(at(rbox(0.42, 0.36, 0.12, M.fabric2, 0.06), (i ? 1 : -1) * (w / 2 - 0.45), 0.66, d / 2 - 0.3, (i ? -1 : 1) * 0.2));
  legs(g, w, d, 0.15, M.metal, 0.08, 0.018);
  return g;
}
function table(M, w, d, h = 0.74, top = M.wood, legMat = M.metal) {
  const g = new THREE.Group();
  g.add(at(rbox(w, 0.04, d, top, 0.012), 0, h - 0.02, 0));
  legs(g, w, d, h - 0.04, legMat, 0.08, 0.022);
  return g;
}
function chair(M, mat = M.wood) {
  const g = new THREE.Group();
  g.add(at(rbox(0.46, 0.05, 0.46, mat, 0.015), 0, 0.46, 0));
  g.add(at(rbox(0.46, 0.38, 0.04, mat, 0.015), 0, 0.68, 0.21));
  legs(g, 0.42, 0.42, 0.44, M.metal, 0.03, 0.013);
  return g;
}
function stool(M) {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 20), M.wood); s.castShadow = true;
  g.add(at(s, 0, 0.74, 0));
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 8), M.metal); g.add(at(p, 0, 0.36, 0));
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 16), M.metal); g.add(at(b, 0, 0.01, 0));
  return g;
}
function bed(M, w = 1.6, l = 2.1) {
  const g = new THREE.Group();
  g.add(at(rbox(w + 0.1, 0.28, l + 0.05, M.wood, 0.02), 0, 0.14, 0));
  g.add(at(rbox(w, 0.24, l - 0.05, M.white, 0.06), 0, 0.4, 0));
  g.add(at(rbox(w + 0.06, 0.08, l * 0.62, M.fabric, 0.04), 0, 0.53, -l * 0.17));
  for (const s of (w > 1.3 ? [-1, 1] : [0])) g.add(at(rbox(0.6, 0.14, 0.38, M.white, 0.06), s * w * 0.25, 0.58, l / 2 - 0.3));
  g.add(at(rbox(w + 0.2, 1.05, 0.08, M.fabric2, 0.03), 0, 0.53, l / 2 + 0.04));
  return g;
}
function lampShade(M, h, r = 0.18) {
  const s = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r, r * 1.2, 20, 1, true), M.shade);
  s.material.side = THREE.DoubleSide;
  s.position.y = h;
  return s;
}
function nightstand(M) {
  const g = new THREE.Group();
  g.add(at(rbox(0.45, 0.42, 0.42, M.wood, 0.02), 0, 0.21, 0));
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.25, 12), M.accent); g.add(at(base, 0, 0.55, 0));
  g.add(lampShade(M, 0.75, 0.13));
  return g;
}
function wardrobe(M, w) {
  const g = new THREE.Group();
  g.add(at(bx(w, 2.2, 0.6, M.cabinet), 0, 1.1, 0));
  const n = Math.max(2, Math.round(w / 0.5));
  for (let i = 1; i < n; i++) g.add(at(bx(0.006, 2.1, 0.005, M.dark), -w / 2 + (w * i) / n, 1.1, -0.302));
  return g;
}
function counter(M, w, island = false) {
  const g = new THREE.Group();
  const d = island ? 0.95 : 0.62;
  g.add(at(bx(w, 0.86, d - 0.04, M.cabinet), 0, 0.43, 0.02));
  g.add(at(bx(w + 0.02, 0.04, d, M.counter), 0, 0.88, 0));
  if (!island) {
    g.add(at(bx(0.6, 0.02, 0.42, M.dark), -w * 0.2, 0.9, 0));
    g.add(at(bx(0.55, 0.012, 0.45, M.screen), w * 0.25, 0.905, 0));
    const n = Math.max(2, Math.round(w / 0.6));
    for (let i = 1; i < n; i++) g.add(at(bx(0.005, 0.8, 0.005, M.dark), -w / 2 + (w * i) / n, 0.43, -d / 2 + 0.005));
  }
  return g;
}
function upperCab(M, w) { return at(bx(w, 0.7, 0.34, M.cabinet), 0, 1.85, 0.14); }
function shelf(M, w, h = 1.9) {
  const g = new THREE.Group();
  const n = 5;
  for (const s of [-1, 1]) g.add(at(bx(0.03, h, 0.35, M.wood), s * (w / 2 - 0.015), h / 2, 0));
  for (let i = 0; i <= n; i++) g.add(at(bx(w, 0.025, 0.35, M.wood), 0, 0.03 + (i * (h - 0.06)) / n, 0));
  let seed = w * 1000;
  const r = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < n; i++) {
    let x = -w / 2 + 0.06;
    while (x < w / 2 - 0.2) {
      const bw = 0.025 + r() * 0.04, bh = 0.18 + r() * 0.12;
      if (r() < 0.75) g.add(at(bx(bw, bh, 0.22, M.books[Math.floor(r() * M.books.length)]), x + bw / 2, 0.05 + (i * (h - 0.06)) / n + bh / 2, 0));
      x += bw + (r() < 0.15 ? 0.2 : 0.005);
    }
  }
  return g;
}
function rug(M, w, d) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), M.rug);
  m.receiveShadow = true; m.position.y = 0.006;
  return m;
}
function plant(M, h = 1.3) {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.4, 16), M.pot); p.castShadow = true;
  g.add(at(p, 0, 0.2, 0));
  for (let i = 0; i < 6; i++) {
    const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 + (i % 3) * 0.06, 0), i % 2 ? M.leaf : M.leaf2);
    f.castShadow = true;
    const a = i * 1.1;
    g.add(at(f, Math.cos(a) * 0.15, 0.5 + (h - 0.5) * (0.4 + (i / 6) * 0.6), Math.sin(a) * 0.15));
  }
  return g;
}
function floorLamp(M) {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.5, 8), M.metal); g.add(at(p, 0, 0.75, 0));
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 16), M.metal); g.add(at(b, 0, 0.015, 0));
  g.add(lampShade(M, 1.55, 0.2));
  return g;
}
function pendant(M, ceil, drop = 0.9) {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, drop, 4), M.dark); g.add(at(c, 0, ceil - drop / 2, 0));
  const s = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.22, 24, 1, true), M.shade);
  s.material.side = THREE.DoubleSide;
  g.add(at(s, 0, ceil - drop - 0.05, 0));
  return g;
}
function desk(M, w = 1.4) {
  const g = new THREE.Group();
  g.add(table(M, w, 0.7, 0.74));
  g.add(at(bx(0.6, 0.36, 0.02, M.screen), 0, 0.98, 0.18));
  g.add(at(bx(0.04, 0.2, 0.04, M.metal), 0, 0.83, 0.2));
  const c = chair(M, M.fabric2); g.add(at(c, 0, 0, -0.55, Math.PI));
  return g;
}
function lowTable(M) { return table(M, 1.2, 0.8, 0.36, M.wood, M.wood); }
function cushion(M) { return at(rbox(0.55, 0.1, 0.55, M.fabric, 0.05), 0, 0.05, 0); }
function lounger(M) {
  const g = new THREE.Group();
  g.add(at(rbox(0.7, 0.12, 1.9, M.fabric, 0.05), 0, 0.32, 0));
  const back = rbox(0.7, 0.1, 0.7, M.fabric, 0.05); back.rotation.x = -0.9; g.add(at(back, 0, 0.55, 0.75));
  back.rotation.x = 0.9;
  legs(g, 0.6, 1.8, 0.26, M.wood, 0.03, 0.02);
  return g;
}
function umbrella(M) {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.4, 8), M.metal); g.add(at(p, 0, 1.2, 0));
  const c = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.45, 16, 1, true), M.fabric2);
  c.material.side = THREE.DoubleSide; c.castShadow = true;
  g.add(at(c, 0, 2.35, 0));
  return g;
}

// ---------- 방 유형별 배치 (u: 좌우, v: 뒤(-)→앞(+, 창 쪽)) ----------
function layout(type, M, W, D, H) {
  const g = new THREE.Group();
  const put = (o, u, v, ry = 0) => { o.position.x += u; o.position.z += -v; o.rotation.y += ry; g.add(o); return o; };
  const back = -D / 2, front = D / 2, left = -W / 2, right = W / 2;
  if (type === 'living' || type === 'lounge') {
    const sw = Math.min(2.6, W - 1.4);
    put(rug(M, Math.min(W - 0.6, 3.2), Math.min(D - 0.8, 2.4)), 0, back + 1.5);
    put(sofa(M, sw), 0, back + 0.6);
    put(table(M, 1.1, 0.6, 0.38), 0, back + 1.65);
    if (type === 'lounge') { put(sofa(M, 0.85), -0.7, back + 2.6, Math.PI); put(sofa(M, 0.85), 0.7, back + 2.6, Math.PI); }
    else if (W > sw + 1.6) put(sofa(M, 0.85), sw / 2 + 0.75, back + 1.7, Math.PI / 2 + 0.3);
    put(floorLamp(M), left + 0.35, back + 0.35);
    put(plant(M, 1.5), right - 0.4, front - 0.45);
    if (D > 3.2) put(shelf(M, Math.min(1.8, D - 1.6)), left + 0.2, 0, -Math.PI / 2);
    put(pendant(M, H, 0.8), 0, back + 1.65);
  } else if (type === 'dining') {
    const tw = Math.min(2.2, W - 1.4), n = tw > 1.8 ? 3 : 2;
    put(table(M, tw, 0.95), 0, 0);
    for (let i = 0; i < n; i++) {
      const u = -tw / 2 + (tw * (i + 0.5)) / n;
      put(chair(M), u, -0.7); put(chair(M), u, 0.7, Math.PI);
    }
    put(pendant(M, H, 1.1), -tw / 4, 0); put(pendant(M, H, 1.1), tw / 4, 0);
    if (D > 2.8) put(counter(M, Math.min(2.4, W - 0.6)), 0, back + 0.33);
    put(plant(M, 1.2), right - 0.4, front - 0.4);
  } else if (type === 'kitchen') {
    put(counter(M, W - 0.3), 0, back + 0.33);
    if (H > 2.4) put(upperCab(M, W - 0.3), 0, back + 0.33);
    if (D > 3.0 && W > 2.4) {
      const iw = Math.min(2.4, W - 1.6);
      put(counter(M, iw, true), 0, back + 1.9, Math.PI);
      for (let i = 0; i < 3; i++) put(stool(M), -iw / 2 + 0.4 + i * (iw - 0.8) / 2, back + 2.75);
    }
  } else if (type === 'bedroom') {
    const bw = W > 2.6 ? 1.6 : 1.1, bl = 2.1;
    put(rug(M, Math.min(W - 0.4, bw + 1.2), Math.min(D - 0.4, 2.2)), 0, back + 1.3);
    put(bed(M, bw, bl), 0, back + bl / 2 + 0.05, Math.PI);
    if (W > bw + 1.2) { put(nightstand(M), -bw / 2 - 0.35, back + 0.3); put(nightstand(M), bw / 2 + 0.35, back + 0.3); }
    if (D > bl + 1.0) put(wardrobe(M, Math.min(W - 0.4, 2.0)), 0, front - 0.32, Math.PI);
    else if (W > bw + 1.6) put(wardrobe(M, Math.min(D - 0.6, 1.8)), right - 0.32, 0.2, Math.PI / 2);
    put(plant(M, 1.0), left + 0.3, front - 0.3);
  } else if (type === 'office' || type === 'studio') {
    const n = Math.max(1, Math.min(4, Math.floor((W - 0.4) / 1.6)));
    for (let i = 0; i < n; i++) put(desk(M), left + (W / n) * (i + 0.5), front - 0.6, Math.PI);
    put(shelf(M, Math.min(2.4, W - 0.6)), 0, back + 0.2, Math.PI);
    if (D > 3.4) { put(sofa(M, Math.min(1.8, W - 1.6)), 0, back + 1.0); put(table(M, 0.8, 0.5, 0.38), 0, back + 1.9); }
    put(plant(M, 1.4), left + 0.35, back + 0.35); put(plant(M, 1.0), right - 0.35, back + 0.35);
    put(pendant(M, H, 1.0), 0, front - 0.7);
  } else if (type === 'hall') {
    const tw = Math.min(W - 2.0, 4.8), td = 1.2;
    put(table(M, tw, td), 0, 0);
    const n = Math.max(2, Math.floor(tw / 0.75));
    for (let i = 0; i < n; i++) { const u = -tw / 2 + (tw * (i + 0.5)) / n; put(chair(M, M.fabric2), u, -td / 2 - 0.35); put(chair(M, M.fabric2), u, td / 2 + 0.35, Math.PI); }
    put(chair(M, M.fabric2), -tw / 2 - 0.45, 0, -Math.PI / 2); put(chair(M, M.fabric2), tw / 2 + 0.45, 0, Math.PI / 2);
    put(plant(M, 1.6), left + 0.4, front - 0.4); put(plant(M, 1.6), right - 0.4, front - 0.4);
    put(shelf(M, Math.min(3, W - 1)), 0, back + 0.2, Math.PI);
    for (const u of [-tw / 3, 0, tw / 3]) put(pendant(M, H, 1.2), u, 0);
  } else if (type === 'tearoom') {
    put(rug(M, Math.min(W - 0.4, 2.4), Math.min(D - 0.4, 1.8)), 0, 0);
    put(lowTable(M), 0, 0);
    for (const [u, v] of [[-0.85, 0], [0.85, 0], [0, -0.65], [0, 0.65]]) put(cushion(M), u, v);
    put(at(bx(Math.min(1.8, W - 0.6), 0.5, 0.35, M.wood), 0, 0.25, 0), 0, back + 0.2);
    put(plant(M, 0.8), right - 0.35, back + 0.35);
    put(pendant(M, H, 1.3), 0, 0);
  } else if (type === 'deck') {
    put(table(M, 1.4, 0.8, 0.72, M.wood, M.wood), 0, 0.2);
    put(chair(M), -0.4, -0.35); put(chair(M), 0.4, -0.35); put(chair(M), -0.4, 0.75, Math.PI); put(chair(M), 0.4, 0.75, Math.PI);
    if (W > 4.5 || D > 4.5) { put(lounger(M), right - 0.6, back + 1.1); put(umbrella(M), right - 1.5, back + 1.2); }
    put(plant(M, 0.9), left + 0.35, back + 0.35);
  }
  return g;
}

const texCache = new Map();
function loadTex(src, baseUrl) {
  const url = new URL(src, baseUrl).href;
  const t = (texCache.get(url) || (() => { const x = new THREE.TextureLoader().load(url); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; texCache.set(url, x); return x; })()).clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}
function roomMats(M, st, look, baseUrl) {
  const RM = { ...M };
  const set = (k, hex) => { RM[k] = M[k].clone(); RM[k].color = new THREE.Color(hex); };
  for (const [k, hex] of Object.entries(look.colors || {})) {
    if (!M[k] || Array.isArray(M[k])) continue;
    if (k === 'wood') { // 나뭇결 무늬는 두고 색만: 목표색 / 기본 나무색
      RM.wood = M.wood.clone(); const a = new THREE.Color(hex), b = new THREE.Color(st.wood);
      RM.wood.color = new THREE.Color(Math.min(1.6, a.r / Math.max(b.r, 0.05)), Math.min(1.6, a.g / Math.max(b.g, 0.05)), Math.min(1.6, a.b / Math.max(b.b, 0.05)));
    } else set(k, hex);
  }
  if (look.rug) { RM.rug = M.rug.clone(); RM.rug.map = loadTex(look.rug.src, baseUrl); RM.rug.color = new THREE.Color('#ffffff'); }
  return RM;
}
// 동·층별 바닥 마감을 사진에서 뽑은 바닥 질감으로 (style이 photo가 아니면 원래대로)
export function applyFloorLooks(model, styleId, version, baseUrl = location.href) {
  const photo = INTERIOR_STYLES[styleId]?.photo;
  model.buildings.forEach((b) => {
    b.floors.forEach((f, fi) => {
      const look = photo && (b.spec.rooms || []).filter((r) => (r.floor ?? 0) === fi && r.type !== 'deck').map((r) => r.looks?.[version]?.floor).find(Boolean);
      f.traverse((o) => {
        if (o.name !== 'floorFinish') return;
        o.userData.origMat ??= o.material;
        if (!look) { o.material = o.userData.origMat; return; }
        const t = loadTex(look.src, baseUrl); t.repeat.set(1 / look.size, 1 / look.size);
        o.material = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
      });
    });
  });
}

export function buildInterior(model, styleId, version = 'v1', baseUrl = location.href) {
  const st = INTERIOR_STYLES[styleId] || INTERIOR_STYLES.modern;
  const M = makeMats(st);
  const groups = [], lights = [], rooms = [];
  model.buildings.forEach((b) => {
    for (const r of b.spec.rooms || []) {
      const f = b.floors[r.floor ?? 0], fs = b.spec.floors[r.floor ?? 0];
      if (!f) continue;
      const [x0, y0, x1, y1] = r.rect;
      const ns = (r.facing || 'n') === 'n' || r.facing === 's';
      const W = ns ? x1 - x0 : y1 - y0, D = ns ? y1 - y0 : x1 - x0;
      const slab = fs.slab ?? 0.25, H = r.ceiling ?? fs.height - slab - 0.02;
      // 실사 사진에서 뽑은 재질(색·바닥·깔개)을 이 방 가구에만 적용
      const look = st.photo ? (r.looks?.[version] || Object.values(r.looks || {})[0]) : null;
      const RM = look ? roomMats(M, st, look, baseUrl) : M;
      const g = layout(r.type, RM, W, D, H);
      if (look?.rug) {
        g.traverse((o) => { if (o.isMesh && o.material === RM.rug) {
          const t = RM.rug.map; const p = o.geometry.parameters;
          t.repeat.set(p.width / look.rug.size, p.depth / look.rug.size);
        } });
      }
      const fl = r.type === 'deck' ? look?.floor : look?.roomFloor;
      if (fl) { // 방 크기만큼 그 방 사진의 바닥을 깖 (데크는 데크 바닥)
        const t = loadTex(fl.src, baseUrl); t.repeat.set(W / fl.size, D / fl.size);
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: t, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
        pl.rotation.x = -Math.PI / 2; pl.position.y = 0.002; pl.receiveShadow = true; g.add(pl);
      }
      g.position.set((x0 + x1) / 2, slab + 0.008, -(y0 + y1) / 2);
      g.rotation.y = FACING[r.facing || 'n'];
      g.name = `interior:${r.name}`;
      f.add(g);
      groups.push(g);
      if (r.type !== 'deck') {
        const L = new THREE.PointLight(0xffd6a0, 0, Math.max(W, D) * 2.2, 1.6);
        L.position.set(0, H - 0.35, 0);
        L.userData.power = 2.5 + W * D * 0.3;
        L.visible = false;
        g.add(L);
        lights.push(L);
      }
      rooms.push({ name: r.name, type: r.type, group: g, W, D, H, building: b.name, floor: r.floor ?? 0, code: r.code, photos: r.photos || {} });
    }
  });
  return {
    groups, lights, rooms, materials: M,
    setVisible: (v) => groups.forEach((g) => { g.visible = v; }),
    setNight: (on) => {
      lights.forEach((l) => { l.visible = on; l.intensity = on ? l.userData.power : 0; });
      M.shade.emissiveIntensity = on ? 2.2 : 0;
    },
    dispose: () => {
      groups.forEach((g) => { g.parent?.remove(g); g.traverse((o) => o.geometry?.dispose()); });
      Object.values(M).flat().forEach((m) => { m.map?.dispose?.(); m.dispose?.(); });
    },
  };
}

// 방 안에서 창 쪽을 바라보는 시점 (월드 좌표)
// 추가 시점 (실사 사진 여러 장으로 투사할 때 사용)
//  back: 기본 시점의 반대편에서 되돌아보기 (같은 화각 74°)
//  top : 지붕·천장을 걷어낸 상태로 방 위에서 비스듬히 내려다보기 (화각 55°)
export const ROOM_VIEWS = { main: { fov: 74 }, back: { fov: 74 }, top: { fov: 55, cut: true } };
export function roomViewAlt(room, kind = 'main') {
  if (kind === 'main') return { ...roomView(room), fov: 74 };
  const g = room.group; g.updateWorldMatrix(true, false);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const { eye, tgt } = roomView(room);
  const le = eye.clone().applyMatrix4(inv), lt = tgt.clone().applyMatrix4(inv);
  if (kind === 'back') {
    return { eye: g.localToWorld(new THREE.Vector3(-le.x, le.y, -le.z)), tgt: g.localToWorld(new THREE.Vector3(-lt.x, lt.y, -lt.z)), fov: 74 };
  }
  const m = Math.max(room.W, room.D);
  const dir = new THREE.Vector3(le.x, 0, le.z); if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1); dir.normalize();
  const e = dir.multiplyScalar(m * 0.55); e.y = room.H + m * 0.95;
  return { eye: g.localToWorld(e), tgt: g.localToWorld(new THREE.Vector3(0, 0.3, 0)), fov: 55 };
}

export function roomView(room) {
  const g = room.group;
  g.updateWorldMatrix(true, false);
  // 침실은 창가 모서리에서 침대 쪽으로, 나머지는 방 뒤쪽에서 창 쪽으로
  const fromWindow = room.type === 'bedroom';
  const eye = fromWindow
    ? g.localToWorld(new THREE.Vector3(room.W / 2 - 0.55, 1.5, -room.D / 2 + 0.6))
    : g.localToWorld(new THREE.Vector3(room.W * 0.22, 1.45, room.D / 2 - 0.3));
  const tgt = fromWindow
    ? g.localToWorld(new THREE.Vector3(-room.W * 0.15, 0.9, room.D / 2))
    : g.localToWorld(new THREE.Vector3(-room.W * 0.1, 1.15, -room.D / 2));
  return { eye, tgt };
}
