const STORAGE_KEY = 'signbridge.settings.v1';

export const DEFAULTS = {
  onboarded: false,
  pack: 'asl-fingerspelling',
  sensitivity: 0.5,   // 0..1, mapped to the confidence threshold
  holdMs: 550,        // how long a sign must be held before it is emitted
  textScale: 1,       // 1..2
  highContrast: false,
  reduceMotion: false,
  showConfidence: true,
  grammarCleanup: true,
  phraseGestures: true,   // full-body dynamic phrase recognition (Holistic; heavier)
  autoSpeak: false,       // speak each sentence aloud when it's sent to the transcript
};

const listeners = new Set();
let current = null;

export function loadSettings() {
  if (current) return current;
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch {
    stored = {};
  }
  current = { ...DEFAULTS, ...stored };
  return current;
}

export function saveSettings(patch) {
  current = { ...loadSettings(), ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Private-browsing quota errors: settings just live for the session.
  }
  for (const fn of listeners) fn(current);
  return current;
}

export function onSettingsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Sensitivity slider (0..1) → gate confidence threshold. Higher sensitivity = lower bar. */
export function thresholdFor(settings) {
  return 0.72 - settings.sensitivity * 0.34; // 0.72 (strict) .. 0.38 (eager)
}
