import { describe, it, expect } from 'vitest';
import { worldThumbDepth } from '../src/vision/featuresWorld.js';

/** Minimal world hand: a palm roughly in the z=0 plane, thumb offset along +z or -z. */
function hand(thumbZ) {
  const w = new Array(21).fill(null).map(() => ({ x: 0, y: 0, z: 0 }));
  w[0] = { x: 0, y: 0, z: 0 };        // wrist
  w[5] = { x: 0.4, y: 0.9, z: 0 };    // index MCP
  w[9] = { x: 0.0, y: 1.0, z: 0 };    // middle MCP (defines hand scale)
  w[17] = { x: -0.5, y: 0.8, z: 0 };  // pinky MCP
  w[4] = { x: 0.1, y: 0.6, z: thumbZ }; // thumb tip, offset off the palm plane
  return w;
}

function transform(pts, { t = { x: 0, y: 0, z: 0 }, s = 1, rot = 0 }) {
  const c = Math.cos(rot), sn = Math.sin(rot);
  return pts.map((p) => ({
    x: (p.x * c - p.z * sn) * s + t.x,
    y: p.y * s + t.y,
    z: (p.x * sn + p.z * c) * s + t.z,
  }));
}

describe('worldThumbDepth', () => {
  it('gives opposite signs for thumb in front vs behind the palm plane', () => {
    const front = worldThumbDepth(hand(+0.4), 'Right');
    const back = worldThumbDepth(hand(-0.4), 'Right');
    expect(Math.sign(front)).toBe(-Math.sign(back));
    expect(front).not.toBeCloseTo(0, 2);
  });

  it('is invariant to translation, uniform scale, and rotation', () => {
    const base = worldThumbDepth(hand(0.4), 'Right');
    const moved = worldThumbDepth(transform(hand(0.4), { t: { x: 5, y: -2, z: 3 } }), 'Right');
    const scaled = worldThumbDepth(transform(hand(0.4), { s: 2.5 }), 'Right');
    const rotated = worldThumbDepth(transform(hand(0.4), { rot: 0.7 }), 'Right');
    expect(moved).toBeCloseTo(base, 4);
    expect(scaled).toBeCloseTo(base, 4);
    expect(rotated).toBeCloseTo(base, 4);
  });

  it('normalizes the sign across handedness (same physical pose → same sign)', () => {
    // Mirror the hand across x (turns a right hand into a left-hand geometry); with the
    // handedness flag the reported depth sign should stay consistent for the same thumb side.
    const right = worldThumbDepth(hand(0.4), 'Right');
    const mirrored = hand(0.4).map((p) => ({ x: -p.x, y: p.y, z: p.z }));
    const left = worldThumbDepth(mirrored, 'Left');
    expect(Math.sign(left)).toBe(Math.sign(right));
  });

  it('returns null for missing/short input', () => {
    expect(worldThumbDepth(null, 'Right')).toBeNull();
    expect(worldThumbDepth([{ x: 0, y: 0, z: 0 }], 'Right')).toBeNull();
  });
});
