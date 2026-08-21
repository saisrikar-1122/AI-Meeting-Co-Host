import asyncio
import unittest

from app.ai.base import AIProviderError, AIResponse
from app.ai.engine import AIEngine
from app.ai.gemini_provider import GeminiProvider
from app.services.question_store import InMemoryQuestionStore


class FailingProvider:
    async def generate(self, *_args):
        raise AIProviderError("provider unavailable")


class CountingProvider:
    def __init__(self):
        self.calls = 0

    async def generate(self, *_args):
        self.calls += 1
        return AIResponse("The deadline is August 15.", "test", 1, None)


class AIEngineTests(unittest.IsolatedAsyncioTestCase):
    async def test_same_message_id_is_answered_once(self):
        provider = CountingProvider()
        engine = AIEngine(provider, InMemoryQuestionStore())

        first = await engine.answer_question(
            "When is the project deadline?", "Sai", "10:00", "Deadline: August 15", "", "meet-1"
        )
        replay = await engine.answer_question(
            "When is the project deadline?", "Sai", "10:00", "Deadline: August 15", "", "meet-1"
        )

        self.assertEqual(provider.calls, 1)
        self.assertEqual(first.answer, replay.answer)
        self.assertTrue(replay.was_cached)

    async def test_school_question_does_not_include_cgpa_or_college(self):
        engine = AIEngine(FailingProvider(), InMemoryQuestionStore())
        result = await engine.answer_question(
            "What is the school name?",
            "Sai",
            "10:00",
            "College name: KITSW Branch name: NETWORKS\n2020-21 SSC at Ekashila Digi School (CGPA: 10/10)",
            "",
        )

        self.assertEqual(result.answer, "Ekashila Digi School")

    async def test_missing_information_raises_provider_error_instead_of_guessing(self):
        engine = AIEngine(FailingProvider(), InMemoryQuestionStore())
        with self.assertRaises(AIProviderError):
            await engine.answer_question(
                "Who is the hero of Varanasi?", "Sai", "10:00", "College name: KITSW", ""
            )

    async def test_missing_gemini_client_has_clear_configuration_error(self):
        provider = object.__new__(GeminiProvider)
        provider._client = None
        with self.assertRaisesRegex(AIProviderError, "API key not configured"):
            await provider.generate("system", "question")

