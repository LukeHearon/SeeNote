import { describe, expect, it } from 'vitest';
import { addWindowListener, forEachWindow, registerWindow, requestFrame } from '../utils/windowRegistry';

// Node has no `window`, so the registry starts empty and these stand in for
// the main window and a popout.
const fakeWindow = () => new EventTarget() as unknown as Window;
const fire = (w: Window, type: string) => (w as unknown as EventTarget).dispatchEvent(new Event(type));

describe('windowRegistry', () => {
  it('delivers a listener added before a window registered', () => {
    const w = fakeWindow();
    let hits = 0;
    const off = addWindowListener('keydown', () => { hits++; });
    const unregister = registerWindow(w);
    fire(w, 'keydown');
    expect(hits).toBe(1);
    unregister();
    off();
  });

  it('delivers a listener to windows registered earlier and later', () => {
    const a = fakeWindow();
    const b = fakeWindow();
    const unregisterA = registerWindow(a);
    let hits = 0;
    const off = addWindowListener('mouseup', () => { hits++; });
    const unregisterB = registerWindow(b);
    fire(a, 'mouseup');
    fire(b, 'mouseup');
    expect(hits).toBe(2);
    off();
    fire(a, 'mouseup');
    fire(b, 'mouseup');
    expect(hits).toBe(2);
    unregisterA();
    unregisterB();
  });

  it('stops delivering from an unregistered window', () => {
    const w = fakeWindow();
    const unregister = registerWindow(w);
    let hits = 0;
    const off = addWindowListener('mousemove', () => { hits++; });
    unregister();
    fire(w, 'mousemove');
    expect(hits).toBe(0);
    off();
  });

  it('visits every registered window', () => {
    const a = fakeWindow();
    const b = fakeWindow();
    const un = [registerWindow(a), registerWindow(b)];
    const seen: Window[] = [];
    forEachWindow(w => seen.push(w));
    expect(seen).toEqual([a, b]);
    un.forEach(u => u());
  });
});

describe('requestFrame', () => {
  const frameWindow = () => {
    const queued = new Map<number, FrameRequestCallback>();
    let id = 0;
    const w = Object.assign(new EventTarget(), {
      requestAnimationFrame: (fn: FrameRequestCallback) => { queued.set(++id, fn); return id; },
      cancelAnimationFrame: (n: number) => { queued.delete(n); },
    }) as unknown as Window;
    const paint = () => [...queued].forEach(([n, fn]) => { queued.delete(n); fn(0); });
    return { w, paint, queued };
  };

  it('runs once on whichever window paints, even if the first never does', () => {
    const main = frameWindow();
    const popout = frameWindow();
    const un = [registerWindow(main.w), registerWindow(popout.w)];
    let hits = 0;
    requestFrame(() => { hits++; });
    popout.paint();
    main.paint();
    expect(hits).toBe(1);
    expect(main.queued.size).toBe(0);
    un.forEach(u => u());
  });

  it('cancels in every window', () => {
    const a = frameWindow();
    const b = frameWindow();
    const un = [registerWindow(a.w), registerWindow(b.w)];
    requestFrame(() => {})();
    expect(a.queued.size + b.queued.size).toBe(0);
    un.forEach(u => u());
  });
});
