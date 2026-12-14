import { describe, it, expect } from 'vitest';
import { withTrackPresence } from '../utils/trackPresence';

describe('withTrackPresence', () => {
  it('adds a written track and removes a cleared one', () => {
    expect([...withTrackPresence(new Set(), 'a', 'written')]).toEqual(['a']);
    expect([...withTrackPresence(new Set(['a']), 'a', 'cleared')]).toEqual([]);
  });

  it('keeps the same set when nothing changes', () => {
    const set = new Set(['a']);
    expect(withTrackPresence(set, 'a', 'written')).toBe(set);
    expect(withTrackPresence(set, 'b', 'cleared')).toBe(set);
  });
});
