from __future__ import annotations

from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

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
