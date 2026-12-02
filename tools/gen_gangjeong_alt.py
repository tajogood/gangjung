"""강정동 2877-1 변경안(2개 동 배치) → projects/gangjeong-2877-1-alt/building.json

입력: 변경안 배치계획도 PDF(A3, 1:400, 벡터) — 대지 경계·동 외곽·연결 데크·주차장을 벡터로 읽고,
원안 대지 경계와 꼭짓점끼리 맞대어(닮음 변환) 원안 좌표계로 옮긴다. 주변 지형·항공사진·정원 등은
원안 프로젝트의 것을 그대로 쓴다(경로만 ../gangjeong-2877-1/ 로).

배치도에는 평면·층고·창호가 없으므로 아래처럼 보강한다(개념설계 수준):
- 층고: A동(식당·카페) 단층 4.2m, B동 두 건물 2층(1층 3.3m, 2층 3.3m), 평지붕 + 파라펫
- 창호: 남·동쪽(마당·외부공간을 보는 쪽)은 바닥까지 내려오는 통창, 나머지는 띠창. 출입문은 주차장·데크 쪽
- 실 구성: A동 = 주방 | 식당 홀 | 카페, B 스튜디오 = 1층 작업실 / 2층 스튜디오(숙소),
  B 게스트하우스·집 = 1층 게스트 라운지·주방·게스트룸 / 2층 거실·다이닝·안방, 2층 동은 계단+슬래브 개구부
"""
import copy, json, math, os, sys
import numpy as np
import pdfplumber
from shapely.geometry import Polygon, LineString, box as sbox
from shapely.geometry.polygon import orient

HERE = os.path.dirname(__file__)
ROOT = os.path.join(HERE, "..", "projects")
PDF = sys.argv[1] if len(sys.argv) > 1 else "/mnt/user-data/uploads/51cc762a-__________2______.pdf"
base = json.load(open(os.path.join(ROOT, "gangjeong-2877-1", "building.json")))

# ---------- PDF 벡터 → 미터 ----------
PT_PER_M = 72 / 25.4 * 1000 / 400
page = pdfplumber.open(PDF).pages[0]
def poly_of(i):
    pts = np.array(page.curves[i]["pts"], float)
    if np.allclose(pts[0], pts[-1]): pts = pts[:-1]
    return pts * np.array([1, -1]) / PT_PER_M
# 굵은 테두리(대지)와 회색 채움(동·데크·주차장)을 모양으로 찾기
curves = page.curves
lot_i = max(range(len(curves)), key=lambda i: curves[i].get("linewidth", 0) * (len(curves[i]["pts"]) > 10))
fills = [i for i, c in enumerate(curves) if c.get("fill") and len(c["pts"]) >= 5 and i != lot_i]
def area(P): x, y = P[:, 0], P[:, 1]; return 0.5 * abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1)))
lotP = poly_of(lot_i)
bld = [i for i in fills if curves[i].get("non_stroking_color") and abs(curves[i]["non_stroking_color"][0] - 0.8706) < 0.01]
deck_i = [i for i in fills if abs((curves[i].get("non_stroking_color") or [0])[0] - 0.9569) < 0.01][0]
park_i = [i for i in fills if abs((curves[i].get("non_stroking_color") or [0])[0] - 0.9373) < 0.01][0]

# ---------- 원안 대지와 맞대기 (Umeyama 닮음 변환) ----------
dst = np.array(base["site"]["outline"], float)
assert len(dst) == len(lotP), (len(dst), len(lotP))
def umeyama(src, dst):
    ms, md = src.mean(0), dst.mean(0); s_, d_ = src - ms, dst - md
    U, S, Vt = np.linalg.svd(d_.T @ s_ / len(src)); D = np.eye(2)
    if np.linalg.det(U) * np.linalg.det(Vt) < 0: D[1, 1] = -1
    R = U @ D @ Vt; c = np.trace(np.diag(S) @ D) / s_.var(0).sum()
    return lambda P: (c * (R @ (np.asarray(P) - ms).T)).T + md, c
T, scl = umeyama(lotP, dst)
res = np.abs(T(lotP) - dst).max()
print(f"대지 맞춤: 축척 {scl:.4f}, 최대 오차 {res:.2f} m")

