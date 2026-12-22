from tests.conftest import signup
from tests.test_courses import make


async def test_productivity(api):
    c, m, l = await make(api)
    p = await api.post("paths", json={"title": "Test", "courses": [c, c]})
    assert p.json()["courses"] == [c]
    data = {
        "title": "Docs",
        "url": "https://example.org",
        "kind": "Article",
        "lessons": l,
    }
    assert (await api.post("resources", json=data)).is_success
    assert (await api.post("resources", json=data)).status_code == 409
    assert len((await api.get("resources")).json()[0]["lessons"]) == 2
    times = (
        await api.post(
            "planner/preview",
            json={
                "course_id": c,
                "start": "2026-01-03",
                "end": "2026-01-09",
                "fallback": 30,
            },
        )
    ).json()
    assert [r["minutes"] for r in times] == [30, 15, 15]
    assert times[0]["date"] == "2026-01-05"
    assert (await api.post("planner/apply", json=times)).is_success
    assert (await api.get("analytics")).json()["sessions"] == 0
    assert (await api.get("users/me/export")).is_success
    await signup(api)
    assert (await api.post("resources", json=data)).status_code == 404
    assert (await api.get("tasks")).json() == []
