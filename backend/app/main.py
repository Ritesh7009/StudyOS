from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.routers.core import router as v1_router
from app.core.config import get_settings
from app.db.session import check_database_ready, dispose_engine

settings = get_settings()
logging.basicConfig(level=settings.log_level.upper())


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield
    await dispose_engine()


app = FastAPI(title="StudyOS API", version="0.2.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def csrf_header_guard(request: Request, call_next):
    if (
        request.url.path.startswith("/api/v1/")
        and request.method in {"POST", "PUT", "PATCH", "DELETE"}
        and request.headers.get("x-studyos") != "1"
    ):
        return JSONResponse(status_code=403, content={"detail": "Missing X-StudyOS header."})
    return await call_next(request)


@app.get("/health/live")
async def health_live():
    return {"status": "ok"}


@app.get("/health/ready")
async def health_ready():
    try:
        await check_database_ready()
    except Exception as exc:
        logging.getLogger("studyos.health").warning("Readiness DB check failed: %s", type(exc).__name__)
        return JSONResponse(status_code=503, content={"status": "unavailable", "database": "error"})
    return {
        "status": "ready",
        "database": "ok",
        "youtube_configured": settings.youtube_configured,
    }


app.include_router(v1_router)
