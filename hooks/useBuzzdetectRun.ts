import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BuzzdetectAnalysisSettings } from '../types';
import { startBuzzdetectRun, stopBuzzdetectRun, type BuzzdetectRunEvent } from '../utils/tauriCommands';
import {
  analysisProblem, engineErrorFromLine, lockToManifest, manifestBlocker, foldProgress, NO_PROGRESS, progressFraction, rollingRate,
  RATE_WINDOW_MS, runResultPaths, type BuzzdetectRunTarget, type ChunkDone, type RunProgress,
} from '../utils/buzzdetectAnalysis';
import { useBuzzdetectEngine, useBuzzdetectManifest } from './useBuzzdetectEngine';

export interface BuzzdetectRunApi {
  /** Why the open track can't be analyzed now, or null if it can. */
  problem: string | null;
  /** No analysis settings chosen yet (no model): the first thing to fix. */
  needsSettings: boolean;
  /** The classes a run would output, after any manifest lock; null with no settings. */
  classesOut: string[] | null;
  running: boolean;
  stopping: boolean;
  /** 0–1 once the engine has opened the file; null before. */
  fraction: number | null;
  /** The engine's latest stage, for the bar's label before there's a fraction. */
  stage: string | null;
  /** Seconds of audio analyzed per second, over the last few seconds; null
   *  until analysis begins. */
  rate: number | null;
  /** Why the last run failed, until the next one starts or the track changes. */
  error: string | null;
  analyze: () => void;
  stop: () => void;
}

interface Params {
  settings: BuzzdetectAnalysisSettings | undefined;
  /** What to analyze; null when there's nothing that can be, for `targetProblem`'s reason. */
  target: BuzzdetectRunTarget | null;
  targetProblem: string;
  /** The open track, absolute: a run is for it, and stops when it changes. */
  trackPath: string | null;
  autoAnalyze: boolean;
  /** Whether the open track has finished results. A partial file doesn't
   *  count: auto-analysis resumes it. */
  hasResults: boolean;
  /** Told, at most once a second, that a run has written more results (to the
   *  partial file named), so the panel can show them as they come. */
  onResultsGrew: (partialPath: string) => void;
  /** Told when a run finished and wrote the track's results, with the result's path. */
  onFinished: (resultPath: string) => void;
  addLog: (msg: string, type?: 'info' | 'error') => void;
}

/** How often, at most, a running analysis's results are re-read. A fast
 *  machine can finish dozens of chunks a second. */
const RESULTS_READ_INTERVAL_MS = 1000;

/**
 * Analyze the open track with buzzdetect: on request, or as each track opens
 * when auto-analysis is on and it has no results yet. One run at a time, and
 * only for the open track: opening another track stops the run, which keeps
 * its partial results for the next one to resume from. Used by a project
 * (results in its Results Directory) and by single-file mode (beside the file
 * or in a temporary folder).
 */