A = T(poly_of(bld[0])); BS = T(poly_of(bld[1])); BH = T(poly_of(bld[2]))
# 이름 붙이기: 가장 큰 = A(식당·카페 160), 가장 작은 = 스튜디오
polys = sorted([A, BS, BH], key=area)
BS, BH, A = polys[0], polys[1], polys[2]
DECK = T(poly_of(deck_i)); PARK = T(poly_of(park_i))
print("면적(도면 축척 보정 전):", [round(area(p), 1) for p in (A, BS, BH, DECK)])

WT = 0.3

def frame(P):
    """가장 긴 변을 x축으로 하는 동 좌표계"""
    P = np.asarray(orient(Polygon(P), 1.0).exterior.coords)[:-1]
    e = np.roll(P, -1, 0) - P; k = np.argmax(np.hypot(e[:, 0], e[:, 1]))
    th = math.atan2(e[k, 1], e[k, 0]); c = np.asarray(Polygon(P).centroid.coords[0])
    R = np.array([[math.cos(-th), -math.sin(-th)], [math.sin(-th), math.cos(-th)]])
    loc = (R @ (P - c).T).T
    return loc, c, th

def to_world_dir(v, th):
    return np.array([v[0] * math.cos(th) - v[1] * math.sin(th), v[0] * math.sin(th) + v[1] * math.cos(th)])

def walls_for(loc, th, floor_kind, door_edge=None, door_at=None):
    """외벽: 외곽선에서 두께 절반만큼 안쪽 중심선. 창은 방향에 따라."""
    inner = np.asarray(Polygon(loc).buffer(-WT / 2, join_style=2).exterior.coords)[:-1]
    inner = np.asarray(orient(Polygon(inner), 1.0).exterior.coords)[:-1]
    walls = []
    n = len(inner)
    for i in range(n):
        a, b = inner[i], inner[(i + 1) % n]; L = float(np.hypot(*(b - a)))
        d = (b - a) / max(L, 1e-6); nrm = np.array([d[1], -d[0]])  # CCW → 오른쪽이 바깥
        wn = to_world_dir(nrm, th)
        south = wn[1] < -0.35 or (wn[0] > 0.5 and wn[1] < 0.2)   # 남·남동·동 → 마당 쪽
        ops = []
        if L > 1.8:
            if south and floor_kind in ("shop", "ground"):
                w = max(1.2, L * (0.72 if floor_kind == "shop" else 0.6)); off = (L - w) / 2
                ops.append({"type": "window", "offset": round(off, 2), "width": round(w, 2), "sill": 0.02,
                            "height": 2.9 if floor_kind == "shop" else 2.4, "mullions": max(1, int(w / 1.4)), **({"transom": 0.82} if floor_kind == "shop" else {})})
            elif south:
                w = max(1.2, L * 0.5); ops.append({"type": "window", "offset": round((L - w) / 2, 2), "width": round(w, 2), "sill": 0.45, "height": 2.0, "mullions": max(1, int(w / 1.5))})
            else:
                k = max(1, int(L / 4.2))
                for j in range(k):
                    cx = L * (j + 0.5) / k; w = min(1.6, L / k - 0.8)
                    if w > 0.6: ops.append({"type": "window", "offset": round(cx - w / 2, 2), "width": round(w, 2), "sill": 0.95, "height": 1.35, "mullions": 1})
        if door_edge is not None and i == door_edge:
            t = door_at if door_at is not None else 0.5
            dw = 1.8 if floor_kind == "shop" else 1.0; doff = L * t - dw / 2
            ops = [o for o in ops if o["offset"] + o["width"] < doff - 0.2 or o["offset"] > doff + dw + 0.2] or ops[:0]
            ops.append({"type": "door", "offset": round(doff, 2), "width": dw, "height": 2.4 if floor_kind == "shop" else 2.2, "glass": True})
        walls.append({"from": [round(a[0], 3), round(a[1], 3)], "to": [round(b[0], 3), round(b[1], 3)], "thickness": WT, "openings": ops})
    return walls, inner

def nearest_edge(inner, th, c, target_world):
    """세계 좌표 target에 가장 가까운 외벽 변 번호와 변 위치(0~1)"""
    R = np.array([[math.cos(-th), -math.sin(-th)], [math.sin(-th), math.cos(-th)]])
    t = R @ (np.asarray(target_world) - c)
    best = None
    for i in range(len(inner)):
        a, b = inner[i], inner[(i + 1) % len(inner)]
        L = np.hypot(*(b - a))
        if L < 2.0: continue
        u = np.clip(np.dot(t - a, b - a) / L ** 2, 0.2, 0.8); p = a + u * (b - a)
        d = np.hypot(*(t - p))
        if best is None or d < best[0]: best = (d, i, float(u))
    return best[1], best[2]

