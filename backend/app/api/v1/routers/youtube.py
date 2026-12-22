import asyncio
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from app.core.security import Me, limiter
from app.db.session import DB
from app.integrations.youtube.client import fetch, parse
from app.models import Course, Lesson, Module, Receipt, User, Video
from app.repositories.owned import owned
from app.schemas.course import Input, Seconds, Title

router = APIRouter(prefix="/youtube")


class URLs(Input):
    urls: list[str] = Field(min_length=1, max_length=100)


class Manual(Input):
    url: str
    title: str = Field("", max_length=400)
    creator: str = Field("", max_length=400)
    duration: Seconds = 0


class Import(Input):
    key: UUID
    course_id: UUID | None = None
    module_id: UUID | None = None
    course_title: Title = "Imported course"
    module_title: Title = "Imported lessons"
    items: list[Manual] = Field(min_length=1, max_length=5000)
    manual: bool = False


@router.post("/videos/preview")
@router.post("/playlists/preview")
@limiter.limit("10/minute")
async def preview(request: Request, db: DB, u: Me, body: URLs):
    try:
        async with asyncio.timeout(90):
            title, ids, details = await fetch(
                body.urls, "/playlists/" in request.url.path
            )
    except ValueError as e:
        raise HTTPException(422, str(e))
    except (TimeoutError, KeyError, TypeError):
        raise HTTPException(502, "Incomplete YouTube response. Retry later.")
    seen = set(
        await db.scalars(
            select(Video.video_id)
            .join(Lesson)
            .where(Lesson.user_id == u.id, Video.video_id.in_(ids))
        )
    )
    keys = list(details)
    for i in range(0, len(keys), 500):
        stmt = insert(Video).values(
            [dict(video_id=k, **details[k]) for k in keys[i : i + 500]]
        )
        await db.execute(
            stmt.on_conflict_do_update(
                index_elements=["video_id"],
                set_={name: getattr(stmt.excluded, name) for name in details[keys[i]]},
            )
        )
    rows = []
    for vid in ids:
        rows.append(
            dict(
                video_id=vid,
                duplicate=vid in seen,
                available=vid in details,
                **details.get(vid, {}),
            )
        )
        seen.add(vid)
    return {"title": title, "items": rows}


@router.post("/import", status_code=201)
async def commit(db: DB, u: Me, data: Import):
    await db.scalar(select(User.id).where(User.id == u.id).with_for_update())
    prev = await db.scalar(select(Receipt).filter_by(user_id=u.id, key=data.key))
    if prev:
        return {"course_id": prev.course_id, "count": prev.count}
    if data.course_id:
        c = await owned(db, Course, data.course_id, u, True)
    else:
        c = Course(title=data.course_title, user_id=u.id)
        db.add(c)
        await db.flush()
    if data.module_id:
        m = await owned(db, Module, data.module_id, u)
        if m.course_id != c.id:
            raise HTTPException(422, "Select a module in this course.")
    else:
        pos = await db.scalar(
            select(func.max(Module.position)).filter_by(course_id=c.id)
        )
        m = Module(
            course_id=c.id,
            title=data.module_title,
            user_id=u.id,
            position=0 if pos is None else pos + 1,
        )
        db.add(m)
        await db.flush()
    pos = await db.scalar(select(func.max(Lesson.position)).filter_by(module_id=m.id))
    try:
        ids = [parse(item.url) for item in data.items]
    except ValueError as e:
        raise HTTPException(422, str(e))
    if data.manual:
        await db.execute(
            insert(Video)
            .values([dict(video_id=k) for k in set(ids)])
            .on_conflict_do_nothing()
        )
    refs = {
        v.video_id: v
        for v in await db.scalars(select(Video).where(Video.video_id.in_(ids)))
    }
    for i, item in enumerate(data.items):
        vid = ids[i]
        video = refs.get(vid)
        if not video:
            raise HTTPException(409, "Preview expired. Preview again.")
        if data.manual and not item.title.strip():
            raise HTTPException(422, "Enter a title for each video.")
        if not data.manual and not video.title:
            raise HTTPException(409, "Preview expired. Fetch the video list again.")
        db.add(
            Lesson(
                module_id=m.id,
                user_id=u.id,
                position=(0 if pos is None else pos + 1) + i,
                title=item.title,
                creator=item.creator,
                duration=item.duration,
                url="https://www.youtube.com/watch?v=" + vid,
                video_ref=video.id,
                kind="YouTube",
            )
        )
    c.version += 1
    db.add(Receipt(key=data.key, user_id=u.id, course_id=c.id, count=len(data.items)))
    return {"course_id": c.id, "count": len(data.items)}
