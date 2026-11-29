/**
 * Dynamic phrase-gesture recognizer (DESIGN §6 "dynamic signs"; bundled built-in phrase set).
 *
 * Runs over a sliding time window of snapshots (see bodyframe.js). Motion-gated: only when the
 * hand is actually moving in signing space does it try to classify a phrase, so it never fires
 * during still fingerspelling. Detectors are hand-authored geometric/temporal rules combined as
 * a weighted geometric mean (one failed condition vetoes the phrase), with a hard runner-up
 * margin so an ambiguous motion stays silent rather than emitting a wrong phrase.
 *
 * HONEST LIMITS (surfaced in the UI/README): these are hand-tuned heuristics, not a trained
 * model. YES/NO/WHAT are pure hand-motion and most reliable; WHY/WHO depend on face-relative
 * position and need the whole upper body in frame and good lighting. Expect misses; the HUD
 * (?hud=1) shows the live phrase scores so shapes can be tuned against real data.
 *
 * The same engine also completes the fingerspelling alphabet: J and Z are ASL's two *motion*
 * letters (J traces a hook from the I-hand; Z draws a zigzag with the index), so they live
 * here as trajectory detectors rather than in the still-frame classifier. They emit as
 * single-letter tokens, which the assembler merges into the current word like any letter.
 */

export const PHRASE_SET = ['YES', 'NO', 'WHY', 'WHO', 'WHAT'];
export const DYNAMIC_LETTERS = ['J', 'Z'];

// --- fuzzy helpers (shared style with the static classifier) ---
function band(v, lo, hi, soft) {
  if (v >= lo && v <= hi) return 1;
  const d = v < lo ? lo - v : v - hi;
  return Math.max(0, 1 - d / soft);
}
function mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }
function geo(pairs) {
  let tw = 0, ls = 0;
  for (const [w, s] of pairs) { tw += w; ls += w * Math.log(Math.max(s, 1e-6)); }
  return Math.exp(ls / tw);
}
/** Oscillation cycles: count of significant velocity sign changes. */
function signChanges(vs, eps) {
  let last = 0, count = 0;
  for (const v of vs) {
    const s = v > eps ? 1 : v < -eps ? -1 : 0;
    if (s !== 0) { if (last !== 0 && s !== last) count++; last = s; }
  }
  return count;
}
/** Score an oscillation count: 0 for none, ramps to 1 across [minC, minC+2]. */
function oscScore(count, minC) {
  if (count < minC) return count / Math.max(1, minC) * 0.4;
  return Math.min(1, 0.6 + 0.2 * (count - minC + 1));
}
function regionFrac(regions, set) {
  return regions.filter((r) => set.includes(r)).length / regions.length;
}

/** Reduce a window of present snapshots to trajectory + shape summaries. */
export function analyze(frames) {
  const pres = frames.filter((f) => f.present);
  if (pres.length < 4) return null;
  const first = pres[0], last = pres[pres.length - 1];
  const vxs = [], vys = [];
  let pathLen = 0;
  for (let i = 1; i < pres.length; i++) {
    const dx = pres[i].pos.x - pres[i - 1].pos.x;
    const dy = pres[i].pos.y - pres[i - 1].pos.y;
    const dt = Math.max(1, pres[i].t - pres[i - 1].t);
    pathLen += Math.hypot(dx, dy);
    vxs.push((dx / dt) * 1000);
    vys.push((dy / dt) * 1000);
  }
  const net = Math.hypot(last.pos.x - first.pos.x, last.pos.y - first.pos.y);
  // Motion over just the final ~250ms — the responsive signal for "the gesture has ended",
  // independent of the ~1.3s history the whole-window pathLen still carries.
  let recentMotion = 0;
  const recentCut = last.t - 250;
  for (let i = 1; i < pres.length; i++) {
    if (pres[i].t >= recentCut) {
      recentMotion += Math.hypot(pres[i].pos.x - pres[i - 1].pos.x, pres[i].pos.y - pres[i - 1].pos.y);
    }
  }
  const regions = pres.map((f) => f.region);
  const third = Math.max(1, Math.ceil(pres.length / 3));
  const early = pres.slice(0, third), late = pres.slice(-third);
  const sel = (arr, k) => mean(arr.map((f) => f.ext[k]));
  return {
    pres, span: last.t - first.t, pathLen, net, recentMotion,
    vOsc: signChanges(vys, 0.25), hOsc: signChanges(vxs, 0.25),
    meanOpen: mean(pres.map((f) => f.openness)),
    regions,
    avg: (k) => sel(pres, k), early: (k) => sel(early, k), late: (k) => sel(late, k),
    startRegion: first.region, endRegion: last.region,
    dropped: first.pos.y - last.pos.y,     // >0 means hand moved downward
    loopiness: pathLen / (net + 0.05),      // high when the path circles back on itself
  };
}

