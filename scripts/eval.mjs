#!/usr/bin/env node
/**
 * Recognition eval harness (DESIGN §15, Track A Phase 3).
 *
 * Splits a dataset by signer, fits each model on train only, scores it on held-out signers,
 * and prints a confusion matrix plus per-class precision/recall/F1. Every model sees the
 * identical feature vectors, so a difference between two rows is a difference between two
 * models and nothing else.
 *
 *   npm run eval                                  # all models, validation split
 *   npm run eval -- data.json --model=logreg
 *   npm run eval -- data.json --ablate            # feature-ablation sweep
 *   npm run eval -- data.json --split=test        # ONCE, when tuning is finished
 *
 * Ablations: --no-world --no-rotation --no-mirror --no-scale --no-center --no-orientation
 *
 * The default split is validation, deliberately. The test split is the one number that
 * cannot be un-seen: every time it informs a decision it stops being held out and starts
 * being another thing tuned against. It is available, it prints a warning, and it should be
 * run once.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { splitDataset, summarize } from '../src/lib/split.js';
import { featurizeAll, featureOptionsFromFlags, describeFeatureOptions } from '../src/lib/featurize.js';
import { createModel, runModel, MODEL_NAMES } from '../src/models/index.js';
import { computeMetrics, formatMarkdown } from '../src/eval/metrics.js';

const args = process.argv.slice(2);
const value = (name, dflt) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : dflt;
};

const path = args.find((a) => !a.startsWith('--')) ?? 'fixtures/eval/synthetic.json';
const which = value('model', 'all');
const splitName = value('split', 'val');
const seed = Number(value('seed', '1'));
const doAblate = args.includes('--ablate');
const world = !args.includes('--no-world');
const featureOptions = featureOptionsFromFlags(args);

if (!['train', 'val', 'test'].includes(splitName)) {
  console.error(`\n--split must be train, val or test (got "${splitName}").\n`);
  process.exit(1);
}
const models = which === 'all' ? MODEL_NAMES : which.split(',');
for (const m of models) {
  if (!MODEL_NAMES.includes(m)) {
    console.error(`\nUnknown model "${m}". Options: ${MODEL_NAMES.join(', ')}, all.\n`);
    process.exit(1);
  }
}

if (!existsSync(path)) {
  console.error(`\nNo dataset at ${path}.`);
  console.error('Capture one in the app at #/capture (record letters, then Export), or generate a');
  console.error('synthetic one to exercise the pipeline:  node scripts/synth.mjs\n');
  process.exit(1);
}

let dataset;
try {
  dataset = JSON.parse(readFileSync(path, 'utf8'));
} catch (err) {
  console.error(`\nCould not parse ${path}: ${err.message}\n`);
  process.exit(1);
}

let split;
try {
  split = splitDataset(dataset, { seed });
} catch (err) {
  console.error(`\n${err.message}\n`);
  process.exit(1);
}

const featOpts = { featureOptions, world };
const train = featurizeAll(split.train, featOpts);
const target = featurizeAll(split[splitName], featOpts);

if (!target.rows.length) {
  console.error(`\nThe ${splitName} split has no usable samples.\n`);
  process.exit(1);
}

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const pad = (s, n) => String(s).padEnd(n);
const counts = summarize(split);

console.log(`\nSignbridge recognition eval — ${path}`);
if (dataset.synthetic) {
  console.log('\n  ** SYNTHETIC DATA — these numbers describe scripts/synth.mjs, not ASL. **');
}
console.log(`\nsplit         grouped by signer, seed ${seed}`);
console.log(`train         ${counts.train.samples} samples · ${counts.train.groups} signers`);
console.log(`${pad(splitName, 14)}${counts[splitName].samples} samples · ${counts[splitName].groups} signers `
  + `(${split.groups[splitName].join(', ')})`);
console.log(`features      ${describeFeatureOptions(featureOptions, world)} · ${train.rows[0]?.vec.length ?? 0}-d`);
if (train.dropped || target.dropped) {
  console.log(`dropped       ${train.dropped} train / ${target.dropped} ${splitName} (no usable hand)`);
}
for (const w of split.warnings) console.log(`warning       ${w}`);
if (splitName === 'test') {
  console.log('\n  ** TEST SPLIT — report this once. Tuning against it makes it a second val set. **');
}

/** Fit and score one model, returning its metrics. */
function evaluate(name, trainRows, evalRows) {
  const model = createModel(name, { seed });
  const t0 = Date.now();
  const results = runModel(model, trainRows, evalRows);
  return { name, model, metrics: computeMetrics(results), ms: Date.now() - t0 };
}

