// debug_logger.js — AI Co-Host diagnostic tool
// Inject this temporarily to trace the full answer-posting chain.
// Load via Chrome DevTools console on meet.google.com:
//
//   Open DevTools → Console → paste and run:
//   (copy entire contents of this file)
//
// Or add to manifest.json content_scripts temporarily as the LAST script.
// Remove before production.

(function () {
  'use strict';

  const LOG_PREFIX = '[AI Co-Host DEBUG]';
  const log   = (...a) => console.log(LOG_PREFIX, ...a);
  const warn  = (...a) => console.warn(LOG_PREFIX, ...a);
  const error = (...a) => console.error(LOG_PREFIX, ...a);

  // ── 1. Check MeetAI namespace ─────────────────────────────────────────────
  log('Checking window.MeetAI namespace...');
  setTimeout(() => {
    const ns = window.MeetAI || {};
    log('MeetAI namespace:', {
      hasCoordinator:      !!ns.coordinator,
      hasIsWatching:       ns.coordinator?.isWatching,
      hasCaptionObserver:  !!ns.CaptionObserver,
      hasChatMonitor:      !!ns.ChatMonitor,
      hasChatPoster:       !!ns.ChatPoster,
      hasIsQuestion:       !!ns.isQuestion,
      hasGenerateId:       !!ns.generateMessageId,
      hasDedupTracker:     !!ns.DedupTracker,
      hasConstants:        !!ns.CONSTANTS,
    });
  }, 4000);

  // ── 2. Intercept chrome.runtime.sendMessage to trace messages ────────────
  const _origSend = chrome.runtime.sendMessage.bind(chrome.runtime);
  chrome.runtime.sendMessage = function (message, callback) {
    log('→ sendMessage to SW:', message?.type, message?.payload ? JSON.stringify(message.payload).slice(0, 100) : '');
    return _origSend(message, (response) => {
      log('← SW response for', message?.type, ':', JSON.stringify(response)?.slice(0, 100));
      if (callback) callback(response);
    });
  };

  // ── 3. Intercept onMessage to trace incoming messages ─────────────────────
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    log('← Received message from SW:', message?.type, JSON.stringify(message?.payload)?.slice(0, 100));
  });

  // ── 4. Test: find chat input ──────────────────────────────────────────────
  setTimeout(() => {
    log('Scanning for chat input elements...');
    const candidates = [
      'div[contenteditable="true"][data-tab="10"]',
      'div[contenteditable="true"][aria-label*="message" i]',
      'div[contenteditable="true"][aria-label*="chat" i]',
      'textarea[aria-label*="message" i]',
      '[jsname="msOwHf"]',
      'div[role="textbox"]',
    ];
    let found = false;
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (el) {
        log(`✅ Chat input found: ${sel}`, el);
        found = true;
        break;
      }
    }
    if (!found) warn('❌ No chat input found. Open the chat panel first!');

    // ── 5. Find send button ───────────────────────────────────────────────
    log('Scanning for send button...');
    const sendCandidates = [
      'button[aria-label*="send" i]',
      'button[jsname="Qx7uuf"]',
      '[jsname="r4nke"]',
    ];
    let sendFound = false;
    for (const sel of sendCandidates) {
      const el = document.querySelector(sel);
      if (el) {
        log(`✅ Send button found: ${sel}`, el);
        sendFound = true;
        break;
      }
    }
    if (!sendFound) warn('❌ Send button not found. Logging all buttons:');
    if (!sendFound) {
      document.querySelectorAll('button[aria-label]').forEach(b => {
        log('  button:', b.getAttribute('aria-label'), b);
      });
    }

    // ── 6. Find chat container ───────────────────────────────────────────
    log('Scanning for chat message container...');
    const containerCandidates = [
      'div[aria-label="Chat messages"]',
      'div[aria-label="Messages"]',
      'div[role="list"][aria-label*="chat" i]',
      'div[role="log"]',
      '[jsname="aTpb1e"]',
    ];
    let containerFound = false;
    for (const sel of containerCandidates) {
      const el = document.querySelector(sel);
      if (el) {
        log(`✅ Chat container found: ${sel}`, el);
        const msgs = el.querySelectorAll('[data-message-id], [role="listitem"]');
        log(`   Contains ${msgs.length} message elements`);
        containerFound = true;
        break;
      }
    }
    if (!containerFound) warn('❌ Chat container not found. Open the chat panel!');

  }, 5000);

  // ── 7. Manual test: post a test message ──────────────────────────────────
  window.testAIPost = function (text = '[AI Co-Host]: Test message from debug script') {
    if (window.MeetAI?.coordinator?.chatPoster) {
      window.MeetAI.coordinator.chatPoster.post(text)
        .then(ok => log('Post result:', ok))
        .catch(err => error('Post error:', err));
    } else {
      error('coordinator.chatPoster not available. Is the extension active?');
    }
  };

  log('Debug script loaded. Run window.testAIPost() in console to test posting.');
  log('Watch for → and ← messages above to trace the full chain.');

})();
