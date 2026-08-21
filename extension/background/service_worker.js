// service_worker.js
// MV3 Service Worker — all state in chrome.storage.session, NO global variables.
// Uses chrome.alarms for periodic tasks (setInterval/setTimeout not reliable in MV3 SW).
import { getApiClient } from '../utils/api_client.js';

/** Default state shape */
const INITIAL_STATE = {
  isActive:             false,
  meetTabId:            null,
  sessionId:            null,
  questionsAnswered:    0,
  pendingQuestions:     [],  // { question, asker, timestamp, messageId }[]
  recentActivity:       [],  // { text, timestamp }[]
  transcriptChunkCount: 0,
  transcriptTotalChars: 0,
  voiceTranscriptLines: 0,   // live voice transcription line counter
  documentsUploaded:    [],  // { name, id, charCount }[]
  backendConnected:     false,
  aiStatus:             'idle',  // 'idle' | 'ready' | 'processing' | 'error'
};

// Service-worker-local guards stop a second DOM mutation from starting another
// request or another Meet post while the original message is still in flight.
const inFlightQuestionIds = new Set();
const postedAnswerIds = new Set();

// ─── Storage helpers ──────────────────────────────────────────────────────────

async function getState() {
  const { appState } = await chrome.storage.session.get('appState');
  return appState ?? { ...INITIAL_STATE };
}

async function setState(next) {
  await chrome.storage.session.set({ appState: next });
  // Broadcast to popup (ignore errors when popup is closed)
  chrome.runtime.sendMessage({ type: 'STATUS_UPDATE', payload: next }).catch(() => {});
  return next;
}

async function updateState(updates) {
  const current = await getState();
  return setState({ ...current, ...updates });
}

async function logActivity(text) {
  const state = await getState();
  const entry = { text, timestamp: Date.now() };
  const recentActivity = [...state.recentActivity, entry].slice(-20);
  // Direct set to avoid double-read
  await chrome.storage.session.set({
    appState: { ...state, recentActivity }
  });
}

async function sendMessageToTabWithRetry(tabId, message, attempts = 5) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (err) {
      lastError = err;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw lastError || new Error('Could not reach Meet tab.');
}

// ─── Alarms ────────────────────────────────────────────────────────────────────

chrome.alarms.create('backendHealthCheck', { periodInMinutes: 0.5 });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'backendHealthCheck') {
    try {
      const api = await getApiClient();
      await api.get('/health');
      await updateState({ backendConnected: true });
    } catch {
      await updateState({ backendConnected: false });
    }
    return;
  }
  if (alarm.name === 'aiStatusRecovery') {
    const state = await getState();
    if (state.aiStatus === 'error') {
      await updateState({ aiStatus: 'ready' });
    }
  }
});

// ─── Tab lifecycle ────────────────────────────────────────────────────────────

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const state = await getState();
  if (state.isActive && state.meetTabId === tabId) {
    await updateState({ isActive: false, meetTabId: null, sessionId: null, aiStatus: 'idle' });
    await logActivity('Meeting tab closed. Assistant stopped.');
  }
});

// ─── Message router ───────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      const result = await handleMessage(message, sender);
      sendResponse(result ?? { success: true });
    } catch (err) {
      console.error('[AI Co-Host SW] Error handling message:', message.type, err);
      sendResponse({ error: err.message ?? 'Unknown error' });
    }
  })();
  return true; // Keep channel open for async sendResponse
});

