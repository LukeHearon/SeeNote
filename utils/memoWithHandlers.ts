import { createElement, memo, useState, type ComponentType, type FC } from 'react';

type Handler = (...args: unknown[]) => unknown;

/** Props named like callbacks: `onSelect`, `setVolume`. */
const isHandler = (key: string, value: unknown): value is Handler =>
  typeof value === 'function' && /^(on|set)[A-Z]/.test(key);

/**
 * Returns a function that swaps each callback prop for a wrapper whose identity
 * never changes and which always calls the latest callback passed in. Everything
 * else, a missing callback included, goes through untouched.
 */
export function createHandlerStabilizer(): <P extends object>(props: P) => P {
  const latest: Record<string, Handler> = {};
  const wrappers: Record<string, Handler> = {};
  return props => {
    const out = { ...props } as Record<string, unknown>;
    for (const [key, value] of Object.entries(props)) {
      if (!isHandler(key, value)) continue;
      latest[key] = value;
      out[key] = wrappers[key] ??= (...args) => latest[key](...args);
    }
    return out as typeof props;
  };
}

/**
 * `React.memo` that a freshly made callback can't defeat. A plain memo compares
 * props by identity, so one inline `onX={() => …}` anywhere at the call site
 * makes the component render every time its parent does, with nothing to show
 * for it but the CPU. Here callbacks are left out of the comparison, and still
 * run their latest version when called.
 *
 * Only for callbacks used as event handlers. A function prop the component calls
 * WHILE rendering needs a name that doesn't look like a handler, so a change to
 * it still renders. Fresh object or array props defeat this like any memo: give
 * those a useMemo.
 */
export function memoWithHandlers<P extends object>(component: ComponentType<P>): FC<P> {
  const Inner = memo(component) as unknown as ComponentType<P>;
  const Outer: FC<P> = props => {
    const [stabilize] = useState(createHandlerStabilizer);
    return createElement(Inner, stabilize(props));
  };
  Outer.displayName = `memoWithHandlers(${component.displayName || component.name})`;
  return Outer;
}
