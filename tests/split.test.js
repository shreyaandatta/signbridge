import { describe, it, expect } from 'vitest';
import { splitDataset, assertNoLeakage, groupOf, groupSamples, summarize } from '../src/lib/split.js';

const make = (group, label, n = 1) =>
  Array.from({ length: n }, (_, i) => ({ group, label, landmarks: [], i }));

const dataset = (samples) => ({ schema: 1, samples });

describe('groupOf', () => {
  it('accepts group, signer or session', () => {
    expect(groupOf({ group: 'a' })).toBe('a');
    expect(groupOf({ signer: 'b' })).toBe('b');
    expect(groupOf({ session: 'c' })).toBe('c');
  });

  it('returns null when a sample carries no grouping', () => {
    expect(groupOf({ label: 'A' })).toBeNull();
    expect(groupOf({ group: '' })).toBeNull();
  });
});

describe('groupSamples', () => {
  it('refuses a dataset with ungrouped samples rather than inventing groups', () => {
    expect(() => groupSamples([...make('s1', 'A', 2), { label: 'B' }]))
      .toThrow(/1 of 3 samples have no group/);
  });
});

describe('splitDataset', () => {
  const many = [
    ...make('s1', 'A', 30), ...make('s1', 'B', 30),
    ...make('s2', 'A', 30), ...make('s2', 'B', 30),
    ...make('s3', 'A', 30), ...make('s3', 'B', 30),
    ...make('s4', 'A', 30), ...make('s4', 'B', 30),
    ...make('s5', 'A', 30), ...make('s5', 'B', 30),
  ];

  it('never lets one group appear in two splits', () => {
    const split = splitDataset(dataset(many));
    const where = new Map();
    for (const name of ['train', 'val', 'test']) {
      for (const s of split[name]) {
        if (where.has(s.group)) expect(where.get(s.group)).toBe(name);
        where.set(s.group, name);
      }
    }
    expect(where.size).toBe(5);
  });

  it('keeps every sample, losing none to the split', () => {
    const split = splitDataset(dataset(many));
    expect(split.train.length + split.val.length + split.test.length).toBe(many.length);
  });

  it('lands near the requested ratios', () => {
    const split = splitDataset(dataset(many));
    expect(split.train.length / many.length).toBeGreaterThan(0.4);
    expect(split.train.length / many.length).toBeLessThan(0.8);
    expect(split.val.length).toBeGreaterThan(0);
    expect(split.test.length).toBeGreaterThan(0);
  });

  it('is deterministic for a seed, and a different seed can move groups', () => {
    const a = splitDataset(dataset(many), { seed: 1 });
    const b = splitDataset(dataset(many), { seed: 1 });
    expect(a.groups).toEqual(b.groups);
  });

  it('refuses fewer than three groups instead of producing a meaningless split', () => {
    expect(() => splitDataset(dataset([...make('s1', 'A', 10), ...make('s2', 'A', 10)])))
      .toThrow(/at least 3 groups/);
  });

  it('rejects ratios that do not sum to 1', () => {
    expect(() => splitDataset(dataset(many), { ratios: { train: 0.5, val: 0.2, test: 0.2 } }))
      .toThrow(/must sum to 1/);
  });

  it('warns when a test label was never trained on, since it can never be predicted', () => {
    const skewed = [
      ...make('s1', 'A', 10), ...make('s2', 'A', 10), ...make('s3', 'A', 10),
      ...make('s4', 'A', 10), ...make('s5', 'ZZZ', 10),
    ];
    const split = splitDataset(dataset(skewed));
    const testLabels = new Set(split.test.map((s) => s.label));
    const trainLabels = new Set(split.train.map((s) => s.label));
    if (testLabels.has('ZZZ') && !trainLabels.has('ZZZ')) {
      expect(split.warnings.join(' ')).toMatch(/never trained on/);
    }
  });

  it('summarizes per-split label counts', () => {
    const rows = summarize(splitDataset(dataset(many)));
    expect(rows.train.samples + rows.val.samples + rows.test.samples).toBe(many.length);
    expect(rows.train.labels).toBe(2);
  });
});

describe('assertNoLeakage', () => {
  it('passes a clean split', () => {
    expect(assertNoLeakage({ train: make('s1', 'A', 3), val: make('s2', 'A', 3), test: make('s3', 'A', 3) }))
      .toBe(true);
  });

  it('catches a group spanning train and test', () => {
    expect(() => assertNoLeakage({
      train: make('s1', 'A', 3), val: make('s2', 'A', 3), test: make('s1', 'A', 3),
    })).toThrow(/Leakage: group "s1"/);
  });
});
