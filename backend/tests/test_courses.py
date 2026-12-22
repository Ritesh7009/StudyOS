from tests.conftest import signup


async def make(api):
    c = (await api.post("courses", json={"title": "Python"})).json()["id"]
    ms = [
        (await api.post(f"courses/{c}/modules", json={"title": t})).json()["id"]
        for t in ["A", "B"]
    ]
    ls = [
        (await api.post(f"modules/{ms[0]}/lessons", json={"title": t})).json()["id"]
        for t in ["X", "Y"]
    ]
    return c, ms, ls


async def test_course(api):
    c, ms, ls = await make(api)
    assert (
        await api.put(f"courses/{c}/modules/reorder", json={"ids": ms[::-1]})
    ).is_success
    assert (
        await api.put(f"modules/{ms[0]}/lessons/reorder", json={"ids": ls[::-1]})
    ).is_success
    assert (
        await api.post(
            "lessons/move", json={"module_id": ms[1], "index": 0, "ids": [ls[0]]}
        )
    ).is_success
    assert (await api.get(f"courses/{c}")).json()["modules"][0]["lessons"][0][
        "title"
    ] == "X"
    assert (await api.get("courses")).json()[0]["count"] == 2
    assert (await api.post(f"courses/{c}/duplicate")).is_success
    assert (
        await api.patch(f"courses/{c}", json={"title": "Renamed", "category": "Dev"})
    ).json()["category"] == "Dev"
    assert (await api.delete(f"courses/{c}")).is_success
    assert (await api.get(f"courses/{c}")).status_code == 404


async def test_ownership(api):
    c, m, l = await make(api)
    await signup(api)
    for path in [f"courses/{c}", f"lessons/{l[0]}"]:
        assert (await api.get(path)).status_code == 404
    assert (await api.delete(f"modules/{m[1]}")).status_code == 404
