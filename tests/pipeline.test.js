import { describe, it, expect } from 'vitest';
import { TokenGate } from '../src/vision/gate.js';
import { Assembler } from '../src/text/assembler.js';
import { cleanupSentence } from '../src/text/cleanup.js';

/**
 * Full gate → assembler → cleanup replay from a synthetic prediction stream (DESIGN §15):
 * proves the pipeline is deterministic and camera-free in CI. Spells "HI" with a flicker
 * frame, a word gap, then "YOU", and checks the assembled+cleaned sentence.
 */
function frames() {
  const out = [];
  const hold = (label, start, count = 4, dt = 150) => {
    for (let i = 0; i < count; i++) out.push([{ label, confidence: 0.9 }, start + i * dt]);
  };
  hold('H', 0);
  out.push([{ label: 'X', confidence: 0.9 }, 620]); // single flicker frame — must be ignored
  hold('I', 700);
  for (let t = 1400; t <= 2600; t += 200) out.push([null, t]); // word gap
  hold('Y', 2800);
  hold('O', 3500);
  hold('U', 4200);
  return out;
}

describe('pipeline replay', () => {
  it('assembles a clean sentence from a synthetic prediction stream', () => {
    const gate = new TokenGate({ holdMs: 400, threshold: 0.5, wordBreakMs: 1000 });
    const asm = new Assembler();

    for (const [pred, t] of frames()) {
      for (const ev of gate.push(pred, t)) {
        if (ev.type === 'token') asm.addToken(ev.label);
        else if (ev.type === 'wordBreak') asm.wordBreak();
        else if (ev.type === 'sentenceBreak') asm.sentenceBreak();
      }
    }

    expect(asm.currentSentence).toBe('hi you');
    expect(cleanupSentence(asm.currentSentence)).toBe('Hi you.');
  });
});
