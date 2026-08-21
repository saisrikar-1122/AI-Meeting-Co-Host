import os
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.models.schemas import TranscriptUpdateRequest, TranscriptUpdateResponse, TranscriptStats
from app.services.transcript_store import transcript_store

router = APIRouter()


@router.post("/update", response_model=TranscriptUpdateResponse)
async def update_transcript(request: TranscriptUpdateRequest):
    stats = await transcript_store.append_chunk(
        text=request.chunk,
        speaker=request.speaker,
        timestamp=request.timestamp,
    )
    return TranscriptUpdateResponse(
        total_chars=stats["total_chars"],
        chunk_count=stats["chunk_count"],
    )


@router.delete("/reset", response_model=dict)
async def reset_transcript():
    await transcript_store.reset()
    return {"status": "success"}


@router.get("/summary", response_model=TranscriptStats)
async def get_transcript_summary():
    stats = await transcript_store.get_stats()
    return TranscriptStats(
        total_chars=stats["total_chars"],
        chunk_count=stats["chunk_count"],
        speakers=stats["speakers"],
        last_updated=stats["last_updated"],
    )


@router.get("/download")
async def download_transcript():
    """Download the current session's transcript as a .txt file."""
    file_path = await transcript_store.get_file_path()
    if not file_path or not Path(file_path).exists():
        raise HTTPException(status_code=404, detail="No transcript file available for this session.")
    return FileResponse(
        path=file_path,
        media_type="text/plain",
        filename=Path(file_path).name,
    )
