from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import auth_users, governance, intelligence, operations
from app.core.config import get_settings
from app.core.firebase import (
    get_firebase_init_error,
    init_firebase,
    is_demo_mode_active,
    is_firebase_configured,
)
from app.database.repository import repo

settings = get_settings()
logging.basicConfig(level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO))
logger = logging.getLogger("medsync.api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_firebase()
    logger.info(
        "MedSync API started | project=%s | mode=%s | gemini_configured=%s | model=%s",
        settings.FIREBASE_PROJECT_ID,
        repo.mode_label,
        bool(settings.GEMINI_API_KEY.strip()),
        settings.GEMINI_MODEL,
    )
    yield


app = FastAPI(
    title=settings.APP_NAME,
    description=(
        "Intelligent Hospital Management and Predictive Resource Optimization Platform "
        "for Blount Memorial Foundation Hospital (Developed by GARUD)."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

def _next_quota_reset_message() -> str:
    """Compute the next daily quota reset (midnight Pacific Time) and format in IST + PT."""
    now_utc = datetime.now(timezone.utc)
    try:
        from zoneinfo import ZoneInfo

        pt_tz = ZoneInfo("America/Los_Angeles")
        ist_tz = ZoneInfo("Asia/Kolkata")
        now_pt = now_utc.astimezone(pt_tz)
        next_midnight_pt = datetime(
            now_pt.year, now_pt.month, now_pt.day, tzinfo=pt_tz
        ) + timedelta(days=1)
        reset_ist = next_midnight_pt.astimezone(ist_tz)
    except Exception:
        # Fallback if OS tzdata is unavailable (PST = UTC-8, IST = UTC+5:30)
        pt_tz = timezone(timedelta(hours=-8))
        ist_tz = timezone(timedelta(hours=5, minutes=30))
        now_pt = now_utc.astimezone(pt_tz)
        next_midnight_pt = datetime(
            now_pt.year, now_pt.month, now_pt.day, tzinfo=pt_tz
        ) + timedelta(days=1)
        reset_ist = next_midnight_pt.astimezone(ist_tz)

    remaining_mins = max(1, int((next_midnight_pt.astimezone(timezone.utc) - now_utc).total_seconds() // 60))
    hours, mins = divmod(remaining_mins, 60)
    countdown = f"{hours}h {mins}m" if hours > 0 else f"{mins}m"
    ist_str = reset_ist.strftime("%I:%M %p IST (%d %b %Y)").lstrip("0")
    pt_str = next_midnight_pt.strftime("%I:%M %p PT").lstrip("0")
    return (
        f"Firebase daily read limit reached (free tier quota exceeded). "
        f"Access will reset automatically at {ist_str} / {pt_str} (in about {countdown}). "
        f"To restore access immediately, upgrade the project plan in Usage & Billing."
    )


# Register error-catching middleware BEFORE CORSMiddleware so Starlette wraps CORSMiddleware
# around it and ALWAYS attaches Access-Control-Allow-Origin headers to 500/503 JSON responses.
@app.middleware("http")
async def catch_unhandled_exceptions(request: Request, call_next):
    try:
        return await call_next(request)
    except Exception as exc:
        err_text = str(exc)
        err_name = type(exc).__name__
        if "ResourceExhausted" in err_name or "Quota exceeded" in err_text or "429" in err_text:
            logger.warning("Database quota exhausted on %s %s: %s", request.method, request.url.path, err_text)
            return JSONResponse(
                status_code=503,
                content={"detail": _next_quota_reset_message()},
            )
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "An internal server error occurred. Please try again shortly."},
        )


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.cors_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", tags=["Health"])
def root() -> dict:
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "health": f"{settings.API_PREFIX}/health",
        "docs": "/docs",
    }


@app.get(f"{settings.API_PREFIX}/health", tags=["Health"])
def health_check() -> dict:
    fb_ok = is_firebase_configured()
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "hospital": settings.HOSPITAL_NAME,
        "firebaseProjectId": settings.FIREBASE_PROJECT_ID,
        "firebaseAdminConfigured": fb_ok,
        "firebaseInitNote": None if fb_ok else get_firebase_init_error(),
        "demoSandboxActive": is_demo_mode_active(),
        "dataMode": repo.mode_label,
        "geminiConfigured": bool(settings.GEMINI_API_KEY.strip()),
    }


app.include_router(auth_users.router, prefix=settings.API_PREFIX)
app.include_router(operations.router, prefix=settings.API_PREFIX)
app.include_router(intelligence.router, prefix=settings.API_PREFIX)
app.include_router(governance.router, prefix=settings.API_PREFIX)