def y_range(poly, x0, x1, inset=0.25):
    """x0~x1 띠 안에서 다각형 안에 온전히 들어가는 y 구간 (축 정렬 실 사각형용)"""
    lo, hi = -1e9, 1e9
    for x in np.linspace(x0, x1, 9):
        seg = poly.intersection(LineString([(x, -1e3), (x, 1e3)]))
        if seg.is_empty: return None
        ys = [p[1] for p in (seg.coords if seg.geom_type == "LineString" else [q for g in seg.geoms for q in g.coords])]
        lo, hi = max(lo, min(ys) + inset), min(hi, max(ys) - inset)
    return (lo, hi) if hi - lo > 1.0 else None

def fit_rect(poly, a, b):
    """끝이 뾰족한 칸은 x 범위를 줄여 가며 들어가는 가장 큰 사각형"""
    best = None
    for sa in np.linspace(0, 0.45, 10):
        for sb in np.linspace(0, 0.45, 10):
            xa, xb = a + (b - a) * sa, b - (b - a) * sb
            if xb - xa < 1.2: continue
            yr = y_range(poly, xa, xb, inset=0.2)
            if yr and (best is None or (xb - xa) * (yr[1] - yr[0]) > best[0]): best = ((xb - xa) * (yr[1] - yr[0]), xa, xb, yr)
    return best

def split_rooms(inner, parts, floor, names_types, facing="s"):
    """x 방향으로 비율대로 나눠 실 만들기 + 칸막이벽(문 포함)"""
    P = Polygon(inner); x0, _, x1, _ = P.bounds; x0 += 0.2; x1 -= 0.2
    xs = [x0]; acc = 0
    for f in parts[:-1]: acc += f; xs.append(x0 + (x1 - x0) * acc)
    xs.append(x1)
    rooms, walls = [], []
    for k, (nm, tp) in enumerate(names_types):
        a, b = xs[k] + (0.1 if k else 0), xs[k + 1] - (0.1 if k < len(parts) - 1 else 0)
        f = fit_rect(P, a, b)
        if f: _, a2, b2, yr = f; rooms.append({"floor": floor, "name": nm, "type": tp, "rect": [round(a2, 2), round(yr[0], 2), round(b2, 2), round(yr[1], 2)], "facing": facing})
        else: print("  ! 실을 넣지 못함:", nm)
    for xb in xs[1:-1]:
        seg = P.intersection(LineString([(xb, -1e3), (xb, 1e3)]))
        if seg.is_empty: continue
        ys = sorted(q[1] for q in (seg.coords if seg.geom_type == "LineString" else [q for g in seg.geoms for q in g.coords]))
        lo, hi = ys[0], ys[-1]; L = hi - lo
        walls.append({"from": [round(xb, 3), round(lo, 3)], "to": [round(xb, 3), round(hi, 3)], "thickness": 0.15,
                      "openings": [{"type": "door", "offset": round(L * 0.5 - 0.5, 2), "width": 1.0, "height": 2.2}]})
    return rooms, walls

def r2(P): return [[round(float(x), 3), round(float(y), 3)] for x, y in P]

buildings = []
park_c = np.asarray(Polygon(PARK).centroid.coords[0]); deck_c = np.asarray(Polygon(DECK).centroid.coords[0])

# ---- A동 식당 + 카페 (단층) ----
loc, c, th = frame(A)
_, inner = walls_for(loc, th, "shop")
# 출입: 남쪽 긴 변(외부공간 쪽) — 가장 남쪽을 보는 긴 변
best = None
for i in range(len(inner)):
    a, b = inner[i], inner[(i + 1) % len(inner)]; L = np.hypot(*(b - a)); d = (b - a) / L
    wn = to_world_dir(np.array([d[1], -d[0]]), th)
    if L > 6 and (best is None or wn[1] < best[0]): best = (wn[1], i)
wallsA, inner = walls_for(loc, th, "shop", door_edge=best[1], door_at=0.62)
roomsA, partA = split_rooms(inner, [0.24, 0.42, 0.34], 0, [("A동 주방", "kitchen"), ("A동 식당 홀", "dining"), ("A동 카페", "lounge")])
buildings.append({"name": "A동 식당·카페", "position": r2([c])[0], "rotation": round(math.degrees(th), 3),
                  "floors": [{"name": "1층", "elevation": 0, "slab": 0.3, "height": 4.2, "outline": r2(loc), "walls": wallsA + partA, "extras": []}],
                  "roof": {"type": "flat", "outline": r2(loc), "thickness": 0.3, "parapet": 0.45}, "rooms": roomsA})

