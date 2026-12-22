from uuid import uuid4

import httpx
import pytest

from app.core.security import limiter
from app.db.session import engine
from app.main import app

assert engine.url.database.endswith("_test"), "Use a dedicated *_test database"
limiter.enabled = False


@pytest.fixture
async def client():
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test/api/v1/",
        headers={"X-StudyOS": "1"},
    ) as c:
        yield c
    await engine.dispose()


async def signup(c):
    body = {"email": f"{uuid4()}@example.com", "password": "testtest1", "name": "Ada"}
    response = await c.post("auth/register", json=body)
    assert response.status_code == 201, response.text
    c.headers["authorization"] = "Bearer " + response.json()["access_token"]
    return body


@pytest.fixture
async def api(client):
    await signup(client)
    return client
