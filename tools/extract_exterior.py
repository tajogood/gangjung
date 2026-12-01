"""드론 실사 사진(gallery/)에서 외부 재질 결을 잘라 이음매 없는 타일로: 잔디·백색 스타코·지붕 골강판·목재 데크,
그리고 현무암 돌담·디딤돌 색. 결과: projects/<p>/tex/ext_*.jpg, tex/exterior.json"""
import json, os
import numpy as np, cv2
ROOT = os.path.join(os.path.dirname(__file__), "..", "projects", "gangjeong-2877-1")
img = cv2.imread(os.path.join(ROOT, "gallery", "afternoon.jpg"))
os.makedirs(os.path.join(ROOT, "tex"), exist_ok=True)

def flatten(p, sigma):
    f = p.astype(np.float32) + 1
    blur = cv2.GaussianBlur(f, (0, 0), sigma)
    return np.clip(f / blur * np.median(f.reshape(-1, 3), 0), 0, 255).astype(np.uint8)

def seamless(t):
    h, w = t.shape[:2]
    sh = np.roll(np.roll(t, h // 2, 0), w // 2, 1).astype(np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    a = np.clip(np.minimum(np.minimum(xx, w - 1 - xx) / (w / 2), np.minimum(yy, h - 1 - yy) / (h / 2)) * 2.2, 0, 1)[..., None]
    return (t.astype(np.float32) * a + sh * (1 - a)).astype(np.uint8)

def tile(boxes, name, size=512, sigma=None, mirror=False, gain=1.0):
    parts = []
    for (x0, y0, x1, y1) in boxes:
        p = cv2.resize(img[y0:y1, x0:x1], (size // 2, size // 2), interpolation=cv2.INTER_CUBIC)
        parts.append(p)
    while len(parts) < 4: parts += parts
    t = np.vstack([np.hstack(parts[0:2]), np.hstack([cv2.flip(parts[2], 1), cv2.flip(parts[3], 0)])]) if not mirror else \
        np.vstack([np.hstack([parts[0], cv2.flip(parts[0], 1)]), np.hstack([cv2.flip(parts[0], 0), cv2.flip(parts[0], -1)])])
    if sigma: t = flatten(t, sigma)
    t = seamless(t)
    t = np.clip(t.astype(np.float32) * gain, 0, 255).astype(np.uint8)
    cv2.imwrite(os.path.join(ROOT, "tex", f"ext_{name}.jpg"), t, [cv2.IMWRITE_JPEG_QUALITY, 88])
    return f"projects/gangjeong-2877-1/tex/ext_{name}.jpg"

out = {}
# 잔디: 마당(사진 아래쪽)에서 고르게 초록이고 물건이 없는 40px 창을 자동으로 골라 4개
cands = []
H, W = img.shape[:2]
for y in range(520, H - 44, 8):
    for x in range(0, W - 44, 8):
        p = img[y:y + 40, x:x + 40].astype(np.float32); b, g, r = p[..., 0].mean(), p[..., 1].mean(), p[..., 2].mean()
        if not (g > r * 1.05 and r > b * 1.3 and 70 < g < 190): continue
        sd = p.mean(-1).std()
        if sd > 16: continue
        cands.append((sd, x, y))
cands.sort(); picked = []
for sd, x, y in cands:
    if all(abs(x - a) > 80 or abs(y - b) > 80 for a, b in picked): picked.append((x, y))
    if len(picked) == 4: break
print("lawn windows", picked)
out["lawn"] = tile([(x, y, x + 40, y + 40) for x, y in picked], "lawn", sigma=30)
out["stucco"] = tile([(396, 668, 424, 734)], "stucco", sigma=12, mirror=True, gain=1.04)
# 스타코는 노을빛에 물든 분홍기를 빼고 거의 무채색 흰색으로 (결만 남김)
_p = os.path.join(ROOT, "tex", "ext_stucco.jpg"); _t = cv2.imread(_p).astype(np.float32)
_g = _t.mean(-1, keepdims=True); _t = _g + (_t - _g) * 0.25; _t = _t / _t.mean() * 236
cv2.imwrite(_p, np.clip(_t, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])
med = lambda b: "#%02x%02x%02x" % tuple(np.median(cv2.cvtColor(img[b[1]:b[3], b[0]:b[2]], cv2.COLOR_BGR2RGB).reshape(-1, 3), 0).astype(int))
_rc = med((392, 610, 498, 632)); _g = int(sum(int(_rc[i:i + 2], 16) for i in (1, 3, 5)) / 3 * 1.45); out["roofColor"] = "#%02x%02x%02x" % (min(255, _g),) * 3  # 노을빛 푸른기 빼고 무채색   # 지붕 골강판 색 (결은 기존 골 무늬 사용)
out["deckColor"] = med((240, 730, 270, 756))   # 데크 목재 색
# 돌담·디딤돌 색 팔레트 (k-평균)
def palette(box, k):
    x0, y0, x1, y1 = box
    px = cv2.cvtColor(img[y0:y1, x0:x1], cv2.COLOR_BGR2RGB).reshape(-1, 3).astype(np.float32)
    _, lab, c = cv2.kmeans(px, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5), 4, cv2.KMEANS_PP_CENTERS)
    order = np.argsort(-np.bincount(lab.ravel()))
    return ["#%02x%02x%02x" % tuple(np.clip(c[i] * 1.15, 0, 255).astype(int)) for i in order]
_tones = sorted(palette((565, 815, 650, 845), 6), key=lambda h: sum(int(h[i:i + 2], 16) for i in (1, 3, 5)))
# 너무 밝은 반사·너무 검은 틈은 빼고, 현무암다운 짙은 회갈색 4가지
_mid = _tones[1:5]
out["stoneTones"] = ["#%02x%02x%02x" % tuple(min(255, int(int(h[i:i + 2], 16) * 0.95 + 8)) for i in (1, 3, 5)) for h in _tones[1:4]]
ps = palette((985, 662, 1040, 684), 2)[0]; c = np.array([int(ps[i:i + 2], 16) for i in (1, 3, 5)]) * 0.86
out["pathStone"] = "#%02x%02x%02x" % tuple(c.astype(int))
json.dump(out, open(os.path.join(ROOT, "tex", "exterior.json"), "w"), indent=1)
print(out)
