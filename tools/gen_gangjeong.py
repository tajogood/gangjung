"""강정동 2877-1 (A·B·C동) building.json 생성기
도면 좌표계: 각 동마다 평면도 왼쪽아래 기준 (x=오른쪽, y=위쪽, m)
대지 좌표계: 배치도(1/400) 이미지 픽셀 → m. 배치도 위쪽 = 서쪽, 오른쪽 = 북쪽.
"""
import json, math, os

S = 12.4 / 1.043  # 배치도 px/m — 네이버 지적도(20m 축척)와 대지 경계 맞춤으로 보정
def site(px, py): return [round((px - 1100) / S, 2), round((550 - py) / S, 2)]

def place(frame_center, site_px, rot):
    """동 좌표 frame_center 가 배치도 픽셀 site_px 에 오도록 position 계산"""
    sx, sy = site(*site_px); a = math.radians(rot)
    cx, cy = frame_center
    return [round(sx - (cx * math.cos(a) - cy * math.sin(a)), 3), round(sy - (cx * math.sin(a) + cy * math.cos(a)), 3)]

def rect(x0, y0, x1, y1): return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
def W(a, b, t=0.3, ops=None, **kw):
    d = {"from": a, "to": b, "thickness": t}
    if ops: d["openings"] = ops
    d.update(kw); return d
def win(off, w, sill=1.05, h=1.5, **kw): return {"type": "window", "offset": off, "width": w, "sill": sill, "height": h, **kw}
def door(off, w=0.9, h=2.1, **kw): return {"type": "door", "offset": off, "width": w, "height": h, **kw}
def glassdoor(off, w, h=2.75, **kw): return {"type": "window", "offset": off, "width": w, "sill": 0.02, "height": h, **kw}
def slabx(outline, z, h, mat="slab"): return {"type": "extrude", "outline": outline, "z": z, "height": h, "material": mat}
def rail(a, b, z, h=1.1): return {"type": "railing", "from": a, "to": b, "z": z, "height": h}
def col(x, y, h, z=0): return {"type": "box", "at": [x, y], "z": z, "size": [0.3, 0.3, h], "material": "wall"}
E = 0.15  # 외벽 중심선 → 외곽

# ---------------- A동 (1층 사무소, 데크 + 다락) ----------------
A = {
  "name": "A동",
  "floors": [{
    "name": "1층", "elevation": 0, "slab": 0.3, "height": 4.5,
    "outline": rect(-E, -E, 11.8 + E, 4.7 + E),
    "walls": [
      W([3.6, 0], [11.8, 0], ops=[win(2.85, 2.3, mullions=1)]),               # 남측
      W([11.8, 0], [11.8, 4.7], ops=[glassdoor(0.12, 4.45, mullions=2, transom=0.8)]),  # 동측 대형창
      W([11.8, 4.7], [3.6, 4.7], ops=[win(6.2, 0.6, sill=1.1, h=1.5)]),      # 북측 화장실창
      W([3.6, 4.7], [3.6, 0], ops=[door(3.55, 0.95, glass=True)]),            # 데크쪽 출입문
      W([6.3, 1.3], [6.3, 4.7], t=0.2),
      W([3.6, 3.2], [4.6, 3.2], t=0.15), W([5.6, 3.2], [6.3, 3.2], t=0.15),
      W([3.6, 1.3], [4.4, 1.3], t=0.15), W([5.6, 1.3], [6.3, 1.3], t=0.15),
    ],
    "extras": [
      slabx(rect(0, 0, 3.6, 4.7), 0.3, 0.02, "deck"),
      slabx(rect(3.6, 1.3, 6.3, 4.7), 3.0, 0.15),                             # 다락 바닥
      slabx(rect(-E, -E, 3.6, 4.7 + E), 3.05, 0.4, "wall"),                   # 데크 캐노피 (RF +3.6)
      col(0.0, 0.0, 3.05), col(0.0, 4.7, 3.05),
      {"type": "stairs", "at": [6.6, 4.3], "dir": 0, "steps": 2, "width": 0.6, "material": "deck"},
    ],
  }],
  "roof": {"type": "flat", "outline": rect(3.6 - E, -E, 11.8 + E, 4.7 + E), "thickness": 0.3, "parapet": 0},
}
A["position"] = place((5.9, 2.35), (827, 547), 0); A["rotation"] = 0

