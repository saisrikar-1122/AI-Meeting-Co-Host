// chat_poster.js
// Sends queued AI replies without mutating or reusing a stale Meet editor.

'use strict';

const POST_GAP_MS = 900;
const COMPOSER_RETRIES = 8;
const RETRY_DELAY_MS = 500;
const SEND_READY_TIMEOUT_MS = 3000;
const DELIVERY_TIMEOUT_MS = 3000;

class ChatPoster {
  constructor() {
    this._queue = Promise.resolve();
    this._nextSequence = 0;
    this._lastPostCompleteAt = 0;
  }

  _log(event, details = '') {
    console.log(`[AI Co-Host][ChatPoster] ${event}${details ? ` — ${details}` : ''}`);
  }

  _findChatInput() {
    const selectors = [
      'div[contenteditable="true"][role="textbox"]',
      'div[contenteditable="true"][aria-label*="message" i]',
      'div[contenteditable="true"][aria-label*="chat" i]',
      'div[contenteditable="true"][data-tab="10"]',
      'textarea[aria-label*="message" i]',
      'textarea[aria-label*="chat" i]',
      '[jsname="msOwHf"][contenteditable="true"]',
    ];

    for (const selector of selectors) {
      const element = this._firstVisible(selector);
      if (!element) continue;
      if (this._isDisabled(element)) {
        this._log('composer disabled', this._disabledReason(element));
        continue;
      }
      this._log('composer located', selector);
      return element;
    }
    return null;
  }

  _chatUnavailableReason() {
    const text = document.body?.innerText?.toLowerCase() || '';
    if (text.includes("chat isn't available") || text.includes('chat is not available')) {
      return 'Meet rendered the chat-unavailable state';
    }
    return '';
  }

  _isChatPanelOpen() {
    const selectors = [
      '[aria-label="Chat messages"]', '[aria-label="Messages"]', '[role="log"]',
      '[role="complementary"][aria-label*="chat" i]',
      '[role="complementary"][aria-label*="message" i]',
      'div[aria-label*="chat messages" i]',
    ];
    return selectors.some((selector) => Boolean(this._firstVisible(selector)));
  }

  _findChatToggleButton() {
    const selectors = ['button[aria-label*="chat" i]', 'button[data-tooltip*="chat" i]', '[jsname="A5il2e"]'];
    for (const selector of selectors) {
      const button = Array.from(document.querySelectorAll(selector)).find((candidate) => {
        if (!this._isVisible(candidate) || this._isDisabled(candidate)) return false;
        const label = this._labelFor(candidate);
        return label.includes('chat') && !label.includes('host control') &&
          !label.includes('turn off') && !label.includes('disable');
      });
      if (button) return button;
    }
    return null;
  }

  async _ensureChatOpen() {
    const input = this._findChatInput();
    if (input) return input;

    if (!this._isChatPanelOpen()) {
      const button = this._findChatToggleButton();
      if (!button) {
        this._log('composer disabled', this._chatUnavailableReason() || 'chat toggle not found');
        return null;
      }
      this._log('opening chat panel');
      button.click();
    }

    for (let attempt = 1; attempt <= COMPOSER_RETRIES; attempt += 1) {
      this._log('retry attempt', `composer lookup ${attempt}/${COMPOSER_RETRIES}`);
      await this._sleep(RETRY_DELAY_MS);
      const refreshed = this._findChatInput();
      if (refreshed) {
        this._log('editor recreated', `recovered on attempt ${attempt}`);
        this._log('recovery successful');
        return refreshed;
      }
    }

    this._log('composer disabled', this._chatUnavailableReason() || 'no enabled composer after recovery');
    return null;
  }

  _findEnabledSendButton(input) {
    let parent = input?.parentElement;
    for (let depth = 0; depth < 8 && parent; depth += 1) {
      const button = Array.from(parent.querySelectorAll('button')).find((candidate) =>
        this._isVisible(candidate) && !this._isDisabled(candidate) &&
        (this._labelFor(candidate).includes('send') || candidate.type === 'submit')
      );
      if (button) return button;
      parent = parent.parentElement;
    }
    return null;
  }

