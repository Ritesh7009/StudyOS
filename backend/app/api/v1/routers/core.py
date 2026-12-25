from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any
from urllib.parse import urlsplit

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import (
    cookie_options,
    create_access_token,
    decode_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.db.session import get_db
from app.integrations.youtube.client import (
    YouTubeClient,
    YouTubeError,
    extract_playlist_id,
    extract_video_id,
)
from app.models import (
    Bookmark,
    CardReview,
    Course,
    Deck,
    Flashcard,
    LearningPath,
    Lesson,
    LessonProgress,
    Module,
    Note,
    PracticeAttempt,
    PracticeItem,
    RefreshSession,
    Resource,
    StudySession,
    StudyTask,
    User,
)
from app.services.planner import LessonCandidate, build_schedule, topo_sort_courses
from app.services.sm2 import compute_sm2

router = APIRouter(prefix="/api/v1")

_COOKIE = "studyos_refresh"


def _now() -> datetime:
    return datetime.now(UTC)


def _today() -> str:
    return date.today().isoformat()


def _safe_url(raw: str) -> str:
    cleaned = (raw or "").strip()
    if not cleaned:
        return ""
    parsed = urlsplit(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise HTTPException(status_code=400, detail="Only http:// and https:// URLs are allowed.")
    return cleaned


def _user_dto(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "demo": user.demo,
        "youtube": get_settings().youtube_configured,
    }


async def _issue_session(response: Response, db: AsyncSession, user: User) -> dict[str, Any]:
    settings = get_settings()
    raw_refresh = generate_refresh_token()
    expires = _now() + timedelta(days=settings.refresh_token_expire_days)
    sess = RefreshSession(
        user_id=user.id,
        token_hash=hash_token(raw_refresh),
        expires_at=expires,
    )
    db.add(sess)
    await db.commit()
    await db.refresh(sess)
    response.set_cookie(
        _COOKIE,
        raw_refresh,
        **cookie_options(settings.refresh_token_expire_days * 86400),
    )
    return {
        "access_token": create_access_token(user.id, sess.id),
        "user": _user_dto(user),
    }


async def get_current_ctx(request: Request, db: AsyncSession = Depends(get_db)) -> tuple[User, str]:
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required.")
    token = auth.split(" ", 1)[1].strip()
    try:
        payload = decode_access_token(token)
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired access token.")
    user = await db.get(User, payload["sub"])
    if not user:
        raise HTTPException(status_code=401, detail="Account not found.")
    return user, str(payload.get("sid", ""))


def _practice_dto(item: PracticeItem) -> dict[str, Any]:
    return {
        "id": item.id,
        "title": item.title,
        "kind": item.kind,
        "topic": item.topic,
        "explanation": item.explanation,
        "done": item.done,
        "course_id": item.course_id,
        "module_id": item.module_id,
        "lesson_id": item.lesson_id,
        "options": item.options or [],
        "has_answer": bool(item.correct_answer),
        "language": item.language,
        "starter_code": item.starter_code,
        "examples": item.examples,
        "constraints": item.constraints,
        "draft_code": item.draft_code,
        "checklist": item.checklist or [],
        "created_at": item.created_at.isoformat(),
        "updated_at": item.updated_at.isoformat(),
    }


class RegisterBody(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=200)


class LoginBody(BaseModel):
    email: str
    password: str


@router.post("/auth/register", status_code=201)
async def register(body: RegisterBody, response: Response, db: AsyncSession = Depends(get_db)):
    email = body.email.strip().lower()
    existing = await db.scalar(select(User).where(User.email == email))
    if existing:
        raise HTTPException(status_code=409, detail="An account with that email already exists.")
    user = User(name=body.name.strip(), email=email, password_hash=hash_password(body.password))
    db.add(user)
    await db.flush()
    return await _issue_session(response, db, user)


@router.post("/auth/login")
async def login(body: LoginBody, response: Response, db: AsyncSession = Depends(get_db)):
    user = await db.scalar(select(User).where(User.email == body.email.strip().lower()))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return await _issue_session(response, db, user)


@router.post("/auth/refresh")
async def refresh_token(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    raw = request.cookies.get(_COOKIE)
    if not raw:
        raise HTTPException(status_code=401, detail="Session expired.")
    sess = await db.scalar(
        select(RefreshSession).where(
            RefreshSession.token_hash == hash_token(raw),
            RefreshSession.revoked_at.is_(None),
        )
    )
    if not sess or sess.expires_at < _now():
        raise HTTPException(status_code=401, detail="Session expired.")
    user = await db.get(User, sess.user_id)
    if not user:
        raise HTTPException(status_code=401, detail="Session expired.")
    sess.revoked_at = _now()
    return await _issue_session(response, db, user)


@router.post("/auth/logout")
async def logout(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    raw = request.cookies.get(_COOKIE)
    if raw:
        sess = await db.scalar(select(RefreshSession).where(RefreshSession.token_hash == hash_token(raw)))
        if sess:
            sess.revoked_at = _now()
            await db.commit()
    response.delete_cookie(_COOKIE, path="/api/v1/auth")
    return {"ok": True}


@router.get("/users/me/sessions")
async def list_sessions(ctx: tuple[User, str] = Depends(get_current_ctx), db: AsyncSession = Depends(get_db)):
    user, current_sid = ctx
    rows = (
        await db.scalars(
            select(RefreshSession)
            .where(
                RefreshSession.user_id == user.id,
                RefreshSession.revoked_at.is_(None),
                RefreshSession.expires_at > _now(),
            )
            .order_by(RefreshSession.created_at.desc())
        )
    ).all()
    return [
        {
            "id": s.id,
            "current": s.id == current_sid,
            "created_at": s.created_at.isoformat(),
            "expires_at": s.expires_at.isoformat(),
        }
        for s in rows
    ]


@router.delete("/users/me/sessions/{sid}")
async def revoke_session(
    sid: str,
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    sess = await db.scalar(
        select(RefreshSession).where(RefreshSession.id == sid, RefreshSession.user_id == user.id)
    )
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found.")
    sess.revoked_at = _now()
    await db.commit()
    return {"ok": True}


@router.post("/users/me/sessions/revoke-others")
async def revoke_other_sessions(
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, current_sid = ctx
    rows = (
        await db.scalars(
            select(RefreshSession).where(
                RefreshSession.user_id == user.id,
                RefreshSession.revoked_at.is_(None),
                RefreshSession.id != current_sid,
            )
        )
    ).all()
    for row in rows:
        row.revoked_at = _now()
    await db.commit()
    return {"revoked": len(rows)}


@router.get("/preferences")
async def get_preferences(ctx: tuple[User, str] = Depends(get_current_ctx)):
    user, _ = ctx
    return {
        "daily": user.daily_minutes,
        "days": user.study_days,
        "auto_complete": user.auto_complete,
        "auto_next": user.auto_next,
        "theme": user.theme,
    }


@router.patch("/preferences")
async def update_preferences(
    payload: dict[str, Any],
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    if "daily" in payload:
        user.daily_minutes = max(1, min(1440, int(payload["daily"])))
    if "days" in payload and isinstance(payload["days"], list):
        user.study_days = [int(d) for d in payload["days"] if 0 <= int(d) <= 6]
    if "auto_complete" in payload:
        user.auto_complete = bool(payload["auto_complete"])
    if "auto_next" in payload:
        user.auto_next = bool(payload["auto_next"])
    if payload.get("theme") in {"dark", "light"}:
        user.theme = payload["theme"]
    await db.commit()
    return {
        "daily": user.daily_minutes,
        "days": user.study_days,
        "auto_complete": user.auto_complete,
        "auto_next": user.auto_next,
        "theme": user.theme,
    }


@router.post("/youtube/playlists/preview")
async def preview_playlist(
    payload: dict[str, Any],
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    urls = payload.get("urls") or []
    playlist_id = next((extract_playlist_id(u) for u in urls if isinstance(u, str) and extract_playlist_id(u)), None)
    if not playlist_id:
        raise HTTPException(status_code=400, detail="Provide a valid YouTube playlist URL.")
    existing = set((await db.scalars(select(Lesson.video_id).where(Lesson.user_id == user.id, Lesson.video_id != ""))).all())
    try:
        return await YouTubeClient().fetch_playlist(playlist_id, existing_ids=existing)
    except YouTubeError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/youtube/videos/preview")
async def preview_videos(
    payload: dict[str, Any],
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    urls = payload.get("urls") or []
    video_ids = [vid for u in urls if isinstance(u, str) and (vid := extract_video_id(u))]
    if not video_ids:
        raise HTTPException(status_code=400, detail="Provide at least one valid YouTube video URL.")
    existing = set((await db.scalars(select(Lesson.video_id).where(Lesson.user_id == user.id, Lesson.video_id != ""))).all())
    try:
        items = await YouTubeClient().fetch_videos(video_ids, existing_ids=existing)
        return {"title": "YouTube videos", "items": items}
    except YouTubeError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/modules/{module_id}/duplicate", status_code=201)
async def duplicate_module(
    module_id: str,
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    src = await db.scalar(select(Module).where(Module.id == module_id, Module.user_id == user.id))
    if not src:
        raise HTTPException(status_code=404, detail="Module not found.")
    count = await db.scalar(select(func.count(Module.id)).where(Module.course_id == src.course_id)) or 0
    copy_mod = Module(user_id=user.id, course_id=src.course_id, title=f"{src.title} (Copy)", position=count)
    db.add(copy_mod)
    await db.flush()
    lessons = (
        await db.scalars(select(Lesson).where(Lesson.module_id == src.id).order_by(Lesson.position))
    ).all()
    for idx, lesson in enumerate(lessons):
        db.add(
            Lesson(
                user_id=user.id,
                course_id=src.course_id,
                module_id=copy_mod.id,
                title=lesson.title,
                original_title=lesson.original_title,
                kind=lesson.kind,
                url=lesson.url,
                description=lesson.description,
                duration=lesson.duration,
                difficulty=lesson.difficulty,
                objectives=lesson.objectives,
                required=lesson.required,
                start_seconds=lesson.start_seconds,
                end_seconds=lesson.end_seconds,
                creator=lesson.creator,
                video_id=lesson.video_id,
                thumbnail=lesson.thumbnail,
                embeddable=lesson.embeddable,
                position=idx,
            )
        )
    await db.commit()
    return {"id": copy_mod.id, "title": copy_mod.title}


@router.get("/practice")
async def list_practice(
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    rows = (
        await db.scalars(
            select(PracticeItem).where(PracticeItem.user_id == user.id).order_by(PracticeItem.created_at.desc())
        )
    ).all()
    return [_practice_dto(r) for r in rows]


@router.post("/practice", status_code=201)
async def create_practice(
    payload: dict[str, Any],
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    item = PracticeItem(
        user_id=user.id,
        course_id=payload.get("course_id"),
        module_id=payload.get("module_id"),
        lesson_id=payload.get("lesson_id"),
        title=str(payload.get("title", "")).strip(),
        kind=str(payload.get("kind", "Coding exercise")),
        topic=str(payload.get("topic", "")),
        explanation=str(payload.get("explanation", "")),
        options=[str(o) for o in (payload.get("options") or [])],
        correct_answer=str(payload.get("correct_answer", "")),
        language=str(payload.get("language", "")),
        starter_code=str(payload.get("starter_code", "")),
        examples=str(payload.get("examples", "")),
        constraints=str(payload.get("constraints", "")),
        checklist=payload.get("checklist") or [],
    )
    if not item.title:
        raise HTTPException(status_code=400, detail="Practice prompt is required.")
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return _practice_dto(item)


@router.post("/attempts", status_code=201)
async def create_attempt(
    payload: dict[str, Any],
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    pid = str(payload.get("practice_id", ""))
    item = await db.scalar(select(PracticeItem).where(PracticeItem.id == pid, PracticeItem.user_id == user.id))
    if not item:
        raise HTTPException(status_code=404, detail="Practice item not found.")
    answer = str(payload.get("answer", ""))
    correct: bool | None = None
    feedback = "Attempt recorded."
    if item.kind in {"Multiple choice", "True/False"} and item.correct_answer:
        correct = answer.strip().lower() == item.correct_answer.strip().lower()
        feedback = "Correct answer." if correct else "Not quite — review the explanation and retry."
        if correct:
            item.done = True
    attempt = PracticeAttempt(
        user_id=user.id,
        practice_id=item.id,
        answer=answer,
        correct=correct,
        feedback=feedback,
    )
    db.add(attempt)
    await db.commit()
    await db.refresh(attempt)
    return {
        "id": attempt.id,
        "practice_id": attempt.practice_id,
        "answer": attempt.answer,
        "correct": attempt.correct,
        "feedback": attempt.feedback,
        "created_at": attempt.created_at.isoformat(),
    }


@router.post("/cards/{card_id}/review")
async def review_card(
    card_id: str,
    payload: dict[str, Any],
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    card = await db.scalar(select(Flashcard).where(Flashcard.id == card_id, Flashcard.user_id == user.id))
    if not card:
        raise HTTPException(status_code=404, detail="Flashcard not found.")
    rating = str(payload.get("rating", "")).lower()
    prev_interval = card.interval
    try:
        res = compute_sm2(rating, card.ease_factor, card.interval, card.repetitions, card.lapses)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    card.ease_factor = res.ease_factor
    card.interval = res.interval
    card.repetitions = res.repetitions
    card.lapses = res.lapses
    card.due_date = res.due_date
    review = CardReview(
        user_id=user.id,
        card_id=card.id,
        deck_id=card.deck_id,
        rating=rating,
        previous_interval=prev_interval,
        new_interval=res.interval,
        ease_factor=res.ease_factor,
    )
    db.add(review)
    await db.commit()
    await db.refresh(card)
    await db.refresh(review)
    return {
        "card": {
            "id": card.id,
            "deck_id": card.deck_id,
            "ease_factor": card.ease_factor,
            "interval": card.interval,
            "repetitions": card.repetitions,
            "lapses": card.lapses,
            "due_date": card.due_date,
        },
        "review": {
            "id": review.id,
            "card_id": review.card_id,
            "deck_id": review.deck_id,
            "rating": review.rating,
            "previous_interval": review.previous_interval,
            "new_interval": review.new_interval,
            "ease_factor": review.ease_factor,
            "reviewed_at": review.reviewed_at.isoformat(),
        },
    }


@router.post("/planner/preview")
async def planner_preview(
    payload: dict[str, Any],
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    start_str = str(payload.get("start") or _today())
    end_str = str(payload.get("end") or start_str)
    fallback = max(1, int(payload.get("fallback") or 20))
    include_revision = bool(payload.get("include_revision", False))
    respect_prereqs = bool(payload.get("respect_prerequisites", True))

    course_ids: list[str] = []
    warnings: list[str] = []
    if payload.get("path_id"):
        path = await db.scalar(
            select(LearningPath).where(LearningPath.id == payload["path_id"], LearningPath.user_id == user.id)
        )
        if not path:
            raise HTTPException(status_code=404, detail="Learning path not found.")
        course_ids = list(path.courses or [])
        if respect_prereqs and path.entries:
            course_ids, had_cycle = topo_sort_courses(course_ids, path.entries)
            if had_cycle:
                warnings.append("Circular prerequisite detected; fell back to listed order for cyclic courses.")
    elif payload.get("course_id"):
        course_ids = [str(payload["course_id"])]
    else:
        raise HTTPException(status_code=400, detail="Select a course or learning path.")

    done_ids = set(
        (
            await db.scalars(
                select(LessonProgress.lesson_id).where(
                    LessonProgress.user_id == user.id,
                    LessonProgress.completed_at.is_not(None),
                )
            )
        ).all()
    )
    open_scheduled = set(
        (
            await db.scalars(
                select(StudyTask.lesson_id).where(
                    StudyTask.user_id == user.id,
                    StudyTask.done.is_(False),
                    StudyTask.lesson_id.is_not(None),
                )
            )
        ).all()
    )

    candidates: list[LessonCandidate] = []
    skipped_completed = 0
    skipped_scheduled = 0
    for cid in course_ids:
        mods = (
            await db.scalars(select(Module).where(Module.course_id == cid, Module.user_id == user.id).order_by(Module.position))
        ).all()
        for mod in mods:
            lessons = (
                await db.scalars(select(Lesson).where(Lesson.module_id == mod.id).order_by(Lesson.position))
            ).all()
            for lesson in lessons:
                if lesson.id in done_ids:
                    skipped_completed += 1
                    continue
                if lesson.id in open_scheduled:
                    skipped_scheduled += 1
                    continue
                mins = max(1, (lesson.duration + 59) // 60) if lesson.duration > 0 else fallback
                candidates.append(
                    LessonCandidate(
                        lesson_id=lesson.id,
                        course_id=cid,
                        title=lesson.title,
                        minutes=mins,
                        reason=f"Next incomplete lesson in {mod.title}",
                    )
                )

    due_count = (
        await db.scalar(
            select(func.count(Flashcard.id)).where(
                Flashcard.user_id == user.id,
                Flashcard.suspended.is_(False),
                Flashcard.due_date <= _today(),
            )
        )
        or 0
    )
    try:
        return build_schedule(
            candidates=candidates,
            start_str=start_str,
            end_str=end_str,
            daily_minutes=user.daily_minutes,
            active_days=user.study_days,
            due_card_count=int(due_count),
            include_revision=include_revision,
            skipped_completed=skipped_completed,
            skipped_scheduled=skipped_scheduled,
            warnings=warnings,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/search")
async def global_search(
    q: str = Query(default="", max_length=120),
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    term = q.strip()
    if not term:
        return []
    like = f"%{term}%"
    hits: list[dict[str, Any]] = []

    for c in (await db.scalars(select(Course).where(Course.user_id == user.id, Course.title.ilike(like)).limit(8))).all():
        hits.append({"id": c.id, "title": c.title, "kind": "Course", "path": f"/courses/{c.id}"})
    for m in (await db.scalars(select(Module).where(Module.user_id == user.id, Module.title.ilike(like)).limit(8))).all():
        hits.append({"id": m.id, "title": m.title, "kind": "Module", "path": f"/courses/{m.course_id}/build"})
    for l in (await db.scalars(select(Lesson).where(Lesson.user_id == user.id, Lesson.title.ilike(like)).limit(10))).all():
        hits.append({"id": l.id, "title": l.title, "kind": "Lesson", "path": f"/courses/{l.course_id}/learn/{l.id}"})
    for p in (await db.scalars(select(LearningPath).where(LearningPath.user_id == user.id, LearningPath.title.ilike(like)).limit(8))).all():
        hits.append({"id": p.id, "title": p.title, "kind": "Learning path", "path": "/paths"})
    for n in (
        await db.scalars(
            select(Note).where(Note.user_id == user.id, or_(Note.title.ilike(like), Note.body.ilike(like))).limit(8)
        )
    ).all():
        hits.append({"id": n.id, "title": n.title, "kind": "Note", "path": "/notes"})
    for r in (
        await db.scalars(
            select(Resource).where(Resource.user_id == user.id, or_(Resource.title.ilike(like), Resource.tags.ilike(like))).limit(8)
        )
    ).all():
        hits.append({"id": r.id, "title": r.title, "kind": "Resource", "path": "/resources"})
    for pr in (
        await db.scalars(
            select(PracticeItem).where(PracticeItem.user_id == user.id, or_(PracticeItem.title.ilike(like), PracticeItem.topic.ilike(like))).limit(8)
        )
    ).all():
        hits.append({"id": pr.id, "title": pr.title[:80], "kind": "Practice", "path": "/practice"})
    for fc in (
        await db.scalars(
            select(Flashcard).where(Flashcard.user_id == user.id, or_(Flashcard.front.ilike(like), Flashcard.back.ilike(like))).limit(8)
        )
    ).all():
        hits.append({"id": fc.id, "title": fc.front[:80], "kind": "Flashcard", "path": "/revision"})

    return hits


@router.post("/resources/{resource_id}/access")
async def mark_resource_accessed(
    resource_id: str,
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    res = await db.scalar(select(Resource).where(Resource.id == resource_id, Resource.user_id == user.id))
    if not res:
        raise HTTPException(status_code=404, detail="Resource not found.")
    res.accessed_at = _now()
    await db.commit()
    return {"ok": True}


@router.delete("/users/me")
async def delete_account(
    response: Response,
    ctx: tuple[User, str] = Depends(get_current_ctx),
    db: AsyncSession = Depends(get_db),
):
    user, _ = ctx
    await db.execute(delete(User).where(User.id == user.id))
    await db.commit()
    response.delete_cookie(_COOKIE, path="/api/v1/auth")
    return {"ok": True}
