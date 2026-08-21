import asyncio
import logging
import time

from google import genai
from google.genai import types
from google.genai.errors import APIError, ClientError, ServerError
try:
    import truststore
    _HAS_TRUSTSTORE = True
except ModuleNotFoundError:
    _HAS_TRUSTSTORE = False

from app.ai.base import AbstractAIProvider, AIResponse, AIProviderError
from app.core.config import get_settings

logger = logging.getLogger(__name__)

# Retry backoff delays (seconds)
RATELIMIT_BACKOFF    = [5, 15, 30]   # 429 Rate limit
SERVER_ERROR_BACKOFF = [1, 2, 4]     # 5xx errors


class GeminiProvider(AbstractAIProvider):
    """
    AI provider using the google-genai v2 SDK (google-genai >= 2.0).
    Usage: from google import genai; client = genai.Client(api_key=...)
    """

    def __init__(self):
        settings = get_settings()
        self.api_key     = settings.GEMINI_API_KEY
        self.model_name  = settings.GEMINI_MODEL
        self.max_retries = settings.AI_MAX_RETRIES

        if not self.api_key:
            logger.warning("GEMINI_API_KEY is not set. AI will not function.")
            self._client = None
            return

        # Use the Windows certificate store. This preserves HTTPS verification
        # while allowing enterprise proxy certificates installed by the user.
        if _HAS_TRUSTSTORE:
            truststore.inject_into_ssl()
        self._client = genai.Client(api_key=self.api_key)
        logger.info("GeminiProvider initialized — model: %s", self.model_name)

    def _build_config(self, system_prompt: str) -> types.GenerateContentConfig:
        return types.GenerateContentConfig(
            system_instruction=system_prompt,
            max_output_tokens=600,
            safety_settings=[
                types.SafetySetting(category="HARM_CATEGORY_HARASSMENT",        threshold="BLOCK_NONE"),
                types.SafetySetting(category="HARM_CATEGORY_HATE_SPEECH",       threshold="BLOCK_NONE"),
                types.SafetySetting(category="HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold="BLOCK_NONE"),
                types.SafetySetting(category="HARM_CATEGORY_DANGEROUS_CONTENT", threshold="BLOCK_NONE"),
            ],
        )

    def _call_generate(self, system_prompt: str, user_prompt: str) -> str:
        """Synchronous Gemini call — executed via asyncio.to_thread."""
        config   = self._build_config(system_prompt)
        response = self._client.models.generate_content(
            model    = self.model_name,
            contents = user_prompt,
            config   = config,
        )
        if not response.text:
            raise AIProviderError("Empty response from Gemini")
        return response.text.strip()

    async def generate(self, system_prompt: str, user_prompt: str) -> AIResponse:
        start_time = time.time()

        if not self._client:
            raise AIProviderError(
                "Gemini API key not configured. Set GEMINI_API_KEY in backend/.env"
            )

        for attempt in range(self.max_retries):
            try:
                text = await asyncio.to_thread(
                    self._call_generate, system_prompt, user_prompt
                )
                latency_ms = int((time.time() - start_time) * 1000)
                logger.info(
                    "Gemini OK — %dms, attempt %d, model=%s, chars=%d",
                    latency_ms, attempt + 1, self.model_name, len(text)
                )
                return AIResponse(
                    text=text,
                    model=self.model_name,
                    latency_ms=latency_ms,
                    tokens_used=None,
                )

            except ClientError as e:
                # 4xx errors — includes rate limits (429) and bad requests (400)
                err_str  = str(e)
                status   = getattr(e, 'status_code', 0) or getattr(e, 'code', 0)
                is_rate  = status == 429 or "quota" in err_str.lower() or "rate" in err_str.lower()
                is_model = "model" in err_str.lower() or "not found" in err_str.lower()

                if is_model:
                    raise AIProviderError(
                        f"Invalid Gemini model: '{self.model_name}'. "
                        f"Use a supported model such as gemini-2.5-flash. "
                        f"Update GEMINI_MODEL in backend/.env."
                    )

                if is_rate:
                    wait = RATELIMIT_BACKOFF[min(attempt, len(RATELIMIT_BACKOFF) - 1)]
                    logger.warning("Rate limit (attempt %d/%d). Waiting %ds.", attempt + 1, self.max_retries, wait)
                    if attempt == self.max_retries - 1:
                        raise AIProviderError("Rate limit exceeded. Please wait and try again.")
                    await asyncio.sleep(wait)
                else:
                    raise AIProviderError(f"Gemini client error: {err_str}")

            except ServerError as e:
                wait = SERVER_ERROR_BACKOFF[min(attempt, len(SERVER_ERROR_BACKOFF) - 1)]
                logger.warning("Gemini server error (attempt %d/%d). Waiting %ds.", attempt + 1, self.max_retries, wait)
                if attempt == self.max_retries - 1:
                    raise AIProviderError("Gemini is temporarily unavailable.")
                await asyncio.sleep(wait)

            except AIProviderError:
                raise

            except OSError as e:
                if "CERTIFICATE_VERIFY_FAILED" in str(e):
                    raise AIProviderError(
                        "Gemini TLS certificate verification failed. Install the organisation "
                        "proxy certificate in the Windows certificate store and restart the backend."
                    ) from e
                raise AIProviderError(f"Gemini network error: {str(e)}") from e

            except Exception as e:
                logger.error("Unexpected Gemini error: %s", str(e), exc_info=True)
                raise AIProviderError(f"Unexpected error: {str(e)}")

        raise AIProviderError("Max retries exceeded")

    async def health_check(self) -> bool:
        if not self._client:
            return False
        try:
            config = types.GenerateContentConfig(max_output_tokens=5)
            resp   = await asyncio.to_thread(
                self._client.models.generate_content,
                model    = self.model_name,
                contents = "Reply: ok",
                config   = config,
            )
            return bool(resp.text)
        except Exception as e:
            logger.warning("Health check failed: %s", str(e))
            return False
