"""Bounded background maintenance. No video bytes are requested or stored."""

import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from datetime import timedelta

from sqlalchemy import delete, exists, select, update

from app.core.config import settings
from app.db.session import Session
from app.integrations.youtube.client import fetch, video_ref
from app.models import Lesson, SessionToken, User, Video, now


async def purge(db):
    await db.execute(delete(SessionToken).where(SessionToken.expires <= now()))
    await db.execute(
        delete(User).where(User.demo, User.created_at < now() - timedelta(days=1))
    )
    await db.execute(
        update(Video)
        .where(Video.fetched < now() - timedelta(days=29))
        .values(
            title="",
            creator="",
            thumbnail="",
            duration=0,
            fetched=None,
            embeddable=True,
        )
    )
    await db.execute(
        delete(Video).where(
            Video.fetched == None,
            ~exists(select(Lesson.id).where(Lesson.video_ref == Video.id)),
            Video.created_at < now() - timedelta(days=1),
        )
    )


async def maintain():
    while True:
        try:
            async with Session.begin() as db:
                await purge(db)
                ids = list(
                    await db.scalars(
                        select(Video.video_id)
                        .where(
                            Video.fetched < now() - timedelta(days=21),
                            exists(
                                select(Lesson.id).where(Lesson.video_ref == Video.id)
                            ),
                        )
                        .order_by(Video.fetched)
                        .limit(50)
                    )
                )
            if settings.youtube_api_key and ids:
                _, _, details = await fetch(
                    ["https://youtu.be/" + id for id in ids], False
                )
                async with Session.begin() as db:
                    for id in ids:
                        await video_ref(
                            db,
                            id,
                            details.get(
                                id,
                                dict(
                                    title="",
                                    creator="",
                                    duration=0,
                                    thumbnail="",
                                    embeddable=False,
                                    fetched=None,
                                ),
                            ),
                        )
        except Exception:
            logging.getLogger(__name__).warning(
                "Scheduled cleanup or metadata refresh failed. Check database and YouTube configuration."
            )
        await asyncio.sleep(6 * 3600)


@asynccontextmanager
async def lifespan(app):
    task = asyncio.create_task(maintain())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
