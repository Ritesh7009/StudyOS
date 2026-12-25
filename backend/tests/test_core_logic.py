from __future__ import annotations

from datetime import date

from app.core.config import normalize_database_url
from app.integrations.youtube.client import (
    extract_playlist_id,
    extract_video_id,
    parse_iso_duration,
)
from app.services.planner import LessonCandidate, build_schedule, topo_sort_courses
from app.services.sm2 import compute_sm2


def test_normalize_database_url_neon():
    url, args = normalize_database_url(
        "postgresql://user:p%40ss@ep-example.us-east-2.aws.neon.tech/studyos?sslmode=require&channel_binding=require"
    )
    assert url.startswith("postgresql+asyncpg://")
    assert "sslmode=" not in url
    assert "channel_binding=" not in url
    assert "ssl" in args


def test_normalize_database_url_local():
    url, args = normalize_database_url("postgres://studyos:local@db:5432/studyos")
    assert url == "postgresql+asyncpg://studyos:local@db:5432/studyos"
    assert args == {}


def test_youtube_parsing():
    assert extract_video_id("https://youtu.be/dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert extract_video_id("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42") == "dQw4w9WgXcQ"
    assert extract_video_id("https://www.youtube.com/shorts/dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert extract_video_id("https://www.youtube.com/live/dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert extract_video_id("https://www.youtube.com/embed/dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert extract_video_id("javascript:alert(1)") is None
    assert extract_playlist_id("https://www.youtube.com/playlist?list=PL1234567890abcdef") == "PL1234567890abcdef"
    assert parse_iso_duration("PT1H2M30S") == 3750


def test_sm2_progression_and_lapse():
    base = date(2026, 1, 1)
    first = compute_sm2("good", 2.5, 0, 0, 0, today=base)
    assert first.interval == 1
    assert first.repetitions == 1
    second = compute_sm2("good", first.ease_factor, first.interval, first.repetitions, first.lapses, today=base)
    assert second.interval == 6
    assert second.repetitions == 2
    lapse = compute_sm2("again", second.ease_factor, second.interval, second.repetitions, second.lapses, today=base)
    assert lapse.interval == 1
    assert lapse.repetitions == 0
    assert lapse.lapses == 1


def test_planner_topo_sort_and_deadline_warning():
    ordered, had_cycle = topo_sort_courses(
        ["b", "a"],
        [{"course_id": "b", "prerequisites": ["a"]}, {"course_id": "a", "prerequisites": []}],
    )
    assert ordered == ["a", "b"]
    assert had_cycle is False

    result = build_schedule(
        candidates=[
            LessonCandidate(lesson_id="l1", course_id="a", title="Intro", minutes=90, reason="Next lesson"),
        ],
        start_str="2026-01-05",
        end_str="2026-01-05",
        daily_minutes=60,
        active_days=[1],  # Monday
        due_card_count=5,
        include_revision=True,
    )
    assert result["unrealistic"] is True
    assert any(item["kind"] == "Revision" for item in result["items"])
    assert any("unrealistic" in w.lower() for w in result["warnings"])
