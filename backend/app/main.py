from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.api.v1.routers import auth, courses, productivity, study, youtube
from app.core.config import settings
from app.core.security import limiter
from app.db.session import DB
from app.services.maintenance import lifespan

app = FastAPI(lifespan=lifespan, title="StudyOS", version="1.0")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.middleware("http")
async def protect(request: Request, call_next):
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        if (
            request.headers.get("x-studyos") != "1"
            or request.headers.get("origin", settings.frontend_url)
            not in settings.origins
        ):
            return JSONResponse({"detail": "Request origin rejected."}, 403)
        length = request.headers.get("content-length", "0")
        if not length.isdigit() or len(length) > 12 or int(length) > 2_000_000:
            return JSONResponse({"detail": "Maximum request size is 2 MB."}, 413)
        if "content-length" not in request.headers:
            size = 0
            chunks = []
            async for chunk in request.stream():
                size += len(chunk)
                if size > 2_000_000:
                    return JSONResponse(
                        {"detail": "Maximum request size is 2 MB."}, 413
                    )
                chunks.append(chunk)
            request._body = b"".join(chunks)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-StudyOS"],
)


@app.exception_handler(IntegrityError)
async def conflict(request, exc):
    return JSONResponse(
        {"detail": "Duplicate entry or conflicting edit. Refresh and try again."}, 409
    )


@app.exception_handler(SQLAlchemyError)
async def failure(request, exc):
    return JSONResponse({"detail": "Database unavailable. Try again shortly."}, 503)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    e = exc.errors()[0]
    return JSONResponse({"detail": f"{e['loc'][-1]} – {e['msg']}"}, 422)


@app.get("/health/live")
async def live():
    return {"ok": True}


@app.get("/health/ready")
async def ready(db: DB):
    await db.execute(text("SELECT 1 FROM users LIMIT 1"))
    return {"ok": True}


for module in [auth, courses, youtube, productivity, study]:
    app.include_router(module.router, prefix="/api/v1")
