from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings

engine = create_async_engine(settings.url, pool_pre_ping=True)
Session = async_sessionmaker(engine, expire_on_commit=False)


async def db():
    async with Session.begin() as session:
        yield session


DB = Annotated[AsyncSession, Depends(db, scope="function")]