# ---------------- B동 (1층 사무소/라운지, 2층 주택 2가구) ----------------
B1 = {
  "name": "1층", "elevation": 0, "slab": 0.3, "height": 3.3,
  "outline": rect(-E, -E, 18 + E, 6.9 + E),
  "walls": [
    W([0, 0], [9.6, 0], ops=[glassdoor(3.7, 2.8, h=2.75, mullions=1, transom=0.69)]),
    W([12.3, 0], [18, 0], ops=[glassdoor(0.85, 4.0, h=2.75, mullions=2, transom=0.69)]),
    W([18, 0], [18, 6.9], ops=[glassdoor(5.0, 1.15, h=2.8, transom=0.65)]),
    W([18, 6.9], [12.3, 6.9]),
    W([9.6, 6.9], [0, 6.9], ops=[door(0.95, 0.8, 2.0)]),
    W([0, 6.9], [0, 0]),
    W([9.6, 0], [9.6, 6.9], t=0.2, ops=[door(2.4, 0.9)]),
    W([12.3, 0], [12.3, 6.9], t=0.2, ops=[door(2.4, 0.9)]),
    W([7.8, 3.5], [7.8, 6.9], t=0.15), W([7.8, 3.5], [9.6, 3.5], t=0.15), W([7.8, 5.4], [9.6, 5.4], t=0.15),
  ],
  "extras": [
    {"type": "stairs", "at": [10.0, 3.3], "dir": 90, "steps": 9, "riser": 0.183, "width": 1.1, "material": "slab"},
    {"type": "stairs", "at": [11.9, 6.0], "dir": 270, "steps": 9, "riser": 0.183, "width": 1.1, "z": 1.65, "material": "slab"},
    slabx(rect(9.6, 6.0, 12.3, 6.8), 1.55, 0.2),  # 계단참
  ],
}
B2 = {
  "name": "2층", "elevation": 3.3, "slab": 0.3, "height": 3.6,
  "outline": rect(-E, -E, 18 + E, 6.9 + E),
  "walls": [
    # 서측 세대
    W([0, 3.0], [6.6, 3.0], ops=[door(0.8, 2.45, h=2.25, glass=True, mullions=1)]),
    W([6.6, 3.0], [6.6, 1.2]),
    W([6.6, 1.2], [9.6, 1.2], ops=[win(0.25, 0.5, sill=1.0, h=1.2)]),
    W([9.6, 6.9], [0, 6.9], ops=[win(1.6, 1.15, sill=0.97, h=1.4)]),
    W([0, 6.9], [0, 3.0], ops=[win(1.0, 0.95, sill=0.97, h=1.4)]),
    W([9.6, 1.2], [9.6, 6.9], t=0.2, ops=[door(0.4, 0.9)]),
    W([6.1, 3.0], [6.1, 6.9], t=0.15, ops=[door(1.2, 0.8)]),
    W([6.1, 4.3], [8.2, 4.3], t=0.15), W([8.2, 1.2], [8.2, 3.0], t=0.15),
    # 동측 세대
    W([12.3, 1.2], [18, 1.2], ops=[door(2.3, 2.55, h=2.25, glass=True, mullions=1)]),
    W([18, 1.2], [18, 6.9], ops=[win(2.2, 2.8, sill=1.0, h=1.37, mullions=1)]),
    W([18, 6.9], [12.3, 6.9], ops=[win(3.7, 0.6, sill=0.97, h=1.4)]),
    W([12.3, 6.9], [12.3, 1.2], t=0.2, ops=[door(3.5, 0.9)]),
    W([12.3, 5.2], [14.6, 5.2], t=0.15), W([14.6, 5.2], [14.6, 6.9], t=0.15),
  ],
  "extras": [
    slabx(rect(0, 0, 6.6, 3.0), 0.3, 0.02, "deck"),
    slabx(rect(6.6, 0, 18, 1.2), 0.3, 0.02, "deck"),
    rail([0, 0], [18, 0], 0.3), rail([0, 0], [0, 3.0], 0.3), rail([18, 0], [18, 1.2], 0.3),
    {**slabx(rect(-E, 3.0 - E, 9.6, 6.9 + E), 3.6, 0.3, "wall"), "role": "roof"},
    {**slabx(rect(6.6 - E, 1.2 - E, 9.6, 3.0), 3.6, 0.3, "wall"), "role": "roof"},
    {**slabx(rect(12.3, 1.2 - E, 18 + E, 6.9 + E), 3.6, 0.3, "wall"), "role": "roof"},
    {**slabx(rect(9.6, 1.2, 12.3, 6.9), 3.3, 0.15, "wall"), "role": "roof"},   # 계단실 상부 얇은 슬래브
  ],
}
B = {"name": "B동", "floors": [B1, B2]}
B["rotation"] = 21; B["position"] = place((9.0, 4.05), (1211.5, 494.75), 21)

