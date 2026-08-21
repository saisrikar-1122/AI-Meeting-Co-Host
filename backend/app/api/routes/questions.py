import asyncio

from fastapi import APIRouter, HTTPException, status
from typing import List

from app.models.schemas import QuestionAskRequest, QuestionAskResponse, QuestionRecord, PendingQuestionsResponse
from app.services.question_store import question_store
from app.services.document_store import document_store
from app.services.transcript_store import transcript_store
from app.ai.base import AIProviderError
from app.ai.engine import get_ai_engine

router = APIRouter()
_inflight_questions: dict[str, asyncio.Task[QuestionAskResponse]] = {}
_inflight_lock = asyncio.Lock()

@router.post("/ask", response_model=QuestionAskResponse)
async def ask_question(request: QuestionAskRequest):
    """Return one answer for each original Meet message, even during DOM replays."""
    if request.message_id:
        async with _inflight_lock:
            task = _inflight_questions.get(request.message_id)
            if task is None:
                task = asyncio.create_task(_answer_question(request))
                _inflight_questions[request.message_id] = task
        try:
            return await task
        finally:
            if task.done():
                async with _inflight_lock:
                    if _inflight_questions.get(request.message_id) is task:
                        _inflight_questions.pop(request.message_id, None)
    return await _answer_question(request)


async def _answer_question(request: QuestionAskRequest) -> QuestionAskResponse:
    engine = get_ai_engine()
    
    # 1. Check dedup cache (handled by the store/engine logic)
    # The engine orchestrates this.
    try:
        doc_context = await document_store.get_all_content()
        # get last N tokens roughly via char length limit from config
        transcript_context = await transcript_store.get_context_window()
        
        result = await engine.answer_question(
            question=request.question,
            asker=request.asker,
            timestamp=request.timestamp,
            document_context=doc_context,
            transcript_context=transcript_context,
            message_id=request.message_id,
        )
        
        return QuestionAskResponse(
            answer=result.answer,
            was_answered=result.was_answered,
            was_cached=result.was_cached,
            question_id=result.question_id,
            latency_ms=result.latency_ms
        )
    except AIProviderError as e:
        return QuestionAskResponse(
            answer=f"AI service is not ready: {str(e)}",
            was_answered=False,
            was_cached=False,
            question_id="provider-error",
            latency_ms=0
        )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))

@router.get("/pending", response_model=PendingQuestionsResponse)
async def get_pending_questions():
    pending = await question_store.get_pending()
    return PendingQuestionsResponse(questions=pending)

@router.get("/answered", response_model=List[QuestionRecord])
async def get_answered_questions():
    return await question_store.get_answered()
