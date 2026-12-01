"""네이버 지도 캡처(사용자 제공)로 주변 바닥 텍스처·해안선·비닐하우스 3D 데이터 생성
입력 (tools/src/): map_general.png(일반지도), map_sat_mid.png(위성 중간), map_sat_near.png(위성 확대, 20m 축척)
출력: projects/gangjeong-2877-1/context/{near.jpg, mid.png, coast-local.png}, tools/context.json
좌표: 지도 EN(m), 원점 = 지번 핀 끝점. gen_gangjeong.py 가 대지 원점 기준으로 옮겨 씀
"""
import json, os
import numpy as np, cv2
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'projects', 'gangjeong-2877-1', 'context')
SRC = os.path.join(HERE, 'src')

NEAR_K, NEAR_PIN = 4.35, (546, 363)          # px/m (20m 축척 막대 = 87px), 핀 끝
MID_MPP, MID_PIN = 2.2, (594, 462.5)         # m/px (대지 경계 실측 비교), 핀 끝
GEN_SHIFT = (378.5, -8.5)                    # 일반지도 = 위성중간 + shift (같은 줌)

def inpaint(img, rects, extra_mask=None, r=6):
    m = np.zeros(img.shape[:2], np.uint8)
    for x0, y0, x1, y1 in rects: m[y0:y1, x0:x1] = 255
    if extra_mask is not None: m |= extra_mask
    return cv2.inpaint(img, m, r, cv2.INPAINT_TELEA)

# ---------- 근경 (위성 확대) ----------
near = cv2.imread(os.path.join(SRC, 'map_sat_near.png'))
W, H = 1090, 955
near = near[:H, :W].copy()
blue = cv2.inRange(cv2.cvtColor(near, cv2.COLOR_BGR2HSV), (95, 120, 150), (115, 255, 255))   # 지적 경계 파란선
blue = cv2.dilate(blue, np.ones((5, 5), np.uint8))
near_rects = [(505, 312, 592, 408), (512, 160, 558, 252), (636, 392, 692, 505), (325, 510, 370, 535), (440, 500, 474, 522),
              (80, 563, 114, 588), (172, 650, 248, 698), (398, 686, 442, 718), (712, 672, 808, 728), (30, 462, 95, 483),
              (325, 764, 380, 786), (474, 764, 545, 790), (750, 738, 805, 760), (0, 790, 25, 850), (165, 875, 262, 955),
              (205, 500, 230, 524), (935, 8, 1090, 72)]
near = inpaint(near, near_rects, blue)
cv2.imwrite(os.path.join(OUT, 'near.jpg'), near, [cv2.IMWRITE_JPEG_QUALITY, 86])
near_geo = {"center": [((W / 2) - NEAR_PIN[0]) / NEAR_K, -((H / 2) - NEAR_PIN[1]) / NEAR_K], "size": [W / NEAR_K, H / NEAR_K]}

# ---------- 중경 (위성 중간) : 바다는 투명 ----------
mid = cv2.imread(os.path.join(SRC, 'map_sat_mid.png'))
W2, H2 = 1095, 968
mid = mid[:H2, :W2].copy()
mid_rects = [(552, 405, 642, 508), (560, 36, 605, 58), (332, 432, 432, 472), (792, 370, 842, 395), (945, 410, 1004, 465),
             (712, 492, 818, 548), (66, 716, 184, 778), (216, 786, 274, 824), (140, 806, 190, 848), (1074, 660, 1095, 695),
             (935, 10, 1095, 78), (900, 955, 1095, 968)]
mid = inpaint(mid, mid_rects, r=5)
hsv = cv2.cvtColor(mid, cv2.COLOR_BGR2HSV)
b, g, r = [mid[..., i].astype(int) for i in range(3)]
sea = ((b > r + 18) & (hsv[..., 2] < 120)).astype(np.uint8) * 255
sea = cv2.morphologyEx(sea, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
n, lab, stats, _ = cv2.connectedComponentsWithStats(sea)
keep = np.zeros_like(sea)
for i in range(1, n):
    if stats[i, cv2.CC_STAT_AREA] > 4000: keep[lab == i] = 255     # 넓은 바다만 (하천·연못 제외)
alpha = 255 - cv2.GaussianBlur(keep, (9, 9), 0)
rgba = np.dstack([cv2.cvtColor(mid, cv2.COLOR_BGR2RGB), alpha])
Image.fromarray(rgba).save(os.path.join(OUT, 'mid.png'), optimize=True)
mid_geo = {"center": [((W2 / 2) - MID_PIN[0]) * MID_MPP, -((H2 / 2) - MID_PIN[1]) * MID_MPP], "size": [W2 * MID_MPP, H2 * MID_MPP]}

# ---------- 해안선 (위성 중간의 바다 마스크) → 부호거리장 ----------
# 일반지도는 항만 구역을 육지처럼 칠해 두어서 실제 해안선은 위성사진 기준으로 잡는다
seaM = (keep > 0).astype(np.uint8)
dIn = cv2.distanceTransform(1 - seaM, cv2.DIST_L2, 5); dOut = cv2.distanceTransform(seaM, cv2.DIST_L2, 5)
sdf = (dIn - dOut) * MID_MPP
enc = np.clip(128 + sdf / 4, 0, 255).astype(np.uint8)            # 4 m 단위, ±512 m
cv2.imwrite(os.path.join(OUT, 'coast-local.png'), enc)
Hg, Wg = enc.shape
coast_geo = {"x0": (0 - MID_PIN[0]) * MID_MPP, "y0": -(0 - MID_PIN[1]) * MID_MPP, "mpp": MID_MPP, "w": Wg, "h": Hg, "scale": 4}
pin_sdf = sdf[int(MID_PIN[1]), int(MID_PIN[0])]

# ---------- 비닐하우스 추출 (위성 중간) ----------
hsv = cv2.cvtColor(mid, cv2.COLOR_BGR2HSV)
s, v = hsv[..., 1].astype(int), hsv[..., 2].astype(int)
ghm = (((s < 45) & (v > 125) & (v < 225)) | ((hsv[..., 0] > 85) & (hsv[..., 0] < 110) & (s > 50) & (v > 120))).astype(np.uint8) * 255
ghm[keep > 0] = 0
ghm = cv2.morphologyEx(ghm, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8), iterations=2)
ghm = cv2.morphologyEx(ghm, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
cnts, _ = cv2.findContours(ghm, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
polys = []
for c in cnts:
    a = cv2.contourArea(c)
    if a < 40 or a > 5000: continue
    rect = cv2.minAreaRect(c)
    (cx, cy), (rw, rh), ang = rect
    if min(rw, rh) < 4: continue
    fill = a / max(1, rw * rh)
    if fill < 0.55: continue
    box = cv2.boxPoints(rect)
    polys.append([[round(float(px - MID_PIN[0]) * MID_MPP, 1), round(float(-(py - MID_PIN[1])) * MID_MPP, 1)] for px, py in box])
dbg = cv2.cvtColor(ghm, cv2.COLOR_GRAY2BGR); cv2.imwrite('/tmp/gh_mask.png', dbg)

json.dump({"near": near_geo, "mid": mid_geo, "coastLocal": coast_geo, "greenhouses": polys,
           "pinCoastDistance": float(pin_sdf)}, open(os.path.join(HERE, 'context.json'), 'w'))
print('greenhouses', len(polys), 'pin coast dist m', round(float(pin_sdf)), 'near', near_geo, 'mid', mid_geo)
