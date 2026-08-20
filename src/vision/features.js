/**
 * Landmark → feature normalization (DESIGN §6).
 *
 * Canonical frame ("cpts"): wrist at origin, y up, scaled so |wrist→middle-MCP| = 1,
 * rotated so the middle-MCP direction is +y (fingers "up"), mirrored so the thumb/index
 * side is +x regardless of which hand is used. Global hand orientation (which the
 * rotation removes, but letters like G/H/P/Q depend on) is kept separately.
 */

export const LM = {
  WRIST: 0,
  THUMB_CMC: 1, THUMB_MCP: 2, THUMB_IP: 3, THUMB_TIP: 4,
  INDEX_MCP: 5, INDEX_PIP: 6, INDEX_DIP: 7, INDEX_TIP: 8,
  MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_DIP: 11, MIDDLE_TIP: 12,
  RING_MCP: 13, RING_PIP: 14, RING_DIP: 15, RING_TIP: 16,
  PINKY_MCP: 17, PINKY_PIP: 18, PINKY_DIP: 19, PINKY_TIP: 20,
};

export function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Interior angle at joint `b` formed by `a-b-c`, in degrees (180 = straight). */
export function angleAt(a, b, c) {
  const v1 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const v2 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
  const n1 = Math.hypot(...v1);
  const n2 = Math.hypot(...v2);
  if (n1 < 1e-9 || n2 < 1e-9) return 180;
  const cos = (v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]) / (n1 * n2);
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

/** 0 = fully curled, 1 = fully extended, from the bend angle at the PIP joint. */
export function fingerExtension(cpts, mcp, pip, tip) {
  const angle = angleAt(cpts[mcp], cpts[pip], cpts[tip]);
  return Math.min(1, Math.max(0, (angle - 100) / 70));
}

export function thumbExtension(cpts) {
  const angle = angleAt(cpts[LM.THUMB_MCP], cpts[LM.THUMB_IP], cpts[LM.THUMB_TIP]);
  return Math.min(1, Math.max(0, (angle - 110) / 55));
}

/**
 * Every normalization step below can be switched off individually. That is not a runtime
 * feature — the app always uses the defaults — it is what makes ablation possible: turn one
 * step off, re-run the eval, and the change in accuracy is that step's contribution. A
 * normalization nobody can show moving a number is a normalization nobody has justified.
 *
 * @typedef {object} FeatureOptions
 * @property {boolean} [center=true]      translate the wrist to the origin
 * @property {boolean} [scale=true]       divide by |wrist→middle-MCP| so hand size drops out
 * @property {boolean} [rotate=true]      rotate the middle-MCP direction to +y
 * @property {boolean} [mirror=true]      reflect left hands so both read as right hands
 * @property {boolean} [orientation=true] append cos/sin of the removed rotation to the vector
 */

/** The configuration the app itself runs on, and the baseline every ablation is measured against. */
export const DEFAULT_FEATURE_OPTIONS = Object.freeze({
  center: true, scale: true, rotate: true, mirror: true, orientation: true,
});

/**
 * @param {Array<{x:number,y:number,z:number}>} landmarks 21 MediaPipe hand landmarks
 * @param {FeatureOptions} [options] normalization toggles; omit for the app's real behaviour
 * @returns {{cpts:number[][], vec:Float32Array, orientDeg:number, mirrored:boolean}|null}
 */
export function extractFeatures(landmarks, options) {
  if (!landmarks || landmarks.length < 21) return null;
  const opt = options ? { ...DEFAULT_FEATURE_OPTIONS, ...options } : DEFAULT_FEATURE_OPTIONS;

  // Image coords have y growing down; flip so +y is up.
  const pts = landmarks.map((l) => [l.x, -l.y, l.z ?? 0]);

  // Snapshot the wrist before the loop: it is pts[0], so subtracting in place would
  // zero it on the first iteration and leave every other point un-translated.
  if (opt.center) {
    const wx = pts[LM.WRIST][0], wy = pts[LM.WRIST][1], wz = pts[LM.WRIST][2];
    for (const p of pts) {
      p[0] -= wx;
      p[1] -= wy;
      p[2] -= wz;
    }
  }

  // Measured wrist-relative regardless of `center`, so the degenerate-hand guard and the
  // orientation angle stay meaningful when translation is ablated.
  const mm = pts[LM.MIDDLE_MCP];
  const w = pts[LM.WRIST];
  const rel = [mm[0] - w[0], mm[1] - w[1], mm[2] - w[2]];
  const scale = Math.hypot(rel[0], rel[1], rel[2]);
  if (scale < 1e-6) return null;
  if (opt.scale) {
    for (const p of pts) {
      p[0] /= scale;
      p[1] /= scale;
      p[2] /= scale;
    }
  }

  // Rotate in-plane so wrist→middle-MCP points +y; keep the removed angle as orientation.
  const orientRad = Math.atan2(rel[1], rel[0]);
  if (opt.rotate) {
    const delta = Math.PI / 2 - orientRad;
    const cos = Math.cos(delta);
    const sin = Math.sin(delta);
    for (const p of pts) {
      const x = p[0] * cos - p[1] * sin;
      const y = p[0] * sin + p[1] * cos;
      p[0] = x;
      p[1] = y;
    }
  }

  // Handedness canonicalization: thumb/index side = +x.
  const mirrored = pts[LM.INDEX_MCP][0] < pts[LM.PINKY_MCP][0];
  if (opt.mirror && mirrored) for (const p of pts) p[0] = -p[0];

  const vec = new Float32Array(65);
  for (let i = 0; i < 21; i++) {
    vec[i * 3] = pts[i][0];
    vec[i * 3 + 1] = pts[i][1];
    vec[i * 3 + 2] = pts[i][2];
  }
  if (opt.orientation) {
    vec[63] = Math.cos(orientRad);
    vec[64] = Math.sin(orientRad);
  }

  return { cpts: pts, vec, orientDeg: (orientRad * 180) / Math.PI, mirrored };
}
