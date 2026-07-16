/**
 * Classification metrics for the recognition eval harness (DESIGN §15, Track A Phase 1).
 * Pure and dependency-free so it runs identically in `npm run eval` (Node) and in tests.
 *
 * A prediction of `null` means the classifier abstained (no confident pick). Abstentions count
 * as a recall miss for the true label but are NOT a false positive for any label — silence is
 * better than a wrong guess, and the metrics reflect that.
 */

function mean(a) {
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
}

/**
 * @param {Array<{actual:string, predicted:string|null}>} results
 * @returns {{
 *   labels:string[], rows:string[], cols:string[], confusion:Object,
 *   perClass:Object, accuracy:number, abstentionRate:number,
 *   macroF1:number, total:number, correct:number, abstained:number
 * }}
 */
export function computeMetrics(results) {
  const actualLabels = [...new Set(results.map((r) => r.actual))].sort();
  const predictedLabels = [...new Set(results.map((r) => r.predicted).filter(Boolean))].sort();
  const labels = [...new Set([...actualLabels, ...predictedLabels])].sort();

  const perClass = {};
  for (const l of labels) perClass[l] = { tp: 0, fp: 0, fn: 0, support: 0 };

  const confusion = {}; // confusion[actual][predicted|'∅'] = count
  for (const a of actualLabels) confusion[a] = {};

  let correct = 0;
  let abstained = 0;

  for (const { actual, predicted } of results) {
    const key = predicted ?? '∅';
    confusion[actual][key] = (confusion[actual][key] || 0) + 1;
    perClass[actual].support++;

    if (predicted == null) {
      abstained++;
      perClass[actual].fn++;
      continue;
    }
    if (predicted === actual) {
      correct++;
      perClass[actual].tp++;
    } else {
      perClass[actual].fn++;
      if (perClass[predicted]) perClass[predicted].fp++;
    }
  }

  for (const l of labels) {
    const s = perClass[l];
    s.precision = s.tp + s.fp ? s.tp / (s.tp + s.fp) : 0;
    s.recall = s.tp + s.fn ? s.tp / (s.tp + s.fn) : 0;
    s.f1 = s.precision + s.recall ? (2 * s.precision * s.recall) / (s.precision + s.recall) : 0;
  }

  const total = results.length;
  return {
    labels,
    rows: actualLabels,
    cols: [...predictedLabels, '∅'],
    confusion,
    perClass,
    accuracy: total ? correct / total : 0,
    abstentionRate: total ? abstained / total : 0,
    macroF1: mean(actualLabels.map((l) => perClass[l].f1)),
    total,
    correct,
    abstained,
  };
}

/** Render metrics as a markdown report (confusion matrix + per-class table). */
export function formatMarkdown(m, { title = 'Recognition eval' } = {}) {
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const lines = [];
  lines.push(`## ${title}`, '');
  lines.push(`- **Samples:** ${m.total}`);
  lines.push(`- **Accuracy:** ${pct(m.accuracy)} (${m.correct}/${m.total})`);
  lines.push(`- **Abstention rate:** ${pct(m.abstentionRate)} (${m.abstained})`);
  lines.push(`- **Macro F1:** ${m.macroF1.toFixed(3)}`, '');

  lines.push('### Per-class', '');
  lines.push('| Sign | Support | Precision | Recall | F1 |');
  lines.push('|------|--------:|----------:|-------:|----:|');
  for (const l of m.rows) {
    const s = m.perClass[l];
    lines.push(`| ${l} | ${s.support} | ${pct(s.precision)} | ${pct(s.recall)} | ${s.f1.toFixed(2)} |`);
  }
  lines.push('');

  lines.push('### Confusion (rows = actual, cols = predicted, ∅ = abstained)', '');
  const cols = m.cols;
  lines.push(`| actual \\ pred | ${cols.join(' | ')} |`);
  lines.push(`|${'---|'.repeat(cols.length + 1)}`);
  for (const a of m.rows) {
    const cells = cols.map((c) => m.confusion[a][c] || '');
    lines.push(`| **${a}** | ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}