export function useBuzzdetectRun({
  settings: chosen, target, targetProblem, trackPath, autoAnalyze, hasResults, onResultsGrew, onFinished, addLog,
}: Params): BuzzdetectRunApi {
  const engine = useBuzzdetectEngine();
  const [manifestNonce, setManifestNonce] = useState(0);
  // A run that writes no manifest isn't bound by one already in the folder.
  const manifestDir = target && target.writeManifest !== false ? target.dirOut : null;
  const { manifest, loaded: manifestLoaded } = useBuzzdetectManifest(manifestDir, manifestNonce);
  // A results folder that already has a manifest dictates the settings,
  // silently and whatever was saved: a run there could only use those, and the
  // folder may since have been re-analyzed with others.
  const settings = useMemo(
    () => (manifest && !manifestBlocker(manifest) ? lockToManifest(chosen, manifest) : chosen),
    [chosen, manifest],
  );

  const problem =
    !target ? targetProblem
    : !engine.appPath ? 'Set the buzzdetect app in Application Settings.'
    : engine.error ?? (engine.loading || !manifestLoaded ? 'Checking buzzdetect…' : null)
      ?? analysisProblem(settings, engine.models, manifest, engine.gpu);

  const [run, setRun] = useState<{
    id: number | null; track: string; progress: RunProgress; stage: string | null; stopping: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const runRef = useRef(run);
  runRef.current = run;
  // What the analysis rate is measured from, for the run going now.
  const rateSourceRef = useRef<{ chunks: ChunkDone[]; startedAt: number | null }>({ chunks: [], startedAt: null });
  const [rate, setRate] = useState<number | null>(null);
  const updateRate = useCallback(() => {
    const { chunks, startedAt } = rateSourceRef.current;
    setRate(rollingRate(chunks, Date.now(), startedAt));
  }, []);

  const analyze = useCallback(() => {
    if (problem || !trackPath || !settings || !target || runRef.current) return;
    const track = trackPath;
    const paths = runResultPaths(target);
    let failure: string | null = null;
    // Results re-read at most once per RESULTS_READ_INTERVAL_MS: now if the
    // last read was long enough ago, else once when the interval is up.
    let lastRead = 0;
    let readTimer: ReturnType<typeof setTimeout> | null = null;
    const readResults = () => {
      readTimer = null;
      lastRead = Date.now();
      onResultsGrew(paths.partial);
    };
    let wroteAny = false;
    const resultsGrew = () => {
      if (readTimer) return;
      const wait = lastRead + RESULTS_READ_INTERVAL_MS - Date.now();
      if (wait <= 0) readResults();
      else readTimer = setTimeout(readResults, wait);
    };
    setError(null);
    const rateSource = { chunks: [] as ChunkDone[], startedAt: null as number | null };
    rateSourceRef.current = rateSource;
    setRate(null);
    setRun({ id: null, track, progress: NO_PROGRESS, stage: null, stopping: false });
    const onEvent = (e: BuzzdetectRunEvent) => {
      if (e.kind === 'progress') {
        const ev = e.event;
        if (ev.event === 'error' && typeof ev.message === 'string') failure ??= ev.message;
        if (ev.event === 'stage' && ev.name === 'analyzing') rateSource.startedAt ??= Date.now();
        if (ev.event === 'chunk_done') {
          const now = Date.now();
          const span = Number(ev.chunk_end) - Number(ev.chunk_start);
          rateSource.startedAt ??= now;
          if (Number.isFinite(span) && span > 0) rateSource.chunks.push({ at: now, audioS: span });
          rateSource.chunks = rateSource.chunks.filter(c => c.at > now - RATE_WINDOW_MS);
          updateRate();
          wroteAny = true;
          resultsGrew();
        }
        setRun(r => r && {
          ...r,
          progress: foldProgress(r.progress, ev),
          stage: ev.event === 'stage' && typeof ev.name === 'string' ? ev.name : r.stage,
        });
      } else if (e.kind === 'log') {
        failure ??= engineErrorFromLine(e.line);
      } else {
        if (readTimer) clearTimeout(readTimer);
        setRun(null);
        // Whatever it wrote, the folder may have a manifest now.
        setManifestNonce(n => n + 1);
        // Stopped: show everything it wrote before stopping.
        if (e.stopped) { if (wroteAny) onResultsGrew(paths.partial); return; }
        if (e.code === 0 && !failure) {
          onFinished(paths.complete);
          return;
        }
        const message = failure ?? `buzzdetect stopped unexpectedly (exit code ${e.code ?? 'unknown'}).`;
        setError(message);
        addLog(`buzzdetect: ${message}`, 'error');
      }
    };
    startBuzzdetectRun(
      { appPath: engine.appPath, ...settings, ...target },
      onEvent,
    )
      .then(id => setRun(r => (r && r.track === track ? { ...r, id } : r)))
      .catch(err => {
        setRun(null);
        setError(String(err));
        addLog(`buzzdetect: ${err}`, 'error');
      });
  }, [problem, trackPath, settings, target, engine.appPath, onResultsGrew, onFinished, addLog, updateRate]);

  // The rate falls as well as rises, so it is re-measured every second while a
  // run goes, not only when a chunk lands.
  const running = !!run;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(updateRate, 1000);
    return () => clearInterval(t);
  }, [running, updateRate]);

  const stop = useCallback(() => {
    const r = runRef.current;
    if (!r || r.stopping) return;
    setRun({ ...r, stopping: true });
    stopBuzzdetectRun(r.id ?? undefined).catch(() => {});
  }, []);

  // Another track: stop the run (it was for the one being left), forget the
  // last run's error, which was about that track too, and read the manifest
  // again: the folder may have been re-analyzed outside SeeNote meanwhile (a
  // new model, run with the buzzdetect app), and its settings are the ones to
  // follow.
  useEffect(() => {
    setError(null);
    setManifestNonce(n => n + 1);
    const r = runRef.current;
    if (r && r.track !== trackPath) stop();
  }, [trackPath, stop]);

  // Auto-analysis: once per track opening, when the track has no results.
  // Waits out a run still stopping for the track before.
  const busy = !!run;
  const autoTriedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!autoAnalyze || !trackPath || hasResults || problem || busy) return;
    if (autoTriedRef.current === trackPath) return;
    autoTriedRef.current = trackPath;
    analyze();
  }, [autoAnalyze, trackPath, hasResults, problem, busy, analyze]);
  useEffect(() => { if (!trackPath) autoTriedRef.current = null; }, [trackPath]);

  const current = run && run.track === trackPath ? run : null;
  return {
    problem,
    needsSettings: !settings?.modelname,
    classesOut: settings?.classesOut ?? null,
    running: !!current,
    stopping: !!current?.stopping,
    fraction: current ? progressFraction(current.progress) : null,
    stage: current?.stopping ? 'stopping' : current?.stage ?? null,
    rate: current ? rate : null,
    error,
    analyze,
    stop,
  };
}
