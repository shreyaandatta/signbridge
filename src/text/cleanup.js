/**
 * Rules-first grammar cleanup (DESIGN §5, §7-cleanup toggle). Deterministic, on-device,
 * no LLM. Capitalizes sentences and the pronoun "I", collapses whitespace, adds terminal
 * punctuation. The optional LLM pass named in the spec is intentionally NOT wired here —
 * it would be opt-in and off by default; leaving it out keeps Tier 0 fully local.
 */
export function cleanupSentence(text, { enabled = true } = {}) {
  if (!text) return '';
  let s = text.replace(/\s+/g, ' ').trim();
  if (!enabled) return s;

  s = s.replace(/\bi\b/g, 'I');
  s = s.replace(/\bi'(m|ll|ve|d)\b/gi, (m) => 'I' + m.slice(1));
  s = s.charAt(0).toUpperCase() + s.slice(1);
  if (!/[.!?]$/.test(s)) s += '.';
  return s;
}
