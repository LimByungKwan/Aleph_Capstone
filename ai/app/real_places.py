"""취향 프로필 + 사용자가 입력한 지역 → 실제 관광지 후보 (TourAPI 기준, 카카오는 좌표 찾기만).

흐름:
  [0] 지역 글자 → 좌표 (카카오 키워드 검색 첫 결과)
  [1] 좌표 주변 TourAPI 위치기반 조회, contentType마다 1번 (반경 2km, 5개 미만이면 5km로 한 번만 다시)
  [2] 제목으로 1차 점수 → 상위 10개만 공통정보(소개글) 조회
  [3] 제목+소개글로 최종 점수. chat 테마는 필수 조건, behavior 테마는 weight만큼 가산점
      chat 조건에 맞는 곳이 하나도 없으면 조건을 풀고 relaxed=True (루미가 사실대로 말하게)

프로필 형식: {"themes": [{"value": "바다", "weight": 0.54, "source": "behavior" | "chat"}], "contentTypes": [12, 39]}
키는 서버에서만 쓰고 응답·로그에 넣지 않는다 (external.py 규칙).
"""

from __future__ import annotations

import json
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

from app.external import kakao_rest_key, tour_api_key

KST = timezone(timedelta(hours=9))  # daily.today_kst와 같은 기준. daily를 import하면 LangGraph·openai까지 끌려와서 따로 둠

# shortcut: 경로 이름은 KorService2 관례(…2)로 가정, visitkorea 문서로 확인 필요
TOUR_BASE = "https://apis.data.go.kr/B551011/KorService2"
KAKAO_KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json"
RULES_PATH = Path(__file__).with_name("theme_rules.json")

RADIUS_M = 2000
WIDE_RADIUS_M = 5000
MIN_CANDIDATES = 5
OVERVIEW_TOP = 10
TIMEOUT_S = 5


def _get_json(url: str, params: dict, headers: dict | None = None) -> dict:
    query = urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})
    req = urllib.request.Request(f"{url}?{query}", headers=headers or {})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as res:
        return json.load(res)


def _tour(op: str, **params) -> list[dict]:
    """TourAPI 호출 → item 목록. 결과가 없으면 items가 ""로 오고, 1개면 dict로 오는 경우까지 list로 맞춤."""
    base = {"serviceKey": tour_api_key(), "MobileOS": "WEB", "MobileApp": "SceneWalk", "_type": "json"}
    body = _get_json(f"{TOUR_BASE}/{op}", {**base, **params})["response"]["body"]
    items = body.get("items") or {}
    item = items.get("item", []) if isinstance(items, dict) else []
    return item if isinstance(item, list) else [item]


def region_to_xy(region: str) -> tuple[float, float] | None:
    """[0] '강릉 안목해변' → (경도, 위도). 못 찾으면 None."""
    data = _get_json(KAKAO_KEYWORD_URL, {"query": region, "size": 1}, {"Authorization": f"KakaoAK {kakao_rest_key()}"})
    docs = data.get("documents") or []
    return (float(docs[0]["x"]), float(docs[0]["y"])) if docs else None


@lru_cache(maxsize=256)
def _nearby(x: float, y: float, content_type: int | None, radius: int, day: str) -> tuple[dict, ...]:
    """[1] 하루 캐시: day가 바뀌면 키가 달라져 새로 부름. 같은 지역은 시연 때도 같은 결과."""
    return tuple(_tour("locationBasedList2", mapX=x, mapY=y, radius=radius, contentTypeId=content_type,
                       arrange="S", numOfRows=30, pageNo=1))


@lru_cache(maxsize=1024)
def _overview(content_id: str) -> str:
    items = _tour("detailCommon2", contentId=content_id)
    return (items[0].get("overview") or "") if items else ""


@lru_cache(maxsize=1)
def load_theme_rules() -> dict[str, tuple[str, ...]]:
    """테마 → 동의어. 여기 없는 테마는 버린다 (LLM이 만든 낯선 테마가 점수에 섞이지 않게)."""
    with RULES_PATH.open(encoding="utf-8") as f:
        return {theme: tuple(words) for theme, words in json.load(f).items()}


def _hits(text: str, theme: str) -> bool:
    return any(word in text for word in load_theme_rules().get(theme, ()))


def _score(text: str, profile: dict) -> tuple[bool, float]:
    """(chat 조건 통과?, behavior 가산점). chat 테마가 없으면 항상 통과."""
    themes = [t for t in profile.get("themes", []) if t.get("value") in load_theme_rules()]
    chat = [t["value"] for t in themes if t.get("source") == "chat"]
    bonus = sum(t.get("weight", 0) for t in themes if t.get("source") == "behavior" and _hits(text, t["value"]))
    return (not chat or any(_hits(text, c) for c in chat)), bonus


def _collect(x: float, y: float, content_types: list, radius: int) -> list[dict]:
    seen: dict[str, dict] = {}
    for ct in content_types or [None]:
        for item in _nearby(round(x, 3), round(y, 3), ct, radius, datetime.now(KST).date().isoformat()):
            seen.setdefault(str(item["contentid"]), item)  # contentType끼리 겹치면 하나만
    return list(seen.values())


def find_real_places(region: str, profile: dict) -> dict | None:
    """결과: {"center": [x, y], "relaxed": bool, "places": [{contentId, title, ..., score}]}. 키가 없거나 지역을 못 찾으면 None."""
    if not (tour_api_key() and kakao_rest_key()):
        return None
    xy = region_to_xy(region)
    if not xy:
        return None
    types = profile.get("contentTypes") or []
    items = _collect(*xy, types, RADIUS_M)
    if len(items) < MIN_CANDIDATES:
        items = _collect(*xy, types, WIDE_RADIUS_M)

    # [2] 소개글은 호출이 장소마다 들어가서, 제목 점수가 높고 가까운 10곳만
    def pre_key(it: dict) -> tuple[float, float]:
        ok, bonus = _score(it.get("title", ""), profile)
        return (-(int(ok) + bonus), float(it.get("dist") or 0))

    pre = sorted(items, key=pre_key)
    picked = []
    for it in pre[:OVERVIEW_TOP]:
        overview = _overview(str(it["contentid"]))
        ok, bonus = _score(f"{it.get('title', '')} {overview}", profile)
        picked.append((ok, bonus, it, overview))

    # [3] chat 조건 통과한 곳만. 하나도 없으면 조건을 풀고 relaxed로 알림
    passed = [p for p in picked if p[0]]
    relaxed = not passed
    final = sorted(passed or picked, key=lambda p: (-p[1], float(p[2].get("dist") or 0)))
    return {
        "center": list(xy),
        "relaxed": relaxed,
        "places": [
            {
                "contentId": str(it["contentid"]),
                "contentTypeId": it.get("contenttypeid"),
                "title": it.get("title"),
                "address": it.get("addr1"),
                "x": it.get("mapx"),
                "y": it.get("mapy"),
                "distM": it.get("dist"),
                "image": it.get("firstimage"),
                "overview": overview,
                "score": round(bonus, 3),
            }
            for _, bonus, it, overview in final
        ],
    }


def keep_known(picks: list[str], result: dict) -> list[str]:
    """③ LLM이 고른 contentId 중 이번에 받아온 후보에 있는 것만, 중복 없이 (없는 장소를 지어내지 못하게)."""
    known = {p["contentId"] for p in result["places"]}
    return list(dict.fromkeys(p for p in picks if p in known))
