const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

global.window = { MeetAI: {} };
vm.runInThisContext(
  fs.readFileSync(path.join(__dirname, '..', 'content', 'chat_poster.js'), 'utf8'),
);

test('serializes consecutive replies instead of editing the composer concurrently', async () => {
  const poster = new window.MeetAI.ChatPoster();
  const events = [];
  poster._postOne = async (text) => {
    events.push(`start:${text}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
    events.push(`end:${text}`);
    return true;
  };

  await Promise.all([poster.post('one'), poster.post('two'), poster.post('three')]);
  assert.deepEqual(events, [
    'start:one', 'end:one', 'start:two', 'end:two', 'start:three', 'end:three',
  ]);
});
