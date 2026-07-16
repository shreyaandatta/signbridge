/**
 * World-landmark features (DESIGN Track A Phase 2). MediaPipe's `worldLandmarks` are metric 3D
 * coordinates (meters, origin at the hand's geometric center), so depth is real rather than the
 * noisy monocular z of the image landmarks. The fist-family letters that fail (N/S/M/E) all fail
 * on ONE thing: whether the thumb is in front of the curled fingers (S/E) or tucked behind them
 * (N/M). This module extracts exactly that as a single robust scalar.
 *
 * `worldThumbDepth` = signed offset of the thumb tip from the palm plane, normalized by hand
 * size and made consistent across left/right hands. It is translation-, scale-, and
 * rotation-invariant (it only uses the hand's own intrinsic palm normal), which the tests pin.
 *
 * NOTE: the *sign* (does positive mean front or back?) and the exact band thresholds depend on
 * how signs actually present — calibrate from captured N/S samples via `npm run eval`, which
 * prints the mean depth per class. Flipping the sign is the one-line constant below.
 */

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.hypot(a.x, a.y, a.z);

const LMW = { WRIST: 0, THUMB_TIP: 4, INDEX_MCP: 5, MIDDLE_MCP: 9, PINKY_MCP: 17 };

/**
 * @param {Array<{x,y,z}>} world 21 world hand landmarks
 * @param {string|null} handedness 'Left'/'Right' (MediaPipe) to normalize the sign
 * @returns {number|null} signed, hand-size-normalized thumb offset from the palm plane
 */
export function worldThumbDepth(world, handedness) {
  if (!world || world.length < 21) return null;
  const wrist = world[LMW.WRIST];
  const idxMcp = world[LMW.INDEX_MCP];
  const pkyMcp = world[LMW.PINKY_MCP];
  const midMcp = world[LMW.MIDDLE_MCP];
  const thumbTip = world[LMW.THUMB_TIP];
  if (!wrist || !idxMcp || !pkyMcp || !midMcp || !thumbTip) return null;

  // Palm normal from two in-plane vectors (across the knuckles × up the hand).
  const normal = cross(sub(idxMcp, wrist), sub(pkyMcp, wrist));
  const nl = len(normal);
  if (nl < 1e-9) return null;
  const n = { x: normal.x / nl, y: normal.y / nl, z: normal.z / nl };

  const scale = len(sub(midMcp, wrist)) || 1e-3;
  let depth = dot(sub(thumbTip, wrist), n) / scale;

  // cross(index, pinky) flips direction with handedness — normalize so the sign is comparable.
  if (handedness && /^l/i.test(handedness)) depth = -depth;
  return depth;
}
