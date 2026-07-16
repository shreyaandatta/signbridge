import { describe, it, expect } from 'vitest';
import { TokenGate } from '../src/vision/gate.js';

/**
 * Regression for the "endless flicker, letter never registers" bug (translate.js loop).
 *
 * requestAnimationFrame (~60fps) runs faster than the camera (~30fps). The old loop fed the
 * gate `null` on every rAF tick that had no new video frame, which cleared the held candidate
 * every other frame so the hold timer could never complete. The fix: only feed the gate on a
 * genuinely new frame. These tests encode both halves so the regression can't return.
 */
const HOLD = 550;
const RAF = 1000 / 60;   // ~16.7ms tick
const CAMERA = 1000 / 30; // ~33.3ms per real frame
const STEADY = { label: 'A', confidence: 0.9 };

/** Emulate a still hand: a new camera frame every ~33ms, sampled by a ~60fps rAF loop. */
function simulate({ feedStaleNulls }) {
  const gate = new TokenGate({ holdMs: HOLD, threshold: 0.5 });
  let emitted = 0;
  let lastVideoTime = -1;

  for (let t = 0; t <= 2000; t += RAF) {
    const videoTime = Math.floor(t / CAMERA); // advances at camera rate
    const newFrame = videoTime !== lastVideoTime;

    let events = null;
    if (newFrame) {
      lastVideoTime = videoTime;
      events = gate.push(STEADY, t);           // real detection on a fresh frame
    } else if (feedStaleNulls) {
      events = gate.push(null, t);             // the bug: phantom "no hand" on stale ticks
    }
    if (events) emitted += events.filter((e) => e.type === 'token').length;
  }
  return emitted;
}

describe('translate loop frame sampling', () => {
  it('a still hand registers when only new frames are processed (the fix)', () => {
    expect(simulate({ feedStaleNulls: false })).toBeGreaterThanOrEqual(1);
  });

  it('feeding phantom "no hand" on stale rAF ticks breaks registration (the bug)', () => {
    expect(simulate({ feedStaleNulls: true })).toBe(0);
  });
});
