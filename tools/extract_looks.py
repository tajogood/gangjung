"""방 실사 사진에서 3D 재질을 뽑아내기.

방 기본 시점(3D)의 '부위 색칠 맵'(가구·바닥·천장 등을 색으로 구분해 렌더한 것)과
같은 시점에서 만든 실사 사진을 픽셀 단위로 맞대어
  - 가구 재질(패브릭·나무·금속·주방 상판 등)의 색
  - 바닥 질감 (사진 속 바닥을 위에서 본 것처럼 펴서, 이음매 없는 타일 텍스처로)
  - 깔개(러그) 무늬 전체
  - 천장 질감 (나무 천장 등 흰색이 아닐 때만)
을 만든다. 결과는 rooms/<버전>/tex/ 와 rooms/looks.json.

입력: /tmp/ids/<코드>.png + /tmp/ids/meta.json (tools/ids.mjs 로 렌더), rooms/<버전>/<코드>.jpg
"""
import json, os, sys
import numpy as np, cv2

ROOT = os.path.join(os.path.dirname(__file__), "..", "projects", "gangjeong-2877-1")
IDS = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ids"
meta = json.load(open(os.path.join(IDS, "meta.json")))
W_IMG, H_IMG = 1600, 900
PX_PER_M = 220


def hex2rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def mat4(a):
    return np.array(a, float).reshape(4, 4).T  # three.js column-major → 행렬


def decode_ids(img, pal):
    keys = list(pal)
    cols = np.stack([hex2rgb(pal[k]) for k in keys])
    d = ((img[:, :, None, :].astype(float) - cols[None, None]) ** 2).sum(-1)
    lab = d.argmin(-1)
    lab[d.min(-1) > 60] = -1  # 경계의 섞인 색은 버림
    return keys, lab


def project(P, V, pts):
    """방 기준이 아닌 월드 좌표 pts(N,3) → 사진 픽셀 (x,y), 깊이 w"""
    h = np.c_[pts, np.ones(len(pts))] @ (P @ V).T
    w = h[:, 3]
    ndc = h[:, :3] / w[:, None]
    x = (ndc[:, 0] * 0.5 + 0.5) * W_IMG
    y = (1 - (ndc[:, 1] * 0.5 + 0.5)) * H_IMG
    return x, y, w


