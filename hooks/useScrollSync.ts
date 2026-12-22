import { useEffect, useLayoutEffect, RefObject } from 'react';
import { createFrameRequest } from '../utils/frameRequest';

/**
 * Runs `sync` whenever the container scrolls (at most once per animation
 * frame), resizes, or `syncKey` changes. For small children (a custom
 * scrollbar, a pinned breadcrumb) that mirror a scroller's state, so the
 * scroller's owner doesn't re-render per scroll tick. `duringCommit` tells `sync`
 * that React is mid-commit (a `syncKey` change), where flushSync isn't allowed.
 */
export function useScrollSync(
  containerRef: RefObject<HTMLElement | null>,
  sync: (el: HTMLElement, duringCommit: boolean) => void,
  syncKey: unknown,
): void {
  useLayoutEffect(() => {
    if (containerRef.current) sync(containerRef.current, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync, syncKey]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const frame = createFrameRequest(() => sync(el, false));
    const onScroll = frame.request;
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = new ResizeObserver(() => sync(el, false));
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro.disconnect();
      frame.cancel();
    };
  }, [containerRef, sync]);
}
