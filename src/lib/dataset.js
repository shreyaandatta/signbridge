/**
 * Labeled-sample dataset for the eval harness + future model training (Track A).
 *
 * Design decision (DESIGN Track A): store RAW landmarks, derive features offline. Each sample
 * keeps the MediaPipe image landmarks + world landmarks + handedness, so we can iterate on the
 * feature representation (e.g. add world-depth in Phase 2) and re-run eval WITHOUT recapturing.
 *
 * Landmarks are stored as compact [x,y,z] triples; `asLandmarks` re-inflates them to the
 * {x,y,z} shape the vision code expects.
 */
export const DATASET_SCHEMA = 1;

export function emptyDataset() {
  return { schema: DATASET_SCHEMA, capturedAt: Date.now(), samples: [] };
}

/** {x,y,z}[] → [x,y,z][] for compact storage. */
export function packLandmarks(landmarks) {
  return landmarks.map((p) => [round(p.x), round(p.y), round(p.z ?? 0)]);
}

/** [x,y,z][] → {x,y,z}[] for consumption by features/heuristics. */
export function asLandmarks(triples) {
  if (!triples) return null;
  return triples.map(([x, y, z]) => ({ x, y, z: z ?? 0 }));
}

function round(n) {
  return Math.round(n * 1e5) / 1e5;
}

/**
 * @param {string} label true sign
 * @param {{landmarks, worldLandmarks?, handedness?}} frame raw MediaPipe frame
 */
export function makeSample(label, { landmarks, worldLandmarks, handedness }) {
  return {
    label,
    landmarks: packLandmarks(landmarks),
    worldLandmarks: worldLandmarks ? packLandmarks(worldLandmarks) : null,
    handedness: handedness ?? null,
    at: Date.now(),
  };
}

/** Per-label counts, for the capture UI progress display. */
export function labelCounts(dataset) {
  const counts = {};
  for (const s of dataset.samples) counts[s.label] = (counts[s.label] || 0) + 1;
  return counts;
}

export function mergeDataset(into, incoming) {
  if (!incoming || !Array.isArray(incoming.samples)) throw new Error('Not a Signbridge dataset.');
  into.samples.push(...incoming.samples);
  return into;
}
