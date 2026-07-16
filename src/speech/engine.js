/**
 * Speech-to-caption via the Web Speech API, behind an adapter (DESIGN §7) so an on-device
 * engine (Whisper / SFSpeechRecognizer) can slot in later without touching callers.
 *
 * Honesty note surfaced by the UI: in Chrome/Edge this streams mic audio to the browser's
 * speech service (Google), i.e. it is NOT on-device. Safari uses Apple dictation. Firefox
 * has no support — `isSupported()` returns false and the UI must offer typed replies.
 *
 * Emits: 'interim' {text}, 'final' {text}, 'error' {code, message}, 'end'.
 */
const SR = typeof window !== 'undefined'
  ? (window.SpeechRecognition || window.webkitSpeechRecognition)
  : null;

export function isSpeechSupported() {
  return Boolean(SR);
}

/** True where audio is known to leave the device (Chromium's cloud service). */
export function isCloudSpeech() {
  if (!SR) return false;
  const ua = navigator.userAgent;
  const isSafari = /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua);
  return !isSafari; // Chromium family → cloud; Safari → on-device dictation
}

export class SpeechEngine extends EventTarget {
  constructor({ lang = 'en-US' } = {}) {
    super();
    this.lang = lang;
    this.recognition = null;
    this.running = false;
    this.wantRunning = false;
  }

  start() {
    if (!SR || this.running) return;
    const rec = new SR();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          this.dispatchEvent(new CustomEvent('final', { detail: { text: result[0].transcript } }));
        } else {
          interim += result[0].transcript;
        }
      }
      if (interim) this.dispatchEvent(new CustomEvent('interim', { detail: { text: interim } }));
    };

    rec.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      this.dispatchEvent(new CustomEvent('error', { detail: { code: event.error, message: describeError(event.error) } }));
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.wantRunning = false;
      }
    };

    rec.onend = () => {
      this.running = false;
      // Chrome stops after a pause; auto-restart while the user wants captions on.
      if (this.wantRunning) {
        try { rec.start(); this.running = true; } catch { /* will retry on next toggle */ }
      } else {
        this.dispatchEvent(new CustomEvent('end'));
      }
    };

    this.recognition = rec;
    this.wantRunning = true;
    try {
      rec.start();
      this.running = true;
    } catch {
      // start() throws if called while already starting; state settles via onend.
    }
  }

  stop() {
    this.wantRunning = false;
    if (this.recognition) this.recognition.stop();
  }
}

function describeError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access is off. Allow the microphone in your browser to use speech, or type your reply instead.';
    case 'network':
      return 'The speech service needs a network connection. You can type your reply instead.';
    case 'audio-capture':
      return 'No microphone was found. You can type your reply instead.';
    default:
      return 'Speech recognition stopped unexpectedly. You can type your reply instead.';
  }
}
