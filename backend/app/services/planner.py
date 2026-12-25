from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any


@dataclass(frozen=True)
class LessonCandidate:
    lesson_id: str
    course_id: str
    title: str
    minutes: int
    reason: str


def topo_sort_courses(
    course_ids: list[str],
    entries: list[dict[str, Any]],
) -> tuple[list[str], bool]:
    """Return prerequisite-respecting course order and whether a cycle was detected."""
    allowed = set(course_ids)
    deps: dict[str, set[str]] = {cid: set() for cid in course_ids}
    dependents: dict[str, list[str]] = {cid: [] for cid in course_ids}

    for entry in entries:
        cid = entry.get("course_id")
        if cid not in allowed:
            continue
        for prereq in entry.get("prerequisites") or []:
            if prereq in allowed and prereq != cid and prereq not in deps[cid]:
                deps[cid].add(prereq)
                dependents[prereq].append(cid)

    indegree = {cid: len(deps[cid]) for cid in course_ids}
    queue = deque([cid for cid in course_ids if indegree[cid] == 0])
    ordered: list[str] = []

    while queue:
        node = queue.popleft()
        ordered.append(node)
        for nxt in dependents[node]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                queue.append(nxt)

    if len(ordered) < len(course_ids):
        remaining = [cid for cid in course_ids if cid not in ordered]
        return ordered + remaining, True
    return ordered, False


def build_schedule(
    candidates: list[LessonCandidate],
    start_str: str,
    end_str: str,
    daily_minutes: int,
    active_days: list[int],
    due_card_count: int = 0,
    include_revision: bool = False,
    skipped_completed: int = 0,
    skipped_scheduled: int = 0,
    warnings: list[str] | None = None,
) -> dict[str, Any]:
    start = date.fromisoformat(start_str)
    end = date.fromisoformat(end_str)
    if end < start:
        raise ValueError("End date must be on or after start date.")

    valid_days = set(active_days or [0, 1, 2, 3, 4, 5, 6])
    study_dates: list[date] = []
    cur = start
    while cur <= end:
        # Convert Python weekday (Mon=0..Sun=6) to JS convention (Sun=0..Sat=6)
        js_day = (cur.weekday() + 1) % 7
        if js_day in valid_days:
            study_dates.append(cur)
        cur += timedelta(days=1)

    notes = list(warnings or [])
    if not study_dates:
        study_dates = [start]
        notes.append("No active study days matched the range; placed items on start date.")

    capacity = max(1, daily_minutes)
    items: list[dict[str, Any]] = []
    used: dict[str, int] = {d.isoformat(): 0 for d in study_dates}

    if include_revision and due_card_count > 0:
        rev_minutes = min(capacity, max(10, min(25, due_card_count * 2)))
        for d in study_dates:
            ds = d.isoformat()
            items.append(
                {
                    "title": f"Flashcard revision ({due_card_count} due)",
                    "lesson_id": None,
                    "date": ds,
                    "minutes": rev_minutes,
                    "kind": "Revision",
                    "reason": "Reserved daily revision block for due spaced-repetition cards",
                }
            )
            used[ds] += rev_minutes

    day_idx = 0
    required_minutes = sum(c.minutes for c in candidates)
    available_minutes = len(study_dates) * capacity

    for cand in candidates:
        remaining = max(1, cand.minutes)
        part = 1
        while remaining > 0:
            if day_idx >= len(study_dates):
                day_idx = len(study_dates) - 1
                ds = study_dates[day_idx].isoformat()
                items.append(
                    {
                        "title": cand.title if part == 1 else f"{cand.title} (part {part})",
                        "lesson_id": cand.lesson_id,
                        "date": ds,
                        "minutes": remaining,
                        "kind": "Lesson",
                        "reason": f"{cand.reason}; exceeds target date capacity",
                    }
                )
                used[ds] += remaining
                break

            ds = study_dates[day_idx].isoformat()
            free = capacity - used[ds]
            if free <= 0:
                day_idx += 1
                continue

            chunk = min(remaining, free)
            label = (
                cand.title
                if chunk == cand.minutes and part == 1
                else f"{cand.title} (part {part})"
            )
            reason = cand.reason if part == 1 else f"Split across study days ({chunk} min chunk)"
            items.append(
                {
                    "title": label,
                    "lesson_id": cand.lesson_id,
                    "date": ds,
                    "minutes": chunk,
                    "kind": "Lesson",
                    "reason": reason,
                }
            )
            used[ds] += chunk
            remaining -= chunk
            part += 1
            if used[ds] >= capacity:
                day_idx += 1

    unrealistic = required_minutes > available_minutes
    if unrealistic:
        notes.append(
            f"Deadline may be unrealistic: {required_minutes} min needed vs {available_minutes} min available."
        )

    return {
        "items": items,
        "warnings": notes,
        "unrealistic": unrealistic,
        "required_minutes": required_minutes,
        "available_minutes": available_minutes,
        "skipped_completed": skipped_completed,
        "skipped_scheduled": skipped_scheduled,
    }
