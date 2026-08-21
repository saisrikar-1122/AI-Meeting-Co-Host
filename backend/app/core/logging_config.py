import logging
import sys
from app.core.config import get_settings

def setup_logging():
    settings = get_settings()
    logger = logging.getLogger("app")
    
    if logger.hasHandlers():
        logger.handlers.clear()
        
    logger.setLevel(settings.LOG_LEVEL)
    
    handler = logging.StreamHandler(sys.stdout)
    # Simple formatting for now; can be enhanced with JSON formatting in production
    formatter = logging.Formatter(
        '%(asctime)s - %(name)s - %(levelname)s - %(message)s'
    )
    handler.setFormatter(formatter)
    logger.addHandler(handler)
    
    return logger
