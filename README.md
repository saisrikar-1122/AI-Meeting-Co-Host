# AI Meeting Co-Host

An AI-powered Chrome Extension that acts as an intelligent co-host for Google Meet sessions.
During large meetings, the extension automatically monitors the chat, detects participant questions,
searches your uploaded meeting documents and live transcript, and replies inside the meeting chat
— all within approximately three seconds.

---

## Project Structure

```
meeting-ai-project/
├── backend/                    # FastAPI Python backend
│   ├── app/
│   │   ├── main.py             # Application entry point
│   │   ├── core/               # Config, logging
│   │   ├── api/                # Route handlers
│   │   ├── services/           # Business logic (storage abstractions)
│   │   ├── document_processor/ # PDF, DOCX, PPTX, TXT parsers
│   │   ├── ai/                 # AI provider abstraction + Gemini impl
│   │   └── models/             # Pydantic schemas
│   ├── requirements.txt
│   ├── .env.example
│   └── README.md
│
└── extension/                  # Chrome Extension (Manifest V3)
    ├── manifest.json
    ├── popup/                  # Extension popup UI
    ├── background/             # Service worker
    ├── content/                # Google Meet injected scripts
    ├── utils/                  # Shared utilities
    ├── setup/                  # First-run onboarding page
    ├── settings/               # Settings page
    └── icons/                  # Extension icons (16, 48, 128px)
```

---

## Quick Start

### 1. Deploy the Backend

See `backend/README.md` for full deployment guides (Render, Railway, Fly.io, Google Cloud Run, AWS, Azure).

**Local development:**
```bash
cd backend
pip install -r requirements.txt
cp .env.example .env
# Edit .env: set GEMINI_API_KEY
uvicorn app.main:app --reload --port 8000
```

### 2. Generate Extension Icons

```bash
cd extension
npm install canvas
node create_icons.js
```

### 3. Load the Extension

1. Open Chrome → `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** → select the `extension/` folder
4. The extension icon appears in your toolbar

### 4. Configure the Extension

1. Click the extension icon
2. You'll see the **Setup Wizard** (first run only)
3. Enter your deployed backend URL (e.g., `https://your-app.onrender.com`)
4. Click **Test Connection** — you should see ✅
5. Click **Finish Setup**

### 5. Use in a Meeting

1. Open Google Meet and start your meeting
2. Click the extension icon → **Upload Documents** (PDF, DOCX, PPTX, TXT, MD)
3. Click **Start Assistant**
4. When participants ask questions in chat, the AI will answer automatically

---

## How It Works

```
Participant asks question in chat
         │
         ▼
Content Script (chat_monitor.js)
Detects question via NLP heuristics
         │
         ▼
Service Worker
Deduplication check → skip if already answered
         │
         ▼
Backend: POST /questions/ask
1. Check answer cache (avoid duplicate LLM calls)
2. Build context: documents + transcript window
3. Call Gemini API with grounded prompt
4. Return answer (or fallback if not found)
         │
         ▼
Content Script (chat_poster.js)
Posts "[AI Co-Host]: <answer>" in Meet chat
```

---

## Key Design Decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| Session storage | In-memory | Fast, simple for V1; abstracted for easy DB swap |
| AI provider | Google Gemini | Abstracted behind interface; swap to OpenAI/Claude easily |
| Transcript source | Google Meet DOM captions | No Web Speech API; more reliable |
| Duplicate detection | Normalized text similarity | Avoids charging LLM for same question twice |
| Backend URL | User-configured | No hardcoded URLs; deploy anywhere |

---

## License

MIT
