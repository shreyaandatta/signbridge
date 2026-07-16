/** Conversation log. Ephemeral by design (DESIGN §14): nothing persists unless the user copies it. */
export class Transcript extends EventTarget {
  constructor() {
    super();
    this.lines = [];
  }

  add(who, text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.lines.push({ who, text: trimmed, at: Date.now() });
    this.dispatchEvent(new CustomEvent('change'));
  }

  clear() {
    this.lines = [];
    this.dispatchEvent(new CustomEvent('change'));
  }

  toText() {
    const label = { sign: 'Signed', voice: 'Spoken', typed: 'Typed' };
    return this.lines.map((l) => `${label[l.who] ?? l.who}: ${l.text}`).join('\n');
  }
}