  _watchComposer(input) {
    const observer = new MutationObserver(() => {
      this._log('observer triggered');
      if (!input.isConnected) this._log('DOM replaced', 'composer disconnected');
    });
    observer.observe(input.parentElement || document.body, { childList: true, subtree: true, attributes: true });
    return observer;
  }

  _typeIntoEditor(input, text) {
    if (!input.isConnected || this._isDisabled(input)) return false;
    input.focus({ preventScroll: true });

    if (input.matches('textarea')) {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
      descriptor?.set?.call(input, text);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      return true;
    }

    // execCommand is the browser-supported editing command that lets Meet's own
    // editor listeners receive the normal input event. Do not write textContent.
    document.execCommand('selectAll', false, null);
    const inserted = document.execCommand('insertText', false, text);
    if (!inserted) this._log('send aborted', 'Meet editor rejected insertText');
    return inserted;
  }

  async _waitForSendButton(input) {
    const deadline = Date.now() + SEND_READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (!input.isConnected) return null;
      if (this._isDisabled(input)) {
        this._log('composer disabled', this._disabledReason(input));
        return null;
      }
      const button = this._findEnabledSendButton(input);
      if (button) return button;
      await this._sleep(75);
    }
    return null;
  }

  async _waitForDelivery(input) {
    const deadline = Date.now() + DELIVERY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (!input.isConnected) {
        this._log('DOM replaced', 'after Send click');
        return true;
      }
      const value = input.matches('textarea') ? input.value : input.textContent;
      if (!value?.trim() && !this._findEnabledSendButton(input)) return true;
      await this._sleep(75);
    }
    return false;
  }

  async post(text) {
    if (!text?.trim()) return false;
    const sequence = ++this._nextSequence;
    // Every post waits for the previous post's DOM acknowledgement. This is the
    // critical guard against concurrent edits to Meet's one shared composer.
    this._queue = this._queue
      .catch(() => false)
      .then(() => this._postOne(text, sequence));
    return this._queue;
  }

  async _postOne(text, sequence) {
    const waitMs = POST_GAP_MS - (Date.now() - this._lastPostCompleteAt);
    if (waitMs > 0) await this._sleep(waitMs);

    this._log('send started', `reply ${sequence}`);
    const input = await this._ensureChatOpen();
    if (!input) return false;

    const observer = this._watchComposer(input);
    try {
      this._log('composer active', `reply ${sequence}`);
      if (!this._typeIntoEditor(input, text)) return false;

      const sendButton = await this._waitForSendButton(input);
      if (!sendButton) {
        this._log('send aborted', 'enabled Send button not found');
        return false;
      }

      // One click only. Never synthesize Enter keypresses: Meet may have
      // rerendered the editor between insertion and submission.
      sendButton.click();
      const delivered = await this._waitForDelivery(input);
      if (!delivered) {
        this._log('send not confirmed', 'not retrying to avoid duplicate reply');
        return false;
      }

      this._lastPostCompleteAt = Date.now();
      this._log('send completed', `reply ${sequence}`);
      return true;
    } catch (error) {
      this._log('send failed', error?.message || String(error));
      return false;
    } finally {
      observer.disconnect();
    }
  }

  _firstVisible(selector) {
    try {
      return Array.from(document.querySelectorAll(selector)).find((element) => this._isVisible(element)) || null;
    } catch (_) {
      return null;
    }
  }

  _isVisible(element) {
    if (!element || element.hidden) return false;
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden';
  }

  _isDisabled(element) {
    return element.disabled || element.getAttribute('aria-disabled') === 'true' ||
      element.getAttribute('disabled') !== null || element.getAttribute('contenteditable') === 'false';
  }

  _disabledReason(element) {
    return element.getAttribute('aria-label') || element.getAttribute('data-tooltip') ||
      element.getAttribute('aria-disabled') || 'disabled attribute';
  }

  _labelFor(element) {
    return [element.getAttribute('aria-label'), element.getAttribute('data-tooltip'),
      element.getAttribute('title'), element.textContent].filter(Boolean).join(' ').toLowerCase();
  }

  _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

window.MeetAI = window.MeetAI || {};
window.MeetAI.ChatPoster = ChatPoster;
