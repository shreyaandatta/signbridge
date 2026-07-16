import { describe, it, expect } from 'vitest';
import { extractFeatures } from '../src/vision/features.js';

/** A crude flat-hand landmark set (palm to camera, fingers up), good enough for invariance tests. */
function flatHand() {
  const pts = [
    [0.50, 0.90], // wrist
    [0.44, 0.84], [0.40, 0.78], [0.37, 0.72], [0.35, 0.67], // thumb
    [0.47, 0.66], [0.46, 0.55], [0.45, 0.48], [0.45, 0.42], // index
    [0.51, 0.64], [0.51, 0.52], [0.51, 0.44], [0.51, 0.38], // middle
    [0.55, 0.66], [0.56, 0.55], [0.57, 0.48], [0.57, 0.43], // ring
    [0.59, 0.69], [0.61, 0.60], [0.62, 0.54], [0.63, 0.50], // pinky
  ];
  return pts.map(([x, y]) => ({ x, y, z: 0 }));
}

function transform(hand, { dx = 0, dy = 0, scale = 1 }) {
  const cx = 0.5, cy = 0.5;
  return hand.map((p) => ({
    x: (p.x - cx) * scale + cx + dx,
    y: (p.y - cy) * scale + cy + dy,
    z: p.z,
  }));
}

describe('extractFeatures', () => {
  it('returns null for missing/short landmark sets', () => {
    expect(extractFeatures(null)).toBeNull();
    expect(extractFeatures([{ x: 0, y: 0 }])).toBeNull();
  });

  it('is invariant to translation (DESIGN §15)', () => {
    const a = extractFeatures(flatHand());
    const b = extractFeatures(transform(flatHand(), { dx: 0.2, dy: -0.15 }));
    for (let i = 0; i < a.vec.length; i++) {
      expect(b.vec[i]).toBeCloseTo(a.vec[i], 4);
    }
  });

  it('is invariant to scale', () => {
    const a = extractFeatures(flatHand());
    const b = extractFeatures(transform(flatHand(), { scale: 1.6 }));
    for (let i = 0; i < a.vec.length; i++) {
      expect(b.vec[i]).toBeCloseTo(a.vec[i], 4);
    }
  });

  it('normalizes the wrist to the origin', () => {
    const f = extractFeatures(flatHand());
    expect(f.cpts[0][0]).toBeCloseTo(0, 6);
    expect(f.cpts[0][1]).toBeCloseTo(0, 6);
  });
});
