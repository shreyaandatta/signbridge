import { describe, it, expect } from 'vitest';
import { TokenGate } from '../src/vision/gate.js';

const P = (label, confidence = 0.9) => ({ label, confidence });

function run(gate, frames) {
  const emitted = [];
  for (const [pred, t] of frames) {
    for (const ev of gate.push(pred, t)) emitted.push(ev);
  }
  return emitted;
}

describe('TokenGate', () => {
  it('emits a token only after the label is held past holdMs', () => {
    const gate = new TokenGate({ holdMs: 500, threshold: 0.5 });
    const out = run(gate, [
      [P('A'), 0], [P('A'), 200], [P('A'), 400], [P('A'), 520],
    ]);
    expect(out.filter((e) => e.type === 'token')).toEqual([{ type: 'token', label: 'A' }]);
  });

  it('does not double-emit while the sign is held (debounce lock)', () => {
    const gate = new TokenGate({ holdMs: 400, threshold: 0.5 });
    const out = run(gate, [
      [P('A'), 0], [P('A'), 450], [P('A'), 700], [P('A'), 900], [P('A'), 1200],
    ]);
    expect(out.filter((e) => e.type === 'token').length).toBe(1);
  });

  it('ignores brief flicker below the hold time', () => {
    const gate = new TokenGate({ holdMs: 500, threshold: 0.5 });
    const out = run(gate, [
      [P('A'), 0], [P('B'), 100], [P('A'), 200], [P('C'), 300],
    ]);
    expect(out.filter((e) => e.type === 'token')).toEqual([]);
  });

  it('rejects predictions below the confidence threshold', () => {
    const gate = new TokenGate({ holdMs: 300, threshold: 0.6 });
    const out = run(gate, [
      [P('A', 0.4), 0], [P('A', 0.4), 200], [P('A', 0.4), 400],
    ]);
    expect(out).toEqual([]);
  });

  it('allows a deliberate double letter after release', () => {
    const gate = new TokenGate({ holdMs: 300, threshold: 0.5, releaseMs: 200 });
    const out = run(gate, [
      [P('L'), 0], [P('L'), 350],          // first L
      [null, 700], [null, 950],            // hand away long enough to release
      [P('L'), 1100], [P('L'), 1450],      // second L
    ]);
    expect(out.filter((e) => e.type === 'token').length).toBe(2);
  });

  it('does not re-emit the same held letter when confidence wobbles around threshold', () => {
    // The "SSS" bug: holding one letter whose confidence dips below then back above the
    // threshold must stay locked and emit exactly once, not once per recovery.
    const gate = new TokenGate({ holdMs: 300, threshold: 0.6, releaseMs: 280 });
    const out = run(gate, [
      [P('S', 0.9), 0], [P('S', 0.9), 350],   // emit S once
      [P('S', 0.45), 700],                      // dip below threshold, still S
      [P('S', 0.9), 1050],                      // recovers
      [P('S', 0.4), 1400],                      // dips again
      [P('S', 0.9), 1750],                      // recovers again
    ]);
    expect(out.filter((e) => e.type === 'token').length).toBe(1);
  });

  it('produces word and sentence breaks as the hand stays absent', () => {
    const gate = new TokenGate({ holdMs: 300, threshold: 0.5, wordBreakMs: 1000, sentenceBreakMs: 3000 });
    const out = run(gate, [
      [P('A'), 0], [P('A'), 350],
      [null, 1400],  // > wordBreakMs since last seen
      [null, 3500],  // > sentenceBreakMs
    ]);
    const types = out.map((e) => e.type);
    expect(types).toContain('wordBreak');
    expect(types).toContain('sentenceBreak');
  });
});