// ---------------------------------------------------------------- ablation sweep
if (doAblate) {
  const sweep = [
    ['full feature set', {}, true],
    ['--no-world', {}, false],
    ['--no-rotation', { rotate: false }, true],
    ['--no-mirror', { mirror: false }, true],
    ['--no-scale', { scale: false }, true],
    ['--no-center', { center: false }, true],
    ['--no-orientation', { orientation: false }, true],
  ];
  const target0 = models[0];
  console.log(`\nablation sweep — ${target0}, ${splitName} split\n`);
  console.log(`${pad('variant', 20)}${pad('accuracy', 11)}${pad('macro F1', 11)}delta`);

  let base = null;
  const table = [];
  for (const [label, opts, useWorld] of sweep) {
    const fo = { featureOptions: { ...featureOptions, ...opts }, world: world && useWorld };
    const tr = featurizeAll(split.train, fo);
    const ev = featurizeAll(split[splitName], fo);
    const { metrics } = evaluate(target0, tr.rows, ev.rows);
    base ??= metrics.accuracy;
    const delta = metrics.accuracy - base;
    const sign = label === 'full feature set' ? '—' : `${delta >= 0 ? '+' : ''}${(delta * 100).toFixed(1)}pp`;
    console.log(`${pad(label, 20)}${pad(pct(metrics.accuracy), 11)}${pad(metrics.macroF1.toFixed(3), 11)}${sign}`);
    table.push({ label, accuracy: metrics.accuracy, macroF1: metrics.macroF1, delta });
  }

  const md = ['## Feature ablation', '',
    `Model: \`${target0}\` · split: \`${splitName}\` (grouped by signer) · dataset: \`${path}\``, '',
    'Each row removes one normalization step from `extractFeatures` and re-runs the whole',
    'fit-and-score. A step that changes nothing when removed is a step that was not earning',
    'its place.', '',
    '| Variant | Accuracy | Macro F1 | Δ accuracy |', '|---|---:|---:|---:|'];
  for (const r of table) {
    md.push(`| \`${r.label}\` | ${pct(r.accuracy)} | ${r.macroF1.toFixed(3)} | `
      + `${r.label === 'full feature set' ? '—' : `${r.delta >= 0 ? '+' : ''}${(r.delta * 100).toFixed(1)}pp`} |`);
  }
  writeFileSync('ablation-report.md', `${md.join('\n')}\n`);
  console.log('\nwrote ablation-report.md\n');
  process.exit(0);
}

// ---------------------------------------------------------------- model comparison
const runs = models.map((name) => evaluate(name, train.rows, target.rows));

console.log(`\n${pad('model', 14)}${pad('accuracy', 11)}${pad('macro F1', 11)}${pad('abstain', 10)}${pad('fit+score', 11)}notes`);
for (const r of runs) {
  console.log(
    `${pad(r.name, 14)}${pad(pct(r.metrics.accuracy), 11)}${pad(r.metrics.macroF1.toFixed(3), 11)}`
    + `${pad(pct(r.metrics.abstentionRate), 10)}${pad(`${r.ms}ms`, 11)}${r.model.detail ?? 'baseline, learns nothing'}`,
  );
}

const baseline = runs.find((r) => r.name === 'heuristics');
const best = runs.reduce((a, b) => (b.metrics.accuracy > a.metrics.accuracy ? b : a));
if (baseline && best.name !== 'heuristics') {
  const lift = (best.metrics.accuracy - baseline.metrics.accuracy) * 100;
  console.log(`\n${best.name} vs heuristics baseline: ${lift >= 0 ? '+' : ''}${lift.toFixed(1)}pp accuracy.`);
} else if (baseline && runs.length > 1) {
  console.log('\nNo learned model beat the hand-written baseline. That is a result — report it.');
}

// Detailed breakdown for the winner (or the only model asked for).
const focus = runs.length === 1 ? runs[0] : best;
const m = focus.metrics;
console.log(`\nper-class — ${focus.name}\n`);
console.log(`${pad('sign', 6)}${pad('n', 6)}${pad('prec', 9)}${pad('recall', 9)}f1`);
for (const l of m.rows) {
  const s = m.perClass[l];
  console.log(`${pad(l, 6)}${pad(s.support, 6)}${pad(pct(s.precision), 9)}${pad(pct(s.recall), 9)}${s.f1.toFixed(2)}`);
}

// The pairs a reader should actually look at: where did the mass go when it went wrong?
const confusions = [];
for (const a of m.rows) {
  for (const [p, n] of Object.entries(m.confusion[a])) {
    if (p !== a && p !== '∅' && n > 0) confusions.push([a, p, n]);
  }
}
confusions.sort((x, y) => y[2] - x[2]);
if (confusions.length) {
  console.log('\ntop confusions');
  for (const [a, p, n] of confusions.slice(0, 8)) {
    console.log(`  ${pad(`${a} → ${p}`, 14)}${n} (${pct(n / m.perClass[a].support)} of ${a})`);
  }
}

const header = [
  `Model: \`${focus.name}\` · split: \`${splitName}\` (grouped by signer, seed ${seed})`,
  `Dataset: \`${path}\` · features: ${describeFeatureOptions(featureOptions, world)}`,
  `Trained on ${counts.train.samples} samples from ${counts.train.groups} signers; `
    + `scored on ${counts[splitName].samples} from ${counts[splitName].groups} unseen signers.`,
];
const compare = ['', '### All models', '', '| Model | Accuracy | Macro F1 | Abstain |', '|---|---:|---:|---:|'];
for (const r of runs) {
  compare.push(`| \`${r.name}\` | ${pct(r.metrics.accuracy)} | ${r.metrics.macroF1.toFixed(3)} | ${pct(r.metrics.abstentionRate)} |`);
}

writeFileSync('eval-report.md', `${[
  formatMarkdown(m, { title: `Recognition eval — ${focus.name}` }),
  '',
  ...(dataset.synthetic ? ['> **SYNTHETIC DATA.** These numbers describe `scripts/synth.mjs`, not ASL.', ''] : []),
  ...header.map((h) => `- ${h}`),
  ...compare,
].join('\n')}\n`);

console.log('\nwrote eval-report.md\n');
