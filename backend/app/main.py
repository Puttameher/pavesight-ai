"""FastAPI entry point for PaveSight AI."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.database import Database, create_database
from app.routes.inspections import router as inspections_router
from app.services.detector import RoadDamageDetector
from app.services.inspection_manager import InspectionManager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("pavesight")


def create_app(
    *,
    db_override: Database | None = None,
    detector_override: RoadDamageDetector | None = None,
) -> FastAPI:
    settings = get_settings()
    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    settings.processed_dir.mkdir(parents=True, exist_ok=True)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
        logger.info("Starting %s v%s", settings.app_name, settings.app_version)
        recovered = app.state.db.mark_stale_inspections_failed()
        if recovered:
            logger.warning("Marked %d stale inspection(s) as failed after restart.", recovered)
        yield
        logger.info("Shutting down %s", settings.app_name)
        app.state.manager.shutdown()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Aerial road damage inspection API for crack detection, tracking, and reporting.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Range", "Accept"],
        expose_headers=["X-Error-Code", "Content-Disposition", "Accept-Ranges", "Content-Range", "Content-Length"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("X-Frame-Options", "DENY")
        return response

    db = db_override or create_database(settings)
    detector = detector_override or RoadDamageDetector(settings)
    manager = InspectionManager(settings=settings, database=db, detector=detector)
    logger.info("Using database backend: %s", getattr(db, "backend_name", "sqlite"))

    app.state.settings = settings
    app.state.db = db
    app.state.detector = detector
    app.state.manager = manager

    @app.exception_handler(HTTPException)
    async def custom_http_exception_handler(_: Request, exc: HTTPException) -> JSONResponse:
        error_code = (exc.headers or {}).get("X-Error-Code")
        body: dict[str, object] = {"detail": exc.detail}
        if error_code:
            body["error_code"] = error_code
        return JSONResponse(status_code=exc.status_code, content=body, headers=exc.headers)

    app.include_router(inspections_router)

    @app.get("/", tags=["Root"])
    def root() -> dict[str, str]:
        return {
            "app": settings.app_name,
            "version": settings.app_version,
            "docs": "/docs",
            "health": "/api/health",
        }

    return app


app = create_app()
