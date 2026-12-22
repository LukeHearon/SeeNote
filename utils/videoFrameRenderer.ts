/**
 * videoFrameRenderer — puts a decoded VideoFrame on a canvas, fast on every
 * engine the app ships on.
 *
 * Two backends, picked once per process by measuring (see chooseBackend):
 *
 * - '2d': `ctx.drawImage(frame)`. On Chromium/WebView2 the frame is GPU-backed
 *   and this costs ~0.5 ms, so it stays the default.
 * - 'webgl': copy the frame's raw planes out (`frame.copyTo`, ~1 ms) and do the
 *   YUV→RGB conversion and the scaling in a shader. On WebKitGTK (Linux) frames
 *   are CPU NV12 and drawImage converts and scales them in software on the main
 *   thread: ~13 ms per new 1080p frame on an i7-2600, most of a 60 Hz tick. The
 *   WebGL path is ~2 ms. (`copyTo({format:'RGBA'})` is no shortcut: WebKitGTK
 *   ignores the format and hands back NV12.)
 *
 * A canvas holds one context type for life, so the backend is decided before
 * the first context is created, from the first frame drawn. Renderers are kept
 * per canvas (rendererFor), and each skips a draw identical to the last one,
 * so callers can call draw() every animation frame.
 */
import type { Rect } from './videoZoom';

export type RendererBackend = '2d' | 'webgl';

/** A 2D drawImage of one frame slower than this (ms) means the engine is
 *  converting in software; WebView2 measures ~0.5, WebKitGTK ~7-13. */
const SLOW_2D_DRAW_MS = 3;

/** Pixel formats the WebGL backend uploads as raw planes. Anything else goes
 *  through texImage2D(frame), which is always correct but not fast. */
const PLANAR_FORMATS = new Set(['NV12', 'I420']);

// ── Pure helpers (unit-tested) ────────────────────────────────────────────────

/** YUV→RGB conversion for a shader: rgb = M · (yuv − offset) · scale.
 *  Column-major 3×3 (WebGL's uniformMatrix3fv order). */
export interface YuvConversion {
  matrix: number[];
  /** Subtracted from (y, u, v) samples in [0,1] before the matrix. */
  offset: [number, number, number];
  /** Applied after the offset: expands limited range to full. */
  scale: [number, number, number];
}

/** Luma coefficients (Kr, Kb) per colour matrix. */
const MATRIX_COEFFS: Record<string, [number, number]> = {
  bt709: [0.2126, 0.0722],
  bt470bg: [0.299, 0.114],
  smpte170m: [0.299, 0.114],
  'bt2020-ncl': [0.2627, 0.0593],
};

/**
 * The conversion for a frame's colour space. Missing fields default the way
 * decoders do: BT.709 for HD (height ≥ 720), BT.601 below; limited range.
 */
export function yuvConversion(
  colorSpace: { matrix?: string | null; fullRange?: boolean | null } | null | undefined,
  frameHeight: number,
): YuvConversion {
  const fallback = frameHeight >= 720 ? 'bt709' : 'smpte170m';
  const [kr, kb] = MATRIX_COEFFS[colorSpace?.matrix ?? fallback] ?? MATRIX_COEFFS[fallback];
  const kg = 1 - kr - kb;
  // R = Y + 2(1−Kr)·V;  B = Y + 2(1−Kb)·U;  G = Y − (2Kb(1−Kb)·U + 2Kr(1−Kr)·V)/Kg
  const rv = 2 * (1 - kr);
  const bu = 2 * (1 - kb);
  const gu = -(2 * kb * (1 - kb)) / kg;
  const gv = -(2 * kr * (1 - kr)) / kg;
  const full = colorSpace?.fullRange === true;
  return {
    // columns: Y, U, V
    matrix: [1, 1, 1, 0, gu, bu, rv, gv, 0],
    offset: full ? [0, 128 / 255, 128 / 255] : [16 / 255, 128 / 255, 128 / 255],
    scale: full ? [1, 1, 1] : [255 / 219, 255 / 224, 255 / 224],
  };
}

/**
 * Where to draw, in the shader's terms: `dst` (canvas px, y down) as a clip-
 * space rect, and `src` (frame px) as a texture-coordinate rect. Draws the
 * frame region `src` stretched into `dst`, the same picture the 2D path makes
 * with its scale-and-clip drawImage.
 */
