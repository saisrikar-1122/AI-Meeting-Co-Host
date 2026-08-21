// caption_observer.js
// Monitors Google Meet's live closed captions and forwards transcript
// chunks to the backend via the Service Worker.
//
// Strategy: TWO parallel approaches so at least one works:
//  1. CC-button state watcher (original): watches aria-pressed on the CC button
//  2. Direct polling fallback: every 2s, blindly scan DOM for any caption text
//     regardless of button state. This handles cases where the button selector
//     doesn't match Meet's current DOM layout.

'use strict';

const DEBOUNCE_MS   = 800;  // Wait for caption text to settle before sending
const POLL_MS       = 2000; // Fallback polling interval

class CaptionObserver {
  constructor() {
    this._captionObserver  = null;  // MutationObserver on caption container
    this._buttonObserver   = null;  // MutationObserver watching CC button state
    this._bodyObserver     = null;  // Body observer while waiting for CC button
    this._pollTimer        = null;  // Fallback polling timer
    this._debounceId       = null;
    this._lastSentText     = '';
    this._active           = false; // True when CC is on and we're observing
  }

  // ── All known caption container selectors (expand as Meet updates its DOM) ──

  _findCaptionContainer() {
    const candidates = [
      // Current Meet selectors (2024–2026)
      '[jsname="tgaKEf"]',
      '[jsname="Y8vb1c"]',
      '[jsname="jFdXAf"]',
      '[aria-label="Captions"]',
      '[aria-label="Live captions"]',
      '[aria-label="Caption text"]',
      // Class-based selectors
      '.a4cQT',
      '.iOzk7',
      '.TBMuR',
      '.CNusmb',
      '.KcIKyf',
      '.VbkSUe',
      // Generic fallback
      'div[class*="caption"]:not([class*="button"])',
      'div[class*="Caption"]:not([class*="button"])',
    ];
    for (const sel of candidates) {
      try {
        const el = document.querySelector(sel);
        if (el && el.textContent && el.textContent.trim().length > 3) {
          return el;
        }
      } catch (_) {}
    }
    // Last resort: find any element with live caption role
    const liveEl = document.querySelector('[aria-live="polite"]:not([aria-label*="notification" i]):not([role="status"])');
    if (liveEl && liveEl.textContent && liveEl.textContent.trim().length > 5) {
      return liveEl;
    }
    return null;
  }

  // ── Find the CC (captions) toggle button ────────────────────────────────────

  _findCCButton() {
    const candidates = [
      'button[aria-label*="captions" i]',
      'button[aria-label*="caption" i]',
      'button[aria-label*="subtitle" i]',
      'button[data-tooltip*="captions" i]',
      '[jsname="r8qRAd"]',
      '[jsname="BOHaR"]',
      '[jsname="Qx7uuf"]',
      // aria-label pattern match
      'button[aria-label="Turn on captions (c)"]',
      'button[aria-label="Turn off captions (c)"]',
    ];
    for (const sel of candidates) {
      try {
        const el = document.querySelector(sel);
        if (el) return el;
      } catch (_) {}
    }
    return null;
  }

  _isCCEnabled(button) {
    if (!button) return false;
    return (
      button.getAttribute('aria-pressed') === 'true' ||
      button.getAttribute('aria-checked') === 'true' ||
      button.classList.contains('VYBDae-Bz112c-LgbsSe') ||
      button.classList.contains('r4nke') ||
      // Check aria-label for "Turn off" (means CC is currently ON)
      (button.getAttribute('aria-label') || '').toLowerCase().includes('turn off')
    );
  }

  // ── Text extraction ─────────────────────────────────────────────────────────

  _extractText(container) {
    // Try specific caption text nodes first
    for (const sel of [
      '.a4cQT', '[jsname="tgaKEf"] span', 'span[class*="caption"]',
      '[jsname="tgaKEf"]', '.VbkSUe', '.KcIKyf span',
    ]) {
      const spans = container.querySelectorAll(sel);
      if (spans.length > 0) {
        return Array.from(spans).map(s => s.textContent).join(' ').trim();
      }
    }
    return container.textContent?.trim() || '';
  }

  _extractSpeaker(container) {
    for (const sel of ['.zs7s8d', '[jsname="B6GDeI"]', '[data-self-name]', '[class*="speaker"]', '.b9uvne']) {
      const el = container.querySelector(sel);
      if (el?.textContent?.trim()) return el.textContent.trim();
    }
    return 'Speaker';
  }

  // ── Send caption text to backend ────────────────────────────────────────────

  _sendCaption(text, speaker) {
    if (!text || text === this._lastSentText) return;
    if (text.length < 8) return; // Skip very short fragments

    this._lastSentText = text;

    try {
      chrome.runtime.sendMessage({
        type: 'TRANSCRIPT_UPDATE',
        payload: { chunk: text, speaker, timestamp: new Date().toISOString() },
      });
    } catch (_) {}
  }

