# AI Meeting Co-Host — Backend

FastAPI backend that powers the AI Meeting Co-Host Chrome Extension.  
It processes documents, accumulates meeting transcripts, and answers participant questions using Google Gemini.

---

## Architecture

```
backend/
├── app/
│   ├── main.py                    # FastAPI app, CORS, middleware, lifespan
│   ├── core/
│   │   ├── config.py              # pydantic-settings — all env vars
│   │   └── logging_config.py      # structured logging setup
│   ├── api/
│   │   ├── router.py              # mounts all sub-routers at /api/v1
│   │   └── routes/
│   │       ├── health.py          # GET /api/v1/health
│   │       ├── documents.py       # POST /upload, DELETE /clear, GET /list
│   │       ├── transcript.py      # POST /update, DELETE /reset, GET /summary
│   │       ├── questions.py       # POST /ask, GET /pending, GET /answered
│   │       └── meeting.py         # GET /status, POST /reset
│   ├── services/
│   │   ├── document_store.py      # In-memory document store (swappable)
│   │   ├── transcript_store.py    # Rolling transcript buffer (swappable)
│   │   └── question_store.py      # Q&A store + dedup cache (swappable)
│   ├── document_processor/
│   │   ├── __init__.py            # get_parser() factory
│   │   ├── base.py                # AbstractDocumentParser ABC
│   │   ├── pdf_parser.py          # pypdf
│   │   ├── docx_parser.py         # python-docx
│   │   ├── pptx_parser.py         # python-pptx
│   │   └── text_parser.py         # TXT / Markdown + chardet
│   ├── ai/
│   │   ├── base.py                # AbstractAIProvider, AIResponse, AIProviderError
│   │   ├── gemini_provider.py     # Google Gemini implementation
│   │   ├── engine.py              # AIEngine — orchestrates dedup + LLM calls
│   │   └── prompts.py             # System prompt + user prompt builder
│   └── models/
│       └── schemas.py             # All Pydantic v2 request/response models
├── requirements.txt
├── .env.example
└── README.md                      # ← you are here
```

---

## Quick Start

### 1 — Clone and enter the backend directory

```bash
cd c:/66cn/meeting-ai-project/backend
```

### 2 — Create a virtual environment

```bash
python -m venv venv
# Windows
venv\Scripts\activate
# macOS / Linux
source venv/bin/activate
```

### 3 — Install dependencies

```bash
pip install -r requirements.txt
```

### 4 — Configure environment variables

```bash
copy .env.example .env      # Windows
# cp .env.example .env      # macOS / Linux
```

Then edit `.env` and fill in your Gemini API key:

```env
GEMINI_API_KEY=AIza...your-key-here
```