export function quadUniforms(
  canvasW: number,
  canvasH: number,
  dst: Rect,
  src: Rect,
  frameW: number,
  frameH: number,
): { clip: [number, number, number, number]; tex: [number, number, number, number] } {
  return {
    // x0, y0 (bottom-left in clip space), width, height
    clip: [
      (dst.x / canvasW) * 2 - 1,
      1 - ((dst.y + dst.h) / canvasH) * 2,
      (dst.w / canvasW) * 2,
      (dst.h / canvasH) * 2,
    ],
    // u0, v0 (top-left in texture space), du, dv
    tex: [src.x / frameW, src.y / frameH, src.w / frameW, src.h / frameH],
  };
}

/** Backend for a measured 2D draw time: WebGL only when 2D is slow, the frame
 *  is a planar format we upload directly, and WebGL2 exists. */
export function pickBackend(draw2dMs: number, format: string | null, hasWebgl2: boolean): RendererBackend {
  return draw2dMs > SLOW_2D_DRAW_MS && format !== null && PLANAR_FORMATS.has(format) && hasWebgl2
    ? 'webgl'
    : '2d';
}

// ── Backend choice (once per process) ────────────────────────────────────────

let chosenBackend: RendererBackend | null = null;

/** Time a 2D drawImage of `frame` into a scratch canvas of the target size
 *  (best of 3, so first-use warm-up doesn't count) and pick a backend. */
function chooseBackend(frame: VideoFrame, w: number, h: number): RendererBackend {
  if (chosenBackend) return chosenBackend;
  let best = Infinity;
  try {
    const scratch = document.createElement('canvas');
    scratch.width = Math.max(1, w);
    scratch.height = Math.max(1, h);
    const ctx = scratch.getContext('2d');
    if (ctx) {
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        ctx.drawImage(frame, 0, 0, scratch.width, scratch.height);
        best = Math.min(best, performance.now() - t0);
      }
    }
  } catch {
    best = 0; // can't measure: keep the conservative 2D default
  }
  const hasWebgl2 = (() => {
    try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
  })();
  chosenBackend = pickBackend(best, frame.format, hasWebgl2);
  return chosenBackend;
}

/** The backend in use, or null before the first frame has been drawn. */
export function rendererBackend(): RendererBackend | null {
  return chosenBackend;
}

// ── Renderer ──────────────────────────────────────────────────────────────────

interface Backend {
  /** Clear the canvas, then draw `src` (frame px) of `frame` into `dst` (canvas px). */
  draw(frame: VideoFrame, dst: Rect, src: Rect, frameW: number, frameH: number): void;
}

/** What was last asked for, so an identical draw is skipped. */
interface DrawKey {
  frame: VideoFrame;
  canvasW: number;
  canvasH: number;
  dst: Rect;
  src: Rect;
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

export class VideoFrameRenderer {
  private backend: Backend | null = null;
  private last: DrawKey | null = null;

  /** Told when a draw failed after the fact (the WebGL upload is async), so an
   *  owner that only draws on demand knows to ask again. */
  onInvalidate: (() => void) | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** Draw region `src` (frame px) of `frame` into rect `dst` (canvas px),
   *  clearing the rest of the canvas. No-op when nothing changed. */
  draw(frame: VideoFrame, dst: Rect, src: Rect, frameW: number, frameH: number): void {
    const { canvas } = this;
    const last = this.last;
    if (last && last.frame === frame && last.canvasW === canvas.width && last.canvasH === canvas.height
      && sameRect(last.dst, dst) && sameRect(last.src, src)) return;
    if (!this.backend) {
      this.backend = chooseBackend(frame, canvas.width, canvas.height) === 'webgl'
        ? WebglBackend.create(canvas, () => this.invalidate()) ?? Canvas2dBackend.create(canvas)
        : Canvas2dBackend.create(canvas);
      if (!this.backend) return; // the canvas already holds an incompatible context
    }
    this.last = { frame, canvasW: canvas.width, canvasH: canvas.height, dst, src };
    this.backend.draw(frame, dst, src, frameW, frameH);
  }

  /** Forget the last draw so the next draw() repaints (e.g. after a failed async upload). */
  invalidate(): void {
    this.last = null;
    this.onInvalidate?.();
  }
}

const renderers = new WeakMap<HTMLCanvasElement, VideoFrameRenderer>();

/** The renderer bound to `canvas` (one per canvas, created on first use). */
export function rendererFor(canvas: HTMLCanvasElement): VideoFrameRenderer {
  let r = renderers.get(canvas);
  if (!r) {
    r = new VideoFrameRenderer(canvas);
    renderers.set(canvas, r);
  }
  return r;
}

// ── 2D backend ────────────────────────────────────────────────────────────────

class Canvas2dBackend implements Backend {
  private constructor(private readonly ctx: CanvasRenderingContext2D) {}