# ---- B동 두 건물 (2층) ----
def two_storey(P, name, rooms1, parts1, rooms2, parts2, door_target):
    loc, c, th = frame(P)
    _, inner = walls_for(loc, th, "ground")
    de, du = nearest_edge(inner, th, c, door_target)
    w1, inner = walls_for(loc, th, "ground", door_edge=de, door_at=du)
    w2, _ = walls_for(loc, th, "upper")
    r1, p1 = split_rooms(inner, parts1, 0, rooms1)
    r2_, p2 = split_rooms(inner, parts2, 1, rooms2)
    # 계단: 첫 칸막이벽 옆, 북쪽 벽을 따라 두 번 꺾어 오름 (1층 3.3m = 18단)
    Pin = Polygon(inner); x0, y0, x1, y1 = Pin.bounds
    xs = x0 + (x1 - x0) * parts1[0]
    yr = y_range(Pin, xs - 2.6, xs + 0.2, inset=0.15) or (y0 + 0.5, y1 - 0.5)
    sy = yr[1] - 0.55
    st = [{"type": "stairs", "at": [round(xs - 2.6, 2), round(sy, 2)], "dir": 0, "steps": 9, "width": 0.95, "material": "deck"},
          {"type": "stairs", "at": [round(xs + 0.0, 2), round(sy - 1.0, 2)], "dir": 180, "steps": 9, "width": 0.95, "z": 1.65, "material": "deck"}]
    void = [[round(xs - 2.75, 2), round(sy - 1.55, 2)], [round(xs + 0.1, 2), round(sy - 1.55, 2)], [round(xs + 0.1, 2), round(sy + 0.55, 2)], [round(xs - 2.75, 2), round(sy + 0.55, 2)]]
    return {"name": name, "position": r2([c])[0], "rotation": round(math.degrees(th), 3),
            "floors": [{"name": "1층", "elevation": 0, "slab": 0.3, "height": 3.3, "outline": r2(loc), "walls": w1 + p1, "extras": st},
                       {"name": "2층", "elevation": 3.3, "slab": 0.3, "height": 3.3, "outline": r2(loc), "walls": w2 + p2, "extras": [], "voids": [void]}],
            "roof": {"type": "flat", "outline": r2(loc), "thickness": 0.3, "parapet": 0.45}, "rooms": r1 + r2_}

buildings.append(two_storey(BS, "B동 스튜디오", [("B 스튜디오 작업실", "office")], [1.0], [("B 스튜디오 숙소", "studio")], [1.0], park_c))
buildings.append(two_storey(BH, "B동 게스트하우스·집",
                            [("게스트 라운지", "lounge"), ("게스트 주방", "kitchen"), ("게스트룸", "bedroom")], [0.36, 0.28, 0.36],
                            [("집 거실", "living"), ("집 다이닝", "dining"), ("집 안방", "bedroom")], [0.38, 0.27, 0.35], deck_c))
# 1개 실 동은 계단 자리를 위해 실 크기를 조금 줄임 (스튜디오)
for b in buildings:
    for r in b["rooms"]:
        r["ceiling"] = 3.0 if b["floors"][0]["height"] < 4 else 3.6

# ---------- 스펙 조립 ----------
spec = copy.deepcopy(base)
def reroot(o):
    if isinstance(o, dict): return {k: reroot(v) for k, v in o.items()}
    if isinstance(o, list): return [reroot(v) for v in o]
    if isinstance(o, str) and o.lower().endswith((".jpg", ".png", ".json", ".webp")) and not o.startswith(("projects/", "../", "http")):
        return "../gangjeong-2877-1/" + o
    return o
for k in ("materials", "landscape", "references", "site", "render"):
    if k in spec: spec[k] = reroot(spec[k])
