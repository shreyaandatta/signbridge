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

const CASES = { YES: yesFrames, NO: noFrames, WHY: whyFrames, WHO: whoFrames, WHAT: whatFrames };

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
