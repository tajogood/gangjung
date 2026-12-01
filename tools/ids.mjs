import puppeteer from 'puppeteer-core';
import fs from 'fs';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server'], protocolTimeout: 1800000 });
const p = await b.newPage(); await p.setViewport({ width: 1600, height: 900 });
p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => { if (m.type()==='error') console.log('console', m.text().slice(0,300)); });
await p.goto('http://localhost:8765/viewer.html?p=gangjeong-2877-1#s=' + encodeURIComponent(JSON.stringify({ boundary: false, mode: 'standard', proj: false })), { waitUntil: 'load' });
await p.waitForFunction('window.__ready', { timeout: 180000 });
await p.evaluate(() => { document.querySelectorAll('body > *:not(canvas):not(#app):not(#view)').forEach(e => { if (!e.querySelector('canvas')) e.style.visibility = 'hidden'; }); });
const KEYS = ['struct','floor','ceiling','glass','outside','other','wood','fabric','fabric2','metal','accent','rug','counter','cabinet','white','dark','screen','pot','leaf','leaf2','shade','books'];
const n = (await p.evaluate(() => window.__api.rooms())).length;
const meta = [];
for (let i = 0; i < n; i++) {
  await p.evaluate((i) => window.__api.viewAlt(i, 'main'), i);
  await new Promise(r => setTimeout(r, 1500));
  const m = await p.evaluate((i, KEYS) => {
    const { model, scene, camera, THREE, renderer, interior } = window.__dbg();
    window.__stopLoop = true;
    const room = interior.rooms[i], M = interior.materials;
    const rev = new Map(); Object.entries(M).forEach(([k, v]) => [v].flat().forEach((mm) => rev.set(mm, k)));
    const col = (k) => { const j = KEYS.indexOf(k); return new THREE.Color().setHSL((j * 0.6180339) % 1, 0.9, j % 2 ? 0.35 : 0.6); };
    const pal = Object.fromEntries(KEYS.map((k) => [k, '#' + col(k).getHexString()]));
    const mats = {}; KEYS.forEach((k) => { mats[k] = new THREE.MeshBasicMaterial({ color: pal[k], toneMapped: false, side: THREE.DoubleSide, fog: false }); });
    const saved = []; const inRoom = new Set(); room.group.traverse((o) => inRoom.add(o));
    const fy = room.group.getWorldPosition(new THREE.Vector3()).y;
    const furn = new Set(); interior.groups.forEach((g) => g.traverse((o) => furn.add(o)));
    const inModel = new Set(); model.root.traverse((o) => inModel.add(o));
    scene.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      saved.push([o, o.material, o.visible]);
      if (o.userData.isProj) { o.visible = false; return; }
      let k = 'outside';
      if (inRoom.has(o)) k = rev.get(o.material) || 'other';
      else if (furn.has(o)) k = 'other';
      else if (inModel.has(o)) {
        const mm = [o.material].flat();
        if (mm.some((x) => x?.transparent)) k = 'glass';
        else { const bb = new THREE.Box3().setFromObject(o); const h = bb.max.y - bb.min.y, cy = (bb.max.y + bb.min.y) / 2;
          k = h < 0.04 ? (cy < fy + 0.3 ? 'floor' : cy > fy + 1.6 ? 'ceiling' : 'struct') : 'struct'; }
      }
      o.material = mats[k];
    });
    const bg = scene.background, fog = scene.fog, tm = renderer.toneMapping;
    scene.background = new THREE.Color(pal.outside); scene.fog = null; renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(null); renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    saved.forEach(([o, mt, v]) => { o.material = mt; o.visible = v; });
    scene.background = bg; scene.fog = fog; renderer.toneMapping = tm; window.__stopLoop = false;
    // 깔개(rug) 메시의 로컬 크기와 방 기준 행렬
    let rug = null; room.group.traverse((o) => { if (o.isMesh && o.material === M.rug) rug = o; });
    const gi = new THREE.Matrix4().copy(room.group.matrixWorld).invert();
    return { url, pal, code: room.code, name: room.name, W: room.W, D: room.D, H: room.H,
      proj: camera.projectionMatrix.elements, view: camera.matrixWorldInverse.elements, group: room.group.matrixWorld.elements,
      rug: rug ? { w: rug.geometry.parameters.width, d: rug.geometry.parameters.depth, m: new THREE.Matrix4().multiplyMatrices(gi, rug.matrixWorld).elements } : null };
  }, i, KEYS);
  fs.writeFileSync(`/tmp/ids/${m.code}.png`, Buffer.from(m.url.split(',')[1], 'base64'));
  delete m.url; meta.push(m);
}
fs.writeFileSync('/tmp/ids/meta.json', JSON.stringify(meta));
await b.close();
