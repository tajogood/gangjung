// design.js — 설계 변형(지붕·창호·출입문)과 테마 프리셋
// 원본 spec 은 그대로 두고, 상태에 따라 변형한 사본으로 다시 짓는다.

export const DESIGN_OPTIONS = {
  roof: {
    label: '지붕 형태',
    options: [
      { id: 'plan', name: '평지붕 (도면)' },
      { id: 'gable', name: '박공지붕 35°', type: 'gable', pitch: 35 },
      { id: 'gable-low', name: '완경사 박공 20°', type: 'gable', pitch: 20 },
      { id: 'shed', name: '외쪽지붕', type: 'shed', pitch: 12 },
    ],
  },
  window: {
    label: '창 형태',
    options: [
      { id: 'plan', name: '도면 그대로' },
      { id: 'full', name: '전면창 (바닥~천장)' },
      { id: 'wide', name: '와이드 가로창' },
      { id: 'slit', name: '세로 슬릿창' },
      { id: 'punch', name: '작은 펀칭창' },
    ],
  },
  frame: {
    label: '창호 방식',
    options: [
      { id: 'plan', name: '도면 그대로' },
      { id: 'slim', name: '슬림 프레임' },
      { id: 'frameless', name: '프레임리스 통유리' },
      { id: 'folding', name: '폴딩도어 (대형 개구부)' },
      { id: 'grid', name: '격자 창호' },
    ],
  },
  door: {
    label: '출입문',
    options: [
      { id: 'plan', name: '도면 그대로' },
      { id: 'glass', name: '유리문' },
      { id: 'solid', name: '판넬문' },
    ],
  },
};

// 테마: 설계 + 외장 + 인테리어 묶음
export const THEMES = [
  { id: 'plan', name: '도면 원안 · 모던 화이트',
    design: { roof: 'plan', window: 'plan', frame: 'plan', door: 'plan' },
    finishes: { wall: 'stucco-white', roof: 'membrane', frame: 'darkgrey', glass: 'clear', door: 'walnut', deck: 'wood', floor: 'oak', interior: 'white' },
    interior: 'modern' },
  { id: 'resort', name: '제주 리조트 · 전면창',
    design: { roof: 'plan', window: 'full', frame: 'slim', door: 'glass' },
    finishes: { wall: 'stucco-white', roof: 'membrane', frame: 'white', glass: 'lowe', door: 'oak', deck: 'wood', floor: 'tile', interior: 'lime' },
    interior: 'resort' },
  { id: 'jeju-stone', name: '제주 돌집 모던',
    design: { roof: 'gable-low', window: 'plan', frame: 'plan', door: 'solid' },
    finishes: { wall: 'basalt', roof: 'slate', frame: 'wood', glass: 'clear', door: 'walnut', deck: 'basalt', floor: 'oak', interior: 'lime' },
    interior: 'natural' },
  { id: 'scandi', name: '북유럽 박공',
    design: { roof: 'gable', window: 'wide', frame: 'slim', door: 'solid' },
    finishes: { wall: 'stucco-white', roof: 'zinc', frame: 'black', glass: 'clear', door: 'oak', deck: 'wood', floor: 'oak-light', interior: 'white' },
    interior: 'scandi' },
  { id: 'industrial', name: '인더스트리얼 · 노출콘크리트',
    design: { roof: 'plan', window: 'plan', frame: 'grid', door: 'glass' },
    finishes: { wall: 'concrete', roof: 'membrane', frame: 'black', glass: 'clear', door: 'steel', deck: 'concrete', floor: 'concrete', interior: 'concrete' },
    interior: 'industrial' },
  { id: 'black', name: '블랙 모던 · 탄화목',
    design: { roof: 'plan', window: 'full', frame: 'frameless', door: 'solid' },
    finishes: { wall: 'charred-wood', roof: 'membrane', frame: 'black', glass: 'lowe', door: 'steel', deck: 'charred', floor: 'herringbone', interior: 'warmgrey' },
    interior: 'luxury' },
  { id: 'shed', name: '외쪽지붕 · 징크',
    design: { roof: 'shed', window: 'wide', frame: 'slim', door: 'plan' },
    finishes: { wall: 'stucco-grey', roof: 'zinc', frame: 'darkgrey', glass: 'clear', door: 'oak', deck: 'wood', floor: 'terrazzo', interior: 'white' },
    interior: 'minimal' },
  { id: 'brick', name: '클래식 벽돌 · 오렌지 기와',
    design: { roof: 'gable-low', window: 'plan', frame: 'grid', door: 'solid' },
    finishes: { wall: 'brick-red', roof: 'orange-tile', frame: 'white', glass: 'clear', door: 'walnut', deck: 'tile', floor: 'herringbone', interior: 'white' },
    interior: 'natural' },
];

