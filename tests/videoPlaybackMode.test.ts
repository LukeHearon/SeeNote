import { describe, it, expect } from 'vitest';
import { subsetVideoMode } from '../utils/videoPlaybackMode';

describe('subsetVideoMode', () => {
  it("leaves the user's mode alone outside a subset", () => {
    for (const m of ['off', 'fast', 'mixed', 'accurate'] as const) {
      expect(subsetVideoMode(m, false, true)).toBe(m);
      expect(subsetVideoMode(m, false, false)).toBe(m);
    }
  });

  it('runs every on-mode on the canvas path under a subset', () => {
    expect(subsetVideoMode('fast', true, true)).toBe('accurate');
    expect(subsetVideoMode('mixed', true, true)).toBe('accurate');
    expect(subsetVideoMode('accurate', true, true)).toBe('accurate');
  });

  it('keeps Off off, and turns video off for files with no frame source', () => {
    expect(subsetVideoMode('off', true, true)).toBe('off');
    for (const m of ['fast', 'mixed', 'accurate'] as const) {
      expect(subsetVideoMode(m, true, false)).toBe('off');
    }
  });
});
