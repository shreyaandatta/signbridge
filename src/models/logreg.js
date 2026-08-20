/**
 * Multinomial logistic regression over the 65-d canonical feature vector (DESIGN Track A Phase 3).
 *
 * The simplest model that actually learns, and the right first thing to put against the
 * hand-written geometry in heuristics.js. Each sign gets a weight per feature; a sample's score
 * for a sign is the dot product of the two, softmax turns the 24 scores into probabilities, and
 * training nudges the weights until the right sign is the confident one.
 *
 * Written out rather than pulled from a library because the whole point of the exercise is to be
 * able to say what every line does, and because it keeps the app dependency-free and on-device.
 *
 * Two decisions worth defending:
 *
 *   Standardization statistics come from the training split ONLY. Computing mean and variance
 *   over the whole dataset would fold information about the test hands into the transform every
 *   training sample passes through — a quiet, and very common, form of leakage.
 *
 *   The model abstains below a probability floor instead of always answering. Softmax always
 *   produces a winner, even on a hand shaped like nothing in the alphabet, and for a
 *   communication aid a wrong letter is worse than no letter. This mirrors the behaviour the
 *   heuristic classifier already has, so the two remain comparable.
 */

/** Deterministic RNG (mulberry32) — a seeded run is reproducible run to run. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Softmax with the max subtracted first: exp() of a large logit overflows to Infinity. */
function softmax(logits) {
  let max = -Infinity;
  for (const v of logits) if (v > max) max = v;
  let sum = 0;
  const out = new Float64Array(logits.length);
  for (let i = 0; i < logits.length; i++) {
    out[i] = Math.exp(logits[i] - max);
    sum += out[i];
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

export class LogisticRegression {
  /**
   * @param {object} [opts]
   * @param {number} [opts.lr=0.5]          step size
   * @param {number} [opts.epochs=300]      passes over the training set
   * @param {number} [opts.batchSize=32]    samples per gradient step
   * @param {number} [opts.l2=1e-4]         weight penalty; the main guard against overfitting
   * @param {number} [opts.momentum=0.9]    smooths noisy mini-batch gradients
   * @param {number} [opts.minConfidence=0.5] abstain below this probability
   * @param {number} [opts.seed=1]          shuffle seed
   */
  constructor(opts = {}) {
    this.lr = opts.lr ?? 0.5;
    this.epochs = opts.epochs ?? 300;
    this.batchSize = opts.batchSize ?? 32;
    this.l2 = opts.l2 ?? 1e-4;
    this.momentum = opts.momentum ?? 0.9;
    this.minConfidence = opts.minConfidence ?? 0.5;
    this.seed = opts.seed ?? 1;

    this.labels = [];
    this.mean = null;
    this.std = null;
    this.W = null; // labels × features
    this.b = null; // labels
    this.history = [];
  }

  get nFeatures() {
    return this.mean?.length ?? 0;
  }

  /** Column means and standard deviations. Called on train only — see the header note. */
  _fitScaler(X) {
    const n = X.length;
    const d = X[0].length;
    const mean = new Float64Array(d);
    const std = new Float64Array(d);
    for (const row of X) for (let j = 0; j < d; j++) mean[j] += row[j];
    for (let j = 0; j < d; j++) mean[j] /= n;
    for (const row of X) {
      for (let j = 0; j < d; j++) {
        const dv = row[j] - mean[j];
        std[j] += dv * dv;
      }
    }
    // A constant feature has zero variance; clamping to 1 leaves it at zero after centering
    // rather than dividing by ~0 and producing Infinity.
    for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j] / n) || 1;
    this.mean = mean;
    this.std = std;
  }

  _scale(row) {
    const out = new Float64Array(this.mean.length);
    for (let j = 0; j < out.length; j++) out[j] = (row[j] - this.mean[j]) / this.std[j];
    return out;
  }

  /**
   * @param {Array<number[]|Float32Array>} X feature vectors
   * @param {string[]} y labels, parallel to X
   */
  fit(X, y) {
    if (!X.length) throw new Error('No training samples.');
    if (X.length !== y.length) throw new Error(`X/y length mismatch: ${X.length} vs ${y.length}.`);

    this.labels = [...new Set(y)].sort();
    const k = this.labels.length;
    if (k < 2) throw new Error(`Need at least 2 classes to train, got ${k} (${this.labels.join(', ')}).`);
    const index = new Map(this.labels.map((l, i) => [l, i]));

    this._fitScaler(X);
    const d = this.nFeatures;
    const Z = X.map((row) => this._scale(row));
    const t = y.map((l) => index.get(l));

    this.W = Array.from({ length: k }, () => new Float64Array(d));
    this.b = new Float64Array(k);
    const vW = Array.from({ length: k }, () => new Float64Array(d));
    const vB = new Float64Array(k);

    const rand = rng(this.seed);
    const order = [...Z.keys()];
    this.history = [];

    for (let epoch = 0; epoch < this.epochs; epoch++) {
      // Fisher–Yates with the seeded RNG: batches differ each epoch, reproducibly.
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }

      let loss = 0;
      for (let start = 0; start < order.length; start += this.batchSize) {
        const batch = order.slice(start, start + this.batchSize);
        const gW = Array.from({ length: k }, () => new Float64Array(d));
        const gB = new Float64Array(k);

        for (const idx of batch) {
          const z = Z[idx];
          const logits = new Float64Array(k);
          for (let c = 0; c < k; c++) {
            let s = this.b[c];
            const w = this.W[c];
            for (let j = 0; j < d; j++) s += w[j] * z[j];
            logits[c] = s;
          }
          const p = softmax(logits);
          loss -= Math.log(Math.max(p[t[idx]], 1e-12));

          // dL/dlogit = predicted - onehot(true); everything else is the chain rule.
          for (let c = 0; c < k; c++) {
            const err = p[c] - (c === t[idx] ? 1 : 0);
            if (err === 0) continue;
            const g = gW[c];
            for (let j = 0; j < d; j++) g[j] += err * z[j];
            gB[c] += err;
          }
        }

        const scale = 1 / batch.length;
        for (let c = 0; c < k; c++) {
          const w = this.W[c];
          const g = gW[c];
          const v = vW[c];
          for (let j = 0; j < d; j++) {
            // L2 pulls weights toward zero; the bias is left unpenalized, since shrinking it
            // just biases every prediction toward the majority class.
            const grad = g[j] * scale + this.l2 * w[j];
            v[j] = this.momentum * v[j] - this.lr * grad;
            w[j] += v[j];
          }
          vB[c] = this.momentum * vB[c] - this.lr * gB[c] * scale;
          this.b[c] += vB[c];
        }
      }
      if (epoch % 10 === 0 || epoch === this.epochs - 1) {
        this.history.push({ epoch, loss: loss / order.length });
      }
    }
    return this;
  }

  /** Full probability distribution over labels. */
  predictProba(vec) {
    if (!this.W) throw new Error('Model is not fitted.');
    const z = this._scale(vec);
    const k = this.labels.length;
    const logits = new Float64Array(k);
    for (let c = 0; c < k; c++) {
      let s = this.b[c];
      const w = this.W[c];
      for (let j = 0; j < z.length; j++) s += w[j] * z[j];
      logits[c] = s;
    }
    const p = softmax(logits);
    return this.labels.map((label, i) => ({ label, p: p[i] }));
  }

  /**
   * @returns {{label:string, confidence:number}|null} null when the model abstains
   */
  classify(vec) {
    const probs = this.predictProba(vec);
    let best = probs[0];
    for (const row of probs) if (row.p > best.p) best = row;
    if (best.p < this.minConfidence) return null;
    return { label: best.label, confidence: best.p };
  }

  toJSON() {
    return {
      kind: 'logreg',
      labels: this.labels,
      minConfidence: this.minConfidence,
      mean: [...this.mean],
      std: [...this.std],
      b: [...this.b],
      W: this.W.map((w) => [...w]),
    };
  }

  static fromJSON(json) {
    const m = new LogisticRegression({ minConfidence: json.minConfidence });
    m.labels = json.labels;
    m.mean = Float64Array.from(json.mean);
    m.std = Float64Array.from(json.std);
    m.b = Float64Array.from(json.b);
    m.W = json.W.map((w) => Float64Array.from(w));
    return m;
  }
}