# ---------------- C동 (본동 2층 + 사선 별채 스튜디오) ----------------
cs = math.cos(math.radians(49)); sn = math.sin(math.radians(49))
C1 = {
  "name": "1층", "elevation": 0, "slab": 0.3, "height": 3.3,
  "outline": rect(-E, -E, 11 + E, 7.5 + E),
  "walls": [
    W([3.1, 0], [3.1, 7.5], ops=[glassdoor(0.2, 3.4, h=2.7, mullions=3), glassdoor(3.95, 3.4, h=2.7, mullions=3)]),
    W([3.1, 7.5], [11, 7.5], ops=[win(4.4, 0.6, sill=1.05, h=1.5), win(6.8, 0.6, sill=1.05, h=1.5)]),
    W([11, 7.5], [11, 0], ops=[door(0.5, 0.8), win(3.6, 1.8, sill=1.9, h=1.1)]),
    W([11, 0], [3.1, 0], ops=[door(0.15, 1.0, h=2.3, glass=True), win(3.8, 2.4, sill=1.05, h=1.5, mullions=1)]),
    W([8.3, 6.0], [8.3, 7.5], t=0.2), W([8.3, 3.9], [8.3, 4.4], t=0.2),
    W([8.3, 6.0], [9.5, 6.0], t=0.2), W([10.3, 6.0], [11, 6.0], t=0.2),
    W([8.3, 3.9], [11, 3.9], t=0.2), W([8.3, 1.9], [11, 1.9], t=0.2),
  ],
  "extras": [
    slabx([[0, 7.5], [0, 3.03], [-3.09, -0.48], [0.44, -3.54], [3.56, 0], [3.1, 0], [3.1, 7.5]], 0, 0.325, "deck"),
    col(0.0, 7.5, 3.0, 0.3), col(0.0, 3.2, 3.0, 0.3),
    {"type": "stairs", "at": [8.45, 2.4], "dir": 0, "steps": 9, "riser": 0.183, "width": 0.9, "material": "slab"},
    {"type": "stairs", "at": [10.9, 3.4], "dir": 180, "steps": 9, "riser": 0.183, "width": 0.9, "z": 1.65, "material": "slab"},
  ],
}
c2_outline = [[-E, -E], [3.1, -E], [3.1, 3.82], [7.3, 3.82], [7.3, -E], [8.3, -E], [8.3, 1.9], [11 + E, 1.9], [11 + E, 7.5 + E], [-E, 7.5 + E]]
C2 = {
  "name": "2층", "elevation": 3.3, "slab": 0.3, "height": 3.3,
  "outline": c2_outline,
  "walls": [
    W([0, 0], [0, 7.5], ops=[win(0.9, 2.1, sill=1.3, h=1.2, mullions=1), win(3.7, 0.85, sill=1.3, h=1.2), win(5.4, 0.85, sill=1.3, h=1.2)]),
    W([0, 7.5], [11, 7.5], ops=[win(3.8, 1.55, sill=1.1, h=1.4, mullions=1), win(7.45, 0.6, sill=1.1, h=1.4)]),
    W([11, 7.5], [11, 0], ops=[win(1.0, 0.6, sill=1.1, h=1.4), win(3.6, 1.8, sill=0.0, h=2.6)]),
    W([11, 0], [0, 0], ops=[win(0.1, 1.0, sill=0.0, h=2.6), win(3.6, 2.4, sill=1.08, h=1.45, mullions=1), door(8.0, 0.9, h=2.2, glass=True)]),
    W([3.1, 0], [3.1, 3.82], t=0.2), W([3.1, 4.6], [3.1, 7.5], t=0.2),
    W([3.1, 4.88], [4.0, 4.88], t=0.15), W([5.4, 4.88], [6.3, 4.88], t=0.15), W([6.3, 4.88], [6.3, 7.5], t=0.15),
    W([8.3, 3.9], [8.3, 7.5], t=0.2, ops=[door(0.2, 0.8)]), W([8.3, 3.9], [11, 3.9], t=0.2), W([8.3, 0], [8.3, 1.9], t=0.2),
    W([0, 5.0], [2.2, 5.0], t=0.15), W([0, 3.85], [2.2, 3.85], t=0.15),
  ],
  "extras": [
    rail([3.1, 3.82], [7.3, 3.82], 0.3, 1.0), rail([7.3, 3.82], [7.3, 0], 0.3, 1.0),
    # 데크 위 옥상테라스 (RF 약 +3.75) + 투명난간
    slabx([[0, 3.03], [-3.09, -0.48], [0.44, -3.54], [3.56, 0], [0, 0]], 0.05, 0.4, "wall"),
    rail([0, 3.03], [-3.09, -0.48], 0.45, 1.05), rail([0.44, -3.54], [3.56, 0], 0.45, 1.05),
  ],
}
C = {"name": "C동", "floors": [C1, C2], "roof": {"type": "flat", "outline": rect(-E, -E, 11 + E, 7.5 + E), "thickness": 0.3, "parapet": 0}}
C_ROT = -13.7
C["rotation"] = C_ROT; C["position"] = place((5.5, 3.75), (1553, 295), C_ROT)

# 별채(스튜디오): C동 좌표의 (-8.47,-6.67)에서 -41° 회전된 4.7 x 8.2 매스. A동과 같은 구성
W1 = {
  "name": "1층", "elevation": 0, "slab": 0.3, "height": 4.5,
  "outline": rect(-E, -E, 4.7 + E, 8.2 + E),
  "walls": [
    W([0, 0], [4.7, 0], ops=[glassdoor(0.12, 4.45, mullions=2, transom=0.8)]),
    W([4.7, 0], [4.7, 8.2], ops=[win(3.1, 2.3, mullions=1), door(7.15, 0.9)]),
    W([4.7, 8.2], [0, 8.2]),
    W([0, 8.2], [0, 0], ops=[win(0.75, 0.55, sill=1.1, h=1.5)]),
    W([0, 5.5], [3.4, 5.5], t=0.2), W([1.5, 5.5], [1.5, 6.1], t=0.15), W([1.5, 7.1], [1.5, 8.2], t=0.15),
  ],
  "extras": [slabx(rect(0, 5.5, 3.4, 8.2), 2.85, 0.15)],
}
Wn = {"name": "C동 별채(스튜디오)", "floors": [W1], "roof": {"type": "flat", "outline": rect(-E, -E, 4.7 + E, 8.2 + E), "thickness": 0.3, "parapet": 0}}
# C동 좌표 → 대지 좌표
a = math.radians(C_ROT); ox, oy = -8.47, -6.67
Wn["position"] = [round(C["position"][0] + ox * math.cos(a) - oy * math.sin(a), 3), round(C["position"][1] + ox * math.sin(a) + oy * math.cos(a), 3)]
Wn["rotation"] = round(C_ROT - 41, 2)

