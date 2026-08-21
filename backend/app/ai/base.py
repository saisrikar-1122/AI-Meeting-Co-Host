from typing import Protocol
from dataclasses import dataclass

@dataclass
class AIResponse:
    text: str
    model: str
    latency_ms: int
    tokens_used: int | None = None

class AIProviderError(Exception):
    pass

class AbstractAIProvider(Protocol):
    async def generate(self, system_prompt: str, user_prompt: str) -> AIResponse: ...
    async def health_check(self) -> bool: ...
