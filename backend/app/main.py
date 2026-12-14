"""FastAPI application entry point:  uvicorn app.main:app --reload"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from .config import settings
from .db import Base, engine
from .logging_setup import metrics, request_middleware, setup_logging
from .routers import auth, cmos, dashboard, data_io, operations, recommendations, skus

setup_logging()
log = logging.getLogger("supplyguard")


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    if settings.auto_seed:
        from .data.seed import is_seeded, seed
        if not is_seeded():
            log.info("empty database - generating synthetic demo data and training models (about 30s)")
            seed(reset=True)
    yield


app = FastAPI(title="SupplyGuard AI API", version="1.0.0", lifespan=lifespan,
              description="Supply-continuity risk intelligence for an outsourced generics portfolio (synthetic data).")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"], expose_headers=["x-request-id"])
app.middleware("http")(request_middleware)

for r in (auth, dashboard, skus, cmos, recommendations, operations, data_io):
    app.include_router(r.router)


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("unhandled exception", extra={"path": request.url.path})
    return JSONResponse(status_code=500, content={"detail": "Internal error. Reference the x-request-id in logs."})


@app.get("/health", tags=["system"])
def health():
    with engine.connect() as c:
        c.execute(text("select 1"))
    return {"status": "ok"}


@app.get("/metrics", tags=["system"])
def get_metrics():
    return metrics.snapshot()
