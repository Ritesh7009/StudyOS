from datetime import date as Day
from math import ceil
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import Field, HttpUrl
from sqlalchemy import delete, func, select

from app.api.v1.routers.study import crud, record, relations
from app.core.security import Me, profile
from app.db.session import DB
from app.models import (
    Attempt,
    Bookmark,
    Collection,
    Course,
    Lesson,
    Link,
    Module,
    Note,
    Path,
    PathEntry,
    Plan,
    Practice,
    Preferences,
    Progress,
    Resource,
    Study,
    Task,
)
from app.repositories.owned import fields, group_id, owned
from app.schemas.course import Input, Title
from app.services.courses import full, lesson_view, view
from app.services.planner import schedule

router = APIRouter()


class PathData(Input):
    title: Title
    courses: list[UUID] = Field(default_factory=list, max_length=500)
    prerequisites: str = ""
    milestones: str = ""
    deadline: Day | None = None


def path_view(p):
    return dict(**fields(p), courses=[x.course_id for x in p.entries])


async def path_write(db, u, p, d):
    ids = list(dict.fromkeys(d.courses))
    valid = set(
        await db.scalars(
            select(Course.id).where(Course.user_id == u.id, Course.id.in_(ids))
        )
    )
    if set(ids) != valid:
        raise HTTPException(404, "Course not found.")
    if p.id:
        await db.execute(delete(PathEntry).filter_by(path_id=p.id))
    for k, v in d.model_dump(exclude={"courses"}).items():
        setattr(p, k, v)
    db.add(p)
    await db.flush()
    db.add_all(
        PathEntry(path_id=p.id, course_id=id, position=i) for i, id in enumerate(ids)
    )
    return dict(**fields(p), courses=ids)


class ResourceData(Input):
    title: Title
    url: HttpUrl
    kind: Title
    tags: str = ""
    description: str = ""
    collection: str = Field("", max_length=100)
    lessons: list[UUID] = []


def resource_view(r):
    return dict(
        **fields(r),
        collection=r.collection.title if r.collection else "",
        lessons=[l.lesson_id for l in r.links],
    )


async def resource_write(db, u, r, d):
    for id in d.lessons:
        await owned(db, Lesson, id, u)
    for k, v in d.model_dump(mode="json", exclude={"collection", "lessons"}).items():
        setattr(r, k, v)
    r.collection_id = await group_id(db, Collection, u, d.collection)
    db.add(r)
    await db.flush()
    await db.execute(delete(Link).filter_by(resource_id=r.id))
    db.add_all(Link(resource_id=r.id, lesson_id=id) for id in set(d.lessons))
    return dict(**fields(r), collection=d.collection, lessons=d.lessons)


class PlanData(Input):
    title: Title
    course_id: UUID | None = None
    deadline: Day | None = None


class TaskData(Input):
    title: Title
    lesson_id: UUID | None = None
    plan_id: UUID | None = None
    date: Day | None = None
    minutes: int = Field(0, ge=0, le=1440)
    done: bool = False
    kind: str = "Study"


class SessionData(Input):
    date: Day
    seconds: int = Field(ge=1, le=86400)
    lesson_id: UUID | None = None


class PracticeData(Input):
    title: Title
    module_id: UUID | None = None
    lesson_id: UUID | None = None
    kind: Title
    explanation: str = ""
    done: bool = False


class AttemptData(Input):
    answer: Title
    practice_id: UUID


relations.update(plan_id=Plan, practice_id=Practice)
crud("paths", Path, PathData, path_write, path_view)
crud("resources", Resource, ResourceData, resource_write, resource_view)
for path, model, data in [
    ("plans", Plan, PlanData),
    ("tasks", Task, TaskData),
    ("sessions", Study, SessionData),
    ("practice", Practice, PracticeData),
    ("attempts", Attempt, AttemptData),
]:
    crud(path, model, data)


class Generate(Input):
    course_id: UUID | None = None
    path_id: UUID | None = None
    start: Day
    end: Day
    fallback: int = Field(20, ge=1, le=1440)