Get a free Gemini API key at [https://aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey)

### 5 — Run the development server

```bash
uvicorn app.main:app --reload --port 8000
```

Visit [http://localhost:8000/docs](http://localhost:8000/docs) to explore the interactive API.

---

## Environment Variables

| Variable                | Default                | Description                                     |
|-------------------------|------------------------|-------------------------------------------------|
| `GEMINI_API_KEY`        | *(required)*           | Google Gemini API key                           |
| `GEMINI_MODEL`          | `gemini-3.6-flash` | Gemini model name                               |
| `BACKEND_CORS_ORIGINS`  | `["*"]`                | Allowed CORS origins (JSON array or `*`)        |
| `LOG_LEVEL`             | `INFO`                 | Python logging level                            |
| `MAX_CONTEXT_TOKENS`    | `8000`                 | Approximate token budget for context window     |
| `MAX_TRANSCRIPT_CHARS`  | `20000`                | Max chars sent to LLM from transcript           |
| `ANSWER_CACHE_SIZE`     | `50`                   | Number of recent Q&A pairs cached for dedup     |
| `SIMILARITY_THRESHOLD`  | `0.85`                 | Similarity ratio for question dedup (0.0–1.0)   |
| `AI_REQUEST_TIMEOUT`    | `30`                   | Seconds before Gemini request times out         |
| `AI_MAX_RETRIES`        | `3`                    | Retry attempts on Gemini errors                 |
| `APP_VERSION`           | `1.0.0`                | Shown in health endpoint and response headers   |

---

## API Reference

All endpoints are prefixed with `/api/v1`.  
A convenience health endpoint is also available at the root level.

### Health

| Method | Path             | Description                        |
|--------|------------------|------------------------------------|
| `GET`  | `/health`        | Root health check (quick)          |
| `GET`  | `/api/v1/health` | Versioned health check with uptime |

**Response:**
```json
{
  "status": "ok",
  "version": "1.0.0",
  "uptime_seconds": 42.3,
  "timestamp": 1720000000.0
}
```

---

### Documents

| Method   | Path                        | Description              |
|----------|-----------------------------|--------------------------|
| `POST`   | `/api/v1/documents/upload`  | Upload a document file   |
| `DELETE` | `/api/v1/documents/clear`   | Clear all documents       |
| `GET`    | `/api/v1/documents/list`    | List uploaded documents  |

**Upload example (curl):**
```bash
curl -X POST http://localhost:8000/api/v1/documents/upload \
  -F "file=@presentation.pdf"
```

**Supported formats:** `.pdf`, `.docx`, `.pptx`, `.txt`, `.md`

---

### Transcript

| Method   | Path                          | Description                    |
|----------|-------------------------------|--------------------------------|
| `POST`   | `/api/v1/transcript/update`   | Append a transcript chunk      |
| `DELETE` | `/api/v1/transcript/reset`    | Clear the transcript buffer    |
| `GET`    | `/api/v1/transcript/summary`  | Get transcript stats           |

**Update body:**
```json
{
  "chunk": "Let's review the Q3 targets.",
  "speaker": "Alice",
  "timestamp": "2024-01-15T10:05:00Z"
}
```

---

### Questions

| Method | Path                        | Description                    |
|--------|-----------------------------|--------------------------------|
| `POST` | `/api/v1/questions/ask`     | Ask a question, get AI answer  |
| `GET`  | `/api/v1/questions/pending` | List unanswered questions      |
| `GET`  | `/api/v1/questions/answered`| List recent answered questions |

**Ask body:**
```json
{
  "question": "What is the Q3 revenue target?",
  "asker": "Bob Chen",
  "timestamp": "2024-01-15T10:07:30Z"
}
```

**Ask response:**
```json
{
  "answer": "The Q3 revenue target is $2.4M as outlined on slide 7.",
  "was_answered": true,
  "was_cached": false,
  "question_id": "uuid-here",
  "latency_ms": 1240
}
```

> **Anti-hallucination guarantee:** If the answer is not found in uploaded documents or the transcript, the AI returns:  
> *"I couldn't find this information in the uploaded documents or meeting discussion. Please ask the host to answer it directly."*

---

### Meeting

| Method | Path                   | Description                     |
|--------|------------------------|---------------------------------|
| `GET`  | `/api/v1/meeting/status` | Full meeting state snapshot   |
| `POST` | `/api/v1/meeting/reset`  | Reset all meeting data         |

---

## Deployment

### Render (Free tier available)

1. Create a new **Web Service** on [render.com](https://render.com)
2. Connect your GitHub repository
3. Set **Root Directory** to `backend`
4. Set **Build Command**: `pip install -r requirements.txt`
5. Set **Start Command**: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
6. Add environment variables in the Render dashboard

### Railway

```bash
railway init
railway up
railway variables set GEMINI_API_KEY=your-key
```

### Fly.io

```bash
fly launch
fly secrets set GEMINI_API_KEY=your-key
fly deploy
```

### Google Cloud Run

```bash
gcloud run deploy ai-meeting-cohost \
  --source . \
  --region us-central1 \
  --set-env-vars GEMINI_API_KEY=your-key \
  --allow-unauthenticated
```

---

## Design Notes

### Storage abstraction

All three stores (`document_store`, `transcript_store`, `question_store`) are currently in-memory singletons.  
They implement `Protocol` interfaces (`AbstractDocumentStore`, `AbstractTranscriptStore`, `AbstractQuestionStore`) so they can be swapped for PostgreSQL, Redis, or any other persistence layer without changing the route handlers.

### AI provider abstraction

`AbstractAIProvider` in `app/ai/base.py` defines the contract.  
`GeminiProvider` is the default implementation.  
To add OpenAI or a local model: implement `AbstractAIProvider` and swap the provider in `AIEngine`.

### Question deduplication

Before calling the LLM, `InMemoryQuestionStore.find_similar()`:
1. Normalizes question text (lowercase, strip punctuation)
2. Checks exact match in the LRU answer cache
3. Computes `difflib.SequenceMatcher` ratio for fuzzy match
4. Returns the cached answer if similarity ≥ `SIMILARITY_THRESHOLD`

This prevents duplicate LLM calls when multiple participants ask essentially the same question.
