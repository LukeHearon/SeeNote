/**
 * The annotated-track set after a write to `track`'s annotation file. Returns
 * `prev` itself when nothing changes, so the file tree isn't rebuilt.
 */
export function withTrackPresence(
  prev: Set<string>,
  track: string,
  result: 'written' | 'cleared',
): Set<string> {
  const present = result === 'written';
  if (prev.has(track) === present) return prev;
  const next = new Set(prev);
  if (present) next.add(track);
  else next.delete(track);
  return next;
}