@router.post("/planner/preview")
async def preview(db: DB, u: Me, d: Generate):
    if not 0 <= (d.end - d.start).days <= 730:
        raise HTTPException(422, "Select a study period up to two years.")
    ids = [d.course_id] if d.course_id else []
    if d.path_id:
        ids = [e.course_id for e in (await owned(db, Path, d.path_id, u)).entries]
    prefs = await db.scalar(select(Preferences).filter_by(user_id=u.id))
    rows = await db.execute(
        select(Task.date, func.sum(Task.minutes))
        .where(Task.user_id == u.id, Task.date.between(d.start, d.end))
        .group_by(Task.date)
    )
    used = dict(rows.all())
    lessons = []
    for id in ids:
        c = await full(db, u, id)
        for m in c.modules:
            for l in m.lessons:
                if l.progress and l.progress.completed:
                    continue
                seconds = (l.end or lesson_view(l)["duration"]) - max(
                    l.start, l.progress.seconds if l.progress else 0
                )
                lessons.append(
                    (
                        l.id,
                        lesson_view(l)["title"],
                        ceil(seconds / 60) if seconds > 0 else d.fallback,
                    )
                )
    return schedule(lessons, d.start, d.end, prefs.days, prefs.daily, used)


@router.post("/planner/apply")
async def apply(db: DB, u: Me, data: list[TaskData]):
    if len(data) > 2000:
        raise HTTPException(422, "Split this plan into smaller study periods.")
    for task in data:
        await record(db, u, Task(user_id=u.id), task)
    return {"count": len(data)}


@router.get("/analytics")
async def analytics(db: DB, u: Me):
    async def count(model, *where):
        return await db.scalar(
            select(func.count()).select_from(model).where(model.user_id == u.id, *where)
        )

    rows = await db.execute(
        select(Study.date, func.sum(Study.seconds))
        .filter_by(user_id=u.id)
        .group_by(Study.date)
        .order_by(Study.date.desc())
        .limit(366)
    )
    recent = await db.execute(
        select(Lesson, Module.course_id)
        .join(Module)
        .join(Progress)
        .where(Lesson.user_id == u.id)
        .order_by(Progress.accessed.desc())
        .limit(5)
    )
    return dict(
        days={str(d): s for d, s in rows},
        sessions=await count(Study),
        lessons=await count(Progress, Progress.completed != None),
        practice=await count(Practice, Practice.done),
        recent=[dict(**lesson_view(l), course_id=c) for l, c in recent],
    )


@router.get("/search")
async def search(db: DB, u: Me, q: str = Query(min_length=1, max_length=150)):
    results = []
    for model, path in [
        (Course, "courses"),
        (Module, "modules"),
        (Lesson, "lessons"),
        (Note, "notes"),
        (Path, "paths"),
        (Resource, "resources"),
    ]:
        stmt = select(model).where(model.user_id == u.id)
        match = model.title.ilike("%" + q + "%")
        if model == Note:
            match = match | Note.body.ilike("%" + q + "%")
        if model == Lesson:
            from app.models import Video

            match = match | Lesson.video.has(Video.title.ilike("%" + q + "%"))
        for obj in await db.scalars(stmt.where(match).limit(8)):
            url = "/" + path
            if model == Course:
                url += "/" + str(obj.id)
            if model == Module:
                url = "/courses/" + str(obj.course_id)
            if model == Lesson:
                url = (
                    "/courses/"
                    + str((await db.get(Module, obj.module_id)).course_id)
                    + "/learn/"
                    + str(obj.id)
                )
            results.append(
                dict(
                    title=obj.title or getattr(obj.video, "title", "YouTube video"),
                    path=url,
                    kind=path,
                    id=obj.id,
                )
            )
    return results


@router.get("/users/me/export")
async def personal(db: DB, u: Me):
    result = {
        "profile": profile(u),
        "courses": [
            view(await full(db, u, id))
            for id in (
                await db.scalars(select(Course.id).filter_by(user_id=u.id))
            ).all()
        ],
    }
    for model in [
        Preferences,
        Note,
        Bookmark,
        Path,
        Resource,
        Plan,
        Task,
        Study,
        Practice,
        Attempt,
    ]:
        render = (
            path_view
            if model == Path
            else resource_view
            if model == Resource
            else fields
        )
        result[model.__tablename__] = [
            render(x) for x in await db.scalars(select(model).filter_by(user_id=u.id))
        ]
    return result