def rectify(photo, lab, kid, P, V, G, x0, x1, z0, z1, y, flip_rows=False):
    """방 로컬 평면(높이 y)의 사각형 [x0,x1]×[z0,z1]을 위에서 본 이미지로 편다.
    해당 부위(kid)로 칠해진 픽셀만 쓰고 나머지는 구멍(mask=0)."""
    nx = max(8, int((x1 - x0) * PX_PER_M)); nz = max(8, int((z1 - z0) * PX_PER_M))
    xs = np.linspace(x0, x1, nx); zs = np.linspace(z0, z1, nz)
    if flip_rows: zs = zs[::-1]
    gx, gz = np.meshgrid(xs, zs)
    loc = np.c_[gx.ravel(), np.full(gx.size, y), gz.ravel(), np.ones(gx.size)]
    wp = (loc @ G.T)[:, :3]
    px, py, w = project(P, V, wp)
    ok = (w > 0) & (px >= 0) & (px < W_IMG - 1) & (py >= 0) & (py < H_IMG - 1)
    ix = np.clip(px.astype(int), 0, W_IMG - 1); iy = np.clip(py.astype(int), 0, H_IMG - 1)
    ok &= lab[iy, ix] == kid
    mapx = px.reshape(nz, nx).astype(np.float32); mapy = py.reshape(nz, nx).astype(np.float32)
    out = cv2.remap(photo, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    mask = ok.reshape(nz, nx).astype(np.uint8)
    # 사진에서 멀수록(픽셀이 늘어날수록) 품질이 나쁨 → 텍셀당 사진 픽셀 수
    dens = np.zeros((nz, nx)); dens.ravel()[:] = 1.0 / np.maximum(w, 1e-3)
    return out, mask, dens


def flatten_light(img, mask, sigma=45):
    """큰 밝기 변화(햇빛 얼룩·그림자)는 지우고 결은 남김: 이미지 / 흐린 이미지 × 가운데 색"""
    f = img.astype(np.float32) + 1
    m = mask.astype(np.float32)[..., None]
    blur = cv2.GaussianBlur(f * m, (0, 0), sigma) / np.maximum(cv2.GaussianBlur(m, (0, 0), sigma)[..., None] if cv2.GaussianBlur(m, (0, 0), sigma).ndim == 2 else cv2.GaussianBlur(m, (0, 0), sigma), 1e-3)
    med = np.median(f[mask > 0], axis=0)
    return np.clip(f / np.maximum(blur, 1) * med[None, None], 0, 255).astype(np.uint8)


def seamless(img):
    """반쯤 밀린 사본과 십자 마스크로 섞어 이음매 없는 타일로"""
    h, w = img.shape[:2]
    sh = np.roll(np.roll(img, h // 2, 0), w // 2, 1).astype(np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    a = np.minimum(np.minimum(xx, w - 1 - xx) / (w / 2), np.minimum(yy, h - 1 - yy) / (h / 2))
    a = np.clip(a * 2.2, 0, 1)[..., None]
    return (img.astype(np.float32) * a + sh * (1 - a)).astype(np.uint8)


def best_window(mask, dens, size, img=None, woody=False):
    """구멍이 적고, 사진에 가깝고(선명), 햇빛 얼룩·가구 자국이 적은(밝기 고른) 정사각 창"""
    h, w = mask.shape
    if h < size or w < size:
        return None
    m = mask.astype(np.float64)
    integ = cv2.integral(m); integd = cv2.integral(dens * m)
    if img is not None:
        L = cv2.GaussianBlur(img.mean(-1), (0, 0), 6) * m
        i1 = cv2.integral(L); i2 = cv2.integral(L * L)
        ic = [cv2.integral(img[..., c].astype(np.float64) * m) for c in range(3)]
    S = lambda I, x, y: I[y + size, x + size] - I[y, x + size] - I[y + size, x] + I[y, x]
    best, arg = -1, None
    step = max(4, size // 10)
    for y in range(0, h - size + 1, step):
        for x in range(0, w - size + 1, step):
            n = S(integ, x, y)
            cov = n / size ** 2
            if cov < 0.45:
                continue
            sc = cov ** 3 * S(integd, x, y) / size ** 2
            if img is not None and n > 0:
                mu = S(i1, x, y) / n; var = max(S(i2, x, y) / n - mu * mu, 0)
                sc *= np.exp(-np.sqrt(var) / 9.0) * np.exp(-max(mu - 185, 0) / 12.0)
                if woody:  # 나무 바닥은 채도가 있음 → 흰 가구·벽이 잘못 섞인 창은 제외
                    mc = [S(I, x, y) / n for I in ic]
                    sc *= float(np.clip((max(mc) - min(mc) - 18) / 25, 0, 1))
            if sc > best:
                best, arg = sc, (x, y)
    best_window.q = best
    return arg


def srgb_hex(c):
    c = np.clip(c, 0, 255).astype(int)
    return "#%02x%02x%02x" % tuple(c)


looks = {}
for m in meta:
    code = m["code"]
    ids = cv2.cvtColor(cv2.imread(os.path.join(IDS, code + ".png")), cv2.COLOR_BGR2RGB)
    keys, lab = decode_ids(ids, m["pal"])
    P, V, G = mat4(m["proj"]), mat4(m["view"]), mat4(m["group"])
    W, D, H = m["W"], m["D"], m["H"]
    for ver in sorted(d for d in os.listdir(os.path.join(ROOT, "rooms")) if d.startswith("v")):
        src = os.path.join(ROOT, "rooms", ver, code + ".jpg")
        if not os.path.exists(src):
            continue
        photo = cv2.cvtColor(cv2.resize(cv2.imread(src), (W_IMG, H_IMG), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
        os.makedirs(os.path.join(ROOT, "rooms", ver, "tex"), exist_ok=True)
        L = {"colors": {}}
        # 노출 기준: 흰 벽(구조체) 밝기를 albedo 0.9 정도로
        sid = keys.index("struct")
        er = cv2.erode((lab == sid).astype(np.uint8), np.ones((7, 7)))
        wall = np.median(photo[er > 0], 0) if er.sum() > 500 else np.array([230, 230, 230.])
        k = float(np.clip(232 / max(wall.mean(), 1), 0.85, 1.5))
        for name in ["wood", "fabric", "fabric2", "metal", "accent", "counter", "cabinet", "pot", "leaf", "leaf2", "shade", "dark"]:
            if name not in keys:
                continue
            msk = cv2.erode((lab == keys.index(name)).astype(np.uint8), np.ones((5, 5)))
            if msk.sum() < 250:
                continue
            px = photo[msk > 0].astype(float)
            # 너무 밝은(햇빛 반사)·어두운(그림자) 픽셀은 빼고 가운데 값
            lum = px.mean(1); lo, hi = np.percentile(lum, [20, 85])
            sel = px[(lum >= lo) & (lum <= hi)]
            c = np.median(sel, 0) * k
            if name in ("leaf", "leaf2") and not (c[1] > c[0] * 1.02 and c[1] > c[2]):
                continue  # 사진의 그 자리에 식물이 없으면 버림
            if name == "wood" and (c.mean() > 215 or c.max() - c.min() < 25):
                continue
            c = c * min(1.0, 236 / max(c.max(), 1))
            L["colors"][name] = srgb_hex(c)
        # 바닥
        fid = keys.index("floor")
        img, msk, dens = rectify(photo, lab, fid, P, V, G, -W / 2, W / 2, -D / 2, D / 2, 0.0)
        size = int(1.1 * PX_PER_M)
        win = best_window(msk, dens, min(size, msk.shape[0], msk.shape[1]), img, woody=True)
        if msk.sum() > 1500:
            px = img[msk > 0].astype(float); lum = px.mean(1); lo, hi = np.percentile(lum, [25, 70])
            L["floorMed"] = (np.median(px[(lum >= lo) & (lum <= hi)], 0) * min(k, 1.25)).tolist()
        if win and msk.sum() > 2000:
            s = min(size, msk.shape[0], msk.shape[1]); x, y = win
            crop, cm = img[y:y + s, x:x + s], msk[y:y + s, x:x + s]
            crop = cv2.inpaint(crop, (1 - cm) * 255, 5, cv2.INPAINT_TELEA)
            crop = flatten_light(crop, np.ones_like(cm), sigma=s / 5)
            crop = (crop.astype(np.float32) * min(k, 1.25)).clip(0, 255).astype(np.uint8)
            tile = cv2.resize(seamless(crop), (512, 512), interpolation=cv2.INTER_AREA)
            fn = f"tex/{code}_floor.jpg"
            cv2.imwrite(os.path.join(ROOT, "rooms", ver, fn), cv2.cvtColor(tile, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 86])
            L["floor"] = {"src": f"rooms/{ver}/{fn}", "size": round(s / PX_PER_M, 3), "q": float(best_window.q)}
        # 깔개: 깔개 자기 좌표계(w×d, 윗면)로 전체를 편다
        if m.get("rug") and "rug" in keys:
            rid = keys.index("rug"); R = G @ mat4(m["rug"]["m"])
            rw, rd = m["rug"]["w"], m["rug"]["d"]
            img, msk, _ = rectify(photo, lab, rid, P, V, R, -rw / 2, rw / 2, -rd / 2, rd / 2, 0.006)
            if msk.sum() > 800:
                px = img[msk > 0].astype(float); L["rugMed"] = (np.median(px, 0) * min(k, 1.25)).tolist(); L["rugStd"] = float(px.mean(1).std())
            if msk.sum() > 1500:
                s_ = min(int(0.6 * PX_PER_M), msk.shape[0], msk.shape[1])
                win = best_window(msk, np.ones_like(msk, float), s_, img)
                if win:
                    x, y = win; crop, cm = img[y:y + s_, x:x + s_], msk[y:y + s_, x:x + s_]
                    crop = cv2.inpaint(crop, (1 - cm) * 255, 5, cv2.INPAINT_TELEA)
                    crop = flatten_light(crop, np.ones_like(cm), sigma=s_ / 4)
                    crop = (crop.astype(np.float32) * min(k, 1.25)).clip(0, 255).astype(np.uint8)
                    tile = cv2.resize(seamless(crop), (384, 384), interpolation=cv2.INTER_AREA)
                    fn = f"tex/{code}_rug.jpg"
                    cv2.imwrite(os.path.join(ROOT, "rooms", ver, fn), cv2.cvtColor(tile, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 86])
                    L["rug"] = {"src": f"rooms/{ver}/{fn}", "size": round(s_ / PX_PER_M, 3), "q": float(best_window.q)}
        # 천장 (흰색이 아닐 때만: 나무 천장 등)
        cid = keys.index("ceiling")
        img, msk, dens = rectify(photo, lab, cid, P, V, G, -W / 2, W / 2, -D / 2, D / 2, H - 0.01, flip_rows=True)
        if False and msk.sum() > 3000:
            med = np.median(img[msk > 0], 0)
            sat = med.max() - med.min()
            if sat > 40 and med[0] > med[2] + 25:  # 따뜻한 색(나무)일 때만
                s = min(int(1.2 * PX_PER_M), msk.shape[0], msk.shape[1])
                win = best_window(msk, dens, s)
                if win:
                    x, y = win; crop, cm = img[y:y + s, x:x + s], msk[y:y + s, x:x + s]
                    crop = cv2.inpaint(crop, (1 - cm) * 255, 5, cv2.INPAINT_TELEA)
                    crop = flatten_light(crop, np.ones_like(cm), sigma=s / 5)
                    tile = cv2.resize(seamless(crop), (512, 512), interpolation=cv2.INTER_AREA)
                    fn = f"tex/{code}_ceiling.jpg"
                    cv2.imwrite(os.path.join(ROOT, "rooms", ver, fn), cv2.cvtColor(tile, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 86])
                    L["ceiling"] = {"src": f"rooms/{ver}/{fn}", "size": round(s / PX_PER_M, 3)}
        looks.setdefault(code, {})[ver] = L
        print(code, ver, len(L["colors"]), "floor" in L, "rug" in L, "ceiling" in L)

def recolor(src_path, target_rgb, out_path, contrast=1.0):
    im = cv2.imread(src_path); lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB).astype(np.float32)
    t = cv2.cvtColor(np.uint8([[target_rgb[::-1]]]), cv2.COLOR_BGR2LAB)[0, 0].astype(np.float32)
    mu = lab.reshape(-1, 3).mean(0)
    lab = (lab - mu) * np.array([contrast, 1, 1], np.float32) + t
    cv2.imwrite(out_path, cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])


# 같은 동·같은 층 바닥은 한 재질이라 가장 깨끗하게 뽑힌 것 하나로 통일 (데크는 데크끼리)
spec = json.load(open(os.path.join(ROOT, "building.json")))
grp = {}
for b in spec["buildings"]:
    for r in b.get("rooms", []):
        grp[r["code"]] = "deck" if r["type"] == "deck" else f'{b["name"]}:{r.get("floor", 0)}'
vers = {v for c in looks for v in looks[c]}
own_floor = {(c, v): dict(L["floor"]) for c, lv in looks.items() for v, L in lv.items() if L.get("floor")}
best_clean = {}
for (c, v), f in own_floor.items():
    if grp.get(c) != "deck" and (v not in best_clean or f["q"] > best_clean[v]["q"]):
        best_clean[v] = f
gmed = {}
for c, lv in looks.items():
    for v, L in lv.items():
        if L.get("floorMed"): gmed.setdefault((v, grp[c]), []).append(L["floorMed"])
src_grp = {}
for c, lv in looks.items():
    for v, L in lv.items():
        if L.get("floor"): src_grp[L["floor"]["src"]] = grp[c]
for ver in vers:
    for key in ("floor", "rug"):
        best = {}
        for c, lv in looks.items():
            f = lv.get(ver, {}).get(key)
            g = grp[c] if key == "floor" else "all"
            if f and (g not in best or f["q"] > best[g]["q"]):
                best[g] = f
        allbest = max((f for g, f in best.items() if g != "deck"), key=lambda f: f["q"], default=None)
        if key == "floor" and allbest:  # 너무 지저분하게 뽑힌 층은 가장 깨끗한 바닥으로
            for g in list(best):
                if g != "deck" and best[g]["q"] < 0.4 * allbest["q"]:
                    best[g] = allbest
        for c, lv in looks.items():
            if ver not in lv:
                continue
            g = grp[c] if key == "floor" else "all"
            pick = best.get(g) or (allbest if key == "floor" and g != "deck" else None)
            mine = lv[ver].get(key)
            if key == "rug" and mine and mine["q"] > 0.25 * pick["q"]:
                continue  # 자기 깔개가 쓸 만하면 그대로
            if pick and key == "floor" and src_grp.get(pick["src"]) != g and (ver, g) in gmed:
                # 다른 층에서 빌려 온 결은 이 층 사진의 바닥 색으로 다시 칠함
                fn = f"tex/{g.replace(' ', '_').replace(':', '_').replace('(', '').replace(')', '')}_floor_re.jpg"
                outp = os.path.join(ROOT, "rooms", ver, fn)
                if not os.path.exists(outp):
                    recolor(os.path.join(ROOT, pick["src"]), np.median(np.array(gmed[(ver, g)]), 0), outp)
                lv[ver][key] = {**pick, "src": f"rooms/{ver}/{fn}"}
            elif pick:
                lv[ver][key] = pick
        if key == "floor":
            for g, f in best.items():
                print(ver, "floor", g, f["src"], round(f["q"], 4))


# 지저분하게 뽑힌 버전은 가장 깨끗한 버전의 결(나뭇결·직조)을 쓰고 색만 그 버전 사진에 맞춤
for key, med_key in (("floor", "floorMed"), ("rug", "rugMed")):
    for c, lv in looks.items():
        cands = [(v, lv[v].get(key)) for v in lv if lv[v].get(key)]
        if len(cands) < 2:
            continue
        bv, bf = max(cands, key=lambda t: t[1]["q"])
        for v, f in cands:
            if v == bv or f["q"] >= 0.55 * bf["q"]:
                continue
            meds = [lv[v].get(med_key)] if lv[v].get(med_key) else []
            if key == "floor":  # 같은 층 방들의 바닥 색 평균
                meds = [looks[o][v][med_key] for o in looks if grp.get(o) == grp[c] and v in looks[o] and looks[o][v].get(med_key)] or meds
            if not meds:
                continue
            tgt = np.median(np.array(meds), 0)
            fn = f"tex/{c}_{key}_re.jpg"
            recolor(os.path.join(ROOT, bf["src"]), tgt, os.path.join(ROOT, "rooms", v, fn))
            lv[v][key] = {"src": f"rooms/{v}/{fn}", "size": bf["size"], "q": bf["q"] * 0.9}

# 방마다 바닥: 사진마다 바닥 톤이 달라서, 깨끗한 결에 그 방 사진의 바닥 색을 입힌 걸 방 바닥에 깖
for c, lv in looks.items():
    if grp.get(c) == "deck":
        continue
    for v, L in lv.items():
        own = own_floor.get((c, v))
        best = best_clean.get(v)
        if own and best and own["q"] >= 0.5 * best["q"]:
            L["roomFloor"] = {k_: own[k_] for k_ in ("src", "size")}
        elif best and L.get("floorMed"):
            fn = f"tex/{c}_roomfloor.jpg"
            recolor(os.path.join(ROOT, best["src"]), L["floorMed"], os.path.join(ROOT, "rooms", v, fn))
            L["roomFloor"] = {"src": f"rooms/{v}/{fn}", "size": best["size"]}

for lv in looks.values():
    for L in lv.values():
        for k_ in ("floorMed", "rugMed", "rugStd"):
            L.pop(k_, None)
        for k_ in ("floor", "rug"):
            if k_ in L: L[k_] = {kk: vv for kk, vv in L[k_].items() if kk != "q"}

json.dump(looks, open(os.path.join(ROOT, "rooms", "looks.json"), "w"), ensure_ascii=False, indent=1)
