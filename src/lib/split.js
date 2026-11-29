/**
 * Grouped train / validation / test splitting (DESIGN Track A Phase 3).
 *
 * This file exists to enforce one rule: never split landmark samples at random.
 *
 * MediaPipe emits ~30 frames a second, so holding a letter up for two seconds yields ~60
 * near-identical samples. A random split scatters those twins across train and test, the
 * classifier is then scored on frames it has effectively already memorized, and accuracy
 * comes out high for a reason that has nothing to do with recognition. The failure is
 * silent — there is no error, just a number that flatters.
 *
 * So samples are split by GROUP — one signer, or one capture session — and a group lands
 * entirely inside one split. Test accuracy then answers the only question worth asking:
 * does this work on a hand it has never seen?
 *
 * The cost is that the numbers get worse. That is the correct direction.
 */

/** Split ratios. Val exists to tune on; test is opened once, at the end. */
export const DEFAULT_RATIOS = { train: 0.6, val: 0.2, test: 0.2 };

/**
 * The group a sample belongs to. `group` is preferred; `signer` and `session` are accepted
 * because captures in the wild get labeled one of those three ways.
 * @returns {string|null} null when the sample carries no grouping at all
 */
export function groupOf(sample) {
  const g = sample.group ?? sample.signer ?? sample.session;
  return g == null || g === '' ? null : String(g);
}

/** Deterministic RNG (mulberry32) so a given seed always yields the same split. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Bucket samples by group, preserving order within a group.
 * @returns {Map<string, object[]>}
 */
export function groupSamples(samples) {
  const groups = new Map();
  const ungrouped = [];
  for (const s of samples) {
    const g = groupOf(s);
    if (g == null) {
      ungrouped.push(s);
      continue;
    }
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(s);
  }
  if (ungrouped.length) {
    throw new Error(
      `${ungrouped.length} of ${samples.length} samples have no group.\n`
        + 'Every sample needs a "group" (or "signer"/"session") field naming who produced it,\n'
        + 'so that one person\'s frames cannot appear in both train and test. Add it at capture\n'
        + 'time, or backfill with: node scripts/split.mjs <file> --assign-group=<name>',
    );
  }
  return groups;
}

/**
 * Assign whole groups to splits, greedily filling whichever split is furthest below quota.
 *
 * Exact ratios are unreachable when groups are indivisible, so this targets sample counts
 * rather than group counts — ten sessions of wildly different length should still produce a
 * roughly 60/20/20 split of actual data.
 */
function assignGroups(groups, ratios, seed) {
  const total = [...groups.values()].reduce((n, g) => n + g.length, 0);
  const quota = {
    train: total * ratios.train,
    val: total * ratios.val,
    test: total * ratios.test,
  };
  const filled = { train: 0, val: 0, test: 0 };
  const assignment = new Map();

  // Largest groups first: placing the big, lumpy ones early leaves the small groups to
  // even out the remainder. Ties broken by seeded shuffle so the split is reproducible
  // but not an artifact of insertion order.
  const rand = rng(seed);
  const ordered = [...groups.entries()]
    .map(([name, samples]) => ({ name, samples, jitter: rand() }))
    .sort((a, b) => b.samples.length - a.samples.length || a.jitter - b.jitter);

  for (const { name, samples } of ordered) {
    // "Furthest below quota" measured as a fraction of quota, so a split wanting 20% of the
    // data is not perpetually out-competed by one wanting 60%.
    let best = null;
    let bestDeficit = -Infinity;
    for (const split of ['train', 'val', 'test']) {
      if (quota[split] <= 0) continue;
      const deficit = (quota[split] - filled[split]) / quota[split];
      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        best = split;
      }
    }
    assignment.set(name, best);
    filled[best] += samples.length;
  }
  return assignment;
}

/**
 * Split a dataset into train/val/test along group boundaries.
 *
 * @param {{samples: object[]}} dataset
 * @param {{ratios?: object, seed?: number}} [opts]
 * @returns {{train: object[], val: object[], test: object[], groups: object, warnings: string[]}}
 */
export function splitDataset(dataset, { ratios = DEFAULT_RATIOS, seed = 1 } = {}) {
  const samples = dataset?.samples;
  if (!Array.isArray(samples) || !samples.length) throw new Error('Dataset has no samples.');

  const sum = ratios.train + ratios.val + ratios.test;
  if (Math.abs(sum - 1) > 1e-6) throw new Error(`Ratios must sum to 1, got ${sum}.`);

  const groups = groupSamples(samples);
  if (groups.size < 3) {
    throw new Error(
      `Need at least 3 groups to make a train/val/test split; found ${groups.size} `
        + `(${[...groups.keys()].join(', ')}).\n`
        + 'A grouped split is only meaningful when different groups are genuinely different\n'
        + 'signers or sessions. Capture more, or generate a synthetic multi-signer set with:\n'
        + '  node scripts/synth.mjs',
    );
  }

  const assignment = assignGroups(groups, ratios, seed);
  const out = { train: [], val: [], test: [] };
  const groupsBySplit = { train: [], val: [], test: [] };
  for (const [name, split] of assignment) {
    out[split].push(...groups.get(name));
    groupsBySplit[split].push(name);
  }

  const warnings = [];
  for (const split of ['train', 'val', 'test']) {
    if (!out[split].length) warnings.push(`${split} split is empty — too few groups for these ratios.`);
  }

  // A label present at test time but absent from training cannot be predicted. Surfacing it
  // here stops it being mistaken for a model failure later.
  const trainLabels = new Set(out.train.map((s) => s.label));
  const missing = [...new Set(out.test.map((s) => s.label))].filter((l) => !trainLabels.has(l));
  if (missing.length) {
    warnings.push(`labels in test but never trained on: ${missing.join(', ')} — these can never be right.`);
  }

  assertNoLeakage(out);
  return { ...out, groups: groupsBySplit, warnings };
}

/**
 * Re-verify after the fact that no group spans two splits.
 *
 * Cheap, and it means a leaky split fails loudly instead of quietly inflating a score.
 * @throws if any group appears in more than one split
 */
export function assertNoLeakage({ train, val, test }) {
  const seen = new Map();
  for (const [split, rows] of [['train', train], ['val', val], ['test', test]]) {
    for (const s of rows) {
      const g = groupOf(s);
      const prev = seen.get(g);
      if (prev && prev !== split) {
        throw new Error(`Leakage: group "${g}" appears in both ${prev} and ${split}.`);
      }
      seen.set(g, split);
    }
  }
  return true;
}

/** Per-split, per-label counts — the table worth reading before trusting any result. */
export function summarize(split) {
  const rows = {};
  for (const name of ['train', 'val', 'test']) {
    const counts = {};
    for (const s of split[name]) counts[s.label] = (counts[s.label] || 0) + 1;
    rows[name] = {
      samples: split[name].length,
      groups: split.groups?.[name]?.length ?? new Set(split[name].map(groupOf)).size,
      labels: Object.keys(counts).length,
      counts,
    };
  }
  return rows;
}
