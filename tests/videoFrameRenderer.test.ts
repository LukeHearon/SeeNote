import { describe, it, expect } from 'vitest';
import { yuvConversion, quadUniforms, pickBackend, type YuvConversion } from '../utils/videoFrameRenderer';

/** Apply a conversion to 8-bit Y/U/V the way the shader does. */
function toRgb(c: YuvConversion, y8: number, u8: number, v8: number): number[] {
  const yuv = [y8 / 255, u8 / 255, v8 / 255].map((x, i) => (x - c.offset[i]) * c.scale[i]);
  const m = c.matrix; // column-major
  return [0, 1, 2].map(row => m[row] * yuv[0] + m[3 + row] * yuv[1] + m[6 + row] * yuv[2]);
}

describe('yuvConversion', () => {
  it('maps limited-range black and white to 0 and 1', () => {
    const c = yuvConversion({ matrix: 'bt709', fullRange: false }, 1080);
    toRgb(c, 16, 128, 128).forEach(x => expect(x).toBeCloseTo(0, 5));
    toRgb(c, 235, 128, 128).forEach(x => expect(x).toBeCloseTo(1, 5));
  });

  it('maps full-range black and white to 0 and 1', () => {
    const c = yuvConversion({ matrix: 'bt709', fullRange: true }, 1080);
    toRgb(c, 0, 128, 128).forEach(x => expect(x).toBeCloseTo(0, 5));
    toRgb(c, 255, 128, 128).forEach(x => expect(x).toBeCloseTo(1, 5));
  });

  it('uses the published BT.709 coefficients', () => {
    const m = yuvConversion({ matrix: 'bt709', fullRange: true }, 1080).matrix;
    // columns Y, U, V → R = Y + 1.5748 V, G = Y − 0.1873 U − 0.4681 V, B = Y + 1.8556 U
    expect(m[6]).toBeCloseTo(1.5748, 4);
    expect(m[4]).toBeCloseTo(-0.1873, 4);
    expect(m[7]).toBeCloseTo(-0.4681, 4);
    expect(m[5]).toBeCloseTo(1.8556, 4);
    expect(m[3]).toBe(0);
    expect(m[8]).toBe(0);
  });

  it('uses the published BT.601 coefficients', () => {
    const m = yuvConversion({ matrix: 'smpte170m', fullRange: true }, 480).matrix;
    expect(m[6]).toBeCloseTo(1.402, 3);
    expect(m[4]).toBeCloseTo(-0.344136, 4);
    expect(m[7]).toBeCloseTo(-0.714136, 4);
    expect(m[5]).toBeCloseTo(1.772, 3);
  });

  it('defaults to BT.709 for HD and BT.601 for SD, limited range', () => {
    expect(yuvConversion(null, 1080)).toEqual(yuvConversion({ matrix: 'bt709', fullRange: false }, 1080));
    expect(yuvConversion({}, 480)).toEqual(yuvConversion({ matrix: 'smpte170m', fullRange: false }, 480));
  });

  it('falls back to the size default for an unknown matrix', () => {
    expect(yuvConversion({ matrix: 'rgb' }, 1080)).toEqual(yuvConversion({ matrix: 'bt709' }, 1080));
  });
});

describe('quadUniforms', () => {
  it('fills clip space and the whole texture for a full-canvas, unzoomed draw', () => {
    const q = quadUniforms(1920, 1080, { x: 0, y: 0, w: 1920, h: 1080 }, { x: 0, y: 0, w: 1920, h: 1080 }, 1920, 1080);
    expect(q.clip).toEqual([-1, -1, 2, 2]);
    expect(q.tex).toEqual([0, 0, 1, 1]);
  });

  it('places a letterboxed dst with y flipped into clip space', () => {
    // 1000×1000 canvas, 16:9 frame letterboxed: dst y from 218.75 to 781.25
    const dst = { x: 0, y: 218.75, w: 1000, h: 562.5 };
    const q = quadUniforms(1000, 1000, dst, { x: 0, y: 0, w: 1920, h: 1080 }, 1920, 1080);
    expect(q.clip[0]).toBeCloseTo(-1);
    expect(q.clip[1]).toBeCloseTo(1 - (781.25 / 1000) * 2); // bottom edge
    expect(q.clip[2]).toBeCloseTo(2);
    expect(q.clip[3]).toBeCloseTo(1.125);
  });

  it('maps a zoomed source region to normalized texture coordinates', () => {
    const q = quadUniforms(960, 540, { x: 0, y: 0, w: 960, h: 540 }, { x: 480, y: 270, w: 960, h: 540 }, 1920, 1080);
    expect(q.tex).toEqual([0.25, 0.25, 0.5, 0.5]);
  });
});

describe('pickBackend', () => {
  it('keeps 2D when drawImage is fast (GPU-backed frames, e.g. WebView2)', () => {
    expect(pickBackend(0.6, 'NV12', true)).toBe('2d');
  });
  it('uses WebGL when drawImage converts in software (WebKitGTK)', () => {
    expect(pickBackend(12, 'NV12', true)).toBe('webgl');
    expect(pickBackend(12, 'I420', true)).toBe('webgl');
  });
  it('keeps 2D without WebGL2 or for formats it does not upload as planes', () => {
    expect(pickBackend(12, 'NV12', false)).toBe('2d');
    expect(pickBackend(12, 'BGRA', true)).toBe('2d');
    expect(pickBackend(12, null, true)).toBe('2d');
  });
});