async function handleMessage(message, sender) {
  switch (message.type) {

    case 'ASSISTANT_START':
      return startAssistant();

    case 'ASSISTANT_STOP':
      return stopAssistant();

    case 'GET_STATUS':
      return getState();

    case 'TRANSCRIPT_UPDATE': {
      const state = await getState();
      if (!state.isActive) return null;
      await handleTranscript(message.payload, state);
      // Increment voice/transcript lines counter for every caption chunk received
      await updateState({ voiceTranscriptLines: (state.voiceTranscriptLines ?? 0) + 1 });
      return { success: true };
    }

    case 'VOICE_TRANSCRIPT_CHUNK': {
      const state = await getState();
      if (!state.isActive) return null;
      const { text, timestamp } = message.payload;
      await handleTranscript({ chunk: text, speaker: null, timestamp }, state);
      await updateState({ voiceTranscriptLines: (state.voiceTranscriptLines ?? 0) + 1 });
      return { success: true };
    }

    case 'VOICE_HEARTBEAT': {
      // Mic is active but in silence — keep counter ticking so UI confirms it's working
      const state = await getState();
      if (!state.isActive) return null;
      if (message.payload?.isRunning) {
        await updateState({ voiceTranscriptLines: (state.voiceTranscriptLines ?? 0) + 1 });
      }
      return { success: true };
    }

    case 'VOICE_BLOCKED': {
      // Meet owns the mic — voice transcription unavailable, CC captions will be used instead
      await logActivity('Voice mic blocked by Meet — using CC captions for transcript.');
      return { success: true };
    }

    case 'QUESTION_DETECTED': {
      const state = await getState();
      if (!state.isActive) return null;
      // Fire-and-forget so content script isn't blocked waiting for AI response
      handleQuestion(message.payload, state).catch((err) =>
        console.error('[AI Co-Host SW] handleQuestion error:', err)
      );
      return { success: true, queued: true };
    }

    case 'DOCUMENT_UPLOADED': {
      const state = await getState();
      const docs = [...state.documentsUploaded, message.payload];
      await updateState({ documentsUploaded: docs });
      await logActivity(`Document uploaded: ${message.payload.name}`);
      return { success: true };
    }

    // ── FIX: paths must NOT include /api/v1/ — api_client uses backend base URL directly
    case 'CLEAR_DOCUMENTS': {
      try {
        const api = await getApiClient();
        await api.delete('/documents/clear');           // ✅ no /api/v1/ prefix — client adds it
        await updateState({ documentsUploaded: [] });
        await logActivity('All documents cleared.');
        return { success: true };
      } catch (err) {
        throw new Error(`Failed to clear documents: ${err.message}`);
      }
    }

    case 'REMOVE_DOCUMENT': {
      // Remove a single document by id from both SW state and backend isn't needed
      // (backend has no per-document delete in v1 — just remove from SW state tracking)
      const state = await getState();
      const remaining = state.documentsUploaded.filter(d => d.id !== message.payload?.id);
      await updateState({ documentsUploaded: remaining });
      await logActivity(`Document removed from list.`);
      return { success: true };
    }

    case 'RESET_MEETING': {
      try {
        const api = await getApiClient();
        await api.post('/meeting/reset');               // ✅ no /api/v1/ prefix
      } catch { /* ignore if backend unreachable */ }
      await setState({ ...INITIAL_STATE });
      return { success: true };
    }

    default:
      console.warn('[AI Co-Host SW] Unknown message type:', message.type);
      return null;
  }
}

// ─── Assistant lifecycle ──────────────────────────────────────────────────────

async function startAssistant() {
  const activeMeetTabs = await chrome.tabs.query({
    active: true,
    currentWindow: true,
    url: 'https://meet.google.com/*',
  });
  const meetTabs = activeMeetTabs.length
    ? activeMeetTabs
    : await chrome.tabs.query({ url: 'https://meet.google.com/*' });
  if (meetTabs.length === 0) {
    throw new Error('No active Google Meet tab found. Open a Google Meet first.');
  }

  const meetTab   = meetTabs[0];
  const sessionId = `session_${Date.now()}`;

  await updateState({
    isActive:             true,
    meetTabId:            meetTab.id,
    sessionId,
    aiStatus:             'ready',
    questionsAnswered:    0,
    pendingQuestions:     [],
    transcriptChunkCount: 0,
    transcriptTotalChars: 0,
  });

  // Signal content script to begin monitoring
  try {
    const startResult = await sendMessageToTabWithRetry(meetTab.id, { type: 'START_WATCHING' });
    if (startResult?.error) throw new Error(startResult.error);
  } catch (err) {
    await updateState({ isActive: false, aiStatus: 'error' });
    await logActivity(`Could not start Meet monitor: ${err.message}`);
    throw new Error(`Could not start Meet monitor. Refresh the Meet tab and try again. ${err.message}`);
  }

  await logActivity('Assistant started.');

  // Immediate backend health check
  try {
    const api = await getApiClient();
    await api.get('/health');
    await updateState({ backendConnected: true });
  } catch {
    await updateState({ backendConnected: false });
  }

  return { success: true };
}

