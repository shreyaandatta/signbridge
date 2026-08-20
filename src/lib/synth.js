/**
 * Synthetic multi-signer hand-landmark generator (DESIGN Track A Phase 3).
 *
 * THIS DOES NOT PRODUCE REAL DATA. It exists so the split -> train -> eval -> ablate pipeline
 * can be exercised, tested and debugged before any hands have been recorded, and so CI has
 * something deterministic to run. Accuracy measured on it describes this generator, not
 * American Sign Language, and must never be reported as a result about ASL.
 *
 * What makes it useful anyway is that it is grouped and idiosyncratic: each synthetic signer
 * has its own hand proportions, camera tilt, depth bias, noise level and per-letter
 * articulation habits. A model that memorizes one signer's geometry genuinely fails on the
 * others, so a leaky random split scores far higher here than an honest grouped one -- which
 * is exactly the failure the harness needs to be able to demonstrate.
 */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Per-letter hand pose: extension of [index, middle, ring, pinky] from 0 (curled) to 1
 * (straight), the thumb's extension, and how far the fingers splay apart.
 *
 * U and V share a finger pattern and differ only in spread, and A/S differ only in where the
 * thumb sits — both pairs are deliberately included so the confusion matrix has something
 * real to show.
 */
const LETTERS = {
  A: { key: 'A', fingers: [0, 0, 0, 0], thumb: 0.55, thumbOut: 0.42, spread: 0.20 },
  B: { key: 'B', fingers: [1, 1, 1, 1], thumb: 0.10, thumbOut: 0.00, spread: 0.15 },
  D: { key: 'D', fingers: [1, 0.12, 0.12, 0.12], thumb: 0.40, thumbOut: 0.22, spread: 0.20 },
  F: { key: 'F', fingers: [0.18, 1, 1, 1], thumb: 0.30, thumbOut: 0.26, spread: 0.35 },
  I: { key: 'I', fingers: [0, 0, 0, 1], thumb: 0.20, thumbOut: 0.10, spread: 0.20 },
  L: { key: 'L', fingers: [1, 0, 0, 0], thumb: 1.00, thumbOut: 1.00, spread: 0.20 },
  U: { key: 'U', fingers: [1, 1, 0, 0], thumb: 0.20, thumbOut: 0.12, spread: 0.16 },
  V: { key: 'V', fingers: [1, 1, 0, 0], thumb: 0.20, thumbOut: 0.12, spread: 0.42 },
  W: { key: 'W', fingers: [1, 1, 1, 0], thumb: 0.20, thumbOut: 0.16, spread: 0.44 },
  Y: { key: 'Y', fingers: [0, 0, 0, 1], thumb: 1.00, thumbOut: 1.00, spread: 0.20 },
  S: { key: 'S', fingers: [0, 0, 0, 0], thumb: 0.38, thumbOut: 0.16, spread: 0.17 },
};

const FINGER_BASE_ANGLE = [-0.30, -0.08, 0.13, 0.34]; // radians, index → pinky across the palm
const FINGER_LENGTH = [1.00, 1.10, 1.02, 0.82];

/**
 * Forward-kinematic hand: place four MCP knuckles across the palm arc, then walk each finger
 * out in three segments, rotating each segment toward the palm as extension drops. Produces
 * the same 21-point topology MediaPipe emits.
 */
/**
 * One articulation of a letter — what a signer's hand settles into for a single take.
 *
 * Nobody forms the same letter twice identically, and each signer has a habitual version of
 * it that persists across all their samples. `habit` is that persistent bias; the jitter on
 * top is the variation between one attempt and the next.
 */
function samplePose(basePose, signer, rand) {
  const jitter = (s) => (rand() * 2 - 1) * s;
  const habit = signer.habit[basePose.key] ?? 0;
  return {
    ...basePose,
    fingers: basePose.fingers.map((e, i) => Math.min(1, Math.max(0,
      e + habit * 0.18 + jitter(signer.articulation) + (i === 0 ? habit * 0.06 : 0)))),
    thumb: Math.min(1, Math.max(0, basePose.thumb + habit * 0.22 + jitter(signer.articulation * 1.3))),
    thumbOut: Math.min(1, Math.max(0, basePose.thumbOut + habit * 0.2 + jitter(signer.articulation))),
    spread: Math.max(0, basePose.spread + habit * 0.1 + jitter(signer.articulation * 0.9)),
  };
}

/**
 * Render one frame of an already-decided pose. Called repeatedly within a take, so the only
 * thing separating consecutive frames is sensor noise — exactly the near-duplication that
 * makes a random split dishonest.
 */