  static create(canvas: HTMLCanvasElement): Canvas2dBackend | null {
    const ctx = canvas.getContext('2d');
    return ctx ? new Canvas2dBackend(ctx) : null;
  }

  draw(frame: VideoFrame, dst: Rect, src: Rect, frameW: number, frameH: number): void {
    const { ctx } = this;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    // Clip + 5-arg drawImage (whole frame scaled) instead of 9-arg source-rect
    // cropping: WKWebView (Tauri/macOS) ignores the source rectangle for
    // VideoFrame sources, which would draw the full frame unzoomed. Scaling the
    // entire frame and clipping to dst is equivalent and uses only the
    // well-supported draw path.
    const scale = dst.w / src.w; // == dst.h / src.h (aspect preserved)
    ctx.save();
    ctx.beginPath();
    ctx.rect(dst.x, dst.y, dst.w, dst.h);
    ctx.clip();
    try {
      ctx.drawImage(frame, dst.x - src.x * scale, dst.y - src.y * scale, frameW * scale, frameH * scale);
    } catch {
      /* frame closed (evicted) between lookup and draw */
    }
    ctx.restore();
  }
}

// ── WebGL backend ─────────────────────────────────────────────────────────────

const VERTEX_SHADER = `#version 300 es
in vec2 corner;            // unit square, (0,0)..(1,1)
uniform vec4 clipRect;     // x0, y0, w, h in clip space (y up)
uniform vec4 texRect;      // u0, v0, du, dv (v down)
out vec2 uv;
void main() {
  uv = texRect.xy + vec2(corner.x, 1.0 - corner.y) * texRect.zw;
  gl_Position = vec4(clipRect.xy + corner * clipRect.zw, 0.0, 1.0);
}`;

const YUV_HEAD = `#version 300 es
precision highp float;
in vec2 uv;
uniform mat3 yuvToRgb;
uniform vec3 yuvOffset;
uniform vec3 yuvScale;
out vec4 color;
vec4 toRgb(vec3 yuv) { return vec4(clamp(yuvToRgb * ((yuv - yuvOffset) * yuvScale), 0.0, 1.0), 1.0); }
`;

const FRAGMENT_SHADERS = {
  NV12: `${YUV_HEAD}
uniform sampler2D planeY;
uniform sampler2D planeUV;
void main() { color = toRgb(vec3(texture(planeY, uv).r, texture(planeUV, uv).rg)); }`,
  I420: `${YUV_HEAD}
uniform sampler2D planeY;
uniform sampler2D planeU;
uniform sampler2D planeV;
void main() { color = toRgb(vec3(texture(planeY, uv).r, texture(planeU, uv).r, texture(planeV, uv).r)); }`,
  RGBA: `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D image;
out vec4 color;
void main() { color = texture(image, uv); }`,
} as const;

type ShaderKind = keyof typeof FRAGMENT_SHADERS;

/** What a planar upload needs, read off the frame before its copy starts. */
interface PlaneInfo {
  kind: 'NV12' | 'I420';
  w: number;
  h: number;
  conv: YuvConversion;
}

interface Program {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
}

class WebglBackend implements Backend {
  private programs = new Map<ShaderKind, Program>();
  private textures: WebGLTexture[] = [];
  private buffer = new Uint8Array(0);
  /** True while a copyTo into `buffer` is running. */
  private copying = false;
  /** Set if the planar (NV12/I420) shaders fail; every frame then takes the
   *  texImage2D(frame) path. */
  private planarBroken = false;
  /** Bumped per draw; an upload whose copy finishes after a newer draw drops itself. */
  private generation = 0;

  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly onFailedDraw: () => void,
  ) {
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.textures.push(t);
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.clearColor(0, 0, 0, 0);
  }

