import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project } from '../types';
import { startBuzzdetectRun, stopBuzzdetectRun, type BuzzdetectRunEvent } from '../utils/tauriCommands';
import {
  analysisProblem, engineErrorFromLine, foldProgress, NO_PROGRESS, progressFraction, rollingRate,
  RATE_WINDOW_MS, type ChunkDone, type RunProgress,
} from '../utils/buzzdetectAnalysis';
import { isInsideDir } from '../utils/projectPaths';
import { useBuzzdetectEngine, useBuzzdetectManifest } from './useBuzzdetectEngine';

export interface BuzzdetectRunApi {
  /** Why the open track can't be analyzed now, or null if it can. */
  problem: string | null;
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
  project: Project;
  /** The open track, absolute. */
  trackPath: string | null;
  /** Whether the open track has finished results. A partial file doesn't
   *  count: auto-analysis resumes it. */
  hasResults: boolean;
  /** Told, at most once a second, that a run has written more results, so the
   *  panel can show them as they come. */
  onResultsGrew: () => void;
  /** Told when a run finished and wrote the track's results, with the result's path. */
  onFinished: (resultPath: string) => void;
  addLog: (msg: string, type?: 'info' | 'error') => void;
}

/**
 * Analyze the open track with the project's buzzdetect settings: on request,
 * or as each track opens when auto-analysis is on and it has no results yet.
 * One run at a time, and only for the open track: opening another track stops
 * the run, which keeps its partial results for the next one to resume from.
 */
/** How often, at most, a running analysis's results are re-read. A fast
 *  machine can finish dozens of chunks a second. */
const RESULTS_READ_INTERVAL_MS = 1000;

export function useBuzzdetectRun({ project, trackPath, hasResults, onResultsGrew, onFinished, addLog }: Params): BuzzdetectRunApi {
  const engine = useBuzzdetectEngine();
  const [manifestNonce, setManifestNonce] = useState(0);
  const resultsDir = project.buzzdetectDirectoryAbs ?? null;
  const { manifest, loaded: manifestLoaded } = useBuzzdetectManifest(resultsDir, manifestNonce);
  const settings = project.settings.buzzdetectAnalysis;
  const autoAnalyze = project.preferences.buzzdetectAutoAnalyze ?? false;

  const mediaRoot = project.mediaDirectoryAbs;
  const problem =
    !resultsDir ? 'Set a Results Directory under Project Settings → buzzdetect.'
    : !engine.appPath ? 'Choose the buzzdetect app under Project Settings → buzzdetect.'
    : engine.error ?? (engine.loading || !manifestLoaded ? 'Checking buzzdetect…' : null)
      ?? analysisProblem(settings, engine.models, manifest, engine.gpu)
      ?? (trackPath && isInsideDir(mediaRoot, trackPath) ? null : 'Open a track to analyze it.');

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
    if (problem || !trackPath || !settings || !resultsDir || runRef.current) return;
    const track = trackPath;
    const file = track.substring(mediaRoot.replace(/[/\\]+$/, '').length + 1);
    let failure: string | null = null;
    // Results re-read at most once per RESULTS_READ_INTERVAL_MS: now if the
    // last read was long enough ago, else once when the interval is up.
    let lastRead = 0;
    let readTimer: ReturnType<typeof setTimeout> | null = null;
    const readResults = () => {
      readTimer = null;
      lastRead = Date.now();
      onResultsGrew();
    };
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
        if (e.stopped) { onResultsGrew(); return; }
        if (e.code === 0 && !failure) {
          const stem = file.replace(/\.[^./\\]*$/, '');
          onFinished(`${resultsDir.replace(/[/\\]+$/, '')}/${stem}_buzzdetect.csv`);
          return;
        }
        const message = failure ?? `buzzdetect stopped unexpectedly (exit code ${e.code ?? 'unknown'}).`;
        setError(message);
        addLog(`buzzdetect: ${message}`, 'error');
      }
    };
    startBuzzdetectRun(
      { appPath: engine.appPath, ...settings, dirAudio: mediaRoot, dirOut: resultsDir, file },
      onEvent,
    )
      .then(id => setRun(r => (r && r.track === track ? { ...r, id } : r)))
      .catch(err => {
        setRun(null);
        setError(String(err));
        addLog(`buzzdetect: ${err}`, 'error');
      });
  }, [problem, trackPath, settings, resultsDir, mediaRoot, engine.appPath, onResultsGrew, onFinished, addLog, updateRate]);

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

  // Another track: stop the run (it was for the one being left) and forget
  // the last run's error, which was about that track too.
  useEffect(() => {
    setError(null);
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
