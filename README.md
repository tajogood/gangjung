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

## 뷰어 기능 (탭)

- **설계** — 설계 테마 8종(도면 원안, 제주 리조트, 제주 돌집, 북유럽 박공, 인더스트리얼, 블랙 모던, 외쪽지붕, 클래식 벽돌), 지붕 형태(평/박공/완경사 박공/외쪽), 창 형태(전면창·와이드·슬릿·펀칭), 창호 방식(슬림·프레임리스·폴딩도어·격자), 출입문, 외장 마감. 전체 또는 동별 적용.
- **인테리어** — 방 데이터(`rooms`)로 가구 자동 배치, 가구 스타일 7종, 바닥재·실내 벽, 방별 내부 시점, 지붕 숨기기/1층만 보기.
- **렌더** — 기본 / 실사(맑음·골든아워·흐림·야간 조명) / 화이트 모형, 날짜·시간 일조, PNG·GLB 저장.
- **보기** — 시점 프리셋, 동·층 표시, 도면·사진 겹쳐 비교.

모든 선택은 주소 뒤 `#s=...` 에 저장되어 링크로 그대로 공유됩니다.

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

### 강정동 2877-1 주변 데이터 만드는 법

`tools/src/` 의 네이버 지도 캡처 3장(일반·위성 중간·위성 확대)으로 `tools/gen_context.py` 가 바닥 사진, 해안선, 비닐하우스 3D 데이터를 만들고 `tools/gen_gangjeong.py` 가 building.json 을 씁니다.
- 위성 확대 사진의 20m 축척 막대(87px)로 축척을, 지적 경계 꼭짓점 8개를 배치도 대지와 맞춰 방위·위치를 정했습니다 (오차 0.5m 이내, 진북 90.24°).
- 위성 중간 사진은 대지 경계 실측 비교로 2.2 m/px. 해안선은 일반지도 대신 위성사진의 바다 영역으로 잡았습니다 (일반지도는 항만 구역을 육지처럼 그림).

```
python3 tools/gen_context.py && python3 tools/gen_gangjeong.py
```

## 로컬 실행

```
python3 -m http.server
# http://localhost:8000
```

## 첫 화면과 해 질 녘 연출
- 첫 화면: 프로젝트 사진(`gallery/`)이 슬라이드로 넘어가고, "3D로 둘러보기"를 누르면 같은 분위기의 3D 장면으로 들어갑니다. 헤더의 "사진" 버튼으로 다시 열 수 있어요.
- 기본 렌더는 **선셋**. 해가 낮아지면 외벽등·정원 볼라드·야자수 업라이트·실내 불빛이 자동으로 켜집니다. **블루아워**(일몰 20분 뒤)도 선택 가능.
- 정원: 도로를 따라 제주 돌담, 잔디 위 디딤돌, 키 낮은 식재 (`building.json`의 `garden`).
- 동을 클릭하면 지붕이 열리고, 다시 클릭하면 닫혀요.

## 실사 사진에서 재질 뽑기 (기본)
- `tools/ids.mjs`로 방 기본 시점의 부위 색칠 맵을 렌더하고, `tools/extract_looks.py`가 같은 시점 실사 사진과 픽셀을 맞대어 가구 색·바닥 나뭇결(위에서 본 것처럼 펴서 이음매 없는 타일)·깔개 무늬를 뽑아 `rooms/looks.json`과 `rooms/<버전>/tex/`에 저장합니다.
- 3D에서는 이 재질로 렌더하므로 어느 각도에서 봐도 깨끗합니다. 같은 동·층 바닥은 가장 깨끗하게 뽑힌 결 하나로 통일하고, 지저분하게 뽑힌 버전은 깨끗한 결에 그 버전 사진의 색만 입힙니다.

## (실험) 실사 사진을 3D에 투사
- `rooms/v1`, `rooms/v2`의 방 사진은 각 방의 3D 시점(세로 화각 74°, 16:9)에서 만든 것이라, 같은 자리에 '프로젝터'를 두고 벽·바닥·가구에 사진을 투사합니다 (`js/projection.js`).
- 방 안에 들어가면 그 방 사진만 켜지고, 3D와 모양이 다른 곳은 방 바로 바깥의 배경판이 사진으로 메웁니다.
- 동을 클릭 → 1층/2층 내부 → 방 이름의 "들어가기". 아래 막대의 "사진 입히기"로 켜고 끄고, 1안/2안을 바꿀 수 있어요.