# ---------------- 대지 ----------------
lot_px = [(725,500),(1027,513),(1313,397),(1347,252),(1404,318),(1479,212),(1690,263),(1618,383),(1501,564),(1271,644),(1172,747),(821,878),(679,865),(697,603)]
lot = [site(*p) for p in lot_px]
area = abs(sum(lot[i][0]*lot[(i+1)%len(lot)][1]-lot[(i+1)%len(lot)][0]*lot[i][1] for i in range(len(lot))))/2
parking = [site(*p) for p in [(690,741),(888,760),(881,842),(820,841),(817,867),(681,855)]]
tree_disp = [(1275,515),(1095,750),(1350,700),(1620,555),(1500,620),(1745,500),(580,1090),(870,1120),(520,880),(1050,1000),(260,830),(700,770),(1660,300),(1180,830),(400,1000)]
trees = []
for i, (dx, dy) in enumerate(tree_disp):
    x, y = site(650 + dx * 0.535, 180 + dy * 0.535); trees.append([x, y, [4.5, 6, 5, 7, 5.5][i % 5]])

A["rooms"] = [
  {"floor": 0, "name": "A동 스튜디오", "type": "office", "rect": [6.45, 0.15, 11.65, 4.55], "facing": "e", "ceiling": 3.1},
  {"floor": 0, "name": "A동 데크", "type": "deck", "rect": [0.2, 0.3, 3.4, 4.4], "facing": "s"},
]
B["rooms"] = [
  {"floor": 0, "name": "B동 다목적홀", "type": "hall", "rect": [0.15, 0.15, 7.65, 6.75], "facing": "s"},
  {"floor": 0, "name": "B동 라운지", "type": "lounge", "rect": [12.45, 0.15, 17.85, 3.8], "facing": "s"},
  {"floor": 0, "name": "B동 주방", "type": "kitchen", "rect": [12.45, 3.95, 17.85, 6.75], "facing": "s"},
  {"floor": 1, "name": "B동 서측세대 거실", "type": "living", "rect": [0.15, 3.15, 5.95, 6.75], "facing": "s"},
  {"floor": 1, "name": "B동 서측세대 침실", "type": "bedroom", "rect": [6.2, 4.4, 9.5, 6.75], "facing": "n"},
  {"floor": 1, "name": "B동 동측세대 거실", "type": "living", "rect": [14.7, 1.35, 17.85, 4.9], "facing": "e"},
  {"floor": 1, "name": "B동 동측세대 주방", "type": "kitchen", "rect": [12.45, 1.35, 14.55, 5.1], "facing": "e"},
  {"floor": 1, "name": "B동 2층 테라스", "type": "deck", "rect": [0.3, 0.3, 6.4, 2.8], "facing": "s"},
]
C["rooms"] = [
  {"floor": 0, "name": "C동 거실", "type": "living", "rect": [3.3, 0.2, 8.1, 3.7], "facing": "w", "ceiling": 3.0},
  {"floor": 0, "name": "C동 다이닝", "type": "dining", "rect": [3.3, 3.9, 8.1, 7.3], "facing": "w"},
  {"floor": 0, "name": "C동 주방", "type": "kitchen", "rect": [8.45, 4.05, 10.85, 5.9], "facing": "w"},
  {"floor": 0, "name": "C동 데크", "type": "deck", "rect": [0.25, 3.6, 2.9, 7.25], "facing": "w"},
  {"floor": 1, "name": "C동 침실1", "type": "bedroom", "rect": [0.15, 0.15, 2.95, 3.75], "facing": "s"},
  {"floor": 1, "name": "C동 다실", "type": "tearoom", "rect": [3.25, 4.98, 6.2, 7.35], "facing": "n"},
  {"floor": 1, "name": "C동 침실2", "type": "bedroom", "rect": [8.45, 4.0, 10.85, 7.35], "facing": "e"},
]
Wn["rooms"] = [
  {"floor": 0, "name": "별채 스튜디오", "type": "studio", "rect": [0.2, 0.2, 4.5, 5.3], "facing": "s", "ceiling": 3.1},
]
for _b in [A, B, C, Wn]:
    for _f in _b["floors"]:
        _f["slabMaterial"] = "wall"   # 슬래브 옆면도 외단열 마감으로 연속