spec["name"] = "강정동 2877-1 변경안 (2개 동)"
spec["subtitle"] = "제주 서귀포 · A동 식당·카페 · B동 스튜디오 + 게스트하우스·집"
spec["buildings"] = buildings
spec["materials"]["deckwood"] = {"texture": "../gangjeong-2877-1/rooms/v1/tex/R02_floor.jpg", "tile": 1.1, "roughness": 0.8}  # 원안 데크 사진에서 뽑은 목재
ccw = lambda P: np.asarray(orient(Polygon(P), -1.0).exterior.coords)[:-1]  # 대지 쪽 면은 원안처럼 시계 방향
PARK, DECK = ccw(PARK), ccw(DECK)
spec["site"]["areas"] = [
    {"outline": r2(PARK), "material": "paving", "height": 0.04},
    {"outline": r2(DECK), "material": "deckwood", "height": 0.32},  # 연결 데크 (1층 바닥 높이)
]
for k in ("hero", "gallery", "photoVersions"):
    spec.pop(k, None)
spec["variants"] = [{"id": "gangjeong-2877-1", "name": "원안 (3개 동)"}, {"id": "gangjeong-2877-1-alt", "name": "변경안 (2개 동)"}]
# 정원: 돌담은 그대로, 길은 주차장 → A동 출입문, 주차장 → 스튜디오, 스튜디오 ↔ 데크 ↔ 게스트하우스
def door_world(b):
    th = math.radians(b["rotation"]); c = np.array(b["position"])
    for w in b["floors"][0]["walls"]:
        for o in w.get("openings", []):
            if o["type"] == "door" and w["thickness"] >= WT:
                a, bb = np.array(w["from"]), np.array(w["to"]); L = np.hypot(*(bb - a)); d = (bb - a) / L
                p = a + d * (o["offset"] + o["width"] / 2) + np.array([d[1], -d[0]]) * 1.2
                return (c + to_world_dir(p, th)).round(2).tolist()
    return c.tolist()
pc = park_c.round(2).tolist()
dA, dS, dH = door_world(buildings[0]), door_world(buildings[1]), door_world(buildings[2])
spec["garden"]["paths"] = [[pc, [(pc[0] + dA[0]) / 2 + 2, (pc[1] + dA[1]) / 2], dA],
                           [pc, [(pc[0] + dS[0]) / 2, (pc[1] + dS[1]) / 2 - 3], dS]]
# 보기 시점
views = [v for v in base["views"] if v["name"] in ("드론 뷰", "대지 주변 조감", "한라산 조망", "지적도 비교 (위)", "주변 1km (위)", "동측 도로에서", "원경 조감", "남쪽 바다", "섬 전체", "전경 조감")]
def front(b, label, dist=16, h=1.6):
    th = math.radians(b["rotation"]); c = np.array(b["position"])
    nrm = to_world_dir(np.array([0, -1.0]), th)
    if nrm[1] > 0: nrm = -nrm
    e = c + nrm * dist
    return {"name": label, "eye": [round(e[0], 2), round(e[1], 2), h], "target": [round(c[0], 2), round(c[1], 2), 2.4], "fov": 50}
views += [front(buildings[0], "A동 정면 (식당·카페)", 18), front(buildings[2], "B동 정면", 20),
          {"name": "B동 연결 데크", "eye": [round(deck_c[0] + 2, 2), round(deck_c[1] - 15, 2), 4.5], "target": [round(deck_c[0], 2), round(deck_c[1], 2), 1.5], "fov": 50}]
spec["views"] = views
spec["hero"] = None
spec["summary"] = {"대지": "1,969㎡", "건축면적": "317.78㎡", "연면적": "470.20㎡", "건폐율": "16.16%", "용적률": "23.92%", "주차": "7대"}

out_dir = os.path.join(ROOT, "gangjeong-2877-1-alt"); os.makedirs(out_dir, exist_ok=True)
json.dump(spec, open(os.path.join(out_dir, "building.json"), "w"), ensure_ascii=False, indent=1)
# 원안에도 변경안으로 가는 스위치
base["variants"] = spec["variants"]
json.dump(base, open(os.path.join(ROOT, "gangjeong-2877-1", "building.json"), "w"), ensure_ascii=False, indent=1)
idx = json.load(open(os.path.join(ROOT, "index.json")))
if not any(p["id"] == "gangjeong-2877-1-alt" for p in idx):
    idx.append({"id": "gangjeong-2877-1-alt", "name": spec["name"], "subtitle": spec["subtitle"], "thumb": "../gangjeong-2877-1/thumb.jpg"})
json.dump(idx, open(os.path.join(ROOT, "index.json"), "w"), ensure_ascii=False, indent=1)
for b in buildings:
    P = Polygon(b["floors"][0]["outline"])
    print(b["name"], "외곽 면적", round(P.area, 1), "㎡ ·", len(b["rooms"]), "실 ·", [r["name"] for r in b["rooms"]])
