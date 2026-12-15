import { toMediaUrl, toVideoServerUrl } from './tauriCommands';
import { isLinux } from './platform';

/**
 * URL for the `<video>` element. On Linux, WebKitGTK's GStreamer pipeline can't
 * resolve custom URI schemes (see `toVideoServerUrl`), so it is served over a
 * local HTTP loopback there; macOS/Windows use the `media://` scheme. fetch()-based
 * paths (VideoFrameSource) use `toMediaUrl` regardless of platform.
 */
export async function resolveVideoElementUrl(absolutePath: string): Promise<string> {
  return isLinux ? toVideoServerUrl(absolutePath) : toMediaUrl(absolutePath);
}
