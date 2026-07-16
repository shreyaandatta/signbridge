import { describe, it, expect } from 'vitest';
import { cleanupSentence } from '../src/text/cleanup.js';

describe('cleanupSentence', () => {
  it('capitalizes the first letter and adds terminal punctuation', () => {
    expect(cleanupSentence('hello there')).toBe('Hello there.');
  });

  it('capitalizes the standalone pronoun "I"', () => {
    expect(cleanupSentence('i am here')).toBe('I am here.');
  });

  it('collapses whitespace', () => {
    expect(cleanupSentence('  too   many    spaces ')).toBe('Too many spaces.');
  });

  it('leaves existing terminal punctuation alone', () => {
    expect(cleanupSentence('why not?')).toBe('Why not?');
  });

  it('passes text through unchanged when disabled (still trims)', () => {
    expect(cleanupSentence('  raw text ', { enabled: false })).toBe('raw text');
  });

  it('handles empty input', () => {
    expect(cleanupSentence('')).toBe('');
  });
});
