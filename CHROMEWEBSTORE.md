# Chrome Web Store Listing — AI Meeting Co-Host

**Last Updated:** 2026-08-05
**Extension Version:** 1.0.0
**Status:** Pre-submission

---

## Store Listing Metadata

### Name
AI Meeting Co-Host

### Short Description (132 chars max)
AI-powered assistant that automatically answers participant questions in Google Meet using your uploaded meeting documents.

### Full Description

**Transform your Google Meet sessions with an intelligent AI co-host.**

During large online meetings, hosts struggle to answer every question in the chat while simultaneously presenting. AI Meeting Co-Host solves this by automatically monitoring the meeting chat, understanding participant questions, and replying with accurate answers sourced exclusively from your uploaded meeting documents and live transcript.

**How it works:**
Before your meeting, upload your documents (PDF, DOCX, PPTX, TXT, or Markdown). Once your meeting begins, activate the assistant. When a participant asks a question in the chat, the AI will detect it, search your documents and live transcript, and post a concise, accurate answer — all within seconds.

**Key Features:**
- Automatic question detection using natural language understanding
- Answers sourced only from your documents — no hallucinations, no guessing
- Supports PDF, Word, PowerPoint, TXT, and Markdown documents
- Live meeting transcript monitoring via Google Meet captions
- Professional answers posted directly in meeting chat
- Pending questions dashboard for questions the AI couldn't answer
- Works for any number of participants — only the host needs the extension
- Dark and light mode interface
- Connect to your own deployed backend for full privacy control

**Who is this for?**
- Webinar hosts and educators with 50-500+ attendees
- Corporate trainers running large onboarding sessions
- Conference organizers managing Q&A sessions
- Product managers running large demos

**Privacy:** All document processing happens on your own deployed backend. No data is sent to third-party services except the AI provider you configure. The extension stores no participant data persistently.

---

## Category
Productivity

## Language
English

---

## Permissions Justifications

### `storage`
**Required to:** Save the backend URL and user preferences (dark/light mode, settings) locally in the browser. Also used to maintain the assistant's active session state between service worker restarts.

### `tabs`
**Required to:** Read the URL of the active tab to determine when the user is on a Google Meet page (`meet.google.com`), and to send messages to the content script running in the Meet tab.

### `scripting`
**Required to:** Inject the content scripts (`caption_observer.js`, `chat_monitor.js`, `chat_poster.js`) into the active Google Meet tab when the assistant is started by the host.

### `notifications`
**Required to:** Notify the host when the AI cannot answer a participant question, so they can respond manually.

### `activeTab`
**Required to:** Access the currently active Google Meet tab when the host clicks "Start Assistant" in the popup, in order to begin monitoring the meeting.

### Host Permission: `https://meet.google.com/*`
**Required to:** Inject content scripts specifically into Google Meet pages. The extension only activates on `meet.google.com` URLs and does not access any other websites.

---

## Privacy & Data Use

### Data Collected
- **Backend URL:** Stored locally in `chrome.storage.local`. Never transmitted anywhere.
- **User preferences:** Theme choice, stored in `chrome.storage.local`. Never transmitted.
- **Meeting session state:** Stored in `chrome.storage.session` (cleared when browser closes). Includes assistant status, question counts, and recent activity log.

### Data NOT Collected
- No participant names or identifiable information stored persistently
- No meeting recordings
- No chat message history stored beyond the current session
- No analytics or telemetry

### Third-Party Services
- **Google Gemini API:** Meeting questions and document excerpts are sent to Gemini for answer generation. This is configured and controlled entirely by the host who deploys the backend.
- **Backend server:** All document text and transcript excerpts are sent to the host's own deployed backend server.

### Data Retention
All session data is cleared when the browser is closed or when the host clicks "Stop Assistant". No data persists across meetings.

---

## Screenshots Needed (1280×800 or 640×400)

1. **Popup Dashboard** — Show the main popup with meeting active, documents uploaded, questions answered counter
2. **Setup Wizard** — Show the first-run backend URL configuration screen
3. **Meeting Chat** — Show AI replies appearing in Google Meet chat (with sample Q&A)
4. **Document Upload** — Show the file upload interface with multiple documents listed
5. **Pending Questions** — Show the pending questions panel in the popup

---

## Version History

| Version | Date | Summary |
|---------|------|---------|
| 1.0.0 | 2026-08-05 | Initial release. Document upload, live transcript monitoring, automatic chat Q&A, dark/light mode, guided setup wizard. |

---

## Store Assets Checklist

- [ ] Icon 16x16 PNG (icons/icon-16.png)
- [ ] Icon 48x48 PNG (icons/icon-48.png)
- [ ] Icon 128x128 PNG (icons/icon-128.png)
- [ ] Store icon 128x128 PNG (separate, for store listing)
- [ ] Screenshot 1 (popup dashboard)
- [ ] Screenshot 2 (setup wizard)
- [ ] Screenshot 3 (meeting chat with AI replies)
- [ ] Screenshot 4 (document upload)
- [ ] Screenshot 5 (pending questions)
- [ ] Privacy policy URL (must be live)
- [ ] ZIP file excluding: `.git/`, `node_modules/`, `.env`, `CHROMEWEBSTORE.md`, `create_icons.js`

---

## Pre-Publish Checklist

- [ ] All icon files exist at correct dimensions
- [ ] No `eval()`, no inline scripts, no `background.scripts` (V2)
- [ ] `manifest_version: 3` confirmed
- [ ] All permissions have specific justifications above
- [ ] Privacy policy URL is live
- [ ] Extension tested in Chrome stable, Edge, Brave
- [ ] No console errors in service worker or popup
- [ ] Extension ID stabilized with `key` field (for OAuth if added later)
- [ ] Version bumped in `manifest.json`
- [ ] ZIP created without excluded files

---

## ZIP Packaging Command

```bash
# From project root
cd extension
zip -r ../ai-meeting-co-host-v1.0.0.zip . \
  --exclude "*.git*" \
  --exclude "node_modules/*" \
  --exclude "*.env" \
  --exclude "create_icons.js" \
  --exclude "package*.json"
```

**Windows (PowerShell):**
```powershell
cd extension
Compress-Archive -Path * -DestinationPath ..\ai-meeting-co-host-v1.0.0.zip
```
