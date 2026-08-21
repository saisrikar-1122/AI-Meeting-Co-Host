from fastapi import APIRouter

from app.api.routes import health, documents, transcript, questions, meeting

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
api_router.include_router(documents.router, prefix="/documents", tags=["documents"])
api_router.include_router(transcript.router, prefix="/transcript", tags=["transcript"])
api_router.include_router(questions.router, prefix="/questions", tags=["questions"])
api_router.include_router(meeting.router, prefix="/meeting", tags=["meeting"])
