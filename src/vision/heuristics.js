/**
 * Geometric classifier for the static ASL fingerspelling alphabet (+ "I LOVE YOU").
 *
 * Each sign is a set of weighted fuzzy conditions over the canonical landmark frame
 * (see features.js). Scores combine multiplicatively so one clearly-failed condition
 * sinks the sign — that favors precision over recall, which the token gate needs.
 *
 * Honest limitations (surfaced in the UI and README): J and Z require motion; M and N
 * hide the thumb behind curled fingers and are not reliably separable from camera
 * landmarks — teach them as personal signs instead.
 */
import { LM, dist, fingerExtension, thumbExtension } from './features.js';

export const SUPPORTED_SIGNS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'N', 'O', 'P', 'Q', 'R', 'S',
  'T', 'U', 'V', 'W', 'X', 'Y', 'I LOVE YOU',
];
export const UNSUPPORTED_NOTE =
  'J and Z need motion; M hides the thumb under three fingers — teach it as a personal sign. '
  + 'N vs S is subtle (thumb tucked vs across the front) — if it confuses them, teach both.';

/** Trapezoidal membership: 1 inside [lo, hi], linear falloff over `soft` outside. */
function band(v, lo, hi, soft) {
  if (v >= lo && v <= hi) return 1;
  const d = v < lo ? lo - v : v - hi;
  return Math.max(0, 1 - d / soft);
}

function measure(f) {
  const c = f.cpts;
  const rad = (f.orientDeg * Math.PI) / 180;
  return {
    ei: fingerExtension(c, LM.INDEX_MCP, LM.INDEX_PIP, LM.INDEX_TIP),
    em: fingerExtension(c, LM.MIDDLE_MCP, LM.MIDDLE_PIP, LM.MIDDLE_TIP),
    er: fingerExtension(c, LM.RING_MCP, LM.RING_PIP, LM.RING_TIP),
    ep: fingerExtension(c, LM.PINKY_MCP, LM.PINKY_PIP, LM.PINKY_TIP),
    et: thumbExtension(c),
    t: c[LM.THUMB_TIP],
    i: c[LM.INDEX_TIP], mid: c[LM.MIDDLE_TIP], r: c[LM.RING_TIP], p: c[LM.PINKY_TIP],
    iM: c[LM.INDEX_MCP], mM: c[LM.MIDDLE_MCP], rM: c[LM.RING_MCP], pM: c[LM.PINKY_MCP],
    iP: c[LM.INDEX_PIP], mP: c[LM.MIDDLE_PIP],
    dTI: dist(c[LM.THUMB_TIP], c[LM.INDEX_TIP]),
    dTM: dist(c[LM.THUMB_TIP], c[LM.MIDDLE_TIP]),
    dTmP: dist(c[LM.THUMB_TIP], c[LM.MIDDLE_PIP]),
    dIM: dist(c[LM.INDEX_TIP], c[LM.MIDDLE_TIP]),
    spreadIM: Math.abs(c[LM.INDEX_TIP][0] - c[LM.MIDDLE_TIP][0]),
    // Orientation of the hand in the world (removed from cpts by normalization).
    up: band(f.orientDeg, 55, 125, 35),
    down: band(f.orientDeg, -125, -55, 35),
    side: band(Math.abs(Math.cos(rad)), 0.72, 1, 0.25),
    // Thumb "frontness" for the fist family (S/E in front vs N behind). Image-z is noisy;
    // prefer metric world depth when available (Phase 2). frontImg > 0 = thumb toward camera.
    frontImg: c[LM.INDEX_TIP][2] - c[LM.THUMB_TIP][2],
    wDepth: f.worldThumbDepth != null ? WORLD_FRONT_SIGN * f.worldThumbDepth : null,
  };
}

// Sign of world thumb-depth that means "thumb in front" (S/E). CALIBRATE via `npm run eval`
// on captured N/S: if N's mean depth is positive and S's negative, flip this to -1.
const WORLD_FRONT_SIGN = 1;

const ext = (e) => band(e, 0.72, 1, 0.2);       // finger clearly extended
const curl = (e) => band(e, 0, 0.3, 0.18);      // finger clearly curled
const mid = (e) => band(e, 0.2, 0.62, 0.18);    // half-curled (C/O curve, X hook)

// Thumb depth scores, world-metric when present (more reliable) else image-z fallback.
const frontScore = (m) => (m.wDepth != null ? band(m.wDepth, 0.05, 4, 0.25) : band(m.frontImg, -0.05, 0.8, 0.16));
const backScore = (m) => (m.wDepth != null ? band(-m.wDepth, 0.05, 4, 0.25) : band(-m.frontImg, 0.03, 0.8, 0.14));

