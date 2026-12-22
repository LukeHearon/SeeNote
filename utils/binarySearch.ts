/**
 * The first index in [0, count) for which `test` holds, or `count` if none does.
 * `test` must be false up to some index and true from there on.
 */
export function firstIndexWhere(count: number, test: (index: number) => boolean): number {
  let lo = 0;
  let hi = count;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (test(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
