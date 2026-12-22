from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.models import Category, Course, Lesson, Link, Module, Progress, Resource, Video
from app.repositories.owned import fields, group_id
from app.schemas.course import CourseData, LessonData


def lesson_view(l):
    d = fields(l)
    v = l.video
    if v:
        d["original"] = v.title
        d["title"] = l.title or v.title or "YouTube video"
        d["creator"] = v.creator or l.creator
        d["duration"] = l.duration or v.duration
        d["thumbnail"] = v.thumbnail
        d["embeddable"] = v.embeddable
        d["video_id"] = v.video_id
    d["progress"] = fields(l.progress) if l.progress else None
    return d


def info(c):
    return dict(**fields(c), category=c.category.title if c.category else "")


def view(c):
    return dict(
        **info(c),
        modules=[
            dict(**fields(m), lessons=[lesson_view(l) for l in m.lessons])
            for m in c.modules
        ],
    )


async def full(db, u, id, lock=False, version=None):
    q = (
        select(Course)
        .filter_by(id=id, user_id=u.id)
        .options(selectinload(Course.modules).selectinload(Module.lessons))
        .execution_options(populate_existing=True)
    )
    c = await db.scalar(q.with_for_update(of=Course) if lock else q)
    if not c:
        raise HTTPException(404, "Course not found.")
    if version is not None and version != c.version:
        raise HTTPException(409, "Outline changed elsewhere. Reload before editing.")
    return c


async def listing(
    db,
    u,
    q="",
    sort="recent",
    offset=0,
    limit=50,
    archived=False,
    category="",
    difficulty="",
    status="",
):
    active = Lesson.required.is_(True)
    total = func.count(Lesson.id).filter(active)
    done = func.count(Progress.completed).filter(active)
    length = func.greatest(
        0,
        func.coalesce(
            func.nullif(Lesson.end, 0),
            func.nullif(Lesson.duration, 0),
            Video.duration,
            0,
        )
        - Lesson.start,
    )
    stmt = (
        select(
            Course,
            total,
            done,
            func.sum(length),
            func.sum(
                func.greatest(
                    0, length - func.greatest(0, Progress.seconds - Lesson.start)
                )
            ).filter(Progress.completed.is_(None)),
            func.count(Lesson.id),
        )
        .select_from(Course)
        .options(selectinload(Course.category))
        .outerjoin(Module)
        .outerjoin(Lesson)
        .outerjoin(Progress)
        .outerjoin(Video, Video.id == Lesson.video_ref)
        .where(
            Course.user_id == u.id,
            Course.title.ilike("%" + q + "%") | Course.tags.ilike("%" + q + "%"),
        )
        .group_by(Course.id)
    )
    if archived is not None:
        stmt = stmt.where(Course.archived == archived)
    if category:
        stmt = stmt.where(Course.category.has(title=category))
    if difficulty:
        stmt = stmt.where(Course.difficulty == difficulty)
    if status == "completed":
        stmt = stmt.having((total > 0) & (done == total))
    if status == "started":
        stmt = stmt.having((Course.accessed != None) & (done < total))
    if status == "new":
        stmt = stmt.where(Course.accessed == None)
    order = {
        "name": Course.title,
        "date": Course.created_at.desc(),
        "progress": (done / func.nullif(total, 0)).desc().nullslast(),
    }.get(sort, Course.accessed.desc().nullslast())
    rows = await db.execute(
        stmt.order_by(order, Course.created_at.desc()).offset(offset).limit(limit)
    )
    return [
        dict(**info(c), total=t, done=d, duration=s or 0, remaining=r or 0, count=n)
        for c, t, d, s, r, n in rows
    ]


async def update_course(db, u, c, data):
    for k, v in data.model_dump(exclude={"category"}).items():
        setattr(c, k, v)
    c.category_id = await group_id(db, Category, u, data.category)
    await db.flush()
    await db.refresh(c)
    return info(c)


async def put_lesson(db, l, data):
    for k, v in data.model_dump().items():
        setattr(l, k, v)
    l.video = None
    if l.kind == "YouTube":
        from app.integrations.youtube.client import video_ref

        l.video = await video_ref(db, l.url.split("=")[-1])
        if not (l.title.strip() or l.video.title):
            l.title = "YouTube video"
    await db.flush()


async def shared(db, u, data):
    c = Course(user_id=u.id)
    db.add(c)
    await update_course(db, u, c, data.course)
    for i, m in enumerate(data.modules):
        module = Module(title=m.title, course_id=c.id, user_id=u.id, position=i)
        db.add(module)
        await db.flush()
        for j, l in enumerate(m.lessons):
            item = Lesson(module_id=module.id, user_id=u.id, position=j)
            db.add(item)
            await put_lesson(
                db, item, LessonData.model_validate(l.model_dump(exclude={"resources"}))
            )
            for ref in l.resources:
                resource = await db.scalar(
                    select(Resource).filter_by(user_id=u.id, url=str(ref.url))
                )
                if not resource:
                    resource = Resource(user_id=u.id, **ref.model_dump(mode="json"))
                    db.add(resource)
                    await db.flush()
                db.add(Link(lesson_id=item.id, resource_id=resource.id))
    return info(c)


async def export(db, c):
    links = {}
    rows = await db.execute(
        select(Link.lesson_id, Resource.title, Resource.kind, Resource.url)
        .join(Resource)
        .where(
            Resource.user_id == c.user_id,
            Link.lesson_id.in_([l.id for m in c.modules for l in m.lessons]),
        )
    )
    for id, title, kind, url in rows:
        links.setdefault(id, []).append(dict(title=title, kind=kind, url=url))
    return dict(
        version=1,
        course={k: info(c)[k] for k in CourseData.model_fields},
        modules=[
            dict(
                title=m.title,
                lessons=[
                    {k: getattr(l, k) for k in LessonData.model_fields}
                    | {"resources": links.get(l.id, [])}
                    for l in m.lessons
                ],
            )
            for m in c.modules
        ],
    )


async def apply(db, c, order, remove=()):
    modules = {m.id: m for m in c.modules}
    lessons = {l.id: l for m in c.modules for l in m.lessons}
    ids = [id for items in order.values() for id in items] + list(remove)
    if (
        set(order) != set(modules)
        or set(ids) != set(lessons)
        or len(ids) != len(lessons)
    ):
        raise HTTPException(409, "The order must include every item exactly once.")
    for i, (mid, items) in enumerate(order.items()):
        modules[mid].position = i
        for j, id in enumerate(items):
            lessons[id].module_id = mid
            lessons[id].position = j
    for id in remove:
        await db.delete(lessons[id])
    c.version += 1
    await db.flush()
    return {"version": c.version}
