from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert


async def owned(db, model, id, u, lock=False):
    q = select(model).where(model.id == id, model.user_id == u.id)
    item = await db.scalar(q.with_for_update(of=model) if lock else q)
    if not item:
        raise HTTPException(404, "Item not found.")
    return item


async def group_id(db, model, u, title):
    if not title.strip():
        return None
    q = insert(model).values(title=title.strip(), user_id=u.id)
    return await db.scalar(
        q.on_conflict_do_update(
            index_elements=["user_id", "title"], set_={"title": q.excluded.title}
        ).returning(model.id)
    )


def fields(row):
    return {
        c.name: getattr(row, c.name)
        for c in row.__table__.columns
        if c.name not in ("user_id", "password_hash", "digest", "video_ref")
    }