const clone = (o) => JSON.parse(JSON.stringify(o));
const opt = (key, id) => DESIGN_OPTIONS[key].options.find((o) => o.id === id) || DESIGN_OPTIONS[key].options[0];

function transformBuilding(b, d) {
  b = clone(b);
  const ext = (w) => (w.thickness ?? 0.2) >= 0.25 && !w.interior;
  const lastFloor = b.floors[b.floors.length - 1];
  for (const f of b.floors) {
    const H = f.height - (f.slab ?? 0.25);
    for (const w of f.walls || []) {
      if (!w.openings?.length) continue;
      const L = Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]);
      const orig = w.openings.map((o) => ({ a: o.offset ?? (L - o.width) / 2, b: (o.offset ?? (L - o.width) / 2) + o.width }));
      w.openings.forEach((o, i) => {
        if (o.offset == null) o.offset = (L - o.width) / 2;
        const big = o.type === 'window' && (o.sill ?? 0.9) < 0.15;
        let newW = o.width;
        if (o.type === 'door') {
          if (d.door === 'glass') o.glass = true;
          if (d.door === 'solid') o.glass = false;
        }
        if (o.type === 'window' && ext(w)) {
          if (d.window === 'full') { if (!big) newW = o.width * 1.25; o.sill = 0.04; o.height = H - 0.3; }
          if (d.window === 'wide' && !big) newW = o.width * 1.7;
          if (d.window === 'slit' && !big) { newW = 0.55; o.sill = 0.25; o.height = H - 0.6; }
          if (d.window === 'punch' && !big) { newW = Math.min(o.width, 1.0) * 0.85; o.sill = 1.1; o.height = Math.min(1.0, H - 1.4); }
        }
        if (o.type === 'window') {
          delete o.frameWidth;
          if (d.frame === 'slim') { o.frameWidth = 0.035; o.mullions = big ? Math.max(0, Math.round(newW / 2.4) - 1) : 0; delete o.transom; }
          if (d.frame === 'frameless') { o.frameWidth = 0.012; o.mullions = 0; delete o.transom; }
          if (d.frame === 'grid') { o.mullions = Math.max(1, Math.round(newW / 0.7) - 1); o.transom = 0.72; }
          if (d.frame === 'folding' && (big || o.sill < 0.15) && newW > 1.8) { o.mullions = Math.round(newW / 0.85) - 1; o.frameWidth = 0.05; delete o.transom; }
        }
        // 이웃 개구부·벽 끝과 겹치지 않게 폭 제한 (중심 유지)
        const c = o.offset + o.width / 2;
        const lo = i > 0 ? orig[i - 1].b + 0.25 : 0.3, hi = i < orig.length - 1 ? orig[i + 1].a - 0.25 : L - 0.3;
        newW = Math.max(0.4, Math.min(newW, 2 * Math.min(c - lo, hi - c)));
        o.width = newW; o.offset = c - newW / 2;
        if (o.sill + o.height > H - 0.05) o.height = H - 0.05 - o.sill;
      });
    }
  }
  const r = opt('roof', d.roof);
  if (r.type) {
    for (const f of b.floors) f.extras = (f.extras || []).filter((e) => e.role !== 'roof');
    const pts = lastFloor.walls.filter(ext).flatMap((w) => [w.from, w.to]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), e = 0.15;
    const x0 = Math.min(...xs) - e, x1 = Math.max(...xs) + e, y0 = Math.min(...ys) - e, y1 = Math.max(...ys) + e;
    b.roof = { type: r.type, pitch: r.pitch, overhang: 0.45, thickness: 0.18, material: 'roof', high: 'north',
      outline: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] };
  }
  return b;
}

// state: { 'all:roof': 'gable', '2:window': 'full', ... }
export function applyDesign(spec, state) {
  const s = clone(spec);
  const resolve = (bi, key) => state[`${bi}:${key}`] ?? state[`all:${key}`] ?? 'plan';
  s.buildings = (spec.buildings || [spec]).map((b, bi) =>
    transformBuilding(b, { roof: resolve(bi, 'roof'), window: resolve(bi, 'window'), frame: resolve(bi, 'frame'), door: resolve(bi, 'door') }));
  return s;
}