async function stopAssistant() {
  const state = await getState();

  if (state.meetTabId) {
    chrome.tabs.sendMessage(state.meetTabId, { type: 'STOP_WATCHING' }).catch(() => {});
  }

  try {
    const api = await getApiClient();
    await api.post('/meeting/reset');                   // ✅ no /api/v1/ prefix
  } catch { /* ignore */ }

  await updateState({ isActive: false, meetTabId: null, aiStatus: 'idle' });
  await logActivity('Assistant stopped.');
  return { success: true };
}

// ─── Transcript handling ──────────────────────────────────────────────────────

async function handleTranscript(payload, state) {
  try {
    const api = await getApiClient();
    await api.post('/transcript/update', payload);      // ✅ no /api/v1/ prefix
    await updateState({
      transcriptChunkCount: state.transcriptChunkCount + 1,
      transcriptTotalChars: state.transcriptTotalChars + (payload.chunk?.length ?? 0),
    });
  } catch (err) {
    console.error('[AI Co-Host SW] Transcript update failed:', err.message);
  }
}

// ─── Question handling ────────────────────────────────────────────────────────

async function handleQuestion(payload, state) {
  const messageId = payload.messageId;
  if (!messageId || inFlightQuestionIds.has(messageId) || postedAnswerIds.has(messageId)) {
    return;
  }
  inFlightQuestionIds.add(messageId);

  // Add to pending immediately for UI feedback
  const newPending = [...state.pendingQuestions, {
    question:  payload.question,
    asker:     payload.asker,
    timestamp: payload.timestamp,
    messageId: payload.messageId,
  }];
  await updateState({ pendingQuestions: newPending, aiStatus: 'processing' });
  await logActivity(`Question from ${payload.asker}: "${payload.question.slice(0, 50)}"`);

  const removePendingQuestion = async () => {
    const latestState = await getState();
    const filteredPending = latestState.pendingQuestions.filter(
      (q) => q.messageId !== payload.messageId
    );
    await updateState({
      pendingQuestions: filteredPending,
      aiStatus: 'ready',
    });
    return latestState;
  };

  try {
    const api    = await getApiClient();
    const result = await api.post('/questions/ask', {  // ✅ no /api/v1/ prefix
      question:  payload.question,
      asker:     payload.asker,
      timestamp: payload.timestamp,
      message_id: messageId,
    });

    if (result?.answer) {
      // Deliver answer back to the Meet tab's content script
      const freshState = await getState();
      if (freshState.meetTabId && !postedAnswerIds.has(messageId)) {
        postedAnswerIds.add(messageId);
        await sendMessageToTabWithRetry(freshState.meetTabId, {
          type:    'ANSWER_RECEIVED',
          payload: {
            answer:      result.answer,
            questionId:  payload.messageId,
            wasAnswered: result.was_answered,
            wasCached:   result.was_cached,
          },
        });
      }

      // Remove from pending, increment counter
      const latestState = await removePendingQuestion();
      await updateState({
        questionsAnswered: latestState.questionsAnswered + 1,
      });
      await logActivity(`Answered: "${payload.question.slice(0, 40)}"`);
    } else {
      await removePendingQuestion();
    }

  } catch (err) {
    console.error('[AI Co-Host SW] Question handling failed:', err.message);
    const latestState = await removePendingQuestion();
    if (latestState.meetTabId && !postedAnswerIds.has(messageId)) {
      postedAnswerIds.add(messageId);
      sendMessageToTabWithRetry(latestState.meetTabId, {
        type: 'ANSWER_RECEIVED',
        payload: {
          answer: `AI service is not ready: ${err.message}`,
          questionId: payload.messageId,
          wasAnswered: false,
          wasCached: false,
        },
      }).catch(() => {});
    }
    await updateState({ aiStatus: 'error' });
    chrome.alarms.create('aiStatusRecovery', { delayInMinutes: 0.05 });
  } finally {
    inFlightQuestionIds.delete(messageId);
  }
}
