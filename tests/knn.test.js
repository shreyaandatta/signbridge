import { describe, it, expect } from 'vitest';
import { KnnClassifier } from '../src/vision/knn.js';

describe('KnnClassifier', () => {
  it('returns null with no taught signs', () => {
    expect(new KnnClassifier().classify([0, 0, 0])).toBeNull();
  });

  it('classifies to the nearest exemplar cluster', () => {
    const knn = new KnnClassifier({ k: 1, sigma: 1 });
    knn.setSigns([
      { name: 'LEFT', exemplars: [[0, 0, 0], [0.1, 0, 0]] },
      { name: 'RIGHT', exemplars: [[5, 5, 5], [5.1, 5, 5]] },
    ]);
    expect(knn.classify([0.05, 0.02, 0]).label).toBe('LEFT');
    expect(knn.classify([5.05, 5, 5]).label).toBe('RIGHT');
  });

  it('confidence falls off with distance', () => {
    const knn = new KnnClassifier({ k: 1, sigma: 1 });
    knn.setSigns([{ name: 'A', exemplars: [[0, 0, 0]] }]);
    const near = knn.classify([0.1, 0, 0]).confidence;
    const far = knn.classify([1, 0, 0]).confidence;
    expect(near).toBeGreaterThan(far);
  });

  it('ignores signs with no exemplars', () => {
    const knn = new KnnClassifier();
    knn.setSigns([{ name: 'EMPTY', exemplars: [] }, { name: 'REAL', exemplars: [[1, 1, 1]] }]);
    expect(knn.size).toBe(1);
    expect(knn.classify([1, 1, 1]).label).toBe('REAL');
  });
});
