"""Isolated browser fixture server. Never imported from app."""

from app.core.config import settings
from app.core.security import limiter
from app.db.session import engine
from app.integrations.youtube import client
from app.main import app as app

assert engine.url.database.endswith("_test")
limiter.enabled = False
settings.youtube_api_key = "test-only"


async def fixture(client, endpoint, **params):
    if endpoint == "playlists":
        return {"items": [{"snippet": {"title": "Browser fixture"}}]}
    if endpoint == "playlistItems":
        return {
            "items": [
                {"contentDetails": {"videoId": str(i).zfill(11)}} for i in range(3)
            ]
        }
    return {
        "items": [
            {
                "id": id,
                "snippet": {
                    "title": "Lesson " + str(i + 1),
                    "channelTitle": "Test fixture",
                },
                "status": {},
                "contentDetails": {"duration": "PT5M"},
            }
            for i, id in enumerate(params["id"].split(","))
        ]
    }


client.request = fixture