const DETECTORS = {
  YES: (a) => geo([
    [3, band(a.meanOpen, 0, 0.35, 0.22)],                 // fist…
    [2, band(a.avg('pinky'), 0, 0.35, 0.2)],              // …with the pinky truly in (not a J-hand)
    [3, oscScore(a.vOsc, 1)],                              // nodding up/down
    [2, band(a.pathLen, 0.12, 1.4, 0.35)],
    [2, regionFrac(a.regions, ['neutral', 'face'])],
  ]),
  NO: (a) => geo([
    [3, band(a.early('index'), 0.5, 1, 0.28) * band(a.early('middle'), 0.5, 1, 0.28)], // start open
    [3, band(a.late('index'), 0, 0.45, 0.22) * band(a.late('middle'), 0, 0.45, 0.22)], // snap closed
    [2, regionFrac(a.regions, ['neutral', 'face'])],
    [1, band(a.net, 0, 0.55, 0.3)],
  ]),
  WHY: (a) => geo([
    [3, regionFrac(a.regions.slice(0, Math.ceil(a.regions.length / 2)), ['forehead', 'face'])],
    [3, band(a.dropped, 0.18, 1.6, 0.25)],                // moves downward from the head
    [2, band(a.net, 0.2, 1.6, 0.3)],
    [1, band(a.avg('pinky'), 0.35, 1, 0.4)],              // Y / open-ish hand
  ]),
  WHO: (a) => geo([
    [3, band(a.avg('index'), 0.55, 1, 0.28)],             // index extended
    [3, band(a.avg('middle'), 0, 0.45, 0.22) * band(a.avg('ring'), 0, 0.45, 0.22)],
    [3, regionFrac(a.regions, ['face'])],                 // near chin / mouth
    [2, band(a.loopiness, 1.8, 12, 2.5)],                 // circular
  ]),
  WHAT: (a) => geo([
    [3, band(a.meanOpen, 0.55, 1, 0.22)],                 // open hand
    [3, oscScore(a.hOsc, 1)],                             // side-to-side shake
    [2, band(a.net, 0, 0.55, 0.3)],
    [2, regionFrac(a.regions, ['neutral'])],
  ]),
  // J: the I-hand (pinky out, everything else in) hooks downward. Distinguished from
  // WHY by where it happens (signing space, never starting at the forehead) and from a
  // Y-hand by the tucked thumb.
  J: (a) => geo([
    [3, band(a.avg('pinky'), 0.55, 1, 0.28)],             // pinky out the whole time
    [3, band(a.avg('index'), 0, 0.4, 0.22) * band(a.avg('middle'), 0, 0.4, 0.22)
      * band(a.avg('ring'), 0, 0.45, 0.25)],              // other fingers in
    [1, band(a.avg('thumb'), 0, 0.55, 0.3)],              // thumb tucked (I-hand, not Y)
    [3, a.startRegion === 'forehead' ? 0 : 1],            // WHY starts at the head; J never does
    [3, band(a.dropped, 0.12, 1.2, 0.2)],                 // traces downward…
    [2, band(a.loopiness, 1.4, 8, 2)],                    // …and hooks back (curved, not straight)
    [2, regionFrac(a.regions, ['neutral', 'face'])],
  ]),
  // Z: the index finger draws the zigzag — two horizontal reversals with a net drop.
  // WHO shares the handshape but lives at the face and circles instead of zigzagging.
  Z: (a) => geo([
    [3, band(a.avg('index'), 0.55, 1, 0.28)],             // index out
    [3, band(a.avg('middle'), 0, 0.45, 0.22) * band(a.avg('ring'), 0, 0.4, 0.22)
      * band(a.avg('pinky'), 0, 0.4, 0.22)],              // others in
    [3, oscScore(a.hOsc, 2)],                             // ≥2 horizontal reversals (the zigzag)
    [2, band(a.dropped, 0.08, 1.0, 0.2)],                 // net downward across the strokes
    [2, regionFrac(a.regions, ['neutral'])],
  ]),
};

