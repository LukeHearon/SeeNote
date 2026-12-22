import { describe, expect, it } from 'vitest';
import { firstIndexWhere } from '../utils/binarySearch';

describe('firstIndexWhere', () => {
  it('finds the boundary wherever it falls', () => {
    for (let count = 0; count < 20; count++) {
      for (let at = 0; at <= count; at++) expect(firstIndexWhere(count, i => i >= at)).toBe(at);
    }
  });

  it('tests only a handful of a long list', () => {
    let calls = 0;
    expect(firstIndexWhere(10_000, i => { calls++; return i >= 7_321; })).toBe(7_321);
    expect(calls).toBeLessThan(15);
  });
});
