// finishes.js — 마감재 프리셋과 동별 적용
import * as THREE from 'three';
import { proceduralTexture } from './building.js';

// tile: 텍스처 1장이 덮는 실제 크기(m) [가로, 세로]
export const FINISHES = {
  wall: {
    label: '외벽',
    options: [
      { id: 'photo-stucco', name: '실사 사진 · 백색 스타코', image: 'projects/gangjeong-2877-1/tex/ext_stucco.jpg', tile: [1.6, 1.6], roughness: 0.93, bump: 0.25 },
      { id: 'stucco-white', name: '백색 외단열 스타코 (도면)', color: '#efede6', pattern: 'plaster', tile: [2, 2], roughness: 0.92, bump: 0.3 },
      { id: 'stucco-grey', name: '회색 스타코', color: '#b8b6b0', pattern: 'plaster', tile: [2, 2], roughness: 0.92, bump: 0.3 },
      { id: 'basalt', name: '제주 현무암 판석', color: '#837f78', pattern: 'basalt', tile: [1.2, 1.2], roughness: 0.95, bump: 1.4 },
      { id: 'concrete', name: '노출콘크리트', color: '#aeada7', pattern: 'concrete', tile: [1.8, 0.9], roughness: 0.85, bump: 0.6 },
      { id: 'brick-red', name: '적벽돌', color: '#8c5641', pattern: 'brick', tile: [0.4, 0.6], roughness: 0.9, bump: 1.2 },
      { id: 'brick-dark', name: '고벽돌 (다크)', color: '#6a564b', pattern: 'brick', tile: [0.4, 0.6], roughness: 0.9, bump: 1.2 },
      { id: 'brick-white', name: '백고벽돌', color: '#ddd6c8', pattern: 'brick', tile: [0.4, 0.6], roughness: 0.9, bump: 1.0 },
      { id: 'wood-siding', name: '목재 사이딩', color: '#9b7652', pattern: 'siding', tile: [1.2, 1.2], roughness: 0.75, bump: 0.8 },
      { id: 'charred-wood', name: '탄화목 사이딩', color: '#4a403a', pattern: 'siding', tile: [1.2, 1.2], roughness: 0.8, bump: 0.8 },
      { id: 'zinc', name: '징크 판넬', color: '#6f7478', pattern: 'seam', tile: [3.2, 3.2], roughness: 0.45, metalness: 0.55, bump: 0.6 },
      { id: 'corten', name: '코르텐강', color: '#8a4b2c', pattern: 'panel', tile: [1.2, 2.4], roughness: 0.85, metalness: 0.2, bump: 0.4 },
    ],
  },
  roof: {
    label: '지붕재',
    options: [
      { id: 'photo', name: '실사 사진 · 회색 골강판', color: '#c4c4c2', pattern: 'seam', tile: [1.6, 1.6], roughness: 0.45, metalness: 0.45, bump: 0.5 },
      { id: 'membrane', name: '옥상 방수 (회색)', color: '#9a9d98', roughness: 0.8 },
      { id: 'zinc', name: '징크 스탠딩심', color: '#5d6266', pattern: 'seam', tile: [3.2, 3.2], roughness: 0.4, metalness: 0.6, bump: 0.6 },
      { id: 'slate', name: '슬레이트 기와', color: '#4a4d52', pattern: 'rooftile', tile: [2.4, 2.4], roughness: 0.7, bump: 1.0 },
      { id: 'orange-tile', name: '오렌지 기와 (제주풍)', color: '#c0602f', pattern: 'rooftile', tile: [2.4, 2.4], roughness: 0.65, bump: 1.0 },
      { id: 'copper', name: '동판 (녹청)', color: '#6f9a88', pattern: 'seam', tile: [3.2, 3.2], roughness: 0.55, metalness: 0.4, bump: 0.5 },
    ],
  },
  frame: {
    label: '창틀',
    options: [
      { id: 'darkgrey', name: '다크그레이 알루미늄', color: '#33363a', roughness: 0.35, metalness: 0.5 },
      { id: 'black', name: '블랙', color: '#18191b', roughness: 0.4, metalness: 0.4 },
      { id: 'white', name: '화이트', color: '#e8e8e5', roughness: 0.45, metalness: 0.2 },
      { id: 'silver', name: '실버', color: '#b4b7ba', roughness: 0.28, metalness: 0.85 },
      { id: 'wood', name: '우드', color: '#8a6440', roughness: 0.6, metalness: 0 },
    ],
  },
  glass: {
    label: '유리',
    options: [
      { id: 'clear', name: '투명 복층유리', color: '#8fa9b8', opacity: 0.38 },
      { id: 'lowe', name: '로이 (청회색)', color: '#5e7d8f', opacity: 0.55 },
      { id: 'bronze', name: '브론즈', color: '#7a6450', opacity: 0.55 },
      { id: 'mirror', name: '반사유리', color: '#9fb1bd', opacity: 0.85, metalness: 0.9, roughness: 0.02 },
    ],
  },
  door: {
    label: '출입문 재질',
    options: [
      { id: 'walnut', name: '월넛 원목', color: '#4f3a2b', pattern: 'woodpanel', tile: [1.0, 2.2], roughness: 0.6, bump: 0.4 },
      { id: 'oak', name: '오크 원목', color: '#b08a5f', pattern: 'woodpanel', tile: [1.0, 2.2], roughness: 0.6, bump: 0.4 },
      { id: 'steel', name: '블랙 스틸', color: '#222426', roughness: 0.4, metalness: 0.7 },
      { id: 'white', name: '화이트 도장', color: '#ecebe7', roughness: 0.5 },
    ],
  },
  deck: {
    label: '데크·테라스',
    options: [
      { id: 'photo', name: '실사 사진 · 짙은 목재 데크', color: '#705445', pattern: 'wood', tile: [1.2, 1.2], roughness: 0.75, bump: 0.6 },
      { id: 'wood', name: '목재 데크 (기본)', color: '#a07a55', pattern: 'wood', tile: [1.2, 1.2], roughness: 0.8, bump: 0.6 },
      { id: 'charred', name: '탄화목 데크', color: '#5b4333', pattern: 'wood', tile: [1.2, 1.2], roughness: 0.8, bump: 0.6 },
      { id: 'basalt', name: '현무암 판석', color: '#64615c', pattern: 'basalt', tile: [1.2, 1.2], roughness: 0.95, bump: 1.2 },
      { id: 'tile', name: '포셀린 타일', color: '#c9c3b8', pattern: 'tile', tile: [2.4, 2.4], roughness: 0.6, bump: 0.4 },
      { id: 'concrete', name: '콘크리트', color: '#b3b0a8', pattern: 'concrete', tile: [1.8, 0.9], roughness: 0.9, bump: 0.4 },
    ],
  },
  floor: {
    label: '바닥재', interior: true,
    options: [
      { id: 'oak', name: '원목 마루 (오크)', color: '#c9a77c', pattern: 'wood', tile: [1.2, 1.2], roughness: 0.5, bump: 0.3 },
      { id: 'oak-light', name: '밝은 원목 마루', color: '#e0c9a3', pattern: 'wood', tile: [1.2, 1.2], roughness: 0.5, bump: 0.3 },
      { id: 'walnut', name: '월넛 마루', color: '#6e4a33', pattern: 'wood', tile: [1.2, 1.2], roughness: 0.45, bump: 0.3 },
      { id: 'herringbone', name: '헤링본 마루', color: '#b48a5e', pattern: 'herringbone', tile: [1.6, 1.6], roughness: 0.45, bump: 0.4 },
      { id: 'tile', name: '포셀린 타일', color: '#d6d1c8', pattern: 'tile', tile: [2.4, 2.4], roughness: 0.3, bump: 0.3 },
      { id: 'concrete', name: '폴리싱 콘크리트', color: '#a9a7a1', pattern: 'concrete', tile: [3.6, 1.8], roughness: 0.3, bump: 0.2 },
      { id: 'terrazzo', name: '테라조', color: '#d9d4cb', pattern: 'terrazzo', tile: [1.5, 1.5], roughness: 0.3, bump: 0.2 },
    ],
  },
  interior: {
    label: '실내 벽', interior: true,
    options: [
      { id: 'white', name: '화이트 페인트', color: '#f1efea', roughness: 0.9 },
      { id: 'warmgrey', name: '웜그레이', color: '#cbc4b8', roughness: 0.9 },
      { id: 'lime', name: '라임 플라스터', color: '#e3d8c4', pattern: 'plaster', tile: [2, 2], roughness: 0.95, bump: 0.3 },
      { id: 'woodpanel', name: '우드 월패널', color: '#a98259', pattern: 'woodpanel', tile: [1.0, 2.0], roughness: 0.7, bump: 0.4 },
      { id: 'concrete', name: '노출콘크리트', color: '#b0aea8', pattern: 'concrete', tile: [1.8, 0.9], roughness: 0.85, bump: 0.5 },
      { id: 'dark', name: '차콜 페인트', color: '#45423f', roughness: 0.85 },
    ],
  },
};

