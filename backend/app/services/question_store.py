import asyncio
import uuid
import time
from typing import Protocol, List, Dict
from dataclasses import dataclass
from collections import OrderedDict
import difflib
import re

from app.core.config import get_settings

@dataclass
class QuestionRecord:
    id: str
    question: str
    asker: str
    timestamp: str
    message_id: str | None = None
    answer: str | None = None
    was_answered: bool = False
    source: str | None = None
    was_cached: bool = False

class AbstractQuestionStore(Protocol):
    async def add_question(self, question: str, asker: str, timestamp: str, message_id: str | None = None) -> QuestionRecord: ...
    async def mark_answered(self, q_id: str, answer: str, source: str, was_cached: bool) -> None: ...
    async def get_pending(self) -> List[QuestionRecord]: ...
    async def get_answered(self) -> List[QuestionRecord]: ...
    async def find_similar(self, question: str) -> str | None: ...
    async def clear(self) -> None: ...

class InMemoryQuestionStore:
    def __init__(self):
        self._questions: Dict[str, QuestionRecord] = {}
        self._message_ids: Dict[str, str] = {}
        self._lock = asyncio.Lock()
        settings = get_settings()
        self._answer_cache: OrderedDict[str, str] = OrderedDict()
        self._cache_size = settings.ANSWER_CACHE_SIZE
        self._similarity_threshold = settings.SIMILARITY_THRESHOLD

    def _normalize(self, text: str) -> str:
        text = text.lower()
        text = re.sub(r'[^\w\s]', '', text)
        return re.sub(r'\s+', ' ', text).strip()

    async def add_question(
        self, question: str, asker: str, timestamp: str, message_id: str | None = None
    ) -> QuestionRecord:
        async with self._lock:
            if message_id and message_id in self._message_ids:
                return self._questions[self._message_ids[message_id]]
            q_id = str(uuid.uuid4())
            record = QuestionRecord(
                id=q_id,
                question=question,
                asker=asker,
                timestamp=timestamp,
                message_id=message_id,
            )
            self._questions[q_id] = record
            if message_id:
                self._message_ids[message_id] = q_id
            return record

    def _is_fallback(self, answer: str) -> bool:
        """Don't cache fallback responses — they are session-state dependent.
        If docs weren't uploaded yet, the cache would poison future queries."""
        return answer.lower().startswith("i couldn't find this information")

    async def mark_answered(self, q_id: str, answer: str, source: str, was_cached: bool) -> None:
        async with self._lock:
            if q_id in self._questions:
                q = self._questions[q_id]
                q.answer = answer
                q.was_answered = True
                q.source = source
                q.was_cached = was_cached

                # Only cache genuine answers — NOT fallback responses.
                # A fallback stored when docs were absent would be wrongly returned
                # after the host uploads documents.
                if not self._is_fallback(answer):
                    norm_q = self._normalize(q.question)
                    self._answer_cache[norm_q] = answer
                    if len(self._answer_cache) > self._cache_size:
                        self._answer_cache.popitem(last=False)

    async def get_pending(self) -> List[QuestionRecord]:
        async with self._lock:
            return [q for q in self._questions.values() if not q.was_answered]

    async def get_answered(self) -> List[QuestionRecord]:
        async with self._lock:
            # return newest first
            return sorted(
                [q for q in self._questions.values() if q.was_answered],
                key=lambda x: x.timestamp,
                reverse=True
            )

    async def find_similar(self, question: str) -> str | None:
        async with self._lock:
            norm_q = self._normalize(question)
            if not norm_q:
                return None
            
            # Exact match first
            if norm_q in self._answer_cache:
                return self._answer_cache[norm_q]
                
            # Similarity match
            for cached_q, answer in reversed(self._answer_cache.items()):
                ratio = difflib.SequenceMatcher(None, norm_q, cached_q).ratio()
                if ratio >= self._similarity_threshold:
                    return answer
                    
            return None

    async def clear(self) -> None:
        async with self._lock:
            self._questions.clear()
            self._message_ids.clear()
            self._answer_cache.clear()

question_store = InMemoryQuestionStore()
