import { describe, it, expect } from 'vitest';
import { LogisticRegression } from '../src/models/logreg.js';

/** Three well-separated blobs in 2-d, deterministic. */
function blobs(perClass = 40) {
  let s = 11;
  const rand = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const centers = { A: [0, 0], B: [6, 0], C: [3, 6] };
  const X = [];
  const y = [];
  for (const [label, [cx, cy]] of Object.entries(centers)) {
    for (let i = 0; i < perClass; i++) {
      X.push([cx + (rand() - 0.5) * 1.5, cy + (rand() - 0.5) * 1.5]);
      y.push(label);
    }
  }
  return { X, y };
}

describe('LogisticRegression', () => {
  it('learns a separable problem', () => {
    const { X, y } = blobs();
    const m = new LogisticRegression({ epochs: 200 }).fit(X, y);
    const correct = X.filter((row, i) => m.classify(row)?.label === y[i]).length;
    expect(correct / X.length).toBeGreaterThan(0.95);
  });

  it('drives the training loss down', () => {
    const { X, y } = blobs();
    const m = new LogisticRegression({ epochs: 200 }).fit(X, y);
    expect(m.history.at(-1).loss).toBeLessThan(m.history[0].loss);
  });

  it('is reproducible for a seed', () => {
    const { X, y } = blobs();
    const a = new LogisticRegression({ epochs: 50, seed: 4 }).fit(X, y);
    const b = new LogisticRegression({ epochs: 50, seed: 4 }).fit(X, y);
    expect(a.predictProba([0, 0])).toEqual(b.predictProba([0, 0]));
  });

  it('produces a probability distribution that sums to 1', () => {
    const { X, y } = blobs();
    const m = new LogisticRegression({ epochs: 100 }).fit(X, y);
    const total = m.predictProba([3, 3]).reduce((a, r) => a + r.p, 0);
    expect(total).toBeCloseTo(1, 6);
  });

  it('abstains instead of guessing when no class is confident', () => {
    const { X, y } = blobs();
    // A floor above 1/3 forces abstention at the point equidistant from all three blobs.
    const m = new LogisticRegression({ epochs: 200, minConfidence: 0.99 }).fit(X, y);
    expect(m.classify([3, 2])).toBeNull();
  });

  it('computes scaling statistics from the data it was fitted on', () => {
    const { X, y } = blobs();
    const m = new LogisticRegression({ epochs: 20 }).fit(X, y);
    const meanOfX = X.reduce((a, r) => a + r[0], 0) / X.length;
    expect(m.mean[0]).toBeCloseTo(meanOfX, 6);
  });

  it('survives a constant feature without dividing by zero', () => {
    const { X, y } = blobs();
    const padded = X.map((r) => [...r, 1]); // zero variance
    const m = new LogisticRegression({ epochs: 50 }).fit(padded, y);
    const probs = m.predictProba([0, 0, 1]);
    expect(probs.every((p) => Number.isFinite(p.p))).toBe(true);
  });

  it('round-trips through JSON', () => {
    const { X, y } = blobs();
    const m = new LogisticRegression({ epochs: 100 }).fit(X, y);
    const revived = LogisticRegression.fromJSON(JSON.parse(JSON.stringify(m.toJSON())));
    expect(revived.classify([6, 0])).toEqual(m.classify([6, 0]));
  });

  it('refuses to train on a single class', () => {
    expect(() => new LogisticRegression().fit([[1, 2], [3, 4]], ['A', 'A']))
      .toThrow(/at least 2 classes/);
  });

  it('refuses mismatched X and y', () => {
    expect(() => new LogisticRegression().fit([[1, 2]], ['A', 'B'])).toThrow(/length mismatch/);
  });
});
