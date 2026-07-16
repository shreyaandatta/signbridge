import { describe, it, expect } from 'vitest';
import { computeMetrics, formatMarkdown } from '../src/eval/metrics.js';

describe('computeMetrics', () => {
  it('scores a perfect classifier at 100% accuracy and F1 1', () => {
    const m = computeMetrics([
      { actual: 'A', predicted: 'A' },
      { actual: 'B', predicted: 'B' },
    ]);
    expect(m.accuracy).toBe(1);
    expect(m.macroF1).toBe(1);
    expect(m.abstentionRate).toBe(0);
  });

  it('computes per-class precision/recall from confusions', () => {
    // Two A's (one right, one predicted B), two B's (both right).
    const m = computeMetrics([
      { actual: 'A', predicted: 'A' },
      { actual: 'A', predicted: 'B' },
      { actual: 'B', predicted: 'B' },
      { actual: 'B', predicted: 'B' },
    ]);
    expect(m.accuracy).toBe(0.75);
    // A: tp1 fn1 fp0 → recall .5, precision 1
    expect(m.perClass.A.recall).toBeCloseTo(0.5, 5);
    expect(m.perClass.A.precision).toBe(1);
    // B: tp2 fp1 fn0 → recall 1, precision 2/3
    expect(m.perClass.B.recall).toBe(1);
    expect(m.perClass.B.precision).toBeCloseTo(2 / 3, 5);
  });

  it('treats null predictions as abstentions (recall miss, not a false positive)', () => {
    const m = computeMetrics([
      { actual: 'A', predicted: null },
      { actual: 'A', predicted: 'A' },
    ]);
    expect(m.abstained).toBe(1);
    expect(m.abstentionRate).toBe(0.5);
    expect(m.perClass.A.recall).toBe(0.5);
    expect(m.perClass.A.precision).toBe(1); // the one prediction it made was correct
    expect(m.confusion.A['∅']).toBe(1);
  });

  it('counts a predicted label absent from the actual set as a false positive', () => {
    const m = computeMetrics([{ actual: 'A', predicted: 'S' }]);
    expect(m.perClass.S.fp).toBe(1);
    expect(m.perClass.A.recall).toBe(0);
  });

  it('produces a markdown report with the confusion matrix', () => {
    const md = formatMarkdown(computeMetrics([{ actual: 'A', predicted: 'A' }]));
    expect(md).toContain('Accuracy');
    expect(md).toContain('actual \\ pred');
  });
});
