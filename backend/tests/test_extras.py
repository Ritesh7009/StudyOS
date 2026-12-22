from datetime import timedelta

from app.db.session import Session
from app.models import Video, now
from app.services.maintenance import purge
from tests.test_courses import make


async def test_purge(api):
    async with Session.begin() as db:
        v = Video(
            video_id="abc123xyz00", title="old", fetched=now() - timedelta(days=30)
        )
        db.add(v)
        await db.flush()
        await purge(db)
        await db.refresh(v)
        assert not v.title and not v.fetched
        await db.delete(v)


async def test_exchange_and_stale_version(api):
    c, m, ls = await make(api)
    await api.post("lessons/" + ls[0] + "/complete")
    await api.post("notes", json={"lesson_id": ls[0], "title": "Private"})
    data = (await api.get("courses/" + c + "/export")).json()
    assert "Private" not in str(data) and "progress" not in str(data)
    copy = await api.post("courses/import", json=data)
    assert copy.status_code == 201
    assert (await api.get("courses/" + copy.json()["id"] + "/progress")).json()[
        "done"
    ] == 0
    assert (
        await api.post("courses/import", json={**data, "version": 2})
    ).status_code == 422
    assert (
        await api.put(
            "courses/" + c + "/outline",
            json={"version": 1, "modules": {m[0]: ls, m[1]: []}},
        )
    ).status_code == 409


async def test_password_rotation(api):
    r = await api.patch(
        "users/me",
        json={
            "name": "Test",
            "current_password": "testtest1",
            "password": "changed-pass",
        },
    )
    assert r.is_success
    assert (await api.get("users/me")).status_code == 401
    api.headers["authorization"] = "Bearer " + r.json()["access_token"]
    assert (await api.delete("users/me")).is_success
    assert (await api.get("users/me")).status_code == 401


async def test_sessions_practice_and_search(api):
    c, m, ls = await make(api)
    assert (await api.patch(f"lessons/{ls[0]}", json={"duration": 90})).is_success
    assert (await api.patch(f"courses/{c}", json={"tags": "study"})).json()[
        "title"
    ] == "Python"
    assert (
        await api.post(
            "sessions", json={"lesson_id": ls[0], "date": "2026-12-13", "seconds": 45}
        )
    ).is_success
    t = (
        await api.post(
            "practice",
            json={"lesson_id": ls[0], "title": "Read", "kind": "Reading", "done": True},
        )
    ).json()
    assert (
        await api.post("attempts", json={"practice_id": t["id"], "answer": "Notes"})
    ).is_success
    stats = (await api.get("analytics")).json()
    assert stats["days"]["2026-12-13"] == 45 and stats["practice"] == 1
    assert (await api.get("search?q=Python")).json()[0]["id"] == c
    assert (
        await api.post("courses/import", json={"x": "y" * 2_000_001})
    ).status_code == 413


async def test_resources_roundtrip(api):
    c, m, ls = await make(api)
    await api.post(
        "resources",
        json={
            "title": "Manual",
            "kind": "Article",
            "url": "https://example.org/guide",
            "lessons": ls,
        },
    )
    data = (await api.get(f"courses/{c}/export")).json()
    assert len(data["modules"][0]["lessons"][0]["resources"]) == 1
    assert (await api.post("courses/import", json=data)).is_success
    assert len((await api.get("resources")).json()[0]["lessons"]) == 4
