from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta


@dataclass(frozen=True)
class SM2Result:
    ease_factor: float
    interval: int
    repetitions: int
    lapses: int
    due_date: str


_QUALITY = {
    "again": 1,
    "hard": 3,
    "good": 4,
    "easy": 5,
}


def compute_sm2(
    rating: str,
    ease_factor: float,
    interval: int,
    repetitions: int,
    lapses: int,
    today: date | None = None,
) -> SM2Result:
    key = rating.lower()
    if key not in _QUALITY:
        raise ValueError(f"Unsupported SM-2 rating: {rating}")

    q = _QUALITY[key]
    base_day = today or date.today()
    ef = ease_factor
    reps = repetitions
    next_interval = interval
    next_lapses = lapses

    if q < 3:
        reps = 0
        next_interval = 1
        next_lapses += 1
        ef = max(1.3, round(ef - 0.2, 2))
    else:
        if reps == 0:
            next_interval = 1
        elif reps == 1:
            next_interval = 6
        else:
            next_interval = max(1, round(interval * ef))

        if key == "hard":
            next_interval = max(1, round(next_interval * 0.8))
        elif key == "easy":
            next_interval = max(next_interval + 1, round(next_interval * 1.3))

        reps += 1
        delta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)
        ef = max(1.3, round(ef + delta, 2))

    due = (base_day + timedelta(days=next_interval)).isoformat()
    return SM2Result(
        ease_factor=ef,
        interval=next_interval,
        repetitions=reps,
        lapses=next_lapses,
        due_date=due,
    )
