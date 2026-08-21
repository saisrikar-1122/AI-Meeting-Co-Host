// dedup_tracker.js

function generateMessageId(sender, text, timestamp) {
  const normSender = (sender || '').toLowerCase().trim();
  const normText = (text || '').substring(0, 80).toLowerCase().trim();
  
  // Extract minute to deduplicate within the same minute
  let minStr = '';
  if (timestamp) {
    const match = timestamp.match(/(\d+):(\d+)/);
    if (match) minStr = match[2];
  }
  
  const input = `${normSender}:${normText}:${minStr}`;
  
  // Simple djb2 hash
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash) + input.charCodeAt(i); /* hash * 33 + c */
  }
  return hash.toString(16);
}

class DedupTracker {
  constructor(maxSize = 1000) {
    this.maxSize = maxSize;
    this.seen = new Map();
  }

  has(id) {
    return this.seen.has(id);
  }

  add(id) {
    if (this.seen.has(id)) return;
    
    this.seen.set(id, Date.now());
    
    if (this.seen.size > this.maxSize) {
      this._prune();
    }
  }

  _prune() {
    const targetSize = Math.floor(this.maxSize * 0.8);
    const numToRemove = this.seen.size - targetSize;
    
    let i = 0;
    for (const [key] of this.seen) {
      this.seen.delete(key);
      i++;
      if (i >= numToRemove) break;
    }
  }

  clear() {
    this.seen.clear();
  }
  
  get size() {
    return this.seen.size;
  }
}

window.MeetAI = window.MeetAI || {};
window.MeetAI.generateMessageId = generateMessageId;
window.MeetAI.DedupTracker = DedupTracker;
