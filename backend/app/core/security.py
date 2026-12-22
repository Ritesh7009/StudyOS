import hashlib
import secrets
from datetime import timedelta
from typing import Annotated
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import Depends, HTTPException, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy import select

from app.core.config import settings as cfg
from app.db.session import DB
from app.models import SessionToken, User, now

hasher = PasswordHasher()
limiter = Limiter(key_func=get_remote_address)


def verify(user, password):
    try:
        return bool(
            user and not user.demo and hasher.verify(user.password_hash, password)
        )
    except VerificationError:
        return False


def digest(raw):
    return hashlib.sha256(raw.encode()).hexdigest()


def profile(u):
    return dict(
        id=u.id,
        name=u.name,
        email=u.email,
        demo=u.demo,
        youtube=bool(cfg.youtube_api_key),
    )


async def issue(db, u, response: Response):
    raw = secrets.token_urlsafe(48)
    life = timedelta(days=1 if u.demo else cfg.refresh_token_expire_days)
    session = SessionToken(user_id=u.id, digest=digest(raw), expires=now() + life)
    db.add(session)
    await db.flush()
    response.set_cookie(
        "refresh",
        raw,
        max_age=int(life.total_seconds()),
        httponly=True,
        secure=cfg.app_env == "production",
        samesite="lax",
        path="/api/v1/auth",
    )
    return dict(
        user=profile(u),
        access_token=jwt.encode(
            dict(
                sub=str(u.id),
                sid=str(session.id),
                exp=now() + timedelta(minutes=cfg.access_token_expire_minutes),
            ),
            cfg.jwt_secret_key,
            algorithm="HS256",
        ),
    )


async def current(
    db: DB, token: Annotated[HTTPAuthorizationCredentials, Depends(HTTPBearer())]
):
    try:
        data = jwt.decode(token.credentials, cfg.jwt_secret_key, algorithms=["HS256"])
        user = await db.scalar(
            select(User)
            .join(SessionToken)
            .where(
                User.id == UUID(data["sub"]),
                SessionToken.id == UUID(data["sid"]),
                SessionToken.expires > now(),
            )
        )
        if user:
            return user
    except (jwt.InvalidTokenError, KeyError, ValueError):
        pass
    raise HTTPException(401, "Sign in again to continue.")


Me = Annotated[User, Depends(current)]
