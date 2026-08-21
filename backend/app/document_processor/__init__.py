import os
from app.document_processor.base import AbstractDocumentParser

def get_parser(filename: str) -> AbstractDocumentParser | None:
    ext = os.path.splitext(filename)[1].lower()
    
    if ext == '.pdf':
        from app.document_processor.pdf_parser import PDFParser
        return PDFParser()
    elif ext == '.docx':
        from app.document_processor.docx_parser import DocxParser
        return DocxParser()
    elif ext == '.pptx':
        from app.document_processor.pptx_parser import PptxParser
        return PptxParser()
    elif ext in ['.txt', '.md']:
        from app.document_processor.text_parser import TextParser
        return TextParser()
        
    return None
