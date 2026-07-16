/**
 * Body-normalized reference frame for dynamic phrase signs (DESIGN §6, Holistic upgrade).
 *
 * Fingerspelling only needs the hand. Phrases like WHY (forehead) and WHO (chin) need to know
 * *where the hand is relative to the body/face*, and phrases like YES/NO/WHAT need motion. This
 * module turns a pose (shoulders, nose, mouth) + one hand into a per-frame snapshot the dynamic
 * engine consumes: hand shape, body-relative position + named region, and hand pitch.
 *
 * Frame: origin at the shoulder midpoint, scaled by shoulder width, y up. So positions are in
 * "shoulder-width" units and person-size / distance invariant. Region bands are derived from the
 * person's own nose/mouth y when available, so they adapt to who's on camera.
 */
import { LM, fingerExtension, thumbExtension } from './features.js';

// MediaPipe pose landmark indices (shared by Pose and Holistic).
export const POSE = { NOSE: 0, MOUTH_L: 9, MOUTH_R: 10, SHOULDER_L: 11, SHOULDER_R: 12 };

export function handCentroid(hand) {
  let x = 0, y = 0;
  for (const p of hand) { x += p.x; y += p.y; }
  return { x: x / hand.length, y: y / hand.length };
}

/** @returns {{rel:Function, nose:?{x,y}, mouth:?{x,y}, width:number}|null} */
export function bodyRef(pose) {
  if (!pose || pose.length < 13) return null;
  const sl = pose[POSE.SHOULDER_L], sr = pose[POSE.SHOULDER_R];
  if (!sl || !sr) return null;
  const midX = (sl.x + sr.x) / 2, midY = (sl.y + sr.y) / 2;
  const width = Math.hypot(sl.x - sr.x, sl.y - sr.y) || 1e-3;
  const rel = (p) => ({ x: (p.x - midX) / width, y: -(p.y - midY) / width }); // y up
  const nose = pose[POSE.NOSE] ? rel(pose[POSE.NOSE]) : null;
  const mL = pose[POSE.MOUTH_L], mR = pose[POSE.MOUTH_R];
  const mouth = mL && mR ? { x: (rel(mL).x + rel(mR).x) / 2, y: (rel(mL).y + rel(mR).y) / 2 } : null;
  return { rel, nose, mouth, width };
}

/** Named vertical region of a body-relative hand position, adapted to the person's face. */
export function classifyRegion(ref, posRel) {
  const noseY = ref.nose ? ref.nose.y : 0.7;
  const mouthY = ref.mouth ? ref.mouth.y : 0.5;
  if (Math.abs(posRel.x) > 1.0) return 'side';
  if (posRel.y > noseY + 0.1) return 'forehead';
  if (posRel.y > mouthY - 0.2) return 'face';   // chin / mouth / cheek
  if (posRel.y > -0.15) return 'neutral';       // chest / shoulders (signing space)
  return 'low';
}

/** Hand orientation in the image, degrees; ~90 = fingers up. Used for the YES "nod". */
export function handPitch(hand) {
  const w = hand[LM.WRIST], m = hand[LM.MIDDLE_MCP];
  return (Math.atan2(-(m.y - w.y), m.x - w.x) * 180) / Math.PI;
}

/** Per-finger extension 0..1 from raw image landmarks (angles are position-invariant). */
export function fingerExtensions(hand) {
  const pts = hand.map((l) => [l.x, -l.y, l.z ?? 0]);
  return {
    thumb: thumbExtension(pts),
    index: fingerExtension(pts, LM.INDEX_MCP, LM.INDEX_PIP, LM.INDEX_TIP),
    middle: fingerExtension(pts, LM.MIDDLE_MCP, LM.MIDDLE_PIP, LM.MIDDLE_TIP),
    ring: fingerExtension(pts, LM.RING_MCP, LM.RING_PIP, LM.RING_TIP),
    pinky: fingerExtension(pts, LM.PINKY_MCP, LM.PINKY_PIP, LM.PINKY_TIP),
  };
}

/**
 * One frame of dynamic-engine input.
 * @param {Array|null} hand 21 hand landmarks, or null
 * @param {Array|null} pose pose landmarks, or null
 * @param {number} t monotonic ms
 */
export function buildSnapshot(hand, pose, t) {
  if (!hand || hand.length < 21) return { t, present: false };
  const ref = bodyRef(pose);
  const centroid = handCentroid(hand);
  const pos = ref ? ref.rel(centroid) : { x: 0, y: 0 };
  const region = ref ? classifyRegion(ref, pos) : 'unknown';
  const ext = fingerExtensions(hand);
  const openness = (ext.index + ext.middle + ext.ring + ext.pinky) / 4;
  return { t, present: true, pos, region, ext, openness, pitch: handPitch(hand), hasBody: !!ref };
}
