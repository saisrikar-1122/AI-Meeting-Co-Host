from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.6-flash"
    BACKEND_CORS_ORIGINS: list[str] = ["*"]
    LOG_LEVEL: str = "INFO"
    MAX_CONTEXT_TOKENS: int = 8000
    MAX_TRANSCRIPT_CHARS: int = 20000
    ANSWER_CACHE_SIZE: int = 50
    SIMILARITY_THRESHOLD: float = 0.85
    APP_VERSION: str = "1.0.0"
    AI_REQUEST_TIMEOUT: int = 30
    AI_MAX_RETRIES: int = 3
    PORT: int = 7341

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

@lru_cache
def get_settings() -> Settings:
    return Settings()
