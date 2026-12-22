from app.core.security import hasher
from tests.conftest import signup


async def test_session(client):
    body = await signup(client)
    assert hasher.hash(body["password"]).startswith("$argon2")
    assert (await client.get("users/me")).json()["name"] == "Ada"
    old = client.cookies["refresh"]
    assert (
        await client.post("auth/refresh", headers={"Origin": "https://bad.example"})
    ).status_code == 403
    assert (await client.post("auth/refresh")).status_code == 200
    assert old != client.cookies["refresh"]
    assert (await client.post("auth/logout")).is_success
    assert (await client.post("auth/refresh")).status_code == 401
    assert (await client.post("auth/login", json=body)).is_success
