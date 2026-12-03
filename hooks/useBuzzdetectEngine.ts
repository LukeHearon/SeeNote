import { useEffect, useState } from 'react';
import { useAppSettings } from './useAppSettings';
import { buzzdetectDefaultAppPath, buzzdetectEngineInfo, readTextFile, type BuzzdetectModel } from '../utils/tauriCommands';
import { BUZZDETECT_MANIFEST } from '../utils/buzzdetectManifest';
import { parseLockingManifest, type LockingManifest } from '../utils/buzzdetectAnalysis';
import { joinPath } from '../utils/projectPaths';

// Looked up once per window: where buzzdetect's installer usually puts it.
let defaultPath: Promise<string | null> | null = null;
const findDefaultPath = () => (defaultPath ??= buzzdetectDefaultAppPath().catch(() => null));

export interface BuzzdetectEngineState {
  /** The install in use: the app setting, else buzzdetect's usual location
   *  when it's there, else ''. */
  appPath: string;
  /** True when `appPath` was found rather than chosen; it isn't saved. */
  autoDetected: boolean;
  /** The models the install can run; empty until it answers or when it fails. */
  models: BuzzdetectModel[];
  /** Whether the install can use a GPU: false when its build has no GPU
   *  provider, true when it has one or doesn't say (a repository clone). */
  gpu: boolean;
  /** Why the install can't be used, or null. */
  error: string | null;
  loading: boolean;
}

/**
 * The buzzdetect install SeeNote analyzes with, and the models it offers.
 * `override` stands in for the saved path while the settings form is editing
 * it, so the model list follows what is typed before it is saved.
 */
export function useBuzzdetectEngine(override?: string): BuzzdetectEngineState {
  const app = useAppSettings();
  const saved = app?.buzzdetectAppPath?.trim() || '';
  const [found, setFound] = useState<string | null>(null);
  useEffect(() => { findDefaultPath().then(setFound); }, []);

  const appPath = override !== undefined ? override.trim() : saved || found || '';
  const autoDetected = override === undefined && !saved && !!found;

  const [state, setState] = useState<{ path: string; models: BuzzdetectModel[]; gpu: boolean; error: string | null } | null>(null);
  useEffect(() => {
    if (!appPath) { setState({ path: '', models: [], gpu: false, error: null }); return; }
    let cancelled = false;
    const t = setTimeout(() => {
      buzzdetectEngineInfo(appPath)
        .then(info => {
          if (!cancelled) setState({ path: appPath, models: info.models, gpu: info.gpuProviders?.length !== 0, error: null });
        })
        .catch(err => { if (!cancelled) setState({ path: appPath, models: [], gpu: false, error: String(err) }); });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [appPath]);

  const current = state?.path === appPath ? state : null;
  return {
    appPath,
    autoDetected,
    models: current?.models ?? [],
    gpu: current?.gpu ?? false,
    error: current?.error ?? null,
    loading: !!appPath && !current,
  };
}

/**
 * The locking part of `dir`'s buzzdetect manifest, or null when it has none.
 * Re-read when `reloadNonce` changes (after a run, which may have written it).
 */
export function useBuzzdetectManifest(dir: string | null, reloadNonce = 0): { manifest: LockingManifest | null; loaded: boolean } {
  const [state, setState] = useState<{ dir: string | null; manifest: LockingManifest | null } | null>(null);
  useEffect(() => {
    if (!dir) { setState({ dir, manifest: null }); return; }
    let cancelled = false;
    readTextFile(joinPath(dir, BUZZDETECT_MANIFEST))
      .then(text => { if (!cancelled) setState({ dir, manifest: text === null ? null : parseLockingManifest(text) }); })
      .catch(() => { if (!cancelled) setState({ dir, manifest: null }); });
    return () => { cancelled = true; };
  }, [dir, reloadNonce]);
  const current = state?.dir === dir ? state : null;
  return { manifest: current?.manifest ?? null, loaded: !!current };
}