const texCache = new Map();
const imgLoader = new THREE.TextureLoader();
function texFor(o) {
  if (o.image) {
    if (!texCache.has(o.image)) { const t0 = imgLoader.load(new URL(o.image, document.baseURI).href); t0.colorSpace = THREE.SRGBColorSpace; texCache.set(o.image, t0); }
    const t = texCache.get(o.image).clone(); t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / o.tile[0], 1 / o.tile[1]); t.anisotropy = 8;
    return t;
  }
  const key = `${o.pattern}|${o.color}`;
  if (!texCache.has(key)) texCache.set(key, proceduralTexture(o.pattern, o.color));
  const t = texCache.get(key).clone();
  t.needsUpdate = true;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / o.tile[0], 1 / o.tile[1]);
  t.anisotropy = 8;
  return t;
}

export function applyFinish(mat, o) {
  if (o.pattern || o.image) {
    const t = texFor(o);
    mat.map = t;
    mat.bumpMap = t;
    mat.bumpScale = o.bump ?? 0.5;
    mat.color.set('#ffffff');
  } else {
    mat.map = null;
    mat.bumpMap = null;
    mat.color.set(o.color);
  }
  if (o.roughness != null) mat.roughness = o.roughness;
  mat.metalness = o.metalness ?? 0;
  if (o.opacity != null) mat.opacity = o.opacity;
  mat.needsUpdate = true;
}