spec = {
  "name": "강정동 2877-1 근생 및 단독주택",
  "subtitle": "A동 사무소 · B동 사무소+다가구 · C동 다가구+사무소",
  "location": {"address": "제주 서귀포시 강정동 2877-1", "lat": 33.2370, "lng": 126.4800, "utcOffset": 9, "northAngle": 90,
               "note": "지도 핀·강정항(33°14′N 126°29′E) 기준 근사값. 배치도 방위표 기준 도면 오른쪽이 북쪽"},
  "defaults": {"wallThickness": 0.3},
  "finishes": {"wall": "photo-stucco", "roof": "photo", "frame": "darkgrey", "glass": "clear", "door": "walnut", "deck": "photo", "floor": "oak", "interior": "white"},
  "materials": {
    "wall":  {"color": "#efede6", "roughness": 0.92, "pattern": "plaster", "tile": 2},
    "slab":  {"color": "#cfcac0", "roughness": 0.9},
    "roof":  {"color": "#9a9d98", "roughness": 0.8},
    "frame": {"color": "#33363a", "roughness": 0.35, "metalness": 0.5},
    "glass": {"glass": True, "color": "#8fa9b8", "opacity": 0.38},
    "door":  {"color": "#3b3e42", "roughness": 0.5},
    "deck":  {"color": "#a07a55", "pattern": "wood", "tile": 1.2, "roughness": 0.8},
    "ground": {"color": "#6f7d50", "roughness": 1},
    "lot":   {"texture": "tex/ext_lawn.jpg", "tile": 2.2, "roughness": 1},
    "paving": {"color": "#b9b6ae", "pattern": "concrete", "tile": 3},
    "tree":  {"color": "#3f5a2e", "roughness": 1},
  },
  "site": {"outline": lot, "areas": [{"outline": parking, "material": "paving", "height": 0.04}], "trees": trees},
  "buildings": [A, B, C, Wn],
  "render": {"minutes": 15 * 60},
  "references": [
    {"src": f"drawings/{n}.jpg", "title": t} for n, t in [
      ("00-site", "건물배치도 1/400"), ("01-summary", "설계개요"), ("A-1F", "A동 1층 평면도"), ("A-attic", "A동 다락 평면도"),
      ("A-elev1", "A동 입면도-1"), ("A-elev2", "A동 입면도-2"), ("A-section", "A동 단면도"),
      ("B-1F", "B동 1층 평면도"), ("B-2F", "B동 2층 평면도"), ("B-elev1", "B동 입면도-1"), ("B-elev2", "B동 입면도-2"), ("B-section", "B동 단면도"), ("B-area", "B동 면적산출표"),
      ("C-1F", "C동 1층 평면도"), ("C-2F", "C동 2층 평면도"), ("C-elev1", "C동 입면도-1"), ("C-elev2", "C동 입면도-2"), ("C-section", "C동 단면도"), ("C-area", "C동 면적산출표")]
  ],
}
def f2s(b, x, y):
    a = math.radians(b["rotation"]); px, py = b["position"]
    return [round(px + x * math.cos(a) - y * math.sin(a), 2), round(py + x * math.sin(a) + y * math.cos(a), 2)]
def view(name, b, eye, tgt, fov=50):
    return {"name": name, "eye": f2s(b, eye[0], eye[1]) + [eye[2]], "target": f2s(b, tgt[0], tgt[1]) + [tgt[2]], "fov": fov}
centers = [f2s(A, 5.9, 2.35), f2s(B, 9, 3.45), f2s(C, 5.5, 3.75), f2s(Wn, 2.35, 4.1)]
spec["site"]["trees"] = []   # 마당 안 조경수는 시야를 가려 제거 (요청)
# ---------------- 정원: 제주 돌담 + 디딤돌 길 ----------------
# 돌담: 대지 경계를 따라 쌓되 남측 주차 진입부(P12-P13 변)는 비움
lot_open = [site(*p) for p in lot_px[12:] + lot_px[:12]]   # P13 → … → P12
def lot_point(px): return site(*px)
park_c = site(785, 805)
def bpt(b, x, y): return f2s(b, x, y)
paths = [
  [park_c, site(800, 700), bpt(A, 1.8, -1.2)],                                  # 주차장 → A동 데크
  [park_c, site(900, 720), site(1050, 640), bpt(B, 10.95, -1.4)],                # 주차장 → B동 현관
  [bpt(B, 13.5, -1.4), site(1330, 470), bpt(C, 10.3, -1.4)],                     # B동 → C동 현관
  [bpt(C, 2.0, -1.2), bpt(Wn, 4.9, 7.4)],                                        # C동 데크 → 별채
]
spec["hero"] = {
  "title": "강정 2877-1",
  "kicker": "제주 서귀포 · 근린생활시설과 단독주택 3개 동",
  "text": "강정천 옆, 바다를 앞에 두고 한라산을 등진 대지. 하얀 세 동이 돌담 안 정원을 둘러쌉니다. 3D로 들어가 동을 클릭하면 지붕이 열리고 안이 보여요.",
  "stats": [["1,969", "㎡", "대지 면적"], ["3", "개 동", "A · B · C동"], ["470.20", "㎡", "연면적"]],
}
spec["gallery"] = [
  {"src": "gallery/sunset-sea.jpg", "title": "선셋 · 바다 전망", "view": "드론 뷰", "mode": "sunset"},
  {"src": "gallery/sunset-aerial.jpg", "title": "선셋 · 남쪽 전경", "view": "드론 뷰", "mode": "sunset"},
  {"src": "gallery/golden.jpg", "title": "골든아워", "view": "드론 뷰", "mode": "golden"},
  {"src": "gallery/afternoon.jpg", "title": "오후", "view": "드론 뷰", "mode": "photo"},
  {"src": "gallery/terrace.jpg", "title": "2층 테라스", "view": "C동 데크·별채", "mode": "golden"},
]
spec["garden"] = {"wall": {"path": [[round(x, 2), round(y, 2)] for x, y in lot_open], "height": 1.1},
                  "paths": [[[round(x, 2), round(y, 2)] for x, y in pth] for pth in paths], "seed": 7}

