#!/usr/bin/env node
/**
 * Recognition eval harness (DESIGN §15, Track A Phase 1). Runs a captured dataset of raw
 * landmarks through the SAME feature extractor + classifier the app uses, and reports a
 * confusion matrix + per-class precision/recall/F1. Turns blind tuning into measured tuning.
 *
 *   npm run eval                      # default fixtures/eval/smoke.json (synthetic smoke set)
 *   npm run eval -- path/to/data.json # your captured dataset
 *   npm run eval -- data.json --no-world   # ablate world-landmark depth (A/B test Phase 2)
 *
 * Also prints the mean world thumb-depth per class — the calibration readout for Phase 2:
 * capture N and S, run this, and the two means show the separation (and the correct sign).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { extractFeatures } from '../src/vision/features.js';
import { classifyStatic } from '../src/vision/heuristics.js';
import { worldThumbDepth } from '../src/vision/featuresWorld.js';
import { asLandmarks } from '../src/lib/dataset.js';
import { computeMetrics, formatMarkdown } from '../src/eval/metrics.js';

const args = process.argv.slice(2);
const noWorld = args.includes('--no-world');
const path = args.find((a) => !a.startsWith('--')) ?? 'fixtures/eval/smoke.json';

let dataset;
try {
  dataset = JSON.parse(readFileSync(path, 'utf8'));
} catch {
  console.error(`\nCould not read dataset: ${path}`);
  console.error('Capture one in the app at #/capture (record letters, then Export), or pass a path.\n');
  process.exit(1);
}
if (!Array.isArray(dataset.samples) || !dataset.samples.length) {
  console.error(`\n${path} has no samples. Capture some at #/capture first.\n`);
  process.exit(1);
}

const results = [];
const depthByLabel = {}; // label → [worldThumbDepth,...] for the calibration readout

for (const s of dataset.samples) {
  const features = extractFeatures(asLandmarks(s.landmarks));
  if (features && !noWorld && s.worldLandmarks) {
    const d = worldThumbDepth(asLandmarks(s.worldLandmarks), s.handedness);
    features.worldThumbDepth = d;
    if (d != null) (depthByLabel[s.label] ??= []).push(d);
  }
  const pred = features ? classifyStatic(features) : null;
  results.push({ actual: s.label, predicted: pred?.label ?? null });
}

const metrics = computeMetrics(results);

// ---- console report ----
const pct = (x) => `${(x * 100).toFixed(1)}%`;
console.log(`\nSignbridge recognition eval — ${path}`);
console.log(`world depth: ${noWorld ? 'OFF (ablated)' : 'on'}   samples: ${metrics.total}\n`);
console.log(`accuracy      ${pct(metrics.accuracy)}  (${metrics.correct}/${metrics.total})`);
console.log(`abstentions   ${pct(metrics.abstentionRate)}  (${metrics.abstained})`);
console.log(`macro F1      ${metrics.macroF1.toFixed(3)}\n`);

const pad = (s, n) => String(s).padEnd(n);
console.log(`${pad('sign', 6)}${pad('n', 5)}${pad('prec', 8)}${pad('recall', 8)}f1`);
for (const l of metrics.rows) {
  const s = metrics.perClass[l];
  console.log(`${pad(l, 6)}${pad(s.support, 5)}${pad(pct(s.precision), 8)}${pad(pct(s.recall), 8)}${s.f1.toFixed(2)}`);
}

const calibLabels = Object.keys(depthByLabel).sort();
if (calibLabels.length) {
  console.log('\nmean world thumb-depth (Phase 2 calibration):');
  for (const l of calibLabels) {
    const ds = depthByLabel[l];
    const m = ds.reduce((a, b) => a + b, 0) / ds.length;
    console.log(`  ${pad(l, 6)}${m.toFixed(3)}  (n=${ds.length})`);
  }
}

writeFileSync('eval-report.md', formatMarkdown(metrics, { title: `Recognition eval — ${path}` }));
console.log('\nwrote eval-report.md\n');
