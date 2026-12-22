from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import ValidationError
from sqlalchemy import delete, select

from app.core.security import Me
from app.db.session import DB
from app.models import (
    Bookmark,
    Course,
    Lesson,
    Module,
    Note,
    Preferences,
    Progress,
    now,
)
from app.repositories.owned import fields, owned
from app.schemas.course import Input, Seconds, Title
from app.services.courses import full

router = APIRouter()


class Checkpoint(Input):
    seconds: Seconds | None = None
    ended: bool = False
    active: bool = False


class NoteData(Input):
    lesson_id: UUID | None = None
    title: Title
    body: str = ""
    tags: str = ""
    pinned: bool = False
    modified: datetime | None = None


class BookmarkData(Input):
    lesson_id: UUID
    title: Title


async def change(db, u, id, data, complete=None):
    l = await owned(db, Lesson, id, u, True)
    p = await db.scalar(
        select(Progress)
        .filter_by(lesson_id=id, user_id=u.id)
        .execution_options(populate_existing=True)
    )
    if p is None:
        p = Progress(lesson_id=id, user_id=u.id)
        db.add(p)
    if data.active or complete is not None:
        p.accessed = now()
        m = await owned(db, Module, l.module_id, u)
        c = await owned(db, Course, m.course_id, u)
        c.accessed = p.accessed
    if data.seconds is not None:
        p.seconds = data.seconds
    if data.ended:
        p.ended = True
    if complete is not None:
        p.completed = now() if complete else None
    await db.flush()
    return fields(p)


@router.put("/lessons/{id}/progress")
async def checkpoint(db: DB, u: Me, id: UUID, data: Checkpoint):
    return await change(db, u, id, data)


@router.post("/lessons/{id}/complete")
async def complete(db: DB, u: Me, id: UUID):
    return await change(db, u, id, Checkpoint(), True)


@router.post("/lessons/{id}/reset")
async def reset(db: DB, u: Me, id: UUID):
    return await change(db, u, id, Checkpoint(), False)


@router.get("/courses/{id}/progress")
async def progress(db: DB, u: Me, id: UUID):
    c = await full(db, u, id)
    lessons = [l for m in c.modules for l in m.lessons if l.required]
    return {
        "total": len(lessons),
        "done": sum(bool(l.progress and l.progress.completed) for l in lessons),
        "lessons": {
            str(l.id): fields(l.progress) if l.progress else None
            for m in c.modules
            for l in m.lessons
        },
    }


@router.post("/courses/{id}/reset")
async def reset_course(db: DB, u: Me, id: UUID):
    c = await full(db, u, id, True)
    await db.execute(
        delete(Progress).where(
            Progress.user_id == u.id,
            Progress.lesson_id.in_([l.id for m in c.modules for l in m.lessons]),
        )
    )
    c.accessed = None
    return {"ok": True}


# Shared machinery for small owner-scoped records. Relationship IDs are checked on writes.
relations = {"lesson_id": Lesson, "module_id": Module, "course_id": Course}


async def record(db, u, obj, data):
    values = data.model_dump()
    modified = values.pop("modified", None)
    if modified and modified != obj.updated_at:
        raise HTTPException(
            409, "Note changed on another device. Copy your draft and reload."
        )
    for key, value in values.items():
        if key in relations and value:
            await owned(db, relations[key], value, u)
        setattr(obj, key, value)
    db.add(obj)
    await db.flush()
    return fields(obj)


def crud(path, model, schema, write=record, render=fields):
    async def all_items(
        db: DB,
        u: Me,
        q: str = Query("", max_length=150),
        offset: int = Query(0, ge=0),
        limit: int = Query(100, ge=1, le=500),
        lesson_id: UUID | None = None,
        module_id: UUID | None = None,
        course_id: UUID | None = None,
        sort: str = "updated",
    ):
        stmt = select(model).where(model.user_id == u.id)
        if q:
            from sqlalchemy import or_

            stmt = stmt.where(
                or_(
                    *(
                        getattr(model, k).ilike("%" + q + "%")
                        for k in ["title", "body", "tags", "description", "url"]
                        if hasattr(model, k)
                    )
                )
            )
        for k, v in (
            ("lesson_id", lesson_id),
            ("module_id", module_id),
            ("course_id", course_id),
        ):
            if v and hasattr(model, k):
                stmt = stmt.where(getattr(model, k) == v)
        linked = hasattr(model, "lesson_id")
        if linked:
            stmt = (
                stmt.outerjoin(Lesson, Lesson.id == model.lesson_id)
                .outerjoin(Module, Module.id == Lesson.module_id)
                .add_columns(Module.course_id)
            )
            if course_id:
                stmt = stmt.where(Module.course_id == course_id)
        if model is Note:
            stmt = stmt.order_by(Note.pinned.desc())
        by = (
            model.title
            if sort == "name" and hasattr(model, "title")
            else model.updated_at.desc()
        )
        rows = await db.execute(stmt.order_by(by, model.id).offset(offset).limit(limit))
        return [
            dict(**render(row[0]), course_id=row[1]) if linked else render(row[0])
            for row in rows
        ]

    async def get(db: DB, u: Me, id: UUID):
        return render(await owned(db, model, id, u))

    async def add(db: DB, u: Me, data: schema):
        return await write(db, u, model(user_id=u.id), data)

    async def edit(db: DB, u: Me, id: UUID, data: dict):
        obj = await owned(db, model, id, u, True)
        existing = {k: v for k, v in render(obj).items() if k in schema.model_fields}
        try:
            body = schema.model_validate({**existing, **data})
        except ValidationError as e:
            raise HTTPException(422, e.errors()[0]["msg"])
        return await write(db, u, obj, body)

    async def discard(db: DB, u: Me, id: UUID):
        await db.delete(await owned(db, model, id, u, True))
        return {"ok": True}

    for handler, verb, suffix in [
        (all_items, "GET", ""),
        (get, "GET", "/{id}"),
        (add, "POST", ""),
        (edit, "PATCH", "/{id}"),
        (discard, "DELETE", "/{id}"),
    ]:
        router.add_api_route(
            "/" + path + suffix,
            handler,
            methods=[verb],
            name=handler.__name__ + "_" + path,
            status_code=201 if verb == "POST" else 200,
            response_model=dict if handler != all_items else list[dict],
        )


crud("notes", Note, NoteData)
crud("bookmarks", Bookmark, BookmarkData)


class Prefs(Input):
    daily: int
    days: list[int]
    auto_complete: bool
    auto_next: bool
    theme: str = "dark"


@router.get("/preferences")
async def prefs(db: DB, u: Me):
    return fields(await db.scalar(select(Preferences).filter_by(user_id=u.id)))


@router.patch("/preferences")
async def set_prefs(db: DB, u: Me, data: Prefs):
    if not (
        1 <= data.daily <= 1440 and data.days and all(0 <= d <= 6 for d in data.days)
    ):
        raise HTTPException(422, "Choose study days and a valid daily target.")
    return await record(
        db, u, await db.scalar(select(Preferences).filter_by(user_id=u.id)), data
    )
