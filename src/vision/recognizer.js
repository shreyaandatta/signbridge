/**
 * Pipeline orchestrator: landmarks → features → (heuristics ⊕ personal KNN) → gate → events,
 * plus a parallel dynamic phrase path (Holistic pose+hand → temporal window → phrase gate).
 * Emits: 'token' {label, source}, 'wordbreak', 'sentencebreak'.
 *
 * Arbitration: when the dynamic engine says a gesture is in progress, the static letter path is
 * suppressed (a moving hand mustn't spit letters). A completed phrase emits as a whole-word
 * token — the assembler already treats multi-letter tokens as words, so "YES"/"WHY" flow
 * straight into the transcript.
 */
import { extractFeatures } from './features.js';
import { classifyStatic } from './heuristics.js';
import { KnnClassifier } from './knn.js';
import { TokenGate } from './gate.js';
import { DynamicRecognizer } from './dynamic.js';
import { buildSnapshot } from './bodyframe.js';
import { worldThumbDepth } from './featuresWorld.js';

export class Recognizer extends EventTarget {
  constructor({ threshold = 0.5, holdMs = 550, phrasesEnabled = true } = {}) {
    super();
    this.gate = new TokenGate({ threshold, holdMs });
    this.knn = new KnnClassifier();
    this.dynamic = new DynamicRecognizer();
    this.phrasesEnabled = phrasesEnabled;
    this.lastTop = null;
    this.lastPhrase = null;
  }

  setOptions(opts) {
    this.gate.setOptions(opts);
  }

  setPersonalSigns(signs) {
    this.knn.setSigns(signs);
  }

  setPhrasesEnabled(on) {
    this.phrasesEnabled = on;
    if (!on) this.dynamic.reset();
  }

  /** Backward-compatible hands-only entry (no body/phrases). */
  process(landmarks, t) {
    return this.processFrame({ hand: landmarks, pose: null }, t);
  }

  /**
   * @param {{hand: ?Array, pose: ?Array, worldHand: ?Array, handedness: ?string}} frame
   * @param {number} t monotonic ms
   * @returns {{status, top, phrase, features}}
   */
  processFrame({ hand, pose, worldHand = null, handedness = null }, t) {
    // --- Dynamic phrase path first: it can veto the letter path. ---
    let dyn = { active: false, emit: null, label: null, score: 0, scores: [] };
    if (this.phrasesEnabled) {
      dyn = this.dynamic.push(buildSnapshot(hand, pose, t), t);
      if (dyn.emit) {
        // Single-letter emits are the motion letters (J/Z) completing the
        // alphabet; multi-letter emits are whole phrases.
        const source = dyn.emit.length === 1 ? 'dynamic-letter' : 'phrase';
        this.dispatchEvent(new CustomEvent('token', { detail: { label: dyn.emit, source } }));
        this.lastPhrase = dyn.emit;
      }
    }

    // While a gesture is happening, don't let the still-frame letter classifier fire. Feed the
    // gate a "no hand" so its held candidate resets cleanly and it reports idle.
    if (dyn.active) {
      this.gate.push(null, t);
      this.lastTop = null;
      return {
        status: { state: dyn.emit ? 'gesture' : 'gesturing', label: dyn.label, progress: 0 },
        top: null,
        phrase: { label: dyn.label, score: dyn.score, scores: dyn.scores, emitted: dyn.emit },
        features: null,
      };
    }

    // --- Static fingerspelling path. ---
    let top = null;
    let features = null;
    if (hand) {
      features = extractFeatures(hand);
      if (features) {
        // Phase 2: metric-3D thumb depth (front vs behind) — the reliable N/S/M cue.
        if (worldHand) features.worldThumbDepth = worldThumbDepth(worldHand, handedness);
        const heur = classifyStatic(features);
        const taught = this.knn.classify(features.vec);
        if (taught && (!heur || taught.confidence >= heur.confidence)) {
          top = { ...taught, source: 'taught', scores: heur?.scores ?? [] };
        } else if (heur) {
          top = { ...heur, source: 'builtin' };
        }
      }
    }

    const events = this.gate.push(top ? { label: top.label, confidence: top.confidence } : null, t);
    for (const ev of events) {
      if (ev.type === 'token') {
        this.dispatchEvent(new CustomEvent('token', { detail: { label: ev.label, source: top?.source ?? 'builtin' } }));
      } else if (ev.type === 'wordBreak') {
        this.dispatchEvent(new CustomEvent('wordbreak'));
      } else if (ev.type === 'sentenceBreak') {
        this.dispatchEvent(new CustomEvent('sentencebreak'));
      }
    }

    this.lastTop = top;
    return { status: this.gate.status, top, phrase: null, features };
  }
}
