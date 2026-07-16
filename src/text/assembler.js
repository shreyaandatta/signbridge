/**
 * Token stream → readable text (DESIGN §6).
 *
 * Single-letter tokens are fingerspelling and merge into the current word (D-O-G → "dog").
 * Multi-letter tokens ("I LOVE YOU", or a taught word) are whole words and stand alone.
 * wordBreak commits the current word; sentenceBreak commits the sentence with terminal
 * punctuation. The assembler is pure and event-driven so it replays deterministically
 * from recorded token streams in tests (DESIGN §15).
 */
export class Assembler extends EventTarget {
  constructor() {
    super();
    this.letters = [];     // buffered fingerspelling letters of the in-progress word
    this.words = [];        // committed words of the in-progress sentence
    this.sentences = [];    // finished sentences (kept for context; UI shows the latest)
  }

  /** A recognized token. `label` is a letter (len 1) or a whole word/phrase. */
  addToken(label) {
    if (!label) return;
    if (label.length === 1) {
      this.letters.push(label.toLowerCase());
    } else {
      this._commitWord();
      this.words.push(label.toLowerCase());
    }
    this._changed();
  }

  wordBreak() {
    this._commitWord();
    this._changed();
  }

  sentenceBreak() {
    this._commitWord();
    if (this.words.length) {
      this.sentences.push(this.words.join(' '));
      this.words = [];
    }
    this._changed();
  }

  backspace() {
    if (this.letters.length) this.letters.pop();
    else if (this.words.length) this.words.pop();
    this._changed();
  }

  reset() {
    this.letters = [];
    this.words = [];
    this.sentences = [];
    this._changed();
  }

  _commitWord() {
    if (this.letters.length) {
      this.words.push(this.letters.join(''));
      this.letters = [];
    }
  }

  /** The word currently being spelled (for the live hero display). */
  get pendingWord() {
    return this.letters.join('');
  }

  /** The sentence in progress, including the pending word. */
  get currentSentence() {
    const parts = [...this.words];
    if (this.letters.length) parts.push(this.pendingWord);
    return parts.join(' ');
  }

  _changed() {
    this.dispatchEvent(new CustomEvent('change', {
      detail: {
        pendingWord: this.pendingWord,
        currentSentence: this.currentSentence,
        lastSentence: this.sentences[this.sentences.length - 1] ?? '',
      },
    }));
  }
}
