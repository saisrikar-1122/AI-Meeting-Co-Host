import io
from docx import Document
from app.document_processor.base import AbstractDocumentParser

class DocxParser(AbstractDocumentParser):
    async def extract(self, file_bytes: bytes, filename: str) -> str:
        try:
            doc = Document(io.BytesIO(file_bytes))
            parts = []
            
            for para in doc.paragraphs:
                text = para.text.strip()
                if not text:
                    continue
                    
                style_name = para.style.name.lower()
                if 'heading' in style_name:
                    parts.append(f"## {text}")
                else:
                    parts.append(text)
                    
            # Extract tables as well
            for table in doc.tables:
                for row in table.rows:
                    row_data = [cell.text.strip().replace('\n', ' ') for cell in row.cells]
                    parts.append(" | ".join(row_data))
                    
            return "\n\n".join(parts)
        except Exception as e:
            raise Exception(f"Failed to parse DOCX: {str(e)}")
