import { describe, expect, it, vi } from 'vitest';
import { createHandlerStabilizer } from '../utils/memoWithHandlers';

describe('createHandlerStabilizer', () => {
  it('keeps a callback prop identical across renders but calls the latest one', () => {
    const stabilize = createHandlerStabilizer();
    const first = vi.fn();
    const second = vi.fn(() => 7);
    const a = stabilize({ onSelect: first as (n: number) => unknown });
    const b = stabilize({ onSelect: second as (n: number) => unknown });
    expect(b.onSelect).toBe(a.onSelect);
    expect(a.onSelect(3)).toBe(7);
    expect(second).toHaveBeenCalledWith(3);
    expect(first).not.toHaveBeenCalled();
  });

  it('passes everything else through, so a real change still shows', () => {
    const stabilize = createHandlerStabilizer();
    const items = [1];
    const format = () => 'x';
    const out = stabilize({ items, format, once: format, setVolume: undefined });
    expect(out.items).toBe(items);
    expect(out.format).toBe(format);
    expect(out.once).toBe(format);
    expect(out.setVolume).toBeUndefined();
  });

  it('drops a callback that goes away', () => {
    const stabilize = createHandlerStabilizer();
    stabilize({ onClose: () => {} });
    expect(stabilize({ onClose: undefined }).onClose).toBeUndefined();
  });
});
