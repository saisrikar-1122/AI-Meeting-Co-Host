# documents.py
import logging
from fastapi import APIRouter, UploadFile, File, HTTPException, status
from typing import List

from app.models.schemas import DocumentUploadResponse, DocumentInfo, DocumentListResponse
from app.services.document_store import document_store
from app.document_processor import get_parser

logger = logging.getLogger(__name__)
router = APIRouter()

ALLOWED_EXTENSIONS = {'.pdf', '.docx', '.pptx', '.txt', '.md'}


@router.post("/upload", response_model=DocumentUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(file: UploadFile = File(...)):
    """Upload and parse a document into the knowledge base."""
    import os
    ext = os.path.splitext(file.filename or '')[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(ALLOWED_EXTENSIONS)}"
        )

    try:
        file_bytes = await file.read()
        if not file_bytes:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file.")

        parser = get_parser(file.filename)
        content = await parser.extract(file_bytes, file.filename)

        if not content or not content.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Could not extract text from the uploaded file. It may be image-only or corrupted."
            )

        record = await document_store.add_document(file.filename, content)
        logger.info("Document uploaded: %s (%d chars)", file.filename, record.char_count)

        return DocumentUploadResponse(
            document_id=record.id,
            filename=record.filename,
            char_count=record.char_count,
            status="success"
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Document upload failed: %s", str(e), exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.delete("/clear")
async def clear_documents():
    """Remove all uploaded documents from the knowledge base."""
    count = await document_store.clear()
    logger.info("Cleared %d documents.", count)
    return {"cleared_count": count, "status": "success"}


@router.get("/list", response_model=DocumentListResponse)
async def list_documents():
    """List all currently uploaded documents."""
    docs = await document_store.list_documents()
    return DocumentListResponse(
        documents=[
            DocumentInfo(
                id=d.id,
                filename=d.filename,
                char_count=d.char_count,
                uploaded_at=d.uploaded_at
            )
            for d in docs
        ]
    )
