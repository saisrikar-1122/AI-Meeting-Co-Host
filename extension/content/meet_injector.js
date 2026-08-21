// meet_injector.js
// Main coordinator script injected into Google Meet pages.
// Coordinates CaptionObserver, ChatMonitor, and ChatPoster.
// Content scripts share state via window.MeetAI namespace.

(function () {
  'use strict';

  // Google Meet DOM selector constants — kept here for easy updates when Meet changes its DOM
  const CONSTANTS = {
    CAPTION_CONTAINERS: [
      '[jsname="tgaKEf"]',
      '.a4cQT',
      '[data-self-name] + div',
    ],
    CHAT_CONTAINERS: [
      '[data-message-id]',
      '.GDhqjd',
      '[jsname="r4nke"]',
    ],
    CHAT_INPUTS: [
      '[jsname="msOwHf"]',
      'textarea[aria-label*="message" i]',
      '[contenteditable="true"][aria-label*="message" i]',
      '[contenteditable="true"][data-tab="10"]',
      '.z8mWKe textarea',
    ],
    MEET_READY_SELECTOR: '[data-call-ended]',
    POLL_INTERVAL_MS: 500,
    MAX_POLL_ATTEMPTS: 40, // 20 seconds
  };

  // Expose namespace immediately so other content scripts can write to it
  window.MeetAI = window.MeetAI || {};
  window.MeetAI.CONSTANTS = CONSTANTS;

  let coordinator = null;

  /**
   * Polls until all required classes/instances are available on window.MeetAI,
   * meaning the other content scripts have loaded.
   */
  function waitForDependencies(callback, attempts = 0) {
    const ready =
      window.MeetAI.CaptionObserver &&
      window.MeetAI.ChatMonitor &&
      window.MeetAI.ChatPoster &&
      window.MeetAI.VoiceTranscriber;

    if (ready) {
      callback();
    } else if (attempts < CONSTANTS.MAX_POLL_ATTEMPTS) {
      setTimeout(() => waitForDependencies(callback, attempts + 1), CONSTANTS.POLL_INTERVAL_MS);
    } else {
      console.error('[AI Co-Host] Timed out waiting for content script dependencies.');
    }
  }

  /**
   * Polls until the Google Meet call UI is visible in the DOM.
   */
  function waitForMeetUI(callback, attempts = 0) {
    // Meet shows a grid of participants or a waiting room; look for the call container
    const callPresent =
      document.querySelector('[data-call-ended]') !== null ||
      document.querySelector('[jsname="HlFzId"]') !== null ||
      document.querySelector('.crqnQb') !== null ||
      document.querySelector('[data-allocation-index]') !== null;

    if (callPresent) {
      callback();
    } else if (attempts < CONSTANTS.MAX_POLL_ATTEMPTS) {
      setTimeout(() => waitForMeetUI(callback, attempts + 1), CONSTANTS.POLL_INTERVAL_MS);
    } else {
      // Fallback: initialize anyway after timeout; observers will self-retry
      console.warn('[AI Co-Host] Meet UI not detected; initializing anyway.');
      callback();
    }
  }

  class MeetCoordinator {
    constructor() {
      this.isWatching      = false;
      this.captionObserver = new window.MeetAI.CaptionObserver();
      this.chatMonitor     = new window.MeetAI.ChatMonitor();
      this.chatPoster      = new window.MeetAI.ChatPoster();
      this.voiceTranscriber = new window.MeetAI.VoiceTranscriber();

      this._setupMessageListener();
    }

    _setupMessageListener() {
      chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        switch (message.type) {
          case 'START_WATCHING':
            this.start()
              .then((result) => sendResponse(result))
              .catch((error) => sendResponse({ success: false, error: error.message }));
            return true;

          case 'STOP_WATCHING':
            this.stop();
            sendResponse({ success: true });
            break;

          case 'ANSWER_RECEIVED':
            if (this.isWatching && message.payload?.answer) {
              const formatted = `[AI Co-Host]: ${message.payload.answer}`;
              this.chatPoster.post(formatted)
                .then((posted) => {
                  if (!posted) console.warn('[AI Co-Host] Reply was not delivered to Meet chat.');
                })
                .catch((err) => console.error('[AI Co-Host] Failed to post answer:', err));
            }
            sendResponse({ success: true });
            break;

          default:
            break;
        }
        return false; // No async work in this listener
      });
    }

    async start() {
      if (this.isWatching) return { success: true, alreadyWatching: true };
      this.isWatching = true;
      console.log('[AI Co-Host] Starting observers…');
      await this.chatPoster._ensureChatOpen();
      this.captionObserver.start();
      this.chatMonitor.start();
      this.voiceTranscriber.start();   // ← live voice transcription
      return { success: true };
    }

    stop() {
      if (!this.isWatching) return;
      this.isWatching = false;
      console.log('[AI Co-Host] Stopping observers…');
      this.captionObserver.stop();
      this.chatMonitor.stop();
      this.voiceTranscriber.stop();    // ← stop live voice transcription
    }
  }

  // ── SPA navigation handler ────────────────────────────────────────────────
  // Google Meet is a SPA; watch for URL changes to reset coordinator on new meetings
  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      console.log('[AI Co-Host] URL changed, re-initializing…');
      if (coordinator) {
        coordinator.stop();
        coordinator = null;
      }
      // Re-init after the new page's DOM settles
      setTimeout(() => initCoordinator(), 2000);
    }
  }).observe(document.body, { subtree: true, childList: true });

  // ── Initialization ────────────────────────────────────────────────────────
  function initCoordinator() {
    waitForMeetUI(() => {
      waitForDependencies(() => {
        coordinator = new MeetCoordinator();
        window.MeetAI.coordinator = coordinator;
        console.log('[AI Co-Host] Coordinator initialized and ready.');
      });
    });
  }

  initCoordinator();
})();
