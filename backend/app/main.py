import time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
import uuid

from app.core.config import get_settings
from app.core.logging_config import setup_logging
from app.api.router import api_router
from app.services.document_store import document_store
from app.services.transcript_store import transcript_store
from app.services.question_store import question_store

logger = setup_logging()
settings = get_settings()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting AI Meeting Co-Host Backend...")
    app.state.start_time = time.time()
    # Initialize stores or external resources if needed
    yield
    # Shutdown
    logger.info("Shutting down AI Meeting Co-Host Backend...")

app = FastAPI(
    title="AI Meeting Co-Host",
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def add_request_id_and_timing(request: Request, call_next):
    request_id = str(uuid.uuid4())
    request.state.request_id = request_id
    start_time = time.time()
    
    response = await call_next(request)
    
    process_time = time.time() - start_time
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Process-Time"] = str(process_time)
    response.headers["X-App-Version"] = settings.APP_VERSION
    return response

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    logger.error(f"Validation error for request {getattr(request.state, 'request_id', 'unknown')}: {exc}")
    return JSONResponse(
        status_code=422,
        content={"detail": exc.errors(), "body": exc.body},
    )

app.include_router(api_router, prefix="/api/v1")

@app.get("/health", tags=["Health"])
async def health_check():
    uptime = time.time() - getattr(app.state, "start_time", time.time())
    return {
        "status": "ok",
        "version": settings.APP_VERSION,
        "uptime_seconds": round(uptime, 2),
        "timestamp": time.time()
    }
