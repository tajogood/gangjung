# 건축 3D 아카이브

도면 + 대지 위치로 재현한 건물을 웹에서 3D로 보는 정적 사이트 (GitHub Pages).

- `index.html` — 프로젝트 목록 (`projects/index.json`)
- `viewer.html?p=<id>` — 3D 뷰어: 시점 프리셋, 날짜·시간별 실제 태양 위치와 그림자, 동·층별 켜고 끄기, 도면/사진 반투명 오버레이 비교, PNG·GLB 내보내기
- `projects/<id>/building.json` — 건물 데이터 (아래 형식)
- `tools/` — 도면에서 building.json 을 만드는 생성 스크립트

빌드 과정 없음. three.js 는 `vendor/` 에 포함되어 있어 외부 CDN 없이 동작합니다.

## building.json 요약

단위 m. 동 좌표는 평면도 기준 x=오른쪽, y=위쪽. `location.northAngle` = 도면 위쪽 기준 진북 방향(시계방향 °).

```jsonc
{
  "name": "...", "location": { "address": "...", "lat": 33.24, "lng": 126.47, "northAngle": 90 },
  "materials": { "wall": { "color": "#efede6", "pattern": "plaster" }, "brick": { "texture": "tex/brick.jpg", "tile": 1.2 } },
  "site": { "outline": [[x,y],...], "areas": [...], "trees": [[x,y,h],...] },
  "buildings": [{
    "name": "A동", "position": [x,y], "rotation": 0,
    "floors": [{ "name": "1층", "elevation": 0, "slab": 0.3, "height": 3.3, "outline": [...],
      "walls": [{ "from": [0,0], "to": [10,0], "thickness": 0.3,
        "openings": [{ "type": "window|door|opening", "offset": 2, "width": 1.5, "sill": 0.9, "height": 1.2 }] }],
      "extras": [{ "type": "box|cylinder|extrude|railing|stairs", ... }] }],
    "roof": { "type": "flat|gable|shed", "pitch": 30, "overhang": 0.5 }
  }],
  "views": [{ "name": "정면", "eye": [x,y,h], "target": [x,y,h], "fov": 50 }],
  "references": [{ "src": "drawings/plan.jpg", "title": "1층 평면도" }]
}
```

뷰어의 **현재 시점 복사** 버튼으로 사진과 같은 구도를 찾아 `views` 에 넣으면, 해당 사진과 겹쳐 비교할 수 있습니다.

## 마감재 선택

뷰어의 **마감재** 패널에서 외벽·창틀·유리·데크를 전체 또는 동별로 바꿔볼 수 있습니다 (`js/finishes.js` 프리셋).
선택 조합은 주소 뒤 `#f=...` 에 저장되어 링크로 공유됩니다. `building.json` 의 `finishes` 는 처음 열 때의 기본값입니다.

## 주변 풍경 (landscape)

`building.json` 에 `landscape` 를 넣으면 대지 주변까지 재현합니다. 좌표는 대지 기준점에서 동(E)·북(N) 방향 m.

- `coast` — 해안선 부호거리장 PNG(지도 이미지에서 추출) + 위치 변환식. 없으면 `island` 타원 근사
- `peaks` — 산·오름·섬 (위경도, 높이). `shape: "shield"` 는 순상화산(한라산)
- `aerial` — 대지 주변 항공사진을 바닥에 깔기 (중심·크기 m)
- `greenhouses`, `buildings`, `houses` — 주변 건물 매스
- `streams`, `roads`, `palms`, `villages`, `scatter` — 하천·숲·야자수·마을·식생 자동 배치
- 날짜에 따라 태양 위치, 대기 색, 한라산 적설선이 바뀝니다.

## 로컬 실행

```
python3 -m http.server
# http://localhost:8000
```
