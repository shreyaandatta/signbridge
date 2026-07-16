/**
 * Confidence gate + debounce (DESIGN §6, §8.2). Pure and time-injected so it is
 * unit-testable with synthetic prediction streams — no camera required.
 *
 * A token is emitted only after the same label stays above threshold for `holdMs`.
 * After emitting, the label is locked until it disappears for `releaseMs` (this is
 * what prevents flicker double-emits, and what allows deliberate double letters).
 * Hand absence produces word/sentence break events for the assembler.
 */
export class TokenGate {
  constructor({ holdMs = 550, threshold = 0.5, releaseMs = 280, wordBreakMs = 1100, sentenceBreakMs = 3400 } = {}) {
    this.holdMs = holdMs;
    this.threshold = threshold;
    this.releaseMs = releaseMs;
    this.wordBreakMs = wordBreakMs;
    this.sentenceBreakMs = sentenceBreakMs;

    this.candidate = null;   // { label, since }
    this.locked = null;      // { label, lastSeen }
    this.lastHandAt = null;
    this.brokeWord = false;
    this.brokeSentence = false;
    this.status = { state: 'idle', label: null, progress: 0 };
  }

  setOptions({ holdMs, threshold } = {}) {
    if (holdMs != null) this.holdMs = holdMs;
    if (threshold != null) this.threshold = threshold;
  }

  /**
   * @param {{label:string, confidence:number}|null} pred top prediction, or null when no hand
   * @param {number} t monotonic time in ms
   * @returns {Array<{type:'token'|'wordBreak'|'sentenceBreak', label?:string}>}
   */
  push(pred, t) {
    const events = [];

    if (!pred) {
      this.candidate = null;
      if (this.locked && t - this.locked.lastSeen > this.releaseMs) this.locked = null;
      if (this.lastHandAt != null) {
        const away = t - this.lastHandAt;
        if (!this.brokeWord && away >= this.wordBreakMs) {
          this.brokeWord = true;
          events.push({ type: 'wordBreak' });
        }
        if (!this.brokeSentence && away >= this.sentenceBreakMs) {
          this.brokeSentence = true;
          events.push({ type: 'sentenceBreak' });
        }
      }
      this.status = { state: 'idle', label: null, progress: 0 };
      return events;
    }

    this.lastHandAt = t;
    this.brokeWord = false;
    this.brokeSentence = false;

    // Lock management. While a letter is locked, seeing the SAME label keeps it locked even
    // if confidence dips — the hand is still holding that shape, so it must not re-emit
    // ("SSS"). Only a *confident, different* label or a real gap releases the lock. This is
    // checked before the confidence gate so a wobble around threshold can't drop the lock.
    if (this.locked) {
      if (pred.label === this.locked.label) {
        this.locked.lastSeen = t;
        this.candidate = null;
        this.status = { state: 'cooldown', label: pred.label, progress: 0 };
        return events;
      }
      if (pred.confidence >= this.threshold || t - this.locked.lastSeen > this.releaseMs) {
        this.locked = null;
      }
    }

    if (pred.confidence < this.threshold) {
      this.candidate = null;
      this.status = { state: 'tracking', label: null, progress: 0 };
      return events;
    }

    if (this.candidate && this.candidate.label === pred.label) {
      const held = t - this.candidate.since;
      if (held >= this.holdMs) {
        events.push({ type: 'token', label: pred.label });
        this.locked = { label: pred.label, lastSeen: t };
        this.candidate = null;
        this.status = { state: 'cooldown', label: pred.label, progress: 0 };
      } else {
        this.status = { state: 'candidate', label: pred.label, progress: held / this.holdMs };
      }
    } else {
      this.candidate = { label: pred.label, since: t };
      this.status = { state: 'candidate', label: pred.label, progress: 0 };
    }
    return events;
  }
}
