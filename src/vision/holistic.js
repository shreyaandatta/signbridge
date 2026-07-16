import { FilesetResolver, HolisticLandmarker } from '@mediapipe/tasks-vision';

const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task';

export { HAND_CONNECTIONS } from './landmarker.js';

// Pose skeleton segments worth drawing for feedback (shoulders + head anchors).
export const POSE_CONNECTIONS = [
  [11, 12], [11, 23], [12, 24], [23, 24], // shoulders + torso
  [11, 13], [13, 15], [12, 14], [14, 16], // arms
];

/** Loads the Holistic model (hands + pose + face) with GPU→CPU fallback. `.close()` when done. */
export async function createHolistic() {
  const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
  });
  try {
    return await HolisticLandmarker.createFromOptions(fileset, options('GPU'));
  } catch {
    return await HolisticLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

/** Unwrap one nesting level if a field ever comes back as landmark[][] instead of landmark[]. */
function arr(v) {
  if (!v || !v.length) return null;
  return Array.isArray(v[0]) ? (v[0] && v[0].length ? v[0] : null) : v;
}

/**
 * Normalize a HolisticLandmarkerResult to what the recognizer needs.
 * @returns {{hand: ?Array, pose: ?Array, handSide: ?string}}
 */
export function readHolistic(result) {
  if (!result) return { hand: null, worldHand: null, pose: null, handSide: null };
  const right = arr(result.rightHandLandmarks);
  const left = arr(result.leftHandLandmarks);
  const useRight = !!right;
  const hand = right ?? left ?? null;
  const worldHand = useRight ? arr(result.rightHandWorldLandmarks) : arr(result.leftHandWorldLandmarks);
  return {
    hand,
    worldHand,
    pose: arr(result.poseLandmarks),
    handSide: useRight ? 'Right' : left ? 'Left' : null,
  };
}