  static create(canvas: HTMLCanvasElement, onFailedDraw: () => void): WebglBackend | null {
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false });
    return gl ? new WebglBackend(gl, onFailedDraw) : null;
  }

  private program(kind: ShaderKind): Program {
    const cached = this.programs.get(kind);
    if (cached) return cached;
    const { gl } = this;
    const compile = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader compile failed');
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADERS[kind]));
    gl.bindAttribLocation(program, 0, 'corner');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link failed');
    const uniforms = new Map<string, WebGLUniformLocation | null>();
    for (const name of ['clipRect', 'texRect', 'yuvToRgb', 'yuvOffset', 'yuvScale', 'planeY', 'planeUV', 'planeU', 'planeV', 'image']) {
      uniforms.set(name, gl.getUniformLocation(program, name));
    }
    const p = { program, uniforms };
    this.programs.set(kind, p);
    return p;
  }

  draw(frame: VideoFrame, dst: Rect, src: Rect, frameW: number, frameH: number): void {
    const gen = ++this.generation;
    const format = frame.format;
    if (this.planarBroken || format === null || !PLANAR_FORMATS.has(format)) {
      // Unusual format (or our planar shaders failed): let the engine convert
      // the frame. Correct and synchronous, just slower.
      try {
        const { gl } = this;
        gl.activeTexture(gl.TEXTURE0);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
        this.present('RGBA', null, dst, src, frameW, frameH);
      } catch {
        this.onFailedDraw();
      }
      return;
    }
    // Read everything off the frame now: the cache may evict (close) it while
    // the copy runs, and a closed frame reports zero sizes.
    let size: number;
    let planes: PlaneInfo;
    try {
      size = frame.allocationSize();
      planes = {
        kind: format as 'NV12' | 'I420',
        w: frame.visibleRect?.width ?? frame.codedWidth,
        h: frame.visibleRect?.height ?? frame.codedHeight,
        conv: yuvConversion(frame.colorSpace, frameH),
      };
    } catch {
      this.onFailedDraw(); // frame already closed
      return;
    }
    // Reuse one buffer; a copy still in flight (superseded, but writing) gets
    // left its own and this one takes a fresh buffer.
    if (this.copying || this.buffer.byteLength < size) this.buffer = new Uint8Array(size);
    const buffer = this.buffer;
    this.copying = true;
    frame.copyTo(buffer).then(
      (layout) => {
        if (buffer === this.buffer) this.copying = false;
        if (gen !== this.generation) return; // a newer draw superseded this one
        try {
          this.uploadPlanes(planes, buffer, layout);
          this.present(planes.kind, planes.conv, dst, src, frameW, frameH);
        } catch (err) {
          // Shader/upload failure is not going to fix itself: stop using the
          // planar path and repaint via the engine's conversion.
          console.error('[videoFrameRenderer] planar WebGL path failed, falling back', err);
          this.planarBroken = true;
          this.onFailedDraw();
        }
      },
      () => {
        if (buffer === this.buffer) this.copying = false;
        if (gen === this.generation) this.onFailedDraw(); // closed mid-copy: repaint next tick
      },
    );
  }

  private uploadPlanes(p: PlaneInfo, buffer: Uint8Array, layout: PlaneLayout[]): void {
    const { gl } = this;
    const cw = Math.ceil(p.w / 2);
    const ch = Math.ceil(p.h / 2);
    const plane = (unit: number, internal: number, fmt: number, pw: number, ph: number, bytesPerPx: number, l: PlaneLayout) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, l.stride / bytesPerPx);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, pw, ph, 0, fmt, gl.UNSIGNED_BYTE, buffer, l.offset);
    };
    plane(0, gl.R8, gl.RED, p.w, p.h, 1, layout[0]);
    if (p.kind === 'NV12') {
      plane(1, gl.RG8, gl.RG, cw, ch, 2, layout[1]);
    } else {
      plane(1, gl.R8, gl.RED, cw, ch, 1, layout[1]);
      plane(2, gl.R8, gl.RED, cw, ch, 1, layout[2]);
    }
  }

  private present(kind: ShaderKind, conv: YuvConversion | null, dst: Rect, src: Rect, frameW: number, frameH: number): void {
    const { gl } = this;
    const canvas = gl.canvas as HTMLCanvasElement;
    const { program, uniforms } = this.program(kind);
    gl.useProgram(program);
    const u = (name: string) => uniforms.get(name) ?? null;
    if (kind === 'RGBA' || !conv) {
      gl.uniform1i(u('image'), 0);
    } else {
      gl.uniformMatrix3fv(u('yuvToRgb'), false, conv.matrix);
      gl.uniform3fv(u('yuvOffset'), conv.offset);
      gl.uniform3fv(u('yuvScale'), conv.scale);
      gl.uniform1i(u('planeY'), 0);
      if (kind === 'NV12') gl.uniform1i(u('planeUV'), 1);
      else { gl.uniform1i(u('planeU'), 1); gl.uniform1i(u('planeV'), 2); }
    }
    const q = quadUniforms(canvas.width, canvas.height, dst, src, frameW, frameH);
    gl.uniform4fv(u('clipRect'), q.clip);
    gl.uniform4fv(u('texRect'), q.tex);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
