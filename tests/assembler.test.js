import { describe, it, expect } from 'vitest';
import { Assembler } from '../src/text/assembler.js';

describe('Assembler', () => {
  it('merges fingerspelled letters into a word', () => {
    const a = new Assembler();
    'DOG'.split('').forEach((c) => a.addToken(c));
    expect(a.pendingWord).toBe('dog');
    expect(a.currentSentence).toBe('dog');
  });

  it('commits words on wordBreak and joins them with spaces', () => {
    const a = new Assembler();
    'HI'.split('').forEach((c) => a.addToken(c));
    a.wordBreak();
    'YOU'.split('').forEach((c) => a.addToken(c));
    expect(a.currentSentence).toBe('hi you');
  });

  it('treats multi-letter tokens as whole words', () => {
    const a = new Assembler();
    a.addToken('I LOVE YOU');
    expect(a.currentSentence).toBe('i love you');
  });

  it('flushes the pending word before a whole-word token', () => {
    const a = new Assembler();
    'OK'.split('').forEach((c) => a.addToken(c));
    a.addToken('HELLO');
    expect(a.currentSentence).toBe('ok hello');
  });

  it('sentenceBreak finalizes and clears the current sentence', () => {
    const a = new Assembler();
    'HI'.split('').forEach((c) => a.addToken(c));
    a.sentenceBreak();
    expect(a.currentSentence).toBe('');
    expect(a.sentences).toEqual(['hi']);
  });

  it('backspace removes a pending letter, then a committed word', () => {
    const a = new Assembler();
    'AB'.split('').forEach((c) => a.addToken(c));
    a.backspace();
    expect(a.pendingWord).toBe('a');
    a.backspace(); // removes 'a' letter
    a.addToken('X');
    a.wordBreak();
    a.backspace(); // removes committed word 'x'
    expect(a.currentSentence).toBe('');
  });

  it('emits change events with the live shape', () => {
    const a = new Assembler();
    let last = null;
    a.addEventListener('change', (e) => { last = e.detail; });
    a.addToken('A');
    expect(last.pendingWord).toBe('a');
    expect(last.currentSentence).toBe('a');
  });
});
