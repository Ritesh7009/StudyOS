from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, select

from app.core.security import Me, digest, hasher, issue, limiter, profile, verify
from app.db.session import DB
from app.models import (
    Course,
    Module,
    Path,
    PathEntry,
    Preferences,
    SessionToken,
    User,
    now,
)

router = APIRouter()


class Login(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=256)


class Register(Login):
    name: str = Field(min_length=1, max_length=80, pattern=r"\S")


class Update(BaseModel):
    name: str = Field(min_length=1, max_length=80, pattern=r"\S")
    password: str | None = Field(None, min_length=8, max_length=256)
    current_password: str = Field("", max_length=256)


async def create(db, u):
    db.add(u)
    await db.flush()
    db.add(Preferences(user_id=u.id))


@router.post("/auth/register", status_code=201)
@limiter.limit("10/minute")
async def register(request: Request, response: Response, body: Register, db: DB):
    u = User(
        name=body.name.strip(),
        email=body.email.lower(),
        password_hash=await run_in_threadpool(hasher.hash, body.password),
    )
    await create(db, u)
    return await issue(db, u, response)


@router.post("/auth/login")
@limiter.limit("15/minute")
async def login(request: Request, response: Response, body: Login, db: DB):
    u = await db.scalar(select(User).filter_by(email=body.email.lower()))
    if not await run_in_threadpool(verify, u, body.password):
        raise HTTPException(401, "Incorrect email or password.")
    return await issue(db, u, response)


@router.post("/auth/demo")
@limiter.limit("6/minute")
async def demo(request: Request, response: Response, db: DB):
    u = User(name="Guest", email=f"{uuid4()}@demo.invalid", demo=True)
    await create(db, u)
    p = Path(title="Python Backend Engineering", user_id=u.id)
    db.add(p)
    await db.flush()
    for i, t in enumerate(
        [
            "Python Fundamentals",
            "Intermediate Python",
            "Advanced Python",
            "Data Structures and Algorithms",
            "Git and GitHub",
            "SQL and PostgreSQL",
            "FastAPI",
            "Backend Testing",
            "Redis",
            "Docker",
            "CI/CD",
            "System Design",
            "Backend Capstone Project",
        ]
    ):
        c = Course(
            title=t,
            user_id=u.id,
            cover=["Alpine", "Forest", "Dusk", "Slate"][i % 4],
            modules=[Module(title="Getting started", user_id=u.id)],
        )
        db.add(c)
        await db.flush()
        db.add(PathEntry(path_id=p.id, course_id=c.id, position=i))
    return await issue(db, u, response)


async def consume(request, db):
    return await db.scalar(
        delete(SessionToken)
        .where(
            SessionToken.digest == digest(request.cookies.get("refresh", "")),
            SessionToken.expires > now(),
        )
        .returning(SessionToken.user_id)
    )


@router.post("/auth/refresh")
@limiter.limit("60/minute")
async def refresh(request: Request, response: Response, db: DB):
    uid = await consume(request, db)
    if not uid:
        raise HTTPException(401, "Session expired.")
    return await issue(db, await db.get(User, uid), response)


@router.post("/auth/logout")
async def logout(request: Request, response: Response, db: DB):
    uid = await consume(request, db)
    if uid:
        await db.execute(delete(User).where(User.id == uid, User.demo))
    response.delete_cookie("refresh", path="/api/v1/auth")
    return {"ok": True}


@router.get("/users/me")
async def me(u: Me):
    return profile(u)


@router.patch("/users/me")
@limiter.limit("10/minute")
async def update(request: Request, response: Response, u: Me, db: DB, body: Update):
    u.name = body.name.strip()
    if body.password:
        if not await run_in_threadpool(verify, u, body.current_password):
            raise HTTPException(400, "Incorrect current password.")
        u.password_hash = await run_in_threadpool(hasher.hash, body.password)
        await db.execute(delete(SessionToken).filter_by(user_id=u.id))
        return await issue(db, u, response)
    return {"user": profile(u)}


@router.delete("/users/me")
async def remove(u: Me, db: DB, response: Response):
    await db.delete(u)
    response.delete_cookie("refresh", path="/api/v1/auth")
    return {"ok": True}
