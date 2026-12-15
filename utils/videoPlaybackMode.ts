import type { VideoMode } from '../types';

/**
 * Whether the frame-accurate canvas (backed by a VideoFrameSource) is the
 * renderer the current mode/selection state is asking for — independent of
 * whether a VideoFrameSource actually exists for this file's format.
 *
 * Shared by VideoPane (picks canvas vs. the plain <video> element to render)
 * and usePlaybackTransport (picks AudioEngine vs. VideoElementEngine to drive
 * playback) so the two decisions can never disagree — see CLAUDE.md's
 * no-duplicated-logic rule. Callers combine this with their own frame-source
 * availability check (`wantsCanvasRenderer(...) && hasFrameSource`) since a
 * format like WEBM can request canvas rendering but have no frame source,
 * in which case the <video> element must be both the picture AND the
 * transport.
 */
export function wantsCanvasRenderer(mode: VideoMode, hasSelection: boolean): boolean {
  return mode === 'accurate' || (mode === 'mixed' && hasSelection);
}

/**
 * Whether the plain <video> element — not the AudioEngine — is the transport:
 * a video file whose mode isn't Off and whose picture is NOT being drawn on the
 * canvas (Fast, Mixed before a selection, or a canvas-wanting mode whose format
 * has no VideoFrameSource). The one definition behind both what VideoPane
 * renders and which engine usePlaybackTransport drives.
 */
export function isVideoElementTransport(o: {
  isAudioTrack: boolean;
  hasVideoSrc: boolean;
  mode: VideoMode;
  hasSelection: boolean;
  hasFrameSource: boolean;
}): boolean {
  if (o.isAudioTrack || !o.hasVideoSrc || o.mode === 'off') return false;
  return !(o.hasFrameSource && wantsCanvasRenderer(o.mode, o.hasSelection));
}

/**
 * The mode to *display* in the UI. When `mode` wants the canvas but this
 * file has no VideoFrameSource (e.g. WEBM — see VideoFrameSource's MP4/MOV-only
 * `canUseFrameSource`), playback silently falls back to the plain <video>
 * element — behaviorally identical to Fast. The picker should say so, rather
 * than claim a frame-accurate guarantee that isn't actually happening.
 *
 * Does NOT change the persisted `videoMode` — only what's displayed — so a
 * later, compatible file still resumes at the mode the user actually picked.
 */
export function displayVideoMode(
  mode: VideoMode,
  hasSelection: boolean,
  hasFrameSource: boolean,
): VideoMode {
  if (mode !== 'off' && wantsCanvasRenderer(mode, hasSelection) && !hasFrameSource) return 'fast';
  return mode;
}

/**
 * Whether band-pass filtering is actually available right now. Fast mode
 * disables audio filtering for VIDEO tracks because the <video> element
 * drives its own playback and plays its own unfiltered audio track — there's
 * no AudioEngine in the loop for Fast mode to filter. Audio-only tracks have
 * no such element: the AudioEngine always drives their playback regardless
 * of `videoMode`, so filtering is always available for them.
 */
export function isFilterAvailable(isAudioTrack: boolean, videoMode: VideoMode): boolean {
  return isAudioTrack || videoMode !== 'fast';
}

/**
 * The video mode in effect while a buzzdetect subset is on. The subset timeline
 * jumps between distant parts of the file, which only the canvas path can
 * follow: it is driven by the AudioEngine (which plays the subset) and decodes
 * the next kept span ahead of the playhead. The <video> element plays straight
 * through the file with its own audio, so Fast — and Mixed, which uses the
 * element until there's a selection — become Accurate. Files without a frame
 * source (WEBM etc.) have no canvas path, so their video is off under a subset,
 * as is Off itself. Outside a subset the user's mode stands.
 */
export function subsetVideoMode(mode: VideoMode, subsetActive: boolean, frameSourceCapable: boolean): VideoMode {
  if (!subsetActive) return mode;
  if (mode === 'off' || !frameSourceCapable) return 'off';
  return 'accurate';
}
