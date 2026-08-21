import time
from fastapi import APIRouter, Request
from app.core.config import get_settings
from app.models.schemas import HealthResponse

router = APIRouter()
settings = get_settings()

@router.get("/health", response_model=HealthResponse)
async def health_check(request: Request):
    app = request.app
    start_time = getattr(app.state, "start_time", time.time())
    uptime = time.time() - start_time
    
    return HealthResponse(
        status="ok",
        version=settings.APP_VERSION,
        uptime_seconds=round(uptime, 2),
        timestamp=time.time()
    )
