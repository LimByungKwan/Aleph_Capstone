"""실제 관광지 후보 테스트 — 외부 API는 가짜 응답으로 바꿔서 키·네트워크 없이 돌림"""

import pytest

import app.real_places as rp


def _item(cid, title, dist, ctype=12):
    return {"contentid": cid, "contenttypeid": ctype, "title": title, "dist": dist, "mapx": "128.9", "mapy": "37.7"}


@pytest.fixture
def fake_api(monkeypatch):
    """반경별 위치기반 결과와 소개글을 지정해 두고, 호출된 반경을 기록"""
    state = {"by_radius": {}, "overview": {}, "radii": []}

    def fake_get_json(url, params, headers=None):
        if "kakao" in url:
            return {"documents": [{"x": "128.9467", "y": "37.7717"}]}
        if url.endswith("locationBasedList2"):
            state["radii"].append(params["radius"])
            items = state["by_radius"].get(params["radius"], [])
            return {"response": {"body": {"items": {"item": items} if items else ""}}}
        return {"response": {"body": {"items": {"item": {"overview": state["overview"].get(params["contentId"], "")}}}}}

    monkeypatch.setattr(rp, "_get_json", fake_get_json)
    monkeypatch.setattr(rp, "tour_api_key", lambda: "test")
    monkeypatch.setattr(rp, "kakao_rest_key", lambda: "test")
    rp._nearby.cache_clear()
    rp._overview.cache_clear()
    return state


FIVE = [_item("1", "안목해변", 300), _item("2", "커피거리", 100), _item("3", "솔숲", 500),
        _item("4", "시장", 200), _item("5", "박물관", 400)]


def test_chat_theme_is_required_and_behavior_adds_bonus(fake_api):
    fake_api["by_radius"][2000] = FIVE
    fake_api["overview"]["3"] = "바닷가 옆 소나무 숲"
    profile = {"themes": [{"value": "바다", "weight": 1.0, "source": "chat"},
                          {"value": "산", "weight": 0.5, "source": "behavior"}], "contentTypes": [12]}
    result = rp.find_real_places("강릉 안목해변", profile)
    assert not result["relaxed"]
    assert [p["contentId"] for p in result["places"]] == ["3", "1"]  # 둘 다 바다, 3은 숲 가산점
    assert fake_api["radii"] == [2000]


def test_no_chat_match_relaxes_and_says_so(fake_api):
    fake_api["by_radius"][2000] = FIVE
    result = rp.find_real_places("강릉", {"themes": [{"value": "야경", "weight": 1, "source": "chat"}]})
    assert result["relaxed"] and len(result["places"]) == 5
    assert result["places"][0]["contentId"] == "2"  # 조건을 풀면 가까운 순


def test_few_results_widen_radius_once(fake_api):
    fake_api["by_radius"][2000] = FIVE[:2]
    fake_api["by_radius"][5000] = FIVE
    result = rp.find_real_places("강릉", {"themes": []})
    assert fake_api["radii"] == [2000, 5000] and len(result["places"]) == 5


def test_unknown_theme_is_ignored_and_same_place_counted_once(fake_api):
    fake_api["by_radius"][2000] = FIVE
    profile = {"themes": [{"value": "우주", "weight": 1, "source": "chat"}], "contentTypes": [12, 39]}
    result = rp.find_real_places("강릉", profile)
    assert not result["relaxed"] and len(result["places"]) == 5  # 두 타입에 같은 결과가 와도 5곳


def test_missing_keys_returns_none(monkeypatch):
    monkeypatch.setattr(rp, "tour_api_key", lambda: None)
    assert rp.find_real_places("강릉", {"themes": []}) is None


def test_keep_known_drops_made_up_ids(fake_api):
    fake_api["by_radius"][2000] = FIVE
    result = rp.find_real_places("강릉", {"themes": []})
    assert rp.keep_known(["1", "999", "1", "4"], result) == ["1", "4"]