spec["views"] = [
    {"name": "드론 뷰", "en": True, "eye": [88, -72, 40], "target": [-6, 8, 2], "fov": 42},
    {"name": "대지 주변 조감", "en": True, "eye": [-170, -270, 150], "target": [0, 0, 0], "fov": 45},
    {"name": "한라산 조망", "en": True, "eye": [-55, -105, 2.5], "target": [420, 1800, 70], "fov": 38},
    {"name": "지적도 비교 (위)", "en": True, "eye": [4.0, -16.0, 300], "target": [4.0, -15.99, 0], "fov": 40},
    {"name": "주변 1km (위)", "en": True, "eye": [-100, -40, 2300], "target": [-100, -39.99, 0], "fov": 45},
    {"name": "동측 도로에서", "en": True, "eye": [33, -32, 1.7], "target": [-6, 12, 4], "fov": 55},
    {"name": "원경 조감", "en": True, "eye": [-1500, -2600, 900], "target": [600, 1500, 0], "fov": 50},
    {"name": "남쪽 바다", "en": True, "eye": [10, 30, 25], "target": [0, -1500, -25], "fov": 55},
    {"name": "섬 전체", "en": True, "eye": [6000, -40000, 24000], "target": [6000, 9000, 0], "fov": 45},
    view("전경 조감", B, (0, -55, 42), (8, 10, 0), 45),
    view("A동 정면", A, (5.9, -14, 1.6), (5.9, 2.35, 2.2)),
    view("B동 정면", B, (9, -19, 1.6), (9, 3.45, 3.4)),
    view("C동 정면", C, (5.5, -20, 1.6), (4.5, 2.0, 3.0)),
    view("C동 데크·별채", C, (-14, 10, 1.6), (-1, 0, 2.5)),
    view("B동 2층 테라스", B, (2.5, 0.6, 5.2), (16, 1.0, 4.6), 65),
]
# ---------------- 주변 풍경 (사용자 제공 네이버 지도 기준) ----------------
import numpy as np
CTX = json.load(open(os.path.join(os.path.dirname(__file__), "context.json")))
NEAR_K, NEAR_PIN = 4.35, (546, 363)
MID_MPP, MID_PIN = 2.2, (594, 462.5)
# 배치도 대지 경계 ↔ 지적도(위성 확대) 대지 경계: 확실한 꼭짓점끼리 닮음변환 맞춤
_sp = [(725,500),(1027,513),(1313,397),(1347,252),(1404,318),(1479,212),(1690,263),(1618,383),(1501,564),(1271,644),(1172,747),(821,878),(679,865),(697,603)]
_mp = [(434,170),(490,200),(546,238),(575,322.5),(610,356),(624,380),(659,487.5),(656,539),(562.5,532.5),(523,522.5),(527.5,411.5),(485,307.5),(431,296),(455,274),(416.5,246)]
_pairs = {6:0, 5:14, 4:13, 3:12, 0:9, 13:8, 12:7, 11:6}
_A = np.array([site(*_sp[i]) for i in _pairs]); _B = np.array([[(_mp[j][0]-NEAR_PIN[0])/NEAR_K, -(_mp[j][1]-NEAR_PIN[1])/NEAR_K] for j in _pairs.values()])
_ca, _cb = _A.mean(0), _B.mean(0); _U, _s, _Vt = np.linalg.svd((_A-_ca).T @ (_B-_cb)); _R = (_U @ _Vt).T
_sc = _s.sum() / ((_A-_ca)**2).sum(); _t = _cb - _sc * _R @ _ca
NORTH = math.degrees(math.atan2(_R[1,0], _R[0,0]))
print("fit north angle", round(NORTH, 2), "scale", round(_sc, 3), "origin in map EN", np.round(_t, 2))
T = (float(_t[0]), float(_t[1]))
def near_en(x, y): return [round((x-NEAR_PIN[0])/NEAR_K - T[0], 1), round(-(y-NEAR_PIN[1])/NEAR_K - T[1], 1)]
def mid_en(x, y):  return [round((x-MID_PIN[0])*MID_MPP - T[0], 1), round(-(y-MID_PIN[1])*MID_MPP - T[1], 1)]
def npoly(pts): return [near_en(*p) for p in pts]
def mpoly(pts): return [mid_en(*p) for p in pts]
def mrect(x0, y0, x1, y1): return mpoly([(x0,y0),(x1,y0),(x1,y1),(x0,y1)])
def crop_disp(dx, dy): return (480 + dx/4, 380 + dy/4)    # 위성중간 4배 확대 크롭 좌표 → 원본 px

spec_coast_affine = {"x": [0.01704473, -0.00040682, 556.16783288], "y": [0.00014211, -0.01759564, 677.72882153]}
PEAKS = [
    {"name": "한라산", "lat": 33.3617, "lng": 126.5292, "height": 1947, "shape": "shield", "radius": 15500, "power": 2.0, "elongation": 2.0},
    {"name": "고근산", "lat": 33.2727, "lng": 126.5097, "height": 396, "radius": 430},
    {"name": "군산", "lat": 33.2468, "lng": 126.3880, "height": 334, "radius": 480},
    {"name": "산방산", "lat": 33.2393, "lng": 126.3134, "height": 395, "radius": 360},
    {"name": "송악산", "lat": 33.2010, "lng": 126.2900, "height": 104, "radius": 380},
    {"name": "범섬", "lat": 33.2183, "lng": 126.5134, "height": 87, "radius": 170},
    {"name": "문섬", "lat": 33.2270, "lng": 126.5660, "height": 85, "radius": 190},
    {"name": "섶섬", "lat": 33.2290, "lng": 126.5935, "height": 155, "radius": 230},
]
spec["location"]["northAngle"] = round(NORTH, 2)
near_c = [CTX["near"]["center"][0]-T[0], CTX["near"]["center"][1]-T[1]]
mid_c = [CTX["mid"]["center"][0]-T[0], CTX["mid"]["center"][1]-T[1]]
nx0, nx1 = near_c[0]-CTX["near"]["size"][0]/2, near_c[0]+CTX["near"]["size"][0]/2
ny0, ny1 = near_c[1]-CTX["near"]["size"][1]/2, near_c[1]+CTX["near"]["size"][1]/2
cl = CTX["coastLocal"]

