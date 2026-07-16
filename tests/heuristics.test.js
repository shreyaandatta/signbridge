import { describe, it, expect } from 'vitest';
import { classifyStatic, SUPPORTED_SIGNS } from '../src/vision/heuristics.js';

/**
 * N-vs-S regression. N was previously absent from the classifier, so signing N fell back to the
 * nearest fist shape (S). These build one curled fist and change ONLY the thumb: across the
 * front + high → S; tucked behind + low → N. That isolates the depth/height cue the fix relies
 * on (real-world N/S is marginal — see README — but the discrimination logic must hold here).
 */

// A curled fist in the canonical frame (wrist origin, y up, fingertips folded toward the palm).
function fistBase() {
  return {
    0: [0, 0, 0],                                              // wrist
    1: [0.4, 0.2, 0], 2: [0.5, 0.45, 0], 3: [0.45, 0.68, 0],  // thumb CMC/MCP/IP (TIP set per case)
    5: [0.35, 0.9, 0], 6: [0.4, 1.22, 0.05], 7: [0.38, 1.02, 0.35], 8: [0.34, 0.8, 0.45],    // index
    9: [0.0, 1.0, 0], 10: [0.02, 1.32, 0.05], 11: [0.0, 1.05, 0.4], 12: [-0.02, 0.82, 0.5],  // middle
    13: [-0.3, 0.92, 0], 14: [-0.34, 1.2, 0.05], 15: [-0.32, 1.0, 0.38], 16: [-0.28, 0.8, 0.46], // ring
    17: [-0.55, 0.75, 0], 18: [-0.6, 1.0, 0.05], 19: [-0.58, 0.85, 0.32], 20: [-0.52, 0.68, 0.4], // pinky
  };
}

function withThumbTip(tip) {
  const map = fistBase();
  map[4] = tip;
  const cpts = [];
  for (let i = 0; i < 21; i++) cpts[i] = map[i];
  return { cpts, orientDeg: 90 };
}

describe('N vs S fist-family separation', () => {
  it('lists both N and S as supported', () => {
    expect(SUPPORTED_SIGNS).toContain('N');
    expect(SUPPORTED_SIGNS).toContain('S');
  });

  it('thumb across the front + high classifies as S', () => {
    const res = classifyStatic(withThumbTip([0, 0.95, -0.25]));
    expect(res?.label).toBe('S');
  });

  it('thumb tucked behind + low classifies as N (not S)', () => {
    const res = classifyStatic(withThumbTip([-0.15, 0.5, 0.7]));
    expect(res?.label).toBe('N');
  });
});
