// voice_transcriber.js
// Continuous live voice transcription using the browser's SpeechRecognition API.
//
// NOTE: On Google Meet, Chrome may block SpeechRecognition in the content script
// because Meet itself holds the microphone via WebRTC. When this happens:
//   - `onerror` fires with 'not-allowed' or 'service-not-allowed'
//   - We log a clear warning and stop trying
//
// For transcript capture on Meet, the CaptionObserver (CC-based) is the primary
// and more reliable method. VoiceTranscriber works on other platforms (Zoom web,
// Jitsi, Teams web) where Meet doesn't own the audio device.
//
// The voiceTranscriptLines counter in the popup counts confirmed speech chunks.

(function () {
  'use strict';

  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  class VoiceTranscriber {
    constructor() {
      this._recognition    = null;
      this._isRunning      = false;
      this._shouldRun      = false;
      this._lastFinal      = '';
      this._restartTimer   = null;
      this._heartbeatTimer = null;
      this._restartDelay   = 500;
      this._failCount      = 0;
      this._maxRestartMs   = 10000;
      this._blocked        = false;   // Set true if mic permission is denied
    }

    /** Public: start listening */
    start() {
      if (this._shouldRun) return;
      if (!SpeechRecognition) {
        console.warn('[AI Co-Host] SpeechRecognition not supported in this browser.');
        return;
      }
      this._shouldRun = true;
      this._failCount = 0;
      this._restartDelay = 500;
      this._blocked = false;
      console.log('[AI Co-Host] VoiceTranscriber: starting…');
      this._startRecognition();
      this._startHeartbeat();
    }

    /** Public: stop listening */
    stop() {
      this._shouldRun = false;
      this._clearRestartTimer();
      this._stopHeartbeat();
      if (this._recognition) {
        try { this._recognition.stop(); } catch (_) {}
        this._recognition = null;
      }
      this._isRunning = false;
      console.log('[AI Co-Host] VoiceTranscriber: stopped.');
    }

    /** Public: is it actively listening? */
    get isRunning() { return this._isRunning; }

    // ── Heartbeat ───────────────────────────────────────────────────────────
    // Sends a ping every 5 seconds while running so the popup voice-lines
    // counter updates even during silent periods, confirming the mic is active.

    _startHeartbeat() {
      this._stopHeartbeat();
      this._heartbeatTimer = setInterval(() => {
        if (!this._shouldRun || this._blocked) return;
        chrome.runtime.sendMessage({
          type: 'VOICE_HEARTBEAT',
          payload: { isRunning: this._isRunning },
        }).catch(() => {});
      }, 5000);
    }

    _stopHeartbeat() {
      if (this._heartbeatTimer) {
        clearInterval(this._heartbeatTimer);
        this._heartbeatTimer = null;
      }
    }

    // ── Private helpers ──────────────────────────────────────────────────────

    _startRecognition() {
      if (!this._shouldRun || this._isRunning || this._blocked) return;

      const rec = new SpeechRecognition();
      rec.continuous      = true;
      rec.interimResults  = true;
      rec.lang            = 'en-US';
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        this._isRunning   = true;
        this._failCount   = 0;
        this._restartDelay = 500;
        console.log('[AI Co-Host] VoiceTranscriber: mic active and listening.');
      };

      rec.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (!result.isFinal) continue;

          const text = result[0].transcript.trim();
          if (!text) continue;

          if (this._normalise(text) === this._normalise(this._lastFinal)) continue;
          this._lastFinal = text;
          this._sendChunk(text);
        }
      };

      rec.onerror = (event) => {
        if (event.error === 'no-speech') {
          // Normal silence — not an error
          console.debug('[AI Co-Host] VoiceTranscriber: silence detected (mic is listening).');
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          // This happens on Google Meet because Meet owns the mic via WebRTC.
          // Fall back to caption-based transcript only.
          console.warn(
            '[AI Co-Host] VoiceTranscriber: mic access blocked (Meet owns the mic).',
            'Transcript will be captured via CC captions instead.',
            'Error:', event.error
          );
          this._blocked   = true;
          this._shouldRun = false;
          this._isRunning = false;
          this._stopHeartbeat();
          // Notify SW so popup can show accurate status
          chrome.runtime.sendMessage({
            type: 'VOICE_BLOCKED',
            payload: { reason: event.error },
          }).catch(() => {});
          return;
        }
        if (event.error === 'audio-capture') {
          console.warn('[AI Co-Host] VoiceTranscriber: no microphone found or audio capture failed.');
          this._blocked = true;
          this._shouldRun = false;
          this._isRunning = false;
          this._stopHeartbeat();
          return;
        }
        console.warn('[AI Co-Host] VoiceTranscriber: error —', event.error);
        this._failCount++;
        this._isRunning = false;
      };

      rec.onend = () => {
        this._isRunning = false;
        if (this._shouldRun && !this._blocked) {
          const delay = Math.min(this._restartDelay * Math.pow(2, this._failCount), this._maxRestartMs);
          console.log(`[AI Co-Host] VoiceTranscriber: restarting in ${delay}ms…`);
          this._restartTimer = setTimeout(() => {
            this._recognition = null;
            this._startRecognition();
          }, delay);
        }
      };

      this._recognition = rec;
      try {
        rec.start();
      } catch (err) {
        console.error('[AI Co-Host] VoiceTranscriber: could not start —', err.message);
        this._isRunning = false;
        this._failCount++;
        if (this._shouldRun && !this._blocked) {
          this._restartTimer = setTimeout(() => {
            this._recognition = null;
            this._startRecognition();
          }, this._restartDelay);
        }
      }
    }

    _clearRestartTimer() {
      if (this._restartTimer) {
        clearTimeout(this._restartTimer);
        this._restartTimer = null;
      }
    }

    _normalise(text) {
      return text.toLowerCase().replace(/\s+/g, ' ').trim();
    }

    _sendChunk(text) {
      const timestamp = new Date().toTimeString().slice(0, 8);
      chrome.runtime.sendMessage({
        type: 'VOICE_TRANSCRIPT_CHUNK',
        payload: { text, timestamp, source: 'voice' },
      }).catch((err) => {
        console.debug('[AI Co-Host] VoiceTranscriber: could not reach SW —', err.message);
      });
      console.debug(`[AI Co-Host] VoiceTranscriber: [${timestamp}] ${text}`);
    }
  }

  window.MeetAI = window.MeetAI || {};
  window.MeetAI.VoiceTranscriber = VoiceTranscriber;
})();