  // ── Caption MutationObserver ─────────────────────────────────────────────────

  _startCaptionObserver(container) {
    if (this._captionObserver) this._captionObserver.disconnect();

    this._captionObserver = new MutationObserver(() => {
      if (this._debounceId) clearTimeout(this._debounceId);
      this._debounceId = setTimeout(() => {
        const text    = this._extractText(container);
        const speaker = this._extractSpeaker(container);
        this._sendCaption(text, speaker);
      }, DEBOUNCE_MS);
    });
    this._captionObserver.observe(container, { childList: true, subtree: true, characterData: true });
    this._active = true;
    console.log('[AI Co-Host] Caption observer started (mutation-based).');

    // Also send current text immediately
    const text    = this._extractText(container);
    const speaker = this._extractSpeaker(container);
    this._sendCaption(text, speaker);
  }

  _stopCaptionObserver() {
    if (this._captionObserver) {
      this._captionObserver.disconnect();
      this._captionObserver = null;
    }
    if (this._debounceId) {
      clearTimeout(this._debounceId);
      this._debounceId = null;
    }
    if (this._active) console.log('[AI Co-Host] Caption observer stopped.');
    this._active = false;
    this._lastSentText = '';
  }

  // ── CC button state watcher ────────────────────────────────────────────────

  _watchCCButton(button) {
    if (this._buttonObserver) this._buttonObserver.disconnect();

    this._buttonObserver = new MutationObserver(() => {
      const ccOn = this._isCCEnabled(button);
      if (ccOn && !this._active) {
        setTimeout(() => {
          const container = this._findCaptionContainer();
          if (container) {
            this._startCaptionObserver(container);
          } else {
            console.warn('[AI Co-Host] CC appears ON but caption container not found. Will retry in 1.5s.');
            setTimeout(() => {
              const c2 = this._findCaptionContainer();
              if (c2) this._startCaptionObserver(c2);
            }, 1500);
          }
        }, 500);
      } else if (!ccOn && this._active) {
        this._stopCaptionObserver();
      }
    });

    this._buttonObserver.observe(button, {
      attributes: true,
      attributeFilter: ['aria-pressed', 'aria-checked', 'class', 'aria-label'],
    });
  }

  // ── Fallback polling ────────────────────────────────────────────────────────
  // Runs every POLL_MS regardless of button state.
  // If it finds caption text, send it — this covers all cases where button
  // selectors don't match Meet's DOM or CC was already active when injected.

  _startPolling() {
    this._pollTimer = setInterval(() => {
      // If mutation observer is already active and working, let it handle things
      if (this._active) return;

      const container = this._findCaptionContainer();
      if (!container) return;

      // We found caption text without the button watcher — start the proper observer
      console.log('[AI Co-Host] Fallback poll found caption container — starting observer.');
      this._startCaptionObserver(container);
    }, POLL_MS);
  }

  _stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  start() {
    this.stop();

    // Start fallback polling immediately — this works even without CC button
    this._startPolling();

    const ccButton = this._findCCButton();

    if (!ccButton) {
      // Wait for Meet controls to load
      console.log('[AI Co-Host] CC button not found yet — waiting for Meet controls…');
      const bodyObserver = new MutationObserver((_, obs) => {
        const btn = this._findCCButton();
        if (btn) {
          obs.disconnect();
          console.log('[AI Co-Host] CC button found. Watching state.');
          this._watchCCButton(btn);
          if (this._isCCEnabled(btn)) {
            const container = this._findCaptionContainer();
            if (container) this._startCaptionObserver(container);
          }
        }
      });
      bodyObserver.observe(document.body, { childList: true, subtree: true });
      this._bodyObserver = bodyObserver;
      return;
    }

    console.log('[AI Co-Host] CC button found. Watching state.');
    this._watchCCButton(ccButton);

    // If CC is already ON when start() is called, begin immediately
    if (this._isCCEnabled(ccButton)) {
      console.log('[AI Co-Host] Captions already active — starting observer immediately.');
      const container = this._findCaptionContainer();
      if (container) {
        this._startCaptionObserver(container);
      }
    } else {
      console.log('[AI Co-Host] Captions are OFF. Enable CC in Meet to capture transcript.');
    }
  }

  stop() {
    this._stopCaptionObserver();
    this._stopPolling();

    if (this._buttonObserver) {
      this._buttonObserver.disconnect();
      this._buttonObserver = null;
    }
    if (this._bodyObserver) {
      this._bodyObserver.disconnect();
      this._bodyObserver = null;
    }
  }
}

window.MeetAI = window.MeetAI || {};
window.MeetAI.CaptionObserver = CaptionObserver;
