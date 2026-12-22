from tests.conftest import signup
from tests.test_courses import make


async def test_study(api):
    c, m, ls = await make(api)
    path = "lessons/" + ls[0]
    assert (
        await api.put(path + "/progress", json={"active": True, "seconds": 32})
    ).is_success
    assert (await api.post(path + "/complete")).is_success
    assert (await api.get("courses/" + c + "/progress")).json()["done"] == 1
    assert (await api.get(path)).json()["progress"]["seconds"] == 32
    n = (
        await api.post(
            "notes", json={"lesson_id": ls[0], "title": "Memo", "body": "[00:32]"}
        )
    ).json()
    assert (await api.patch("notes/" + n["id"], json={"pinned": True})).is_success
    assert (await api.get("notes")).json()[0]["course_id"] == c
    await signup(api)
    assert (await api.get("notes/" + n["id"])).status_code == 404
    assert (
        await api.post("notes", json={"lesson_id": ls[0], "title": "Other"})
    ).status_code == 404
    assert (await api.post(path + "/reset")).status_code == 404
