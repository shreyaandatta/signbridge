import { describe, it, expect } from 'vitest';
import { featurizeSample, featurizeAll, featureOptionsFromFlags, describeFeatureOptions } from '../src/lib/featurize.js';
import { extractFeatures, DEFAULT_FEATURE_OPTIONS } from '../src/vision/features.js';
import { generateDataset } from '../src/lib/synth.js';

const dataset = generateDataset({ signers: 3, perLabel: 2, seed: 5 });
const sample = dataset.samples[0];
const raw = sample.landmarks.map(([x, y, z]) => ({ x, y, z }));

describe('extractFeatures ablation options', () => {
  it('defaults are unchanged when no options are passed', () => {
    const a = extractFeatures(raw);
    const b = extractFeatures(raw, DEFAULT_FEATURE_OPTIONS);
    expect(Array.from(a.vec)).toEqual(Array.from(b.vec));
  });

  it('centering moves the wrist to the origin, and disabling it does not', () => {
    const on = extractFeatures(raw);
    expect(Math.hypot(...on.cpts[0])).toBeLessThan(1e-9);
    const off = extractFeatures(raw, { center: false });
    expect(Math.hypot(...off.cpts[0])).toBeGreaterThan(1e-6);
  });

  it('disabling rotation changes the vector', () => {
    const on = Array.from(extractFeatures(raw).vec);
    const off = Array.from(extractFeatures(raw, { rotate: false }).vec);
    expect(off).not.toEqual(on);
  });

  it('disabling orientation zeroes the two orientation dimensions', () => {
    const off = extractFeatures(raw, { orientation: false }).vec;
    expect(off[63]).toBe(0);
    expect(off[64]).toBe(0);
  });

  it('reports the same orientation angle whether or not rotation is applied', () => {
    expect(extractFeatures(raw, { rotate: false }).orientDeg)
      .toBeCloseTo(extractFeatures(raw).orientDeg, 9);
  });

  it('returns null on a degenerate hand', () => {
    expect(extractFeatures(Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 })))).toBeNull();
    expect(extractFeatures([{ x: 0, y: 0, z: 0 }])).toBeNull();
  });
});

describe('featurizeSample', () => {
  it('appends world depth as a final dimension when enabled', () => {
    expect(featurizeSample(sample, { world: true }).vec.length).toBe(66);
    expect(featurizeSample(sample, { world: false }).vec.length).toBe(65);
  });

  it('carries the label and group through', () => {
    const row = featurizeSample(sample);
    expect(row.label).toBe(sample.label);
    expect(row.group).toBe(sample.group);
  });

  it('substitutes 0 for missing world landmarks rather than dropping the sample', () => {
    const row = featurizeSample({ ...sample, worldLandmarks: null }, { world: true });
    expect(row.vec.length).toBe(66);
    expect(row.vec[65]).toBe(0);
  });
});

describe('featurizeAll', () => {
  it('counts samples it could not featurize', () => {
    const flat = Array.from({ length: 21 }, () => [0.5, 0.5, 0]);
    const { rows, dropped } = featurizeAll([sample, { label: 'X', group: 'g', landmarks: flat }]);
    expect(rows.length).toBe(1);
    expect(dropped).toBe(1);
  });
});

describe('featureOptionsFromFlags', () => {
  it('is all-on with no flags', () => {
    expect(featureOptionsFromFlags([])).toEqual(DEFAULT_FEATURE_OPTIONS);
  });

  it('maps each flag to its switch', () => {
    expect(featureOptionsFromFlags(['--no-rotation']).rotate).toBe(false);
    expect(featureOptionsFromFlags(['--no-mirror']).mirror).toBe(false);
    expect(featureOptionsFromFlags(['--no-scale']).scale).toBe(false);
    expect(featureOptionsFromFlags(['--no-center']).center).toBe(false);
    expect(featureOptionsFromFlags(['--no-orientation']).orientation).toBe(false);
  });

  it('describes what is switched off', () => {
    expect(describeFeatureOptions(DEFAULT_FEATURE_OPTIONS, true)).toBe('full feature set');
    expect(describeFeatureOptions(featureOptionsFromFlags(['--no-mirror']), false))
      .toMatch(/mirror.*world|world.*mirror/);
  });
});
