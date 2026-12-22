from datetime import timedelta

from fastapi import HTTPException


def schedule(lessons, start, end, days, daily, used):
    result = []
    day = start
    for id, title, minutes in lessons:
        while minutes > 0:
            if day > end:
                raise HTTPException(
                    422,
                    "Not enough study time. Extend the deadline or increase your daily target.",
                )
            capacity = daily - used.get(day, 0)
            if day.isoweekday() % 7 not in days or capacity <= 0:
                day += timedelta(days=1)
                continue
            n = min(capacity, minutes)
            result.append(
                dict(title=title, lesson_id=id, date=day, minutes=n, kind="Lesson")
            )
            used[day] = used.get(day, 0) + n
            minutes -= n
    return result
