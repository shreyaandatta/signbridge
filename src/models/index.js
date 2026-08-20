/**
 * Model registry (DESIGN Track A Phase 3).
 *
 * Three classifiers behind one interface, so `npm run eval -- --model=X` swaps them without
 * touching anything else, and any accuracy difference is attributable to the model rather
 * than to the plumbing around it.
 *
 *   heuristics — the hand-written geometry already shipping in the app. This is the BASELINE.
 *                It learns nothing, so `fit` is a no-op; it is here to be beaten, and a
 *                learned model that cannot beat it has not earned its place.
 *   knn        — nearest-exemplar over training vectors. Fits instantly, stores everything,
 *                and is the honest floor for "does this feature space separate the classes
 *                at all?"
 *   logreg     — multinomial logistic regression. The first model here that actually learns.
 *
 * Interface: fit(rows) then classify(row) → {label, confidence} | null, where a null means
 * the model declined to answer.
 */
import { classifyStatic } from '../vision/heuristics.js';
import { KnnClassifier } from '../vision/knn.js';
import { LogisticRegression } from './logreg.js';

/** The shipped geometric classifier, wrapped to match the interface. Trains on nothing. */
function heuristicModel() {
  return {
    name: 'heuristics',
    trains: false,
    fit() {},
    classify(row) {
      const out = classifyStatic(row.features);
      return out ? { label: out.label, confidence: out.confidence } : null;
    },
  };
}

function knnModel(opts = {}) {
  const knn = new KnnClassifier({ k: opts.k ?? 3, sigma: opts.sigma ?? 1.1 });
  return {
    name: 'knn',
    trains: true,
    fit(rows) {
      const byLabel = new Map();
      for (const r of rows) {
        if (!byLabel.has(r.label)) byLabel.set(r.label, []);
        byLabel.get(r.label).push(r.vec);
      }
      knn.setSigns([...byLabel].map(([name, exemplars]) => ({ name, exemplars })));
    },
    classify(row) {
      return knn.classify(row.vec);
    },
    get detail() {
      return `k=${knn.k} sigma=${knn.sigma} signs=${knn.size}`;
    },
  };
}

function logregModel(opts = {}) {
  const model = new LogisticRegression(opts);
  return {
    name: 'logreg',
    trains: true,
    model,
    fit(rows) {
      model.fit(rows.map((r) => r.vec), rows.map((r) => r.label));
    },
    classify(row) {
      return model.classify(row.vec);
    },
    get detail() {
      const last = model.history.at(-1);
      return `epochs=${model.epochs} lr=${model.lr} l2=${model.l2}`
        + (last ? ` final-loss=${last.loss.toFixed(4)}` : '');
    },
  };
}

export const MODELS = {
  heuristics: heuristicModel,
  knn: knnModel,
  logreg: logregModel,
};

export const MODEL_NAMES = Object.keys(MODELS);

export function createModel(name, opts) {
  const make = MODELS[name];
  if (!make) throw new Error(`Unknown model "${name}". Options: ${MODEL_NAMES.join(', ')}.`);
  return make(opts);
}

/**
 * Fit on train, predict on evaluation rows.
 * @returns {Array<{actual:string, predicted:string|null, confidence:number}>}
 *          shaped for computeMetrics in src/eval/metrics.js
 */
export function runModel(model, trainRows, evalRows) {
  if (model.trains) model.fit(trainRows);
  return evalRows.map((row) => {
    const out = model.classify(row);
    return {
      actual: row.label,
      predicted: out?.label ?? null,
      confidence: out?.confidence ?? 0,
      group: row.group,
    };
  });
}
