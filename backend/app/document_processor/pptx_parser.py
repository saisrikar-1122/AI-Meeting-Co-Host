import io
from pptx import Presentation
from app.document_processor.base import AbstractDocumentParser

class PptxParser(AbstractDocumentParser):
    async def extract(self, file_bytes: bytes, filename: str) -> str:
        try:
            prs = Presentation(io.BytesIO(file_bytes))
            parts = []
            
            for i, slide in enumerate(prs.slides):
                slide_text = []
                
                # Get slide title if exists
                if slide.shapes.title and slide.shapes.title.has_text_frame:
                    title = slide.shapes.title.text.strip()
                    parts.append(f"\n[Slide {i+1}: {title}]")
                else:
                    parts.append(f"\n[Slide {i+1}]")
                    
                # Get text from shapes
                for shape in slide.shapes:
                    if shape.has_text_frame and shape != slide.shapes.title:
                        text = shape.text.strip()
                        if text:
                            slide_text.append(text)
                            
                # Get notes if exist
                if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                    notes = slide.notes_slide.notes_text_frame.text.strip()
                    if notes:
                        slide_text.append(f"Speaker Notes:\n{notes}")
                        
                if slide_text:
                    parts.append("\n".join(slide_text))
                    
            return "\n".join(parts)
        except Exception as e:
            raise Exception(f"Failed to parse PPTX: {str(e)}")
