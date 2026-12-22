from uuid import uuid4

import httpx
import pytest

from app.core.config import settings
from app.integrations.youtube import client as yt


def test_urls():
    for url in [
        "youtu.be/abcdefghijk",
        "www.youtube.com/watch?v=abcdefghijk&list=PL1234567890",
        "youtube.com/shorts/abcdefghijk",
    ]:
        assert yt.parse("https://" + url) == "abcdefghijk"
    assert (
        yt.parse("https://youtube.com/watch?v=abcdefghijk&list=PL1234567890", True)
        == "PL1234567890"
    )
    with pytest.raises(ValueError):
        yt.parse("https://notyoutube.com/watch?v=abcdefghijk")


async def test_pages(api, monkeypatch):
    monkeypatch.setattr(settings, "youtube_api_key", "fixture")

    async def fake(self, url, params, headers):
        if url.endswith("playlists"):
            data = [{"snippet": {"title": "Fixture"}}]
        elif url.endswith("playlistItems"):
            if not params.get("pageToken"):
                return httpx.Response(
                    200,
                    json={
                        "items": [
                            {"contentDetails": {"videoId": str(i).zfill(11)}}
                            for i in range(50)
                        ],
                        "nextPageToken": "two",
                    },
                )
            data = [{"contentDetails": {"videoId": "00000000000"}}, {}]
        else:
            data = [
                {
                    "id": id,
                    "status": {},
                    "snippet": {"title": "Fixture", "channelTitle": "Test"},
                    "contentDetails": {"duration": "PT3M"},
                }
                for id in params["id"].split(",")
            ]
        return httpx.Response(200, json={"items": data})

    monkeypatch.setattr(httpx.AsyncClient, "get", fake)
    r = await api.post(
        "youtube/playlists/preview",
        json={"urls": ["https://youtube.com/playlist?list=PL1234567890"]},
    )
    rows = r.json()["items"]
    assert (
        len(rows) == 52
        and rows[50]["duplicate"]
        and not rows[-1]["available"]
        and rows[0]["duration"] == 180
    )

    async def quota(*args, **kwargs):
        return httpx.Response(403)

    monkeypatch.setattr(httpx.AsyncClient, "get", quota)
    assert (
        await api.post(
            "youtube/videos/preview", json={"urls": ["https://youtu.be/abcdefghijk"]}
        )
    ).status_code == 503


async def test_atomic_import(api):
    data = {
        "key": str(uuid4()),
        "manual": True,
        "items": [
            {"url": "https://youtu.be/abcdefghijk", "title": "Video"},
            {"url": "bad"},
        ],
    }
    assert (await api.post("youtube/import", json=data)).status_code == 422
    assert not (await api.get("courses")).json()
    data["items"].pop()
    for _ in range(2):
        assert (await api.post("youtube/import", json=data)).is_success
    assert len((await api.get("courses")).json()) == 1
