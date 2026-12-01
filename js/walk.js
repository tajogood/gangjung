// walk.js — 캐릭터로 걸어 다니며 보기 (3인칭 / 1인칭)
// 키보드(WASD·방향키, Shift 달리기, V 시점, Esc 나가기), 마우스·손가락 드래그로 둘러보기,
// 휴대폰은 왼쪽 아래 조이스틱으로 이동. 벽·가구에 부딪히고, 문과 바닥까지 내려온 창은 지나갈 수 있음.
// 계단은 한 칸씩(최대 45cm) 올라가고, 카메라는 벽에 가리지 않게 캐릭터 쪽으로 당겨짐.
import * as THREE from 'three';

const R = 0.28, STEP = 0.45, EYE = 1.6, WALK = 1.6, RUN = 3.6;

function makeAvatar() {
  const g = new THREE.Group(); g.name = 'avatar';
  const skin = new THREE.MeshStandardMaterial({ color: '#e3b896', roughness: 0.7 });
  const shirt = new THREE.MeshStandardMaterial({ color: '#2f4a6b', roughness: 0.8 });
  const pants = new THREE.MeshStandardMaterial({ color: '#d9cbb3', roughness: 0.85 });
  const shoe = new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.6 });
  const hair = new THREE.MeshStandardMaterial({ color: '#2b2118', roughness: 0.9 });
  const mk = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m; };
  const torso = mk(new THREE.CapsuleGeometry(0.19, 0.42, 4, 12), shirt, 0, 1.18, 0); torso.scale.z = 0.7; g.add(torso);
  const head = mk(new THREE.SphereGeometry(0.13, 20, 16), skin, 0, 1.62, 0); g.add(head);
  const hr = mk(new THREE.SphereGeometry(0.138, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, 1.635, 0.012); g.add(hr);
  const back = mk(new THREE.SphereGeometry(0.132, 16, 12, 0, Math.PI, 0, Math.PI * 0.8), hair, 0, 1.6, 0.02); back.rotation.y = Math.PI / 2 * 0; g.add(back); back.rotation.x = 0; back.scale.set(1, 1, 1);
  back.rotation.y = 0; back.position.z = 0.025; // 뒤통수 머리카락 (앞은 -z)
  const eyeM = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.4 });
  for (const sx of [-0.045, 0.045]) g.add(mk(new THREE.SphereGeometry(0.016, 8, 6), eyeM, sx, 1.635, -0.122));
  g.add(mk(new THREE.BoxGeometry(0.05, 0.012, 0.01), new THREE.MeshStandardMaterial({ color: '#b5705f' }), 0, 1.575, -0.125));
  const limb = (mat, len, rad) => { const p = new THREE.Group(); const m = mk(new THREE.CapsuleGeometry(rad, len, 4, 8), mat, 0, -len / 2 - rad, 0); p.add(m); return p; };
  const legL = limb(pants, 0.62, 0.075), legR = limb(pants, 0.62, 0.075);
  legL.position.set(-0.1, 0.86, 0); legR.position.set(0.1, 0.86, 0);
  [legL, legR].forEach((l) => { const f = mk(new THREE.BoxGeometry(0.11, 0.07, 0.24), shoe, 0, -0.8, -0.05); l.add(f); g.add(l); });
  const armL = limb(shirt, 0.48, 0.06), armR = limb(shirt, 0.48, 0.06);
  armL.position.set(-0.26, 1.42, 0); armR.position.set(0.26, 1.42, 0);
  [armL, armR].forEach((a) => { a.add(mk(new THREE.SphereGeometry(0.055, 10, 8), skin, 0, -0.66, 0)); g.add(a); });
  g.userData = { legL, legR, armL, armR };
  return g;
}