# 근경: 지적도 위성사진에서 직접 딴 비닐하우스·건물
near_gh = [
  [(285,335),(482,296),(520,472),(258,483)],                      # 서측 대형 하우스
  [(165,118),(402,212),(385,262),(148,165)],                      # 북서 하우스 1
  [(38,178),(338,304),(320,352),(25,226)],                        # 북서 하우스 2
  [(522,525),(655,540),(712,662),(688,682),(490,606)],            # 남측 하우스
  [(87,628),(140,628),(140,690),(260,690),(262,780),(92,785)],    # 남서 하우스 (SK 옆)
  [(60,0),(130,0),(130,140),(65,140)], [(330,0),(440,0),(440,58),(330,58)],
]
near_bld = [
  {"name": "633", "outline": npoly([(300,492),(392,505),(388,550),(298,537)]), "height": 7, "windows": True},
  {"name": "637", "outline": npoly([(432,486),(486,492),(482,542),(428,536)]), "height": 7, "windows": True},
  {"name": "632", "outline": npoly([(82,548),(150,560),(145,606),(78,594)]), "height": 6.5, "windows": True},
  {"name": "SK엔크린", "outline": npoly([(190,575),(262,580),(258,628),(186,622)]), "height": 5, "material": "grey"},
  {"name": "주유소 캐노피", "outline": npoly([(165,640),(300,650),(295,700),(160,690)]), "height": 5.5, "material": "white", "z": 4.8, "thick": 0.7},
  {"name": "CU", "outline": npoly([(365,672),(470,690),(462,742),(358,726)]), "height": 6, "windows": True},
  {"name": "성현농수산물 직판장", "outline": npoly([(700,642),(728,646),(725,690),(697,686)]), "height": 4, "material": "grey"},
  {"name": "창고", "outline": npoly([(225,405),(262,405),(262,462),(225,462)]), "height": 4.5, "material": "grey"},
  {"name": "창고", "outline": npoly([(178,345),(236,352),(232,388),(174,382)]), "height": 3.5, "material": "cream"},
]
# 중경: 위성 중간 사진에서 자동 추출한 하우스 (근경 범위 안·대지와 겹치는 것은 제외)
mid_gh = []
for poly in CTX["greenhouses"]:
    P2 = [[x - T[0], y - T[1]] for x, y in poly]
    cx = sum(p[0] for p in P2)/4; cy = sum(p[1] for p in P2)/4
    if nx0 - 10 < cx < nx1 + 10 and ny0 - 10 < cy < ny1 + 10: continue
    mid_gh.append(P2)
# 중경 건물: 강정 해군관사 아파트 열, 켄싱턴리조트, 남서측 시설
apt_disp = [(350,580,440,615),(455,595,545,625),(558,565,648,592),(385,655,478,690),(490,650,580,685),(595,635,685,668),(708,612,780,648),
            (385,735,480,765),(488,732,582,762),(612,712,690,748),(725,675,790,715),(795,640,862,690)]
apts = []
for x0, y0, x1, y1 in apt_disp:
    (a0, b0), (a1, b1) = crop_disp(x0, y0), crop_disp(x1, y1)
    E0, N0 = mid_en(a0, b1); E1, N1 = mid_en(a1, b0)
    apts.append({"at": [round((E0+E1)/2,1), round((N0+N1)/2,1)], "size": [round(E1-E0,1), round(N1-N0,1), 13], "rot": 4, "roof": "gable", "roofColor": "#a5573a", "material": "cream"})
resort = [{"name": "켄싱턴리조트", "outline": mrect(717,496,752,511), "height": 22, "windows": True},
          {"name": "켄싱턴리조트", "outline": mrect(756,478,778,494), "height": 16, "windows": True},
          {"name": "켄싱턴리조트", "outline": mrect(735,513,757,524), "height": 12, "windows": True}]
facil = [{"outline": mrect(480,585,500,605), "height": 9, "material": "white"}, {"outline": mrect(505,575,525,590), "height": 7, "material": "white"}]
# 강정천·악근천 (일반지도 물길을 위성사진 위치에 맞춰 보정한 중심선)
def g2m(x, y): return (x - 378.5 + 14, y + 8.5)
kangjeong = [mid_en(*g2m(x, y)) for x, y in [(1060,0),(1000,120),(1040,250),(1000,330),(985,400),(995,460),(1060,492),(1120,510),(1150,530)]]
akgeun = [mid_en(*g2m(x, y)) for x, y in [(1280,0),(1210,170),(1190,300),(1200,400),(1160,460),(1170,530)]]
ieodo = [mid_en(x, y) for x, y in [(0,330),(150,370),(300,420),(450,455),(540,473),(605,497),(675,515),(712,482),(760,466),(1095,360)]]
village_c = mid_en(300, 370)