/**
 * Each entry: label → [weight, score] pairs. Combined as a weighted geometric mean,
 * so any near-zero condition vetoes the sign. Coordinates are in hand-scale units
 * (wrist→middle-MCP = 1); tuned for palm-toward-camera fingerspelling.
 */
const SIGNS = {
  A: (m) => [
    [3, curl(m.ei) * curl(m.em) * curl(m.er) * curl(m.ep)],
    [2, band(m.t[0], 0.35, 0.95, 0.3)],
    [2, band(m.t[1], 0.75, 1.45, 0.3)],
    [1, band(m.et, 0.45, 1, 0.3)],
    [1, m.up],
  ],
  B: (m) => [
    [3, ext(m.ei) * ext(m.em) * ext(m.er) * ext(m.ep)],
    [2, band(m.t[0], -0.7, 0.08, 0.25)],
    [1, band(m.spreadIM, 0, 0.4, 0.2)],
    [1, m.up],
  ],
  C: (m) => [
    [3, mid(m.ei) * mid(m.em) * mid(m.er)],
    [2, band(m.dTI, 0.5, 1.15, 0.3)],
    [1, band(m.et, 0.35, 1, 0.3)],
  ],
  D: (m) => [
    [3, ext(m.ei)],
    [2, curl(m.em) * curl(m.er) * curl(m.ep)],
    [2, band(m.dTM, 0, 0.48, 0.25)],
    [1, m.up],
  ],
  E: (m) => [
    [3, curl(m.ei) * curl(m.em) * curl(m.er) * curl(m.ep)],
    [2, band(m.i[1] - m.t[1], 0.08, 0.9, 0.2)],   // fingertips above the thumb
    [2, band(m.t[0], -0.45, 0.3, 0.25)],
    [2, frontScore(m)],                            // thumb curled IN FRONT (depth) — vs N behind
    [1, band(m.t[1], 0.35, 0.95, 0.25)],
  ],
  F: (m) => [
    [3, band(m.dTI, 0, 0.38, 0.2)],
    [3, ext(m.em) * ext(m.er) * ext(m.ep)],
    [1, band(m.ei, 0, 0.6, 0.25)],
  ],
  G: (m) => [
    [3, m.side],
    [3, ext(m.ei)],
    [2, curl(m.em) * curl(m.er) * curl(m.ep)],
    [1, band(m.et, 0.5, 1, 0.3)],
    [1, band(m.dTI, 0.3, 1, 0.3)],
  ],
  H: (m) => [
    [3, m.side],
    [3, ext(m.ei) * ext(m.em)],
    [2, curl(m.er) * curl(m.ep)],
    [1, band(m.spreadIM, 0, 0.38, 0.2)],
  ],
  I: (m) => [
    [3, ext(m.ep)],
    [3, curl(m.ei) * curl(m.em) * curl(m.er)],
    [1, band(m.t[0], -0.5, 0.4, 0.3)],
    [1, m.up],
  ],
  K: (m) => [
    [3, ext(m.ei) * ext(m.em)],
    [2, curl(m.er) * curl(m.ep)],
    [2, band(m.t[1], 1.1, 2, 0.3)],               // thumb up between the two fingers
    [1, band(m.t[0], -0.1, 0.5, 0.25)],
    [1, m.up],
  ],
  L: (m) => [
    [3, ext(m.ei)],
    [3, band(m.t[0], 0.62, 1.6, 0.3)],            // thumb straight out to the side
    [2, curl(m.em) * curl(m.er) * curl(m.ep)],
    [1, m.up],
  ],
  O: (m) => [
    [3, band(m.dTI, 0, 0.35, 0.2)],
    [2, mid(m.ei) * mid(m.em)],
    [2, band(m.dTM, 0, 0.5, 0.25)],
  ],
  P: (m) => [
    [3, m.down],
    [3, band(m.ei, 0.55, 1, 0.25) * band(m.em, 0.45, 1, 0.25)],
    [2, curl(m.er) * curl(m.ep)],
    [1, band(m.t[0], -0.1, 0.5, 0.3)],
  ],
  Q: (m) => [
    [3, m.down],
    [3, band(m.ei, 0.55, 1, 0.25)],
    [2, curl(m.em) * curl(m.er) * curl(m.ep)],
    [1, band(m.et, 0.45, 1, 0.3)],
  ],
  R: (m) => [
    [3, ext(m.ei) * ext(m.em)],
    [2, curl(m.er) * curl(m.ep)],
    [3, band(m.mid[0] - m.i[0], 0.03, 1, 0.08)],  // middle crossed over index
    [1, band(m.dIM, 0, 0.42, 0.2)],
  ],
  S: (m) => [
    [3, curl(m.ei) * curl(m.em) * curl(m.er) * curl(m.ep)],
    [2, band(m.t[0], -0.35, 0.33, 0.2)],          // thumb across the fist front
    [2, frontScore(m)],                            // thumb IN FRONT of the fingers (depth) — vs N
    [1, band(m.dTmP, 0, 0.55, 0.25)],
    [1, band(m.t[1] - m.i[1], -0.1, 0.6, 0.2)],   // thumb at/above the fingertips
  ],
  // N: index+middle fold OVER the thumb, tucking it behind and low. Separated from S mainly by
  // depth (thumb behind, not across the front) and from A by the thumb sitting center/ulnar,
  // not up the radial side. This pair is genuinely marginal from a single camera — see README.
  N: (m) => [
    [3, curl(m.ei) * curl(m.em) * curl(m.er) * curl(m.ep)],  // fist
    [3, backScore(m)],                                       // thumb tucked BEHIND the fingers
    [2, band(m.i[1] - m.t[1], -0.05, 0.9, 0.25)],            // thumb at/below the fingertips
    [2, band(m.t[0], -0.7, 0.2, 0.3)],                       // center/ulnar, not radial (vs A)
    [1, m.up],
  ],
  T: (m) => [
    [3, curl(m.ei) * curl(m.em) * curl(m.er) * curl(m.ep)],
    [2, band(m.t[0], 0.08, 0.48, 0.18)],          // thumb between index and middle
    [2, band(m.t[1], 1.0, 1.55, 0.25)],
    [1, m.up],
  ],
  U: (m) => [
    [3, ext(m.ei) * ext(m.em)],
    [2, curl(m.er) * curl(m.ep)],
    [2, band(m.spreadIM, 0, 0.3, 0.15)],
    [1, band(m.i[0] - m.mid[0], 0, 1, 0.1)],      // not crossed (vs R)
    [1, band(m.t[1], 0, 1.05, 0.3)],
    [1, m.up],
  ],
  V: (m) => [
    [3, ext(m.ei) * ext(m.em)],
    [2, curl(m.er) * curl(m.ep)],
    [2, band(m.spreadIM, 0.45, 1.4, 0.2)],
    [1, band(m.t[1], 0, 1.05, 0.3)],              // thumb low (vs K)
    [1, m.up],
  ],
  W: (m) => [
    [3, ext(m.ei) * ext(m.em) * ext(m.er)],
    [2, band(m.ep, 0, 0.4, 0.2)],
    [1, m.up],
  ],
  X: (m) => [
    [3, band(m.ei, 0.18, 0.55, 0.15)],            // hooked index
    [3, curl(m.em) * curl(m.er) * curl(m.ep)],
    [1, band(m.t[0], -0.4, 0.5, 0.3)],
    [1, m.up],
  ],
  Y: (m) => [
    [3, ext(m.ep)],
    [3, band(m.t[0], 0.55, 1.6, 0.3)],
    [2, curl(m.ei) * curl(m.em) * curl(m.er)],
  ],
  'I LOVE YOU': (m) => [
    [3, ext(m.ei) * ext(m.ep)],
    [3, curl(m.em) * curl(m.er)],
    [2, band(m.t[0], 0.45, 1.6, 0.3)],
  ],
};

function combine(pairs) {
  let totalW = 0;
  let logSum = 0;
  for (const [w, s] of pairs) {
    totalW += w;
    logSum += w * Math.log(Math.max(s, 1e-6));
  }
  return Math.exp(logSum / totalW);
}

/**
 * @returns {{label:string, confidence:number, scores:Array<[string,number]>}|null}
 */
export function classifyStatic(features) {
  const m = measure(features);
  const scores = Object.entries(SIGNS)
    .map(([label, fn]) => [label, combine(fn(m))])
    .sort((a, b) => b[1] - a[1]);

  const [bestLabel, best] = scores[0];
  const second = scores[1][1];
  if (best < 0.42) return null;

  // Penalize a close runner-up hard: when two similar shapes (K/R/U, C/O, A/S/T) score near
  // each other the pose is ambiguous, so confidence drops below the emit threshold and nothing
  // fires — better silent than a wrong letter. A clear win (low second) keeps high confidence.
  const confidence = Math.min(1, Math.max(0, best - 0.8 * second));
  return { label: bestLabel, confidence, scores: scores.slice(0, 3) };
}
