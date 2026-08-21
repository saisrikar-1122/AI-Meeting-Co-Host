import asyncio
import logging
import re
from dataclasses import dataclass

from app.ai.base import AbstractAIProvider, AIProviderError
from app.ai.gemini_provider import GeminiProvider
from app.ai.prompts import FALLBACK_RESPONSE, SYSTEM_PROMPT, build_user_prompt
from app.core.config import get_settings
from app.services.question_store import question_store

logger = logging.getLogger(__name__)


@dataclass
class AnswerResult:
    answer: str
    was_answered: bool
    latency_ms: int
    was_cached: bool
    question_id: str


class AIEngine:
    def __init__(self, provider: AbstractAIProvider, q_store):
        self.provider = provider
        self.question_store = q_store

    async def answer_question(
        self,
        question: str,
        asker: str,
        timestamp: str,
        document_context: str,
        transcript_context: str,
        message_id: str | None = None,
    ) -> AnswerResult:
        record = await self.question_store.add_question(question, asker, timestamp, message_id)

        if record.was_answered and record.answer is not None:
            return AnswerResult(record.answer, True, 0, True, record.id)

        cached_answer = await self.question_store.find_similar(question)
        if cached_answer:
            await self.question_store.mark_answered(record.id, cached_answer, "cache", True)
            return AnswerResult(
                answer=cached_answer,
                was_answered=True,
                latency_ms=0,
                was_cached=True,
                question_id=record.id,
            )

        focused_document_context = self._build_focused_document_context(
            question,
            document_context,
        )
        prompt_document_context = focused_document_context or document_context
        user_prompt = build_user_prompt(question, prompt_document_context, transcript_context)
        settings = get_settings()

        try:
            response = await asyncio.wait_for(
                self.provider.generate(SYSTEM_PROMPT, user_prompt),
                timeout=settings.AI_REQUEST_TIMEOUT,
            )
        except (AIProviderError, asyncio.TimeoutError) as error:
            logger.error("AI provider failed while answering question: %s", str(error))
            local_answer = self._answer_from_context(
                question,
                focused_document_context or document_context,
                transcript_context,
            )
            if not local_answer:
                raise AIProviderError(str(error) or "AI request timed out")

            await self.question_store.mark_answered(record.id, local_answer, "local", False)
            return AnswerResult(
                answer=local_answer,
                was_answered=True,
                latency_ms=0,
                was_cached=False,
                question_id=record.id,
            )

        answer_text = response.text.strip()

        if FALLBACK_RESPONSE.lower()[:30] in answer_text.lower():
            answer_text = await self._retry_with_focused_context(
                question=question,
                document_context=focused_document_context,
                transcript_context=transcript_context,
            ) or self._answer_from_context(
                question,
                focused_document_context or document_context,
                transcript_context,
            ) or FALLBACK_RESPONSE

        await self.question_store.mark_answered(
            record.id,
            answer_text,
            "ai",
            False,
        )

        return AnswerResult(
            answer=answer_text,
            was_answered=True,
            latency_ms=response.latency_ms,
            was_cached=False,
            question_id=record.id,
        )

    def _build_focused_document_context(self, question: str, document_context: str) -> str:
        if not document_context or not document_context.strip():
            return ""

        question_terms = self._keywords(question)
        if not question_terms:
            return document_context

        lines = [
            line.strip()
            for line in re.split(r"[\r\n]+", document_context)
            if line.strip()
        ]
        scored_lines = []

        for index, line in enumerate(lines):
            line_terms = self._keywords(line)
            overlap = question_terms & line_terms
            score = len(overlap)

            lower_line = line.lower()
            for term in question_terms:
                if term in lower_line:
                    score += 0.25

            if score > 0:
                scored_lines.append((score, index, line))

        if not scored_lines:
            return document_context[:12000]

        selected_indexes = set()
        for _, index, _ in sorted(scored_lines, reverse=True)[:12]:
            for nearby in range(max(0, index - 2), min(len(lines), index + 3)):
                selected_indexes.add(nearby)

        focused_lines = [lines[index] for index in sorted(selected_indexes)]
        focused_context = "\n".join(focused_lines)

        if len(document_context) <= 12000:
            return (
                "Most relevant extracted document lines:\n"
                f"{focused_context}\n\n"
                "Full extracted document text:\n"
                f"{document_context}"
            )

        return (
            "Most relevant extracted document lines:\n"
            f"{focused_context}\n\n"
            "Additional extracted document text was omitted because the file is long."
        )

    def _answer_from_context(
        self,
        question: str,
        document_context: str,
        transcript_context: str,
    ) -> str | None:
        combined_context = "\n".join(
            part for part in [document_context, transcript_context] if part and part.strip()
        )
        if not combined_context.strip():
            return None

        question_terms = self._keywords(question)
        if not question_terms:
            return None

        lines = [
            line.strip(" -:\t")
            for line in re.split(r"[\r\n]+", combined_context)
            if line.strip() and not line.strip().startswith("--- Document:")
        ]
        if not lines:
            return None

        question_lower = question.lower()
        intent_terms = self._intent_terms(question_lower)
        scored = []

        for index, line in enumerate(lines):
            lower_line = line.lower()
            line_terms = self._keywords(line)
            overlap = question_terms & line_terms
            score = len(overlap) * 2

            for term in intent_terms:
                if term in lower_line:
                    score += 4

            if self._looks_like_direct_answer(question_lower, lower_line):
                score += 3

            if score > 0:
                scored.append((score, index, line))

        if not scored:
            return None

        # Sort by score descending
        scored.sort(key=lambda item: (-item[0], item[1]))

        # For list-style questions gather ALL lines that score above threshold
        is_list_question = any(word in question_lower for word in [
            "project", "projects", "certification", "certifications",
            "skill", "skills", "achievement", "achievements",
            "experience", "internship", "internships", "what all",
            "what are", "list", "technologies",
        ])

        if is_list_question:
            # Collect all lines scoring >= 2 (broad for list questions)
            threshold = 2
            top_lines = [line for score, _, line in scored if score >= threshold]
            # Deduplicate while preserving order
            seen = set()
            unique_lines = []
            for line in top_lines:
                key = line.lower()[:60]
                if key not in seen:
                    seen.add(key)
                    unique_lines.append(line)
            # Limit to top 8 lines to keep answer readable
            answer_lines = unique_lines[:8]
            if not answer_lines:
                return None
            answer = " | ".join(answer_lines)
        else:
            # Single-value question: return the best matching line
            top = scored[0]
            if top[0] < 3:
                return None
            answer = self._extract_requested_attribute(question_lower, top[2])

        if len(answer) > 500:
            answer = answer[:497].rsplit(" ", 1)[0] + "…"
        return answer

    def _extract_requested_attribute(self, question_lower: str, line: str) -> str:
        """Return just a labelled value when the participant asks for one field."""
        attribute_patterns = {
            "school": r"\bat\s+(.+?\bschool)\b",
            "college": r"\b(?:college|university)(?:\s+name)?\s*[:\-]\s*(.+)",
            "cgpa": r"\bcgpa\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?(?:\s*/\s*[0-9]+(?:\.[0-9]+)?)?)",
            "student": r"\bstudent\s+name\s*[:\-]\s*(.+)",
            "girl": r"\bgirl\s+name\s*[:\-]\s*(.+)",
            "sir": r"\bsir\s+name\s*[:\-]\s*(.+)",
        }
        requested = next((key for key in attribute_patterns if key in question_lower), None)
        if not requested:
            return re.sub(r"\s+", " ", line).strip()

        match = re.search(attribute_patterns[requested], line, flags=re.IGNORECASE)
        if not match:
            return re.sub(r"\s+", " ", line).strip()

        value = match.group(1).strip(" .,:;-\t")
        # Resume lines often put another field immediately after the requested
        # one, such as "Student name: Srikar Branch: Networks".
        value = re.split(r"\b(?:branch|cgpa|college|school|year|ssc)\b\s*(?:name)?\s*:", value, maxsplit=1, flags=re.IGNORECASE)[0]
        return value.strip(" .,:;-\t") or re.sub(r"\s+", " ", line).strip()

    def _intent_terms(self, question_lower: str) -> set[str]:
        groups = {
            "deadline": {"deadline", "due", "date", "timeline", "submit", "submission"},
            "skills": {"skill", "skills", "technology", "technologies", "tools", "language", "languages"},
            "experience": {"experience", "worked", "role", "position", "company", "project"},
            "college": {"college", "university"},
            "school": {"school", "ssc", "high school"},
            "contact": {"email", "phone", "mobile", "contact", "linkedin"},
            "student": {"student", "candidate"},
        }

        matched = set()
        for trigger, terms in groups.items():
            if trigger in question_lower or any(term in question_lower for term in terms):
                matched |= terms
        return matched

    def _looks_like_direct_answer(self, question_lower: str, line_lower: str) -> bool:
        if "when" in question_lower or "deadline" in question_lower:
            return bool(
                re.search(
                    r"\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2}|"
                    r"jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|monday|tuesday|"
                    r"wednesday|thursday|friday|saturday|sunday)\b",
                    line_lower,
                )
            )
        if "email" in question_lower:
            return bool(re.search(r"[\w.+-]+@[\w.-]+\.\w+", line_lower))
        if "phone" in question_lower or "mobile" in question_lower:
            return bool(re.search(r"\+?\d[\d\s().-]{7,}\d", line_lower))
        return False

    async def _retry_with_focused_context(
        self,
        question: str,
        document_context: str,
        transcript_context: str,
    ) -> str | None:
        if not document_context or not document_context.strip():
            return None

        retry_prompt = build_user_prompt(
            question=question,
            document_context=(
                "Focused evidence from uploaded documents:\n"
                f"{document_context}\n\n"
                "The previous answer missed this context. If any of these lines answer "
                "the question, answer from them concisely."
            ),
            transcript_context=transcript_context,
        )

        try:
            retry_response = await self.provider.generate(SYSTEM_PROMPT, retry_prompt)
        except AIProviderError as error:
            logger.warning("Focused document retry failed: %s", str(error))
            return None

        retry_text = retry_response.text.strip()
        if FALLBACK_RESPONSE.lower()[:30] in retry_text.lower():
            return None
        return retry_text

    def _keywords(self, text: str) -> set[str]:
        stop_words = {
            "a", "an", "and", "are", "as", "at", "be", "by", "can", "could",
            "did", "do", "does", "for", "from", "has", "have", "how", "i",
            "in", "is", "it", "me", "of", "on", "or", "please", "tell", "that",
            "the", "their", "this", "to", "was", "what", "when", "where", "which",
            "who", "why", "with", "would", "you", "your",
        }
        words = re.findall(r"[a-zA-Z0-9+#.@_-]+", text.lower())
        return {word for word in words if len(word) > 1 and word not in stop_words}


_engine_instance = None


def get_ai_engine() -> AIEngine:
    global _engine_instance
    if _engine_instance is None:
        provider = GeminiProvider()
        _engine_instance = AIEngine(provider, question_store)
    return _engine_instance
