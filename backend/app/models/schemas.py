from pydantic import BaseModel, Field
from typing import List, Optional

# --- Request Models ---

class TranscriptUpdateRequest(BaseModel):
    chunk: str = Field(..., description="The incremental transcript text chunk")
    speaker: Optional[str] = Field(None, description="The identified speaker, if any")
    timestamp: str = Field(..., description="Timestamp of the chunk")
    
    model_config = {
        "json_schema_extra": {
            "examples": [
                {"chunk": "Hello everyone, let's start the meeting.", "speaker": "Alice", "timestamp": "10:00:05"}
            ]
        }
    }

class QuestionAskRequest(BaseModel):
    question: str = Field(..., description="The question asked by a participant")
    asker: str = Field(..., description="Name or ID of the person asking")
    timestamp: str = Field(..., description="Timestamp of the question")
    message_id: Optional[str] = Field(
        None,
        description="Stable ID of the original Meet chat message, used for idempotency",
    )
    
    model_config = {
        "json_schema_extra": {
            "examples": [
                {"question": "What is the Q3 revenue target?", "asker": "Bob", "timestamp": "10:05:22"}
            ]
        }
    }

# --- Response Models ---

class HealthResponse(BaseModel):
    status: str
    version: str
    uptime_seconds: float
    timestamp: float

class DocumentInfo(BaseModel):
    id: str
    filename: str
    char_count: int
    uploaded_at: float

class DocumentUploadResponse(BaseModel):
    document_id: str
    filename: str
    char_count: int
    status: str

class DocumentListResponse(BaseModel):
    documents: List[DocumentInfo]

class TranscriptUpdateResponse(BaseModel):
    total_chars: int
    chunk_count: int

class TranscriptStats(BaseModel):
    total_chars: int
    chunk_count: int
    speakers: List[str]
    last_updated: float

class QuestionRecord(BaseModel):
    id: str
    question: str
    asker: str
    timestamp: str
    answer: Optional[str] = None
    was_answered: bool = False

class QuestionAskResponse(BaseModel):
    answer: str
    was_answered: bool
    was_cached: bool
    question_id: str
    latency_ms: int

class PendingQuestionsResponse(BaseModel):
    questions: List[QuestionRecord]

class MeetingStatusResponse(BaseModel):
    documents_count: int
    transcript_chars: int
    questions_answered: int
    questions_pending: int
    is_active: bool

class ErrorResponse(BaseModel):
    error: str
    detail: str
    timestamp: float