/** @returns {Array<[string, number]>} phrase scores, highest first. */
export function scorePhrases(analysis) {
  return Object.entries(DETECTORS)
    .map(([k, fn]) => [k, fn(analysis)])
    .sort((a, b) => b[1] - a[1]);
}

/**
 * Windowed recognizer with a completion gate: emits a phrase once when the motion is confident,
 * then holds until the hand goes still (motion ends) so one gesture can't repeat.
 * Emits nothing (and suppresses the static letter path) while a gesture is merely in progress.
 */
export class DynamicRecognizer {
  constructor({ windowMs = 1300, threshold = 0.55, startMotion = 0.16, endMotion = 0.08, minSpanMs = 350 } = {}) {
    this.windowMs = windowMs;
    this.threshold = threshold;
    this.startMotion = startMotion;
    this.endMotion = endMotion;
    this.minSpanMs = minSpanMs;
    this.buffer = [];
    this.cooldown = false;   // true after an emit, until motion stops
    this.status = { active: false, label: null, score: 0 };
  }

  setOptions({ threshold } = {}) {
    if (threshold != null) this.threshold = threshold;
  }

  reset() {
    this.buffer = [];
    this.cooldown = false;
    this.status = { active: false, label: null, score: 0 };
  }

  /**
   * @returns {{active:boolean, emit:?string, label:?string, score:number, scores:Array}}
   *   `active` true = a gesture is happening (suppress fingerspelling). `emit` set on completion.
   */
  push(snapshot, t) {
    this.buffer.push(snapshot);
    const cutoff = t - this.windowMs;
    while (this.buffer.length && this.buffer[0].t < cutoff) this.buffer.shift();

    const a = analyze(this.buffer);
    const motion = a ? a.pathLen : 0;              // whole-window travel → gesture present
    const recent = a ? a.recentMotion : 0;         // last ~250ms → still vs moving now

    if (this.cooldown) {
      if (!a || recent < this.endMotion) this.cooldown = false; // hand stilled → re-arm
      this.status = { active: recent >= this.endMotion, label: null, score: 0 };
      return { active: this.status.active, emit: null, label: null, score: 0, scores: [] };
    }

    if (!a || motion < this.startMotion || a.span < this.minSpanMs) {
      this.status = { active: false, label: null, score: 0 };
      return { active: false, emit: null, label: null, score: 0, scores: [] };
    }

    const scores = scorePhrases(a);
    const [bestLabel, best] = scores[0];
    const second = scores[1] ? scores[1][1] : 0;
    const conf = Math.max(0, best - 0.8 * second);

    if (conf >= this.threshold) {
      this.cooldown = true;
      this.status = { active: true, label: bestLabel, score: conf };
      return { active: true, emit: bestLabel, label: bestLabel, score: conf, scores };
    }

    // Gesture in progress but not yet confident: stay active (suppress letters), don't emit.
    this.status = { active: true, label: conf > 0.3 ? bestLabel : null, score: conf };
    return { active: true, emit: null, label: this.status.label, score: conf, scores };
  }
}
