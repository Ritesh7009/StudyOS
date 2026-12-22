import asyncio
import re
from urllib.parse import parse_qs, urlsplit

import httpx
import isodate
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.core.config import settings
from app.models import Video, now


def parse(url, playlist=False):
    try:
        parts = urlsplit(url.strip())
        host = parts.hostname
        params = parse_qs(parts.query)
        path = parts.path.strip("/").split("/")
        if parts.scheme in ("http", "https") and host in (
            "youtu.be",
            "youtube.com",
            "www.youtube.com",
            "m.youtube.com",
            "music.youtube.com",
        ):
            key = params.get("list" if playlist else "v", [""])[0]
            if not playlist:
                if host == "youtu.be":
                    key = path[0]
                elif path[0] in ("embed", "shorts", "live") and len(path) == 2:
                    key = path[1]
                elif path != ["watch"]:
                    key = ""
            if re.fullmatch(
                r"[\w-]{10,120}" if playlist else r"[\w-]{11}", key, re.ASCII
            ):
                return key
    except ValueError:
        pass
    raise ValueError(
        "Enter a valid YouTube " + ("playlist" if playlist else "video") + " URL."
    )


async def video_ref(db, vid, metadata=None):
    stmt = insert(Video).values(video_id=vid, **(metadata or {}))
    if metadata:
        stmt = stmt.on_conflict_do_update(index_elements=["video_id"], set_=metadata)
    else:
        stmt = stmt.on_conflict_do_nothing()
    await db.execute(stmt)
    return await db.scalar(
        select(Video).filter_by(video_id=vid).execution_options(populate_existing=True)
    )


async def request(client, endpoint, **params):
    for attempt in range(3):
        try:
            res = await client.get(
                "https://www.googleapis.com/youtube/v3/" + endpoint,
                params=params,
                headers={"X-Goog-Api-Key": settings.youtube_api_key},
            )
            if res.status_code == 200:
                return res.json()
            if res.status_code < 500:
                if res.status_code == 403 or res.status_code == 429:
                    raise HTTPException(
                        503,
                        "YouTube denied access. Check quota, API key or playlist privacy. Manual video entry is available.",
                    )
                raise HTTPException(422, "YouTube could not find this public resource.")
        except (httpx.TransportError, ValueError):
            pass
        if attempt < 2:
            await asyncio.sleep(0.25 * 2**attempt)
    raise HTTPException(
        502, "YouTube is unavailable. Try again later or use manual mode."
    )


async def fetch(urls, playlist):
    if not settings.youtube_api_key:
        raise HTTPException(503, "YouTube API key missing. Use manual video entry.")
    title = ""
    ids = []
    async with httpx.AsyncClient(timeout=10) as client:
        if playlist:
            key = parse(urls[0], True)
            meta = await request(client, "playlists", part="snippet", id=key)
            if not meta.get("items"):
                raise HTTPException(404, "Playlist is private or unavailable.")
            title = meta["items"][0]["snippet"]["title"]
            tokens = set()
            params = dict(part="contentDetails", playlistId=key, maxResults=50)
            while True:
                page = await request(client, "playlistItems", **params)
                ids.extend(
                    x.get("contentDetails", {}).get("videoId", "")
                    for x in page.get("items", [])
                )
                token = page.get("nextPageToken")
                if not token:
                    break
                if token in tokens or len(tokens) >= 99:
                    raise HTTPException(
                        422, "Pagination error or playlist exceeds 5,000 videos."
                    )
                tokens.add(token)
                params["pageToken"] = token
        else:
            ids = [parse(url) for url in urls]
        videos = {}
        unique = list(dict.fromkeys(filter(None, ids)))
        for i in range(0, len(unique), 50):
            page = await request(
                client,
                "videos",
                part="snippet,status,contentDetails",
                id=",".join(unique[i : i + 50]),
            )
            for item in page.get("items", []):
                s = item["snippet"]
                if item["status"].get("privacyStatus") == "private":
                    continue
                thumbs = s.get("thumbnails", {})
                videos[item["id"]] = dict(
                    title=s["title"],
                    creator=s["channelTitle"],
                    duration=int(
                        isodate.parse_duration(
                            item["contentDetails"]["duration"]
                        ).total_seconds()
                    ),
                    embeddable=item["status"].get("embeddable", True),
                    thumbnail=thumbs.get("medium", thumbs.get("default", {})).get(
                        "url", ""
                    ),
                    fetched=now(),
                )
        return title, ids, videos
