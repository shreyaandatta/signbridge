/**
 * Few-shot classifier over taught exemplars (DESIGN §6 "Teach-a-sign").
 * Nearest-exemplar distance per sign → confidence via a Gaussian kernel.
 * Same feature space as the bundled heuristics, so taught signs compete directly.
 */
export class KnnClassifier {
  constructor({ k = 3, sigma = 1.1 } = {}) {
    this.k = k;
    this.sigma = sigma;
    this.signs = [];
  }

  /** @param {Array<{name:string, exemplars:number[][]}>} signs */
  setSigns(signs) {
    this.signs = signs.filter((s) => s.exemplars?.length);
  }

  get size() {
    return this.signs.length;
  }

  /** @param {Float32Array|number[]} vec @returns {{label:string, confidence:number}|null} */
  classify(vec) {
    if (!this.signs.length) return null;

    let bestLabel = null;
    let bestD = Infinity;
    for (const sign of this.signs) {
      const dists = sign.exemplars.map((ex) => euclidean(vec, ex)).sort((a, b) => a - b);
      const kNearest = dists.slice(0, Math.min(this.k, dists.length));
      const d = kNearest.reduce((a, b) => a + b, 0) / kNearest.length;
      if (d < bestD) {
        bestD = d;
        bestLabel = sign.name;
      }
    }

    const confidence = Math.exp(-((bestD / this.sigma) ** 2));
    if (confidence < 0.05) return null;
    return { label: bestLabel, confidence };
  }
}

function euclidean(a, b) {
  const n = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}
