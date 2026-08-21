from fastapi import APIRouter
from app.models.schemas import MeetingStatusResponse
from app.services.document_store import document_store
from app.services.transcript_store import transcript_store
from app.services.question_store import question_store

router = APIRouter()

@router.get("/status", response_model=MeetingStatusResponse)
async def get_meeting_status():
    docs = await document_store.list_documents()
    t_stats = await transcript_store.get_stats()
    pending_q = await question_store.get_pending()
    answered_q = await question_store.get_answered()
    
    return MeetingStatusResponse(
        documents_count=len(docs),
        transcript_chars=t_stats["total_chars"],
        questions_answered=len(answered_q),
        questions_pending=len(pending_q),
        is_active=t_stats["total_chars"] > 0 or len(docs) > 0
    )

@router.post("/reset", response_model=dict)
async def reset_meeting():
    await document_store.clear()
    await transcript_store.reset()
    await question_store.clear()
    return {"status": "success"}
