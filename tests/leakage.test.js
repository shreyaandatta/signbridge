/**
 * The claim that a random split inflates accuracy is the load-bearing assumption behind every
 * number this project reports, so it is measured here rather than asserted in a comment.
 *
 * Same data, same model, same features — only the split changes. If the random split ever
 * stops beating the grouped split, either the generator has lost its per-signer character or
 * the grouping has stopped being enforced, and both are worth failing a build over.
 */
import { describe, it, expect } from 'vitest';
import { generateDataset } from '../src/lib/synth.js';
import { splitDataset } from '../src/lib/split.js';
import { featurizeAll } from '../src/lib/featurize.js';
import { createModel, runModel } from '../src/models/index.js';
import { computeMetrics } from '../src/eval/metrics.js';

/** Shuffle every sample together and cut, ignoring which signer produced what. The wrong way. */
function randomSplit(samples, seed = 3) {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rows = [...samples];
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  const cut = Math.floor(rows.length * 0.6);
  return { train: rows.slice(0, cut), val: rows.slice(cut) };
}

function accuracyOf(trainSamples, evalSamples, model = 'knn') {
  const train = featurizeAll(trainSamples);
  const target = featurizeAll(evalSamples);
  const results = runModel(createModel(model), train.rows, target.rows);
  return computeMetrics(results).accuracy;
}

describe('random vs grouped splitting', () => {
  const dataset = generateDataset({ signers: 8, perLabel: 25, seed: 7 });

  it('a random split reports substantially higher accuracy than an honest grouped one', () => {
    const random = randomSplit(dataset.samples);
    const grouped = splitDataset(dataset, { seed: 1 });

    const leaky = accuracyOf(random.train, random.val);
    const honest = accuracyOf(grouped.train, grouped.val);

    // The leaky number is the one that looks good in a README and means nothing.
    expect(leaky).toBeGreaterThan(honest);
    expect(leaky).toBeGreaterThan(0.97);
  });

  it('the grouped split scores on signers the model has genuinely never seen', () => {
    const grouped = splitDataset(dataset, { seed: 1 });
    const trainGroups = new Set(grouped.train.map((s) => s.group));
    const valGroups = new Set(grouped.val.map((s) => s.group));
    for (const g of valGroups) expect(trainGroups.has(g)).toBe(false);
  });
});
