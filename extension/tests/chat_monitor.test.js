const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

global.window = { MeetAI: {
  DedupTracker: class { has() { return false; } add() {} clear() {} },
  normalizeText: (text) => text.toLowerCase().trim().replace(/\s+/g, ' '),
} };
global.crypto = { randomUUID: (() => { let id = 0; return () => `id-${++id}`; })() };
vm.runInThisContext(
  fs.readFileSync(path.join(__dirname, '..', 'content', 'chat_monitor.js'), 'utf8'),
);

test('keeps a local ID when Meet adds data-message-id after mutation', () => {
  const monitor = new window.MeetAI.ChatMonitor();
  const element = { getAttribute: () => null };
  const first = monitor._getStableMessageId(element, 'Sai', 'What is the deadline?');
  element.getAttribute = () => 'meet-added-later';
  const afterMutation = monitor._getStableMessageId(element, 'Sai', 'What is the deadline?');
  assert.equal(afterMutation, first);
});

test('reuses a short-lived signature for a replacement DOM node', () => {
  const monitor = new window.MeetAI.ChatMonitor();
  const one = { getAttribute: () => null };
  const two = { getAttribute: () => null };
  assert.equal(
    monitor._getStableMessageId(one, 'Sai', 'When is the deadline?'),
    monitor._getStableMessageId(two, ' Sai ', 'When is the deadline? '),
  );
});