export function createWalker({ scene, camera, canvas, model, interior, land, onExit }) {
  const avatar = makeAvatar(); avatar.visible = false; scene.add(avatar);
  const pos = new THREE.Vector3(), vel = new THREE.Vector3();
  let yaw = 0, pitch = -0.12, dist = 2.6, firstPerson = false, active = false, phase = 0, vy = 0;
  const keys = new Set(); const joy = { x: 0, y: 0 };
  const ray = new THREE.Raycaster();
  // 충돌 대상: 건물(지나갈 수 있는 문·창 제외) + 가구. 바닥 찾기: 건물 전체(가구 제외)
  let solids = [], grounds = [], camBlock = [], furnBoxes = [];
  function collect() {
    solids = []; grounds = []; camBlock = []; furnBoxes = [];
    const furn = new Set(); interior?.groups.forEach((g) => g.traverse((o) => furn.add(o)));
    // 가구는 하나하나(소파·테이블·의자…)를 상자로 막음 (상판이 얇아도 통째로)
    // 방이 비스듬히 놓인 동도 있어서, 상자는 방 기준 좌표로 저장하고 점을 방 좌표로 바꿔 검사
    interior?.groups.forEach((g) => {
      g.updateWorldMatrix(true, true);
      const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), m = new THREE.Matrix4();
      g.children.forEach((it) => {
        if (it.isLight) return;
        const b = new THREE.Box3();
        it.traverse((o) => { if (o.isMesh && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld))); } });
        if (b.isEmpty() || b.max.y - b.min.y < 0.2) return;
        furnBoxes.push({ b, inv });
      });
    });
    model.root.traverse((o) => {
      if (!o.isMesh || o.userData.isProj || !o.geometry) return;
      const box = new THREE.Box3().setFromObject(o);
      const e = { o, box };
      const thin = box.max.y - box.min.y < 0.05;
      if (furn.has(o)) return;
      grounds.push(e);
      if (!o.userData.passable && !thin) solids.push(e);
      if (!o.userData.glass) camBlock.push(e);
    });
  }
  const near = (list, p, r) => list.filter((e) => e.o.visible !== false && e.box.distanceToPoint(p) < r).map((e) => e.o);
  const visibleChain = (o) => { while (o) { if (!o.visible) return false; o = o.parent; } return true; };

  function groundAt(x, y, z) {
    const o = new THREE.Vector3(x, y + STEP, z);
    ray.set(o, new THREE.Vector3(0, -1, 0)); ray.far = 30;
    const hits = ray.intersectObjects(near(grounds, o, 1.5).filter(visibleChain), false);
    let gy = land ? land.heightAt(x, z) : 0;
    for (const h of hits) { if (h.point.y > gy) gy = h.point.y; break; }
    return gy;
  }

  const _p = new THREE.Vector3();
  const inFurn = (x, y, z) => furnBoxes.some(({ b, inv }) => {
    _p.set(x, y, z).applyMatrix4(inv); // 방 바닥 기준
    return b.min.y < _p.y + 1.5 && b.max.y > _p.y + 0.12 && _p.x > b.min.x - R && _p.x < b.max.x + R && _p.z > b.min.z - R && _p.z < b.max.z + R;
  });
  const hitsFurn = (x, z) => inFurn(x, pos.y, z);
  function moveWithCollision(delta) {
    // 가구: 축별로 나눠 움직여서 막히면 옆으로 미끄러지기
    const inside = hitsFurn(pos.x, pos.z); // 이미 겹쳐 있으면 빠져나올 수 있게
    if (!inside) {
      if (hitsFurn(pos.x + delta.x, pos.z + delta.z)) {
        if (!hitsFurn(pos.x + delta.x, pos.z)) delta.z = 0;
        else if (!hitsFurn(pos.x, pos.z + delta.z)) delta.x = 0;
        else return;
      }
    }
    for (let iter = 0; iter < 2 && delta.lengthSq() > 1e-8; iter++) {
      const len = delta.length(), dir = delta.clone().normalize();
      const cand = near(solids, pos, len + R + 1).filter(visibleChain);
      let best = null;
      for (const hgt of [0.35, 1.0, 1.5]) {
        ray.set(new THREE.Vector3(pos.x, pos.y + hgt, pos.z), dir); ray.far = len + R;
        const h = ray.intersectObjects(cand, false)[0];
        if (h && (!best || h.distance < best.distance)) best = h;
      }
      if (!best) { pos.add(delta); return; }
      // 벽 앞까지 가고, 벽을 따라 미끄러지기
      const n = best.face ? best.face.normal.clone().transformDirection(best.object.matrixWorld) : dir.clone().negate();
      n.y = 0; if (n.lengthSq() < 1e-6) return; n.normalize(); if (n.dot(dir) > 0) n.negate();
      const go = Math.max(0, best.distance - R);
      pos.addScaledVector(dir, go);
      const rest = delta.clone().addScaledVector(dir, -go);
      delta = rest.addScaledVector(n, -rest.dot(n));
    }
  }

  // ---------- 입력 ----------
  const onKey = (e) => {
    if (!active) return;
    const k = e.key.toLowerCase();
    if (e.type === 'keydown') {
      if (k === 'escape') { exit(); return; }
      if (k === 'v') { setFirstPerson(!firstPerson); return; }
      keys.add(k);
    } else keys.delete(k);
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  };
  addEventListener('keydown', onKey); addEventListener('keyup', onKey);
  let drag = null;
  const onDown = (e) => { if (!active || e.target !== canvas) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; };
  const onMove = (e) => {
    if (!active || !drag || e.pointerId !== drag.id) return;
    const s = e.pointerType === 'touch' ? 0.006 : 0.004;
    yaw -= (e.clientX - drag.x) * s; pitch = THREE.MathUtils.clamp(pitch - (e.clientY - drag.y) * s, -1.2, 0.9);
    drag.x = e.clientX; drag.y = e.clientY;
  };
  const onUp = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  canvas.addEventListener('pointerdown', onDown); addEventListener('pointermove', onMove); addEventListener('pointerup', onUp);
  const onWheel = (e) => { if (!active) return; e.preventDefault(); dist = THREE.MathUtils.clamp(dist + e.deltaY * 0.003, 0, 6); setFirstPerson(dist < 0.5); };
  canvas.addEventListener('wheel', onWheel, { passive: false });

  // 조이스틱 (휴대폰)
  const pad = document.getElementById('walkPad'), knob = pad?.querySelector('i');
  let padId = null, padC = null;
  pad?.addEventListener('pointerdown', (e) => { padId = e.pointerId; const r = pad.getBoundingClientRect(); padC = [r.left + r.width / 2, r.top + r.height / 2, r.width / 2]; pad.setPointerCapture(e.pointerId); e.stopPropagation(); });
  pad?.addEventListener('pointermove', (e) => {
    if (e.pointerId !== padId) return;
    let dx = (e.clientX - padC[0]) / padC[2], dy = (e.clientY - padC[1]) / padC[2]; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    joy.x = dx; joy.y = dy; knob.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
  });
  const padEnd = (e) => { if (e.pointerId !== padId) return; padId = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  pad?.addEventListener('pointerup', padEnd); pad?.addEventListener('pointercancel', padEnd);

  function setFirstPerson(on) {
    firstPerson = on; if (on) dist = 0; else if (dist < 0.8) dist = 2.6;
    document.getElementById('walkView')?.replaceChildren(document.createTextNode(on ? '3인칭으로' : '1인칭으로'));
  }

  // ---------- 방 이름 표시 ----------
  const roomBoxes = () => (interior?.rooms || []).map((r) => {
    const g = r.group; g.updateWorldMatrix(true, false);
    const b = new THREE.Box3(); const v = new THREE.Vector3();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [-0.2, r.H]) b.expandByPoint(g.localToWorld(v.set(sx * r.W / 2, y, sz * r.D / 2)));
    return { r, b };
  });
  let boxes = [], lastRoom = null;

  // 가구·벽과 겹치지 않는 빈자리 (시작점에서 나선형으로 찾기)
  function freeSpot(p) {
    const blocked = (x, y, z) => inFurn(x, y, z);
    for (let r = 0; r < 4; r += 0.25) {
      const n = r === 0 ? 1 : Math.ceil(r * 12);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
        const y = groundAt(x, p.y + 1, z);
        if (!blocked(x, y, z)) return new THREE.Vector3(x, y, z);
      }
    }
    return p;
  }
  function enter(start, facingYaw) {
    collect(); boxes = roomBoxes();
    pos.copy(freeSpot(start));
    yaw = facingYaw ?? yaw; pitch = -0.1; vy = 0;
    active = true; avatar.visible = !firstPerson; lastRoom = null; avatar.rotation.y = yaw; vel.set(0, 0, 0);
    document.body.classList.add('walking');
  }
  function teleport(p, facingYaw) {
    if (!active) return;
    pos.copy(freeSpot(p)); vel.set(0, 0, 0); vy = 0;
    if (facingYaw != null) { yaw = facingYaw; avatar.rotation.y = yaw; }
  }
  function exit() {
    if (!active) return;
    active = false; avatar.visible = false; keys.clear(); joy.x = joy.y = 0;
    document.body.classList.remove('walking');
    onExit?.(pos.clone());
  }

  const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3();
  function update(dt) {
    if (!active) return;
    dt = Math.min(dt, 0.05);
    // 이동 입력 (카메라가 보는 방향 기준)
    let mx = 0, mz = 0;
    if (keys.has('w') || keys.has('arrowup')) mz += 1;
    if (keys.has('s') || keys.has('arrowdown')) mz -= 1;
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;
    mx += joy.x; mz -= joy.y;
    const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const speed = (keys.has('shift') || Math.hypot(joy.x, joy.y) > 0.95) ? RUN : WALK;
    const want = tmp.set(0, 0, 0).addScaledVector(fwd, mz).addScaledVector(right, mx).multiplyScalar(speed);
    vel.lerp(want, 1 - Math.exp(-dt * 12));
    const moving = vel.lengthSq() > 0.02;
    if (moving) moveWithCollision(vel.clone().multiplyScalar(dt));
    // 바닥 따라가기 (계단은 올라가고, 낭떠러지는 떨어짐)
    const gy = groundAt(pos.x, pos.y, pos.z);
    if (gy > pos.y) { pos.y = gy; vy = 0; } else { vy -= 9.8 * dt; pos.y = Math.max(gy, pos.y + vy * dt); if (pos.y === gy) vy = 0; }
    // 캐릭터 자세
    avatar.position.copy(pos);
    if (moving) avatar.rotation.y = Math.atan2(-vel.x, -vel.z);
    const sp = vel.length(); phase += dt * sp * 3.2;
    const sw = Math.sin(phase) * Math.min(1, sp / WALK) * 0.6, u = avatar.userData;
    u.legL.rotation.x = sw; u.legR.rotation.x = -sw; u.armL.rotation.x = -sw * 0.8; u.armR.rotation.x = sw * 0.8;
    avatar.position.y += Math.abs(Math.sin(phase)) * 0.03 * Math.min(1, sp / WALK);
    avatar.rotation.y += 0; avatar.visible = !firstPerson && dist > 0.6;
    // 카메라: 머리 뒤쪽 어깨 너머, 벽에 막히면 당겨옴
    const head = tmp.set(pos.x, pos.y + EYE, pos.z);
    const look = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    let d = firstPerson ? 0 : dist;
    if (d > 0) {
      const back = look.clone().negate();
      const shoulder = right.clone().multiplyScalar(0.35);
      const from = head.clone().add(shoulder);
      ray.set(from, back); ray.far = d + 0.3;
      const h = ray.intersectObjects(near(camBlock, from, d + 1).filter(visibleChain), false)[0];
      if (h) d = Math.max(0.25, h.distance - 0.25);
      camera.position.copy(from).addScaledVector(back, d);
      if (d < 0.6) avatar.visible = false;
    } else camera.position.copy(head).addScaledVector(look, 0.05);
    camera.lookAt(camera.position.clone().add(look));
    if (camera.fov !== 70) { camera.fov = 70; camera.updateProjectionMatrix(); }
    // 지금 있는 방
    const cur = boxes.find((x) => x.b.containsPoint(tmp.set(pos.x, pos.y + 1, pos.z)));
    if ((cur?.r || null) !== lastRoom) {
      lastRoom = cur?.r || null;
      const el = document.getElementById('walkRoom'); if (el) { el.textContent = lastRoom ? lastRoom.name : '바깥'; }
    }
  }

  return {
    enter, exit, update, setFirstPerson, teleport, state: () => ({ pos: pos.clone(), yaw, fp: firstPerson }),
    get active() { return active; }, get indoor() { return !!lastRoom; }, _dbg: () => ({ furn: furnBoxes.length, pos: pos.toArray(), hit: inFurn(pos.x, pos.y, pos.z) }),
    get firstPerson() { return firstPerson; },
    refresh(newInterior) { interior = newInterior; if (active) { collect(); boxes = roomBoxes(); } },
    dispose() { active = false; scene.remove(avatar); removeEventListener('keydown', onKey); removeEventListener('keyup', onKey); removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('wheel', onWheel); },
  };
}
