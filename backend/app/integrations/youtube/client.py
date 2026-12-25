from __future__ import annotations

import re
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx

from app.core.config import get_settings

_YT_API = "https://www.googleapis.com/youtube/v3"
_DURATION_RE = re.compile(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?")
_VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
_PLAYLIST_ID_RE = re.compile(r"^[A-Za-z0-9_-]{10,64}$")


def parse_iso_duration(value: str | None) -> int:
    if not value:
        return 0
    m = _DURATION_RE.match(value)
    if not m:
        return 0
    h, mins, sec = (int(g or 0) for g in m.groups())
    return h * 3600 + mins * 60 + sec


def extract_video_id(raw_url: str) -> str | None:
    try:
        parsed = urlsplit(raw_url.strip())
    except ValueError:
        return None
    if parsed.scheme not in {"http", "https"}:
        return None
    host = (parsed.hostname or "").lower()
    path = parsed.path or ""
    candidate: str | None = None
    if host in {"youtu.be", "www.youtu.be"}:
        candidate = path.strip("/").split("/")[0]
    elif host in {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"}:
        if path == "/watch":
            candidate = parse_qs(parsed.query).get("v", [None])[0]
        else:
            for prefix in ("/shorts/", "/embed/", "/live/"):
                if path.startswith(prefix):
                    candidate = path[len(prefix) :].split("/")[0]
                    break
    if candidate and _VIDEO_ID_RE.match(candidate):
        return candidate
    return None


def extract_playlist_id(raw_url: str) -> str | None:
    try:
        parsed = urlsplit(raw_url.strip())
    except ValueError:
        return None
    if parsed.scheme not in {"http", "https"}:
        return None
    host = (parsed.hostname or "").lower()
    if "youtube.com" not in host:
        return None
    list_id = parse_qs(parsed.query).get("list", [None])[0]
    if list_id and _PLAYLIST_ID_RE.match(list_id):
        return list_id
    return None


class YouTubeError(RuntimeError):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


class YouTubeClient:
    def __init__(self, api_key: str | None = None, timeout: float = 10.0) -> None:
        self._api_key = (api_key if api_key is not None else get_settings().youtube_api_key).strip()
        self._timeout = timeout

    def _require_key(self) -> str:
        if not self._api_key:
            raise YouTubeError(
                "YOUTUBE_API_KEY is not configured on the server. Use manual mode instead.",
                status_code=503,
            )
        return self._api_key

    async def _get(self, client: httpx.AsyncClient, endpoint: str, params: dict[str, Any]) -> dict[str, Any]:
        key = self._require_key()
        last_exc: Exception | None = None
        for attempt in range(2):
            try:
                resp = await client.get(
                    f"{_YT_API}/{endpoint}",
                    params={**params, "key": key},
                    timeout=self._timeout,
                )
                if resp.status_code == 403:
                    raise YouTubeError("YouTube API key rejected or quota exceeded.", status_code=429)
                if resp.status_code == 400:
                    raise YouTubeError("YouTube rejected the request or API key is invalid.", status_code=400)
                resp.raise_for_status()
                return resp.json()
            except YouTubeError:
                raise
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_exc = exc
                if attempt == 1:
                    break
        raise YouTubeError(f"YouTube request failed: {last_exc}", status_code=502)

    async def fetch_videos(self, video_ids: list[str], existing_ids: set[str] | None = None) -> list[dict[str, Any]]:
        seen = existing_ids or set()
        unique = list(dict.fromkeys([vid for vid in video_ids if _VIDEO_ID_RE.match(vid)]))
        results: dict[str, dict[str, Any]] = {}
        async with httpx.AsyncClient() as client:
            for i in range(0, len(unique), 50):
                batch = unique[i : i + 50]
                data = await self._get(
                    client,
                    "videos",
                    {"part": "snippet,contentDetails,status", "id": ",".join(batch)},
                )
                for item in data.get("items", []):
                    vid = item.get("id", "")
                    snippet = item.get("snippet", {})
                    details = item.get("contentDetails", {})
                    status = item.get("status", {})
                    thumbs = snippet.get("thumbnails", {})
                    thumb = (
                        thumbs.get("medium", {}).get("url")
                        or thumbs.get("default", {}).get("url")
                        or ""
                    )
                    results[vid] = {
                        "video_id": vid,
                        "title": snippet.get("title", ""),
                        "creator": snippet.get("channelTitle", ""),
                        "thumbnail": thumb,
                        "duration": parse_iso_duration(details.get("duration")),
                        "available": True,
                        "duplicate": vid in seen,
                        "embeddable": bool(status.get("embeddable", True)),
                    }
        return [
            results.get(
                vid,
                {
                    "video_id": vid,
                    "title": "",
                    "creator": "",
                    "thumbnail": "",
                    "duration": 0,
                    "available": False,
                    "duplicate": vid in seen,
                    "embeddable": False,
                },
            )
            for vid in unique
        ]

    async def fetch_playlist(self, playlist_id: str, existing_ids: set[str] | None = None) -> dict[str, Any]:
        async with httpx.AsyncClient() as client:
            meta = await self._get(client, "playlists", {"part": "snippet", "id": playlist_id})
            items_meta = meta.get("items", [])
            if not items_meta:
                raise YouTubeError("Playlist not found or is private.", status_code=404)
            title = items_meta[0].get("snippet", {}).get("title", "YouTube Playlist")

            video_ids: list[str] = []
            page_token: str | None = None
            for _ in range(10):  # Guard against runaway pagination (up to 500 items)
                params: dict[str, Any] = {
                    "part": "contentDetails",
                    "playlistId": playlist_id,
                    "maxResults": 50,
                }
                if page_token:
                    params["pageToken"] = page_token
                page = await self._get(client, "playlistItems", params)
                for row in page.get("items", []):
                    vid = row.get("contentDetails", {}).get("videoId")
                    if vid:
                        video_ids.append(vid)
                page_token = page.get("nextPageToken")
                if not page_token:
                    break

        items = await self.fetch_videos(video_ids, existing_ids=existing_ids) if video_ids else []
        return {"title": title, "items": items}
