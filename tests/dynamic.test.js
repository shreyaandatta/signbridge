import { describe, it, expect } from 'vitest';
import { analyze, scorePhrases, DynamicRecognizer } from '../src/vision/dynamic.js';

/**
 * Synthetic gesture trajectories (DESIGN §15 replay discipline). Detectors are hand-authored,
 * so these prove they're self-consistent and discriminative on clean input — the honest bar
 * reachable without a camera. Real-world tuning still needs the live HUD.
 */
const FPS_MS = 33;
const fist = { thumb: 0.3, index: 0.1, middle: 0.1, ring: 0.1, pinky: 0.1 };
const openHand = { thumb: 0.9, index: 0.9, middle: 0.9, ring: 0.9, pinky: 0.9 };
const indexOnly = { thumb: 0.3, index: 0.9, middle: 0.1, ring: 0.1, pinky: 0.1 };
const yHand = { thumb: 0.9, index: 0.1, middle: 0.1, ring: 0.1, pinky: 0.9 };
const iHand = { thumb: 0.3, index: 0.1, middle: 0.1, ring: 0.1, pinky: 0.9 }; // pinky out, thumb tucked

function snap(t, ext, pos, region) {
  const openness = (ext.index + ext.middle + ext.ring + ext.pinky) / 4;
  return { t, present: true, pos, region, ext, openness, pitch: 90, hasBody: true };
}

// YES: fist nodding vertically in neutral space.
function yesFrames() {
  const out = [];
  for (let i = 0; i < 30; i++) {
    const y = 0.1 + 0.12 * Math.sin(i * 0.9); // vertical oscillation
    out.push(snap(i * FPS_MS, fist, { x: 0, y }, 'neutral'));
  }
  return out;
}

// NO: index+middle open, then snapping closed, in face/neutral space.
function noFrames() {
  const out = [];
  for (let i = 0; i < 24; i++) {
    const p = i / 23;
    const e = { thumb: 0.4, index: 0.9 - 0.85 * p, middle: 0.9 - 0.85 * p, ring: 0.1, pinky: 0.1 };
    out.push(snap(i * FPS_MS, e, { x: 0, y: 0.3 }, 'neutral'));
  }
  return out;
}

// WHY: Y-ish hand starting at forehead, moving down and out.
function whyFrames() {
  const out = [];
  for (let i = 0; i < 26; i++) {
    const p = i / 25;
    const y = 0.95 - 0.7 * p;               // forehead → chest
    const region = y > 0.75 ? 'forehead' : y > 0.35 ? 'face' : 'neutral';
    out.push(snap(i * FPS_MS, yHand, { x: 0.1 + 0.3 * p, y }, region));
  }
  return out;
}

// WHO: index near the chin/mouth, small circular motion.
function whoFrames() {
  const out = [];
  for (let i = 0; i < 28; i++) {
    const a = i * 0.6;
    out.push(snap(i * FPS_MS, indexOnly, { x: 0.12 * Math.cos(a), y: 0.55 + 0.1 * Math.sin(a) }, 'face'));
  }
  return out;
}

// WHAT: open hand shaking side to side in neutral space.
function whatFrames() {
  const out = [];
  for (let i = 0; i < 28; i++) {
    out.push(snap(i * FPS_MS, openHand, { x: 0.18 * Math.sin(i * 0.9), y: 0.05 }, 'neutral'));
  }
  return out;
}

// J: I-hand descends in signing space, then hooks left and back up a little.
function jFrames() {
  const out = [];
  for (let i = 0; i < 16; i++) {
    const p = i / 15;
    out.push(snap(i * FPS_MS, iHand, { x: 0.05, y: 0.42 - 0.34 * p }, 'neutral'));
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 9) * (Math.PI / 2);
    out.push(snap((16 + i) * FPS_MS, iHand,
      { x: 0.05 - 0.14 * Math.sin(a), y: 0.08 + 0.09 * (1 - Math.cos(a)) }, 'neutral'));
  }
  return out;
}

// Z: index finger draws the zigzag — across, back-and-down, across again.
function zFrames() {
  const out = [];
  const stroke = (t0, from, to, n) => {
    for (let i = 0; i < n; i++) {
      const p = i / (n - 1);
      out.push(snap(t0 + i * FPS_MS, indexOnly,
        { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p }, 'neutral'));
    }
    return t0 + n * FPS_MS;
  };
  let t = stroke(0, { x: -0.15, y: 0.35 }, { x: 0.15, y: 0.35 }, 9);
  t = stroke(t, { x: 0.15, y: 0.35 }, { x: -0.15, y: 0.18 }, 9);
  stroke(t, { x: -0.15, y: 0.18 }, { x: 0.15, y: 0.16 }, 9);
  return out;
}

const CASES = {
  YES: yesFrames, NO: noFrames, WHY: whyFrames, WHO: whoFrames, WHAT: whatFrames,
  J: jFrames, Z: zFrames,
};

describe('phrase detectors', () => {
  for (const [label, gen] of Object.entries(CASES)) {
    it(`${label} scores highest for its own trajectory`, () => {
      const a = analyze(gen());
      expect(a).not.toBeNull();
      const scores = scorePhrases(a);
      expect(scores[0][0]).toBe(label);
    });
  }

  it('a still open hand is not classified as any phrase (motion-gated)', () => {
    const still = [];
    for (let i = 0; i < 20; i++) still.push(snap(i * FPS_MS, openHand, { x: 0, y: 0.1 }, 'neutral'));
    const rec = new DynamicRecognizer();
    let emitted = null;
    for (const s of still) { const r = rec.push(s, s.t); if (r.emit) emitted = r.emit; }
    expect(emitted).toBeNull();
  });
});

describe('motion letters (J/Z) end-to-end', () => {
  for (const letter of ['J', 'Z']) {
    it(`${letter} emits through the recognizer gate as a single-letter token`, () => {
      const rec = new DynamicRecognizer();
      let emitted = null;
      for (const s of CASES[letter]()) {
        const r = rec.push(s, s.t);
        if (r.emit) emitted = r.emit;
      }
      expect(emitted).toBe(letter);
    });
  }

  it('J does not fire on the WHY trajectory (forehead start is a veto)', () => {
    const a = analyze(whyFrames());
    const scores = Object.fromEntries(scorePhrases(a));
    expect(scores.WHY).toBeGreaterThan(scores.J);
  });

  it('Z does not fire on the WHO trajectory (face region, circular)', () => {
    const a = analyze(whoFrames());
    const scores = Object.fromEntries(scorePhrases(a));
    expect(scores.WHO).toBeGreaterThan(scores.Z);
  });
});

describe('DynamicRecognizer gate', () => {
  it('emits a phrase once per gesture, then re-arms only after the hand stills', () => {
    const rec = new DynamicRecognizer();
    const emits = [];
    const play = (frames) => { for (const s of frames) { const r = rec.push(s, s.t); if (r.emit) emits.push(r.emit); } };
    const still = (t0) => { const o = []; for (let i = 0; i < 12; i++) o.push(snap(t0 + i * FPS_MS, fist, { x: 0, y: 0.1 }, 'neutral')); return o; };

    const g1 = yesFrames();
    play(g1);
    const end = g1[g1.length - 1].t;
    play(still(end + FPS_MS));                 // hand goes still → re-arm
    const g2 = yesFrames().map((s) => ({ ...s, t: s.t + end + 1000 }));
    play(g2);

    expect(emits.filter((e) => e === 'YES').length).toBe(2);
  });
});
