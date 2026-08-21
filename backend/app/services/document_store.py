import asyncio
from typing import Protocol, List, Dict
import uuid
import time
from dataclasses import dataclass

@dataclass
class DocumentRecord:
    id: str
    filename: str
    content: str
    char_count: int
    uploaded_at: float

class AbstractDocumentStore(Protocol):
    async def add_document(self, filename: str, content: str) -> DocumentRecord: ...
    async def get_all_content(self) -> str: ...
    async def get_document(self, doc_id: str) -> DocumentRecord | None: ...
    async def clear(self) -> int: ...
    async def list_documents(self) -> List[DocumentRecord]: ...

class InMemoryDocumentStore:
    def __init__(self):
        self._docs: Dict[str, DocumentRecord] = {}
        self._lock = asyncio.Lock()

    async def add_document(self, filename: str, content: str) -> DocumentRecord:
        async with self._lock:
            doc_id = str(uuid.uuid4())
            record = DocumentRecord(
                id=doc_id,
                filename=filename,
                content=content,
                char_count=len(content),
                uploaded_at=time.time()
            )
            self._docs[doc_id] = record
            return record

    async def get_all_content(self) -> str:
        async with self._lock:
            if not self._docs:
                return ""
            parts = []
            for doc in self._docs.values():
                parts.append(f"--- Document: {doc.filename} ---\n{doc.content}\n")
            return "\n".join(parts)

    async def get_document(self, doc_id: str) -> DocumentRecord | None:
        async with self._lock:
            return self._docs.get(doc_id)

    async def clear(self) -> int:
        async with self._lock:
            count = len(self._docs)
            self._docs.clear()
            return count

    async def list_documents(self) -> List[DocumentRecord]:
        async with self._lock:
            return list(self._docs.values())

document_store = InMemoryDocumentStore()
