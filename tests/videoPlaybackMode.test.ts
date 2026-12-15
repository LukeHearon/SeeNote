import { describe, it, expect } from 'vitest';
import { subsetVideoMode } from '../utils/videoPlaybackMode';

describe('subsetVideoMode', () => {
  it("leaves the user's mode alone on the uncut timeline", () => {
    for (const m of ['off', 'fast', 'mixed', 'accurate'] as const) {
      expect(subsetVideoMode(m, true)).toBe(m);
    }
  });

  it('runs every on-mode on the canvas path under a subset, and keeps Off off', () => {
    expect(subsetVideoMode('fast', false)).toBe('accurate');
    expect(subsetVideoMode('mixed', false)).toBe('accurate');
    expect(subsetVideoMode('accurate', false)).toBe('accurate');
    expect(subsetVideoMode('off', false)).toBe('off');
  });
});
