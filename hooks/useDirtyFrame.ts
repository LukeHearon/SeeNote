import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { createFrameRequest } from '../utils/frameRequest';

/**
 * On-demand canvas painting. Raise a layer's dirty flag with `markDirty` and
 * `paint` runs on the next frame, where it repaints whichever layers are marked.
 * Setting a flag directly paints nothing: no frame is coming unless one was
 * asked for. `requestFrame` asks for one without marking anything.
 */
export function useDirtyFrame(paint: () => void): {
  markDirty: (flag: MutableRefObject<boolean>) => void;
  requestFrame: () => void;
} {
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const [frame] = useState(() => createFrameRequest(() => paintRef.current()));
  useEffect(() => frame.cancel, [frame]);
  const markDirty = useCallback((flag: MutableRefObject<boolean>) => {
    flag.current = true;
    frame.request();
  }, [frame]);
  return { markDirty, requestFrame: frame.request };
}