function swap(root, from, to) {
  root.traverse((o) => {
    if (!o.material) return;
    if (Array.isArray(o.material)) o.material = o.material.map((m) => (m === from ? to : m));
    else if (o.material === from) o.material = to;
  });
}

// 동별로 재질을 분리해 적용할 수 있게 관리
export function createFinishManager(model) {
  const base = model.materials;
  const perBuilding = new Map(); // `${bi}:${slot}` -> material
  const state = {}; // `${bi|all}:${slot}` -> option id

  function setAll(slot, opt) {
    // 개별 지정된 재질을 원래 공용 재질로 되돌림
    model.buildings.forEach((b, bi) => {
      const k = `${bi}:${slot}`, m = perBuilding.get(k);
      if (!m) return;
      swap(b.group, m, base[slot]);
      perBuilding.delete(k);
      delete state[k];
    });
    applyFinish(base[slot], opt);
    state[`all:${slot}`] = opt.id;
  }
  function setOne(bi, slot, opt) {
    const k = `${bi}:${slot}`;
    let m = perBuilding.get(k);
    if (!m) {
      m = base[slot].clone();
      perBuilding.set(k, m);
      swap(model.buildings[bi].group, base[slot], m);
    }
    applyFinish(m, opt);
    state[k] = opt.id;
  }
  return {
    set(target, slot, id) {
      const opt = FINISHES[slot].options.find((o) => o.id === id);
      if (!opt) return;
      target === 'all' ? setAll(slot, opt) : setOne(+target, slot, opt);
    },
    current(target, slot) {
      return state[`${target}:${slot}`] ?? state[`all:${slot}`] ?? FINISHES[slot].options[0].id;
    },
    state,
  };
}
