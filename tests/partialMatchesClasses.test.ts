import { describe, expect, it } from 'vitest';
import { partialMatchesClasses } from '../utils/buzzdetectAnalysis';

describe('partialMatchesClasses', () => {
  it('matches the same classes in any order, trimmed or not', () => {
    expect(partialMatchesClasses(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(partialMatchesClasses(['activation_a', 'activation_b'], ['a', 'b'])).toBe(true);
  });
  it('rejects different, extra or missing classes', () => {
    expect(partialMatchesClasses(['a', 'b'], ['a', 'c'])).toBe(false);
    expect(partialMatchesClasses(['a'], ['a', 'b'])).toBe(false);
    expect(partialMatchesClasses(['a', 'b'], ['a'])).toBe(false);
  });
});
