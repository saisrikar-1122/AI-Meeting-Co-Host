// chat_monitor.js
// Monitors Google Meet chat for participant questions.

'use strict';

class ChatMonitor {
  constructor() {
    this.observer = null;
    this.bodyObserver = null;
    this.currentContainer = null;
    this.tracker = new window.MeetAI.DedupTracker();
    this.elementIds = new WeakMap();
    this.recentSignatures = new Map();
  }

  _findChatContainer() {
    const selectors = [
      'div[aria-label="Chat messages"]',
      'div[aria-label="Messages"]',
      'div[role="list"][aria-label*="chat" i]',
      'div[role="log"]',
      '[jsname="aTpb1e"]',
      '[jsname="xySENc"]',
      '.z38b6',
    ];

    for (const selector of selectors) {
      const element = document.querySelector(selector);
      if (element && this._isVisible(element)) return element;
    }

    return null;
  }

  _findMessageElements(container) {
    const selectors = [
      '[data-message-id]',
      '[role="listitem"]',
      '.GDhqjd',
      '.Ss4fHf',
      '.ptSRGb',
    ];

    for (const selector of selectors) {
      const elements = Array.from(container.querySelectorAll(selector))
        .filter((element) => this._isVisible(element));
      if (elements.length) return elements;
    }

    return Array.from(container.children).filter((element) => this._isVisible(element));
  }

  _extractMessage(element) {
    const sender = this._extractSender(element);
    const text = this._extractText(element);
    if (!text) return null;

    return {
      sender: sender || 'Participant',
      text,
    };
  }

  _extractSender(element) {
    const directSender = element.getAttribute('data-sender-name');
    if (directSender) return directSender.trim();

    const labelled = Array.from(element.querySelectorAll('[aria-label]'))
      .map((node) => node.getAttribute('aria-label') || '')
      .find((label) => /\b(you|sent by|from)\b/i.test(label));
    if (labelled) {
      const ownMatch = labelled.match(/\byou\b/i);
      if (ownMatch) return 'You';

      const sentMatch = labelled.match(/(?:sent by|from)\s+([^,.]+)/i);
      if (sentMatch?.[1]) return sentMatch[1].trim();
    }

    const senderElement =
      element.querySelector('[data-sender-name]') ||
      element.querySelector('[data-self-name]') ||
      element.querySelector('.zs7s8d');

    return (
      senderElement?.getAttribute('data-sender-name') ||
      senderElement?.getAttribute('data-self-name') ||
      senderElement?.textContent ||
      ''
    ).trim();
  }

  _extractText(element) {
    const textElement =
      element.querySelector('[jsname="r4nke"]') ||
      element.querySelector('[data-message-text]') ||
      element.querySelector('[class*="message" i]');

    if (textElement?.textContent?.trim()) {
      return this._cleanMessageText(textElement.textContent);
    }

    const textNodes = Array.from(
      element.querySelectorAll('div[dir="auto"], span[dir="auto"]')
    )
      .map((node) => node.textContent?.trim())
      .filter(Boolean);

    if (textNodes.length) return this._cleanMessageText(textNodes.join(' '));

    return this._cleanMessageText(element.textContent || '');
  }

  _cleanMessageText(text) {
    return text.replace(/\s+/g, ' ').trim();
  }

  _shouldIgnore(sender, text) {
    const normalizedSender = (sender || '').toLowerCase().trim();
    const normalizedText = (text || '').toLowerCase().trim();

    if (!normalizedText) return true;
    if (['you', 'me', 'yourself'].includes(normalizedSender)) return true;
    if (normalizedText.includes('[ai co-host]')) return true;
    if (normalizedText.includes('ai co-host:')) return true;
    if (normalizedText.startsWith("i couldn't find this information")) return true;
    if (normalizedText.startsWith('chat is not available')) return true;
    if (normalizedText.startsWith("chat isn't available")) return true;

    return false;
  }

  _processMessages(container) {
    const messages = this._findMessageElements(container);

    for (const message of messages) {
      const extracted = this._extractMessage(message);
      if (!extracted) continue;

      const { sender, text } = extracted;
      if (this._shouldIgnore(sender, text)) continue;

      const id = this._getStableMessageId(message, sender, text);

      if (this.tracker.has(id)) continue;
      this.tracker.add(id);

      if (window.MeetAI.isQuestion(text)) {
        console.log(`[AI Co-Host] Question detected from ${sender}`);
        this._dispatchQuestion({ sender, text, messageId: id });
      }
    }
  }

  _getStableMessageId(element, sender, text) {
    // Prefer Meet's own immutable message identifier. If Meet supplies it late,
    // keep the first ID assigned to this DOM node instead of dispatching again.
    const existing = this.elementIds.get(element);
    if (existing) return existing;

    const meetId = element.getAttribute('data-message-id');
    const normalizedText = window.MeetAI.normalizeText(text);
    const signature = `${(sender || '').trim().toLowerCase()}|${normalizedText}`;
    const recent = this.recentSignatures.get(signature);
    const now = Date.now();
    const id = meetId || (recent && now - recent.seenAt < 120000
      ? recent.id
      : `local-${crypto.randomUUID()}`);

    this.elementIds.set(element, id);
    this.recentSignatures.set(signature, { id, seenAt: now });
    if (this.recentSignatures.size > 500) {
      for (const [key, value] of this.recentSignatures) {
        if (now - value.seenAt > 120000) this.recentSignatures.delete(key);
      }
    }
    return id;
  }

  _dispatchQuestion({ sender, text, messageId }) {
    chrome.runtime.sendMessage({
      type: 'QUESTION_DETECTED',
      payload: {
        question: text,
        asker: sender,
        timestamp: new Date().toISOString(),
        messageId,
      },
    }, () => {
      if (chrome.runtime.lastError) {
        console.warn('[AI Co-Host] Service worker unavailable:', chrome.runtime.lastError.message);
      }
    });
  }

  start() {
    this.stop();
    this._watchForContainer();
    this._attemptStart();
  }

  _watchForContainer() {
    this.bodyObserver = new MutationObserver(() => {
      if (this.observer) return;
      this._attemptStart();
    });

    this.bodyObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  _attemptStart() {
    const container = this._findChatContainer();
    if (!container) {
      console.log('[AI Co-Host] Waiting for Meet chat panel');
      return;
    }

    this._attachToContainer(container);
  }

  _attachToContainer(container) {
    if (this.observer) this.observer.disconnect();

    this.currentContainer = container;
    this._processMessages(container);

    this.observer = new MutationObserver(() => {
      if (!document.body.contains(container)) {
        this.observer.disconnect();
        this.observer = null;
        this.currentContainer = null;
        setTimeout(() => this._attemptStart(), 500);
        return;
      }

      this._processMessages(container);
    });

    this.observer.observe(container, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    console.log('[AI Co-Host] Chat monitor active');
  }

  stop() {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    if (this.bodyObserver) {
      this.bodyObserver.disconnect();
      this.bodyObserver = null;
    }

    this.currentContainer = null;
    this.tracker.clear();
    this.recentSignatures.clear();
  }

  _isVisible(element) {
    if (!element || element.hidden) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }
}

window.MeetAI = window.MeetAI || {};
window.MeetAI.ChatMonitor = ChatMonitor;
