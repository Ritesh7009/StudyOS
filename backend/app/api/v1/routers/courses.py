from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import ValidationError
from sqlalchemy import func, select

from app.core.security import Me
from app.db.session import DB
from app.models import Course, Lesson, Module
from app.repositories.owned import fields, owned
from app.schemas.course import (
    CourseData,
    LessonData,
    Move,
    Named,
    Order,
    Outline,
    Shared,
)
from app.services.courses import (
    apply,
    export,
    full,
    info,
    lesson_view,
    listing,
    put_lesson,
    shared,
    update_course,
    view,
)

router = APIRouter()


@router.get("/courses")
async def courses(
    db: DB,
    u: Me,
    q: str = "",
    sort: str = "recent",
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    archived: bool = False,
    category: str = "",
    difficulty: str = "",
    status: str = "",
):
    return await listing(
        db, u, q, sort, offset, limit, archived, category, difficulty, status
    )


@router.post("/courses", status_code=201)
async def create_course(db: DB, u: Me, data: CourseData):
    c = Course(user_id=u.id)
    db.add(c)
    return await update_course(db, u, c, data)


@router.post("/courses/import", status_code=201)
async def import_json(db: DB, u: Me, data: Shared):
    return await shared(db, u, data)


@router.get("/courses/{id}")
async def course(db: DB, u: Me, id: UUID):
    return view(await full(db, u, id))


@router.patch("/courses/{id}")
async def edit(db: DB, u: Me, id: UUID, data: dict):
    c = await owned(db, Course, id, u, True)
    c.version += 1
    try:
        merged = CourseData.model_validate(
            {**{k: info(c)[k] for k in CourseData.model_fields}, **data}
        )
    except ValidationError as exc:
        raise HTTPException(422, exc.errors()[0]["msg"])
    return await update_course(db, u, c, merged)


@router.delete("/courses/{id}")
async def delete_course(db: DB, u: Me, id: UUID):
    await db.delete(await owned(db, Course, id, u, True))
    return {"ok": True}


@router.get("/courses/{id}/export")
async def share(db: DB, u: Me, id: UUID):
    return await export(db, await full(db, u, id))


@router.post("/courses/{id}/duplicate", status_code=201)
async def duplicate(db: DB, u: Me, id: UUID):
    data = Shared.model_validate(await export(db, await full(db, u, id)))
    data.course.title += " (copy)"
    return await shared(db, u, data)


@router.post("/courses/{id}/modules", status_code=201)
async def add_module(db: DB, u: Me, id: UUID, data: Named):
    c = await owned(db, Course, id, u, True)
    c.version += 1
    pos = await db.scalar(select(func.max(Module.position)).filter_by(course_id=id))
    m = Module(
        user_id=u.id,
        course_id=id,
        position=0 if pos is None else pos + 1,
        title=data.title,
    )
    db.add(m)
    await db.flush()
    return fields(m)


@router.patch("/modules/{id}")
async def rename(db: DB, u: Me, id: UUID, data: Named):
    m = await owned(db, Module, id, u)
    c = await owned(db, Course, m.course_id, u, True)
    c.version += 1
    m.title = data.title
    await db.flush()
    return fields(m)


@router.delete("/modules/{id}")
async def delete_module(db: DB, u: Me, id: UUID):
    m = await owned(db, Module, id, u)
    c = await owned(db, Course, m.course_id, u, True)
    c.version += 1
    await db.delete(m)
    return {"ok": True}


@router.post("/modules/{id}/lessons", status_code=201)
async def add_lesson(db: DB, u: Me, id: UUID, data: LessonData):
    m = await owned(db, Module, id, u)
    c = await owned(db, Course, m.course_id, u, True)
    c.version += 1
    pos = await db.scalar(select(func.max(Lesson.position)).filter_by(module_id=id))
    l = Lesson(
        user_id=u.id,
        module_id=id,
        position=0 if pos is None else pos + 1,
        progress=None,
    )
    db.add(l)
    await put_lesson(db, l, data)
    return lesson_view(l)


@router.get("/lessons/{id}")
async def get_lesson(db: DB, u: Me, id: UUID):
    return lesson_view(await owned(db, Lesson, id, u))


@router.patch("/lessons/{id}")
async def edit_lesson(db: DB, u: Me, id: UUID, data: dict):
    l = await owned(db, Lesson, id, u)
    m = await owned(db, Module, l.module_id, u)
    c = await owned(db, Course, m.course_id, u, True)
    c.version += 1
    try:
        merged = LessonData.model_validate(
            {**{k: getattr(l, k) for k in LessonData.model_fields}, **data}
        )
    except ValidationError as exc:
        raise HTTPException(422, exc.errors()[0]["msg"])
    await put_lesson(db, l, merged)
    return lesson_view(l)


@router.delete("/lessons/{id}")
async def delete_lesson(db: DB, u: Me, id: UUID):
    l = await owned(db, Lesson, id, u)
    m = await owned(db, Module, l.module_id, u)
    c = await owned(db, Course, m.course_id, u, True)
    c.version += 1
    await db.delete(l)
    return {"ok": True}


def mapping(c):
    return {m.id: [l.id for l in m.lessons] for m in c.modules}


@router.put("/courses/{id}/outline")
async def outline(db: DB, u: Me, id: UUID, data: Outline):
    return await apply(
        db, await full(db, u, id, True, data.version), data.modules, data.remove
    )


@router.put("/courses/{id}/modules/reorder")
async def reorder_modules(db: DB, u: Me, id: UUID, data: Order):
    c = await full(db, u, id, True, data.version)
    order = mapping(c)
    if len(data.ids) != len(order):
        raise HTTPException(409, "Check module IDs.")
    return await apply(db, c, {i: order.get(i, []) for i in data.ids})


@router.put("/modules/{id}/lessons/reorder")
async def reorder_lessons(db: DB, u: Me, id: UUID, data: Order):
    m = await owned(db, Module, id, u)
    c = await full(db, u, m.course_id, True, data.version)
    return await apply(db, c, {**mapping(c), id: data.ids})


@router.post("/lessons/move")
async def move(db: DB, u: Me, data: Move):
    m = await owned(db, Module, data.module_id, u)
    c = await full(db, u, m.course_id, True, data.version)
    order = {k: [i for i in v if i not in data.ids] for k, v in mapping(c).items()}
    order[m.id][data.index : data.index] = data.ids
    return await apply(db, c, order)
