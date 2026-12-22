import { describe, expect, it } from 'vitest';
import { movePlayheadLine, playheadLineStyle } from '../utils/playheadLine';

const fakeLine = () => ({ style: { visibility: '', transform: '' } }) as unknown as HTMLElement;

describe('playheadLine', () => {
  it('places the line at x, including both edges of the view', () => {
    const el = fakeLine();
    for (const x of [0, 12.5, 100]) {
      movePlayheadLine(el, x, 100);
      expect(el.style.visibility).toBe('visible');
      expect(el.style.transform).toBe(`translate3d(${x}px, 0, 0)`);
    }
  });

  it('hides the line outside the view', () => {
    const el = fakeLine();
    for (const x of [-0.1, 100.1]) {
      movePlayheadLine(el, x, 100);
      expect(el.style.visibility).toBe('hidden');
    }
  });

  it('tolerates an unmounted element, and centres the line on its position', () => {
    expect(() => movePlayheadLine(null, 5, 100)).not.toThrow();
    expect(playheadLineStyle(2, 'red')).toMatchObject({ left: -1, width: 2 });
  });
});
