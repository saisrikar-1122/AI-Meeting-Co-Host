from typing import Protocol

class AbstractDocumentParser(Protocol):
    async def extract(self, file_bytes: bytes, filename: str) -> str:
        """Extract text from document bytes."""
        ...
