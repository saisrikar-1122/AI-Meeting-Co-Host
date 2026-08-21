// question_detector.js

const QUESTION_WORDS = [
  'what', 'when', 'where', 'who', 'why', 'how', 'which', 'whose', 'whom',
  'is', 'are', 'was', 'were', 'can', 'could', 'would', 'should', 'will',
  'does', 'do', 'did', 'has', 'have', 'had', 'may', 'might', 'shall'
];

const UNCERTAINTY_PHRASES = [
  "i didn't understand", "i dont understand", "not clear",
  "can you explain", "could you explain", "can you clarify",
  "what do you mean", "please explain", "confused about",
  "i need help with", "can someone", "anyone know"
];

const IMPLICIT_QUESTIONS = [
  'when is', 'what is the', 'who is', 'where is', 'deadline for',
  'how to', 'how do', 'what are the', 'tell me about', 'could you repeat'
];

function normalizeText(text) {
  return (text || '').toLowerCase().trim().replace(/\s+/g, ' ');
}

function isQuestion(rawText) {
  if (!rawText) return false;
  
  const text = normalizeText(rawText);
  if (text.length === 0) return false;

  let signals = 0;

  // Signal 1: Question marks
  if (text.includes('?')) {
    return true; // Fast path for explicit questions
  }

  // Signal 2: Starts with question word
  const firstWord = text.split(' ')[0];
  if (QUESTION_WORDS.includes(firstWord)) {
    signals++;
  }

  // Signal 3: Uncertainty phrases
  if (UNCERTAINTY_PHRASES.some(phrase => text.includes(phrase))) {
    signals++;
  }

  // Signal 4: Implicit questions
  if (IMPLICIT_QUESTIONS.some(phrase => text.includes(phrase))) {
    signals++;
  }

  // Signal 5: Short incomplete phrases
  if (text.length < 60 && QUESTION_WORDS.includes(firstWord)) {
    signals++;
  }

  return signals >= 2;
}

window.MeetAI = window.MeetAI || {};
window.MeetAI.isQuestion = isQuestion;
window.MeetAI.normalizeText = normalizeText;
