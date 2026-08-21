import asyncio
import unittest

from app.api.routes import questions
from app.models.schemas import QuestionAskRequest, QuestionAskResponse


class DelayedEngine:
    def __init__(self):
        self.calls = 0

    async def answer_question(self, **_kwargs):
        self.calls += 1
        await asyncio.sleep(0.01)
        from app.ai.engine import AnswerResult
        return AnswerResult("August 15", True, 1, False, "record-1")


class QuestionRouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.original_engine = questions.get_ai_engine
        self.engine = DelayedEngine()
        questions.get_ai_engine = lambda: self.engine
        questions._inflight_questions.clear()

    async def asyncTearDown(self):
        questions.get_ai_engine = self.original_engine
        questions._inflight_questions.clear()

    async def test_concurrent_duplicate_requests_share_one_generation(self):
        request = QuestionAskRequest(
            question="When is the deadline?", asker="Sai", timestamp="10:00", message_id="meet-123"
        )
        first, second = await asyncio.gather(
            questions.ask_question(request), questions.ask_question(request)
        )

        self.assertEqual(self.engine.calls, 1)
        self.assertEqual(first.answer, second.answer)
