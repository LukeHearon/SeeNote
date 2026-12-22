import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFrameRequest } from '../utils/frameRequest';

describe('createFrameRequest', () => {
  let queue: Map<number, () => void>;
  const frame = () => { const due = [...queue.values()]; queue.clear(); due.forEach(f => f()); };

  beforeEach(() => {
    queue = new Map();
    let id = 0;
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => { queue.set(++id, f); return id; });
    vi.stubGlobal('cancelAnimationFrame', (h: number) => { queue.delete(h); });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('runs once per frame however often it is asked, and then stops', () => {
    const run = vi.fn();
    const f = createFrameRequest(run);
    f.request(); f.request(); f.request();
    frame();
    expect(run).toHaveBeenCalledTimes(1);
    frame();
    expect(run).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
  });

  it('schedules another frame when asked from inside the callback', () => {
    let n = 0;
    const f = createFrameRequest(() => { if (++n < 3) f.request(); });
    f.request();
    for (let i = 0; i < 5; i++) frame();
    expect(n).toBe(3);
  });

  it('can be asked again after a cancel', () => {
    const run = vi.fn();
    const f = createFrameRequest(run);
    f.request(); f.cancel(); frame();
    expect(run).not.toHaveBeenCalled();
    f.request(); frame();
    expect(run).toHaveBeenCalledTimes(1);
  });
});
