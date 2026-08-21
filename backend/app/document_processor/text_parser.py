import chardet
from app.document_processor.base import AbstractDocumentParser

class TextParser(AbstractDocumentParser):
    async def extract(self, file_bytes: bytes, filename: str) -> str:
        try:
            # Detect encoding
            detection = chardet.detect(file_bytes)
            encoding = detection['encoding'] or 'utf-8'
            
            # Decode with fallback
            try:
                text = file_bytes.decode(encoding)
            except UnicodeDecodeError:
                text = file_bytes.decode('utf-8', errors='replace')
                
            # Basic sanitization
            if filename.lower().endswith('.md'):
                # In version 1, we just return the markdown content. 
                # Could strip HTML tags here if strictly required
                pass
                
            # Normalize line endings
            text = text.replace('\r\n', '\n')
            
            return text
        except Exception as e:
            raise Exception(f"Failed to parse text file: {str(e)}")
