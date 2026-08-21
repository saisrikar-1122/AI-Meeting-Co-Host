import io
import re
from pypdf import PdfReader
from app.document_processor.base import AbstractDocumentParser


class PDFParser(AbstractDocumentParser):
    """
    Extracts text from PDF files using pypdf.

    Multi-column documents (like resumes) are handled using pypdf's
    layout-aware extraction mode (extraction_mode="layout"), which
    preserves spatial positioning so columns don't get scrambled.

    Falls back to plain extraction if layout mode fails.
    """

    async def extract(self, file_bytes: bytes, filename: str) -> str:
        try:
            reader = PdfReader(io.BytesIO(file_bytes))

            if reader.is_encrypted:
                return f"[Error: The PDF '{filename}' is encrypted and cannot be read.]"

            parts = []
            for i, page in enumerate(reader.pages):

                # --- Try layout-aware extraction first (preserves columns) ---
                text = None
                try:
                    # pypdf 4.x+ supports layout mode: keeps spatial order of text
                    # This is critical for multi-column docs like resumes
                    text = page.extract_text(extraction_mode="layout")
                except TypeError:
                    # Older pypdf doesn't support extraction_mode — fall back
                    text = None

                # --- Fallback: plain extraction ---
                if not text or not text.strip():
                    text = page.extract_text() or ""

                if not text.strip():
                    continue

                # Clean up the text while PRESERVING meaningful newlines:
                # 1. Normalize Windows line endings
                text = text.replace("\r\n", "\n").replace("\r", "\n")
                # 2. Remove non-printable characters (except newlines and tabs)
                text = re.sub(r'[^\x09\x0a\x20-\x7e\u00a0-\uFFFF]', '', text)
                # 3. Replace multiple blank lines with a single blank line
                text = re.sub(r'\n{3,}', '\n\n', text)
                # 4. Strip trailing whitespace on each line
                text = "\n".join(line.rstrip() for line in text.split("\n"))
                # 5. Strip overall leading/trailing whitespace
                text = text.strip()

                if text:
                    parts.append(f"[Page {i + 1}]\n{text}")

            if not parts:
                return f"[Error: No readable text found in '{filename}'. The PDF may be image-based.]"

            return "\n\n".join(parts)

        except Exception as e:
            raise Exception(f"Failed to parse PDF '{filename}': {str(e)}")