spec["landscape"] = {
  "island": {"rotation": 18},
  "coast": {"src": "context/coast-sdf.png", "scale": 24, "offset": 128, "affine": spec_coast_affine},
  "coastLocal": {"src": "context/coast-local.png", "x0": round(cl["x0"]-T[0],2), "y0": round(cl["y0"]-T[1],2), "mpp": cl["mpp"], "scale": cl["scale"], "offset": 128,
                 "note": "위성사진 바다 마스크 기반 고해상도 해안선 (대지 주변 약 2.4km)"},
  "haze": 5.5e-5,
  "flatRadius": 160, "blendRadius": 420,
  "peaks": PEAKS,
  "aerial": {"src": "context/near.jpg", "center": [round(near_c[0],2), round(near_c[1],2)], "size": CTX["near"]["size"], "lotHalo": 6},
  "aerialMid": {"src": "context/mid.png", "center": [round(mid_c[0],2), round(mid_c[1],2)], "size": CTX["mid"]["size"]},
  "greenhouses": [{"outline": npoly(g), "height": 4} for g in near_gh] + [{"outline": g, "height": 3.6} for g in mid_gh],
  "buildings": near_bld + resort + facil,
  "houses": apts,
  "roads": [{"path": ieodo, "width": 16}],
  "streams": [{"name": "강정천", "path": kangjeong, "width": 18, "forest": 40, "trees": 900},
              {"name": "악근천", "path": akgeun, "width": 12, "forest": 30, "trees": 500}],
  "palms": [near_en(600,720) + [3, 6], near_en(300,745) + [3, 8], near_en(760,700) + [2, 4]],
  "villages": [
    {"name": "강정마을", "at": village_c, "radius": 230, "count": 260},
    {"name": "신시가지 아파트", "at": [2700, 2200], "radius": 600, "count": 26, "kind": "apartment"},
    {"name": "서귀포 시내", "at": [7600, 1300], "radius": 1300, "count": 260},
    {"name": "중문", "at": [-6200, 400], "radius": 1300, "count": 160},
  ],
  "scatter": {"trees": 3500, "radius": 3200, "shrubs": 900},
  "seed": 11,
}
spec["references"] = [
  {"src": "context/naver-sat-near.png", "title": "네이버 위성 (지적 경계)", "view": "지적도 비교 (위)"},
  {"src": "context/naver-sat-mid.png", "title": "네이버 위성 (주변 1km)", "view": "주변 1km (위)"},
  {"src": "context/naver-map.png", "title": "네이버 지도"},
  {"src": "context/photo-hallasan-1.jpg", "title": "현장 사진 – 한라산 방향", "view": "한라산 조망"},
  {"src": "context/photo-hallasan-2.jpg", "title": "현장 사진 – 한라산·고근산", "view": "한라산 조망"},
  {"src": "context/photo-coast.jpg", "title": "강정 해안", "view": "남쪽 바다"},
  {"src": "context/panorama.jpg", "title": "주변 파노라마"},
  {"src": "context/map-satellite.jpg", "title": "위치 (위성)", "view": "섬 전체"},
  {"src": "context/map.jpg", "title": "위치 (지도)", "view": "섬 전체"},
] + spec["references"]
# 방마다 코드(R01…)를 붙이고, rooms/R01.jpg 같은 실사 사진이 있으면 연결
_proj = os.path.join(os.path.dirname(__file__), "..", "projects", "gangjeong-2877-1")
_n = 0
for _b in spec["buildings"]:
    for _r in _b.get("rooms", []):
        _n += 1; _r["code"] = "R%02d" % _n
        # 버전별 사진: rooms/v1/R01.jpg, rooms/v2/R01.jpg … (썸네일은 rooms/v1/thumb/)
        _vers = sorted(d for d in os.listdir(os.path.join(_proj, "rooms")) if d.startswith("v")) if os.path.isdir(os.path.join(_proj, "rooms")) else []
        _ph = {}
        for _v in _vers:
            if os.path.exists(os.path.join(_proj, "rooms", _v, f"{_r['code']}.jpg")):
                _ph[_v] = {"src": f"rooms/{_v}/{_r['code']}.jpg", "thumb": f"rooms/{_v}/thumb/{_r['code']}.jpg"}
        if _ph: _r["photos"] = _ph
        _lk = os.path.join(_proj, "rooms", "looks.json")
        if os.path.exists(_lk):
            _looks = json.load(open(_lk))
            if _r["code"] in _looks: _r["looks"] = _looks[_r["code"]]
spec["photoVersions"] = [{"id": "v1", "name": "1안"}, {"id": "v2", "name": "2안"}]
out = os.path.join(_proj, "building.json")
spec["variants"] = [{"id": "gangjeong-2877-1", "name": "원안 (3개 동)"}, {"id": "gangjeong-2877-1-alt", "name": "변경안 (2개 동)"}]
_ext = os.path.join(_proj, "tex", "exterior.json")
if os.path.exists(_ext): spec["exterior"] = json.load(open(_ext))
json.dump(spec, open(out, "w"), ensure_ascii=False, indent=1)
print("lot area m2 =", round(area, 1), "(공부상 1969)")
print("A", A["position"], "B", B["position"], "C", C["position"], "Wing", Wn["position"], Wn["rotation"])
