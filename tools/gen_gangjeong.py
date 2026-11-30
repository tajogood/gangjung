"""강정동 2877-1 (A·B·C동) building.json 생성기
도면 좌표계: 각 동마다 평면도 왼쪽아래 기준 (x=오른쪽, y=위쪽, m)
대지 좌표계: 배치도(1/400) 이미지 픽셀 → m. 배치도 위쪽 = 서쪽, 오른쪽 = 북쪽.
"""
import json, math, os

S = 12.4  # 배치도 px/m (B동 18m 실측으로 보정)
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
  "finishes": {"wall": "stucco-white", "roof": "membrane", "frame": "darkgrey", "glass": "clear", "door": "walnut", "deck": "wood", "floor": "oak", "interior": "white"},
  "materials": {
    "wall":  {"color": "#efede6", "roughness": 0.92, "pattern": "plaster", "tile": 2},
    "slab":  {"color": "#cfcac0", "roughness": 0.9},
    "roof":  {"color": "#9a9d98", "roughness": 0.8},
    "frame": {"color": "#33363a", "roughness": 0.35, "metalness": 0.5},
    "glass": {"glass": True, "color": "#8fa9b8", "opacity": 0.38},
    "door":  {"color": "#3b3e42", "roughness": 0.5},
    "deck":  {"color": "#a07a55", "pattern": "wood", "tile": 1.2, "roughness": 0.8},
    "ground": {"color": "#6f7d50", "roughness": 1},
    "lot":   {"color": "#86945c", "roughness": 1},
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
spec["site"]["trees"] = [t for t in trees if min(math.hypot(t[0]-c[0], t[1]-c[1]) for c in centers) > 12]
spec["views"] = [
    {"name": "대지 주변 조감", "en": True, "eye": [-170, -270, 150], "target": [0, 0, 0], "fov": 45},
    {"name": "한라산 조망", "en": True, "eye": [20, -260, 3], "target": [470, 1689, 70], "fov": 38},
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
# ---------------- 주변 풍경 ----------------
# 설계개요 현장안내도(항공사진, 북쪽 위) 크롭 → 2배 확대본 기준 px. 대지 북단·남동단 2점으로 맞춤 (1.64 raw px/m)
def aen(dx, dy):
    u, v = dx / 2, dy / 2
    return [round(-23.1 + (u - 255) / 1.64, 1), round(47.6 - (v - 59) / 1.64, 1)]
def apoly(pts): return [aen(*p) for p in pts]
gh = [
 [(398,222),(548,218),(575,250),(568,352),(380,355),(388,300)], [(565,382),(650,392),(705,470),(700,500),(548,435)],
 [(318,92),(484,160),(470,212),(305,145)], [(230,135),(410,205),(395,255),(225,180)],
 [(0,0),(205,80),(215,150),(130,265),(0,250)], [(0,358),(240,370),(240,440),(0,462)],
 [(0,460),(250,445),(255,570),(65,660),(0,650)], [(255,460),(380,470),(385,570),(260,575)],
 [(290,585),(385,585),(385,680),(300,680)], [(432,0),(520,0),(515,55),(440,40)], [(240,0),(300,0),(305,105),(245,105)],
]
villa = aen(495, 505)
spec["landscape"] = {
  "island": {"rotation": 18},
  "coast": {"src": "context/coast-sdf.png", "scale": 24, "offset": 128,
            "affine": {"x": [0.01704473, -0.00040682, 556.16783288], "y": [0.00014211, -0.01759564, 677.72882153]}, "note": "제공 지도 이미지에서 해안선 추출 → 부호거리장(m/24+128). 지도 기준점 4곳으로 위치 보정"},
  "haze": 5.5e-5,
  "peaks": [
    {"name": "한라산", "lat": 33.3617, "lng": 126.5292, "height": 1947, "shape": "shield", "radius": 15500, "power": 2.0, "elongation": 2.0},
    {"name": "고근산", "lat": 33.2727, "lng": 126.5097, "height": 396, "radius": 430},
    {"name": "군산", "lat": 33.2468, "lng": 126.3880, "height": 334, "radius": 480},
    {"name": "산방산", "lat": 33.2393, "lng": 126.3134, "height": 395, "radius": 360},
    {"name": "송악산", "lat": 33.2010, "lng": 126.2900, "height": 104, "radius": 380},
    {"name": "범섬", "lat": 33.2183, "lng": 126.5134, "height": 87, "radius": 170},
    {"name": "문섬", "lat": 33.2270, "lng": 126.5660, "height": 85, "radius": 190},
    {"name": "섶섬", "lat": 33.2290, "lng": 126.5935, "height": 155, "radius": 230},
  ],
  "aerial": {"src": "context/aerial.jpg", "center": [-32.25, -51.18], "size": [292.7, 269.5]},
  "greenhouses": [{"outline": apoly(g), "height": 3.8} for g in gh],
  "buildings": [
    {"name": "바다와섬민박", "outline": apoly([(460,485),(530,485),(530,525),(460,525)]), "height": 9.5, "windows": True},
    {"outline": apoly([(365,725),(560,715),(565,785),(370,800)]), "height": 10, "windows": True},
    {"outline": apoly([(585,760),(765,758),(765,825),(590,825)]), "height": 7, "windows": True},
    {"outline": apoly([(790,690),(955,685),(955,750),(790,752)]), "height": 7, "windows": True},
    {"outline": apoly([(320,420),(395,420),(395,470),(320,470)]), "height": 4.5, "material": "grey"},
  ],
  "houses": [
    {"at": [150, 165], "size": [18, 8, 4], "rot": 8, "roof": "gable", "roofColor": "#c8642f", "material": "cream"},
    {"at": [182, 150], "size": [16, 8, 4], "rot": 8, "roof": "gable", "roofColor": "#c8642f", "material": "cream"},
  ],
  "roads": [{"path": [aen(-1500, -420), aen(0, 232), aen(250, 340), aen(560, 440), aen(960, 560), aen(2600, 1050)], "width": 9}],
  "streams": [{"name": "강정천", "path": [[120, 2200], [100, 1100], aen(850, 0), aen(830, 200), aen(810, 400), aen(820, 560), aen(830, 700), aen(850, 884), [55, -820]], "width": 8, "forest": 45, "trees": 1500}],
  "palms": [[villa[0], villa[1] + 14, 6, 14], [40, -40, 3, 10], [-70, 75, 4, 12], [110, 130, 5, 20]],
  "villages": [
    {"name": "강정마을", "at": [-900, 350], "radius": 450, "count": 170},
    {"name": "도순·월평", "at": [-200, 1600], "radius": 1300, "count": 140},
    {"name": "대천동", "at": [1900, 800], "radius": 700, "count": 90},
    {"name": "신시가지 아파트", "at": [2700, 2200], "radius": 600, "count": 26, "kind": "apartment"},
    {"name": "서귀포 시내", "at": [7600, 1300], "radius": 1300, "count": 260},
    {"name": "중문", "at": [-6200, 400], "radius": 1300, "count": 160},
    {"name": "주변 하우스", "at": [-450, 0], "radius": 700, "count": 55, "kind": "greenhouse", "rot": -20},
  ],
  "scatter": {"trees": 4500, "radius": 3200, "shrubs": 2600},
}
spec["references"] = [
  {"src": "context/photo-hallasan-1.jpg", "title": "현장 사진 – 한라산 방향", "view": "한라산 조망"},
  {"src": "context/photo-hallasan-2.jpg", "title": "현장 사진 – 한라산·고근산", "view": "한라산 조망"},
  {"src": "context/photo-coast.jpg", "title": "강정 해안", "view": "남쪽 바다"},
  {"src": "context/panorama.jpg", "title": "주변 파노라마"},
  {"src": "context/map-satellite.jpg", "title": "위치 (위성)", "view": "섬 전체"},
  {"src": "context/map.jpg", "title": "위치 (지도)", "view": "섬 전체"},
] + spec["references"]
out = os.path.join(os.path.dirname(__file__), "..", "projects", "gangjeong-2877-1", "building.json")
json.dump(spec, open(out, "w"), ensure_ascii=False, indent=1)
print("lot area m2 =", round(area, 1), "(공부상 1969)")
print("A", A["position"], "B", B["position"], "C", C["position"], "Wing", Wn["position"], Wn["rotation"])