function buildHand(pose, signer, rand) {
  const jitter = (s) => (rand() * 2 - 1) * s;

  const pts = new Array(21);
  pts[0] = [0, 0, 0]; // wrist

  const palm = 0.62 * signer.palmScale;
  const mcp = [];
  for (let f = 0; f < 4; f++) {
    const a = FINGER_BASE_ANGLE[f] * (0.6 + pose.spread * signer.spreadBias);
    mcp.push([Math.sin(a) * palm * 0.55, Math.cos(a) * palm, jitter(0.01)]);
  }

  for (let f = 0; f < 4; f++) {
    const ext = Math.min(1, Math.max(0, pose.fingers[f] + jitter(signer.noise * 1.6)));
    const segLen = (FINGER_LENGTH[f] * signer.fingerScale * 0.30);
    const splay = FINGER_BASE_ANGLE[f] * pose.spread * 2.2 * signer.spreadBias;
    // A fully curled finger closes ~155° across its three joints; extended, almost none.
    const bendPer = ((1 - ext) * 2.7) / 3;

    let dir = [Math.sin(splay), Math.cos(splay), 0];
    let cur = mcp[f];
    pts[5 + f * 4] = [...cur];
    for (let seg = 0; seg < 3; seg++) {
      // Rotate in the y–z plane: curling drives the fingertip forward (−z) and down.
      const ang = bendPer * (seg + 1);
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const d = [dir[0], dir[1] * cos - dir[2] * sin, dir[1] * sin + dir[2] * cos];
      const len = segLen * (seg === 0 ? 1.15 : seg === 1 ? 0.85 : 0.7);
      cur = [cur[0] + d[0] * len, cur[1] + d[1] * len, cur[2] - d[2] * len];
      pts[5 + f * 4 + seg + 1] = [...cur];
      dir = d;
    }
  }

  // Thumb: swings out from the palm side and forward as it extends.
  const outAngle = -0.55 - pose.thumbOut * 0.85;
  const tLen = 0.26 * signer.fingerScale;
  let tDir = [Math.sin(outAngle), Math.cos(outAngle) * 0.75, -0.25 + pose.thumb * 0.35];
  let tCur = [Math.sin(outAngle) * palm * 0.32, palm * 0.12, 0.04];
  pts[1] = [...tCur];
  for (let seg = 0; seg < 3; seg++) {
    const bend = (1 - pose.thumb) * 0.5;
    const cos = Math.cos(bend);
    const sin = Math.sin(bend);
    const d = [tDir[0], tDir[1] * cos - tDir[2] * sin, tDir[1] * sin + tDir[2] * cos];
    tCur = [tCur[0] + d[0] * tLen, tCur[1] + d[1] * tLen, tCur[2] - d[2] * tLen * 0.8];
    pts[1 + seg + 1] = [...tCur];
    tDir = d;
  }

  // Signer-level camera pose: a global tilt plus depth bias, applied to every point equally.
  const tilt = signer.tilt;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  return pts.map(([x, y, z]) => {
    const rx = x * ct - y * st;
    const ry = x * st + y * ct;
    return [
      0.5 + rx * 0.42 + signer.offsetX + jitter(signer.noise * 0.5),
      0.75 - ry * 0.42 + signer.offsetY + jitter(signer.noise * 0.5), // image y grows down
      (z + signer.depthBias) * 0.5 + jitter(signer.noise),
    ];
  });
}


/**
 * @param {{signers?:number, perLabel?:number, seed?:number}} [opts]
 * @returns {{schema:number, synthetic:true, samples:object[]}}
 */
export function generateDataset({ signers: N_SIGNERS = 8, perLabel: PER_LABEL = 25, seed: SEED = 7 } = {}) {
  const rand = rng(SEED);
  const LETTER_KEYS = Object.keys(LETTERS);
  const signers = Array.from({ length: N_SIGNERS }, (_, i) => ({
    id: `signer-${String(i + 1).padStart(2, '0')}`,
    palmScale: 0.78 + rand() * 0.50,
    fingerScale: 0.80 + rand() * 0.44,
    spreadBias: 0.62 + rand() * 0.85,
    tilt: (rand() * 2 - 1) * 0.44,
    depthBias: (rand() * 2 - 1) * 0.22,
    offsetX: (rand() * 2 - 1) * 0.05,
    offsetY: (rand() * 2 - 1) * 0.05,
    // MediaPipe's landmark jitter on a real webcam, plus how sloppily this person signs.
    noise: 0.016 + rand() * 0.030,
    articulation: 0.07 + rand() * 0.10,
    // A per-letter habitual bias that persists across all of this signer's samples. This is
    // precisely what a model trained on four signers has to generalize past.
    habit: Object.fromEntries(LETTER_KEYS.map((k) => [k, (rand() * 2 - 1)])),
    handedness: rand() < 0.35 ? 'Left' : 'Right',
  }));

  // A capture session is a handful of takes per letter, each held in front of the camera for
  // several frames. FRAMES_PER_TAKE frames of one take are near-identical by construction.
  const FRAMES_PER_TAKE = 5;
  const samples = [];
  for (const signer of signers) {
    for (const [label, basePose] of Object.entries(LETTERS)) {
      const takes = Math.max(1, Math.round(PER_LABEL / FRAMES_PER_TAKE));
      for (let t = 0; t < takes; t++) {
        const pose = samplePose(basePose, signer, rand);
        for (let n = 0; n < FRAMES_PER_TAKE; n++) {
        const lm = buildHand(pose, signer, rand);
        const flip = signer.handedness === 'Left';
        const image = lm.map(([x, y, z]) => [
          Number((flip ? 1 - x : x).toFixed(5)), Number(y.toFixed(5)), Number(z.toFixed(5)),
        ]);
        // World landmarks are metric and wrist-relative; approximate by re-centering.
        const w = lm[0];
        const world = lm.map(([x, y, z]) => [
          Number(((flip ? -(x - w[0]) : x - w[0]) * 0.19).toFixed(5)),
          Number(((y - w[1]) * 0.19).toFixed(5)),
          Number(((z - w[2]) * 0.19).toFixed(5)),
        ]);
        samples.push({
          label,
          group: signer.id,
          take: `${signer.id}-${label}-${t}`,
          frame: n,
          handedness: signer.handedness,
          landmarks: image,
          worldLandmarks: world,
        });
        }
      }
    }
  }

  return {
    schema: 1,
    synthetic: true,
    note: 'SYNTHETIC -- generated by src/lib/synth.js. Exercises the split/train/eval pipeline '
      + 'end to end. Accuracy measured here describes the generator, NOT American Sign '
      + 'Language, and must never be reported as a result.',
    generator: { seed: SEED, signers: N_SIGNERS, perLabel: PER_LABEL },
    capturedAt: 0,
    samples,
  };
}

export const SYNTHETIC_LABELS = Object.keys(LETTERS);
