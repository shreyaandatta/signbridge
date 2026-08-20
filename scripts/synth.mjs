#!/usr/bin/env node
/**
 * Write a synthetic dataset to disk. The generator itself lives in src/lib/synth.js so the
 * tests can import it without shelling out.
 *
 *   node scripts/synth.mjs                          # 8 signers -> fixtures/eval/synthetic.json
 *   node scripts/synth.mjs --signers=12 --per=40
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { generateDataset, SYNTHETIC_LABELS } from '../src/lib/synth.js';

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.split('=')[1]) : dflt;
};
const outPath = args.find((a) => !a.startsWith('--')) ?? 'fixtures/eval/synthetic.json';
const opts = { signers: flag('signers', 8), perLabel: flag('per', 25), seed: flag('seed', 7) };

const dataset = generateDataset(opts);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(dataset, null, 0)}\n`);

console.log(`\nwrote ${outPath}`);
console.log(`  ${dataset.samples.length} samples \u00b7 ${SYNTHETIC_LABELS.length} labels \u00b7 ${opts.signers} signers`);
console.log(`  labels: ${SYNTHETIC_LABELS.join(' ')}`);
console.log('\n  SYNTHETIC DATA \u2014 proves the pipeline runs. Not a result about ASL.\n');
