/**
 * Dataset sample → model input (DESIGN Track A Phase 3).
 *
 * One place where raw stored landmarks become the vector every model sees, so that the
 * heuristic classifier, kNN and logistic regression are all scored on identical inputs. If
 * each model featurized its own way, a difference in accuracy would not be attributable to
 * the model.
 *
 * The world-landmark thumb depth is appended as a final dimension rather than folded in
 * earlier, which keeps `--no-world` a clean on/off ablation: with it off the vector is the
 * 65-d canonical frame, with it on it is 66-d.
 */
import { extractFeatures, DEFAULT_FEATURE_OPTIONS } from '../vision/features.js';
import { worldThumbDepth } from '../vision/featuresWorld.js';
import { asLandmarks } from './dataset.js';
import { groupOf } from './split.js';

/**
 * @param {object} sample stored dataset sample
 * @param {{featureOptions?: object, world?: boolean}} [opts]
 * @returns {{label:string, group:string|null, features:object, vec:number[]}|null}
 *          null when MediaPipe never resolved a usable hand for this sample
 */
export function featurizeSample(sample, { featureOptions = DEFAULT_FEATURE_OPTIONS, world = true } = {}) {
  const features = extractFeatures(asLandmarks(sample.landmarks), featureOptions);
  if (!features) return null;

  const vec = Array.from(features.vec);
  if (world) {
    // Absent world landmarks become 0 rather than dropping the sample: at inference time a
    // frame can arrive without them, and a model that cannot cope with that is not deployable.
    const d = sample.worldLandmarks
      ? worldThumbDepth(asLandmarks(sample.worldLandmarks), sample.handedness)
      : null;
    features.worldThumbDepth = d;
    vec.push(d ?? 0);
  }

  return { label: sample.label, group: groupOf(sample), features, vec };
}

/**
 * Featurize a list of samples, reporting how many were unusable.
 * @returns {{rows: object[], dropped: number}}
 */
export function featurizeAll(samples, opts) {
  const rows = [];
  let dropped = 0;
  for (const s of samples) {
    const row = featurizeSample(s, opts);
    if (row) rows.push(row);
    else dropped++;
  }
  return { rows, dropped };
}

/** Parse ablation flags into a FeatureOptions object. */
export function featureOptionsFromFlags(flags) {
  return {
    center: !flags.includes('--no-center'),
    scale: !flags.includes('--no-scale'),
    rotate: !flags.includes('--no-rotation'),
    mirror: !flags.includes('--no-mirror'),
    orientation: !flags.includes('--no-orientation'),
  };
}

/** Human-readable description of which normalizations are active. */
export function describeFeatureOptions(opt, world) {
  const off = Object.entries(opt).filter(([, on]) => !on).map(([k]) => k);
  if (!world) off.push('world');
  return off.length ? `ablated: ${off.join(', ')}` : 'full feature set';
}
