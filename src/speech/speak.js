/**
 * Text-to-speech for the signer's side (DESIGN R3 Tier B): the assembled
 * sentence can be spoken aloud, closing the communication loop — the hearing
 * person no longer has to read the screen. Uses the browser's SpeechSynthesis,
 * which runs with the device's installed voices (typically on-device, unlike
 * Chrome's cloud speech *recognition* — the two APIs are unrelated).
 */

export function speakSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** Speak `text`, replacing anything currently being spoken. */
export function speak(text) {
  if (!speakSupported()) return false;
  const trimmed = (text ?? '').trim();
  if (!trimmed) return false;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(trimmed);
  utterance.rate = 0.95; // a touch slower than default reads more clearly
  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking() {
  if (speakSupported()) window.speechSynthesis.cancel();
}
