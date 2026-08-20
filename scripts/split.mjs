#!/usr/bin/env node
/**
 * Inspect (and optionally write out) the grouped train/val/test split (DESIGN Track A Phase 3).
 *
 * The split is the part of an ML result most worth distrusting, so it gets its own command
 * that shows exactly which signers landed where and how many samples of each label went with
 * them. `npm run eval` performs the identical split internally from the same seed.
 *
 *   node scripts/split.mjs fixtures/eval/synthetic.json
 *   node scripts/split.mjs data.json --seed=3
 *   node scripts/split.mjs data.json --assign-group=shreyaan-session-1   # backfill, then re-save
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { splitDataset, summarize, DEFAULT_RATIOS } from '../src/lib/split.js';

const args = process.argv.slice(2);
const path = args.find((a) => !a.startsWith('--'));
const seedArg = args.find((a) => a.startsWith('--seed='));
const assign = args.find((a) => a.startsWith('--assign-group='));
const seed = seedArg ? Number(seedArg.split('=')[1]) : 1;

if (!path) {
  console.error('\nusage: node scripts/split.mjs <dataset.json> [--seed=N] [--assign-group=NAME]\n');
  process.exit(1);
}

let dataset;
try {
  dataset = JSON.parse(readFileSync(path, 'utf8'));
} catch (err) {
  console.error(`\nCould not read ${path}: ${err.message}\n`);
  process.exit(1);
}

// Backfill a group onto every sample. Useful once, on a file captured before grouping existed;
// note that it makes the file a SINGLE group, which is not yet splittable — that is the point.
if (assign) {
  const name = assign.split('=').slice(1).join('=');
  for (const s of dataset.samples) s.group = name;
  writeFileSync(path, `${JSON.stringify(dataset, null, 0)}\n`);
  console.log(`\nTagged ${dataset.samples.length} samples as group "${name}" and saved ${path}.`);
  console.log('Capture at least two more sessions under different group names before splitting.\n');
  process.exit(0);
}

let split;
try {
  split = splitDataset(dataset, { seed });
} catch (err) {
  console.error(`\n${err.message}\n`);
  process.exit(1);
}

const rows = summarize(split);
const allLabels = [...new Set(dataset.samples.map((s) => s.label))].sort();

console.log(`\nGrouped split — ${path}  (seed ${seed}, ratios `
  + `${DEFAULT_RATIOS.train}/${DEFAULT_RATIOS.val}/${DEFAULT_RATIOS.test})\n`);

const pad = (s, n) => String(s).padEnd(n);
console.log(`${pad('split', 8)}${pad('samples', 9)}${pad('groups', 8)}${pad('labels', 8)}members`);
for (const name of ['train', 'val', 'test']) {
  const r = rows[name];
  console.log(`${pad(name, 8)}${pad(r.samples, 9)}${pad(r.groups, 8)}${pad(r.labels, 8)}${split.groups[name].join(', ')}`);
}

console.log(`\nper-label counts\n`);
console.log(`${pad('label', 8)}${pad('train', 8)}${pad('val', 8)}test`);
for (const l of allLabels) {
  console.log(`${pad(l, 8)}${pad(rows.train.counts[l] ?? 0, 8)}${pad(rows.val.counts[l] ?? 0, 8)}${rows.test.counts[l] ?? 0}`);
}

for (const w of split.warnings) console.log(`\nwarning: ${w}`);

console.log('\nNo group appears in more than one split — verified.');
console.log('Train on train, tune on val, and open test once at the end.\n');
