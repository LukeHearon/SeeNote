/**
 * Running buzzdetect from SeeNote: the analysis settings, how a results
 * folder's manifest locks them, and a run's progress.
 *
 * buzzdetect writes `buzzdetect_manifest.json` at the top of a results folder
 * on its first run there, recording the settings that fix the result files'
 * schema, and refuses any later run whose settings differ
 * (buzzdetect/engine/src/pipeline/manifest.py). So once a folder has a
 * manifest, SeeNote's settings are locked to it: the settings form shows the
 * manifest's values, and a run that couldn't match them is not offered.
 */
import type { BuzzdetectAnalysisSettings } from '../types';
import type { BuzzdetectModel } from './tauriCommands';

/** The locking part of a manifest, with buzzdetect's defaults for keys an
 * older manifest predates. */
export interface LockingManifest {
  modelname: string;
  outputMode: 'activations' | 'detections';
  /** null for a detections folder, which has no class list. */
  classesOut: string[] | null;
  gain: number;
  fullQualityDecode: boolean;
  /** 'fp32' or 'fp16'; null for a manifest from before buzzdetect recorded it. */
  inferenceDtype: string | null;
}

/** Read a manifest's locking keys, or null if it isn't one. A manifest older
 * than a key gets the value buzzdetect assumes for it (KEYS_LEGACY): full
 * quality decoding, and unity gain. */
export function parseLockingManifest(text: string): LockingManifest | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || typeof raw.modelname !== 'string') return null;
  const classes = Array.isArray(raw.classes_out) ? raw.classes_out.filter((c): c is string => typeof c === 'string') : null;
  return {
    modelname: raw.modelname,
    outputMode: raw.output_mode === 'detections' ? 'detections' : 'activations',
    classesOut: classes,
    gain: typeof raw.gain === 'number' ? raw.gain : 1,
    fullQualityDecode: typeof raw.full_quality_decode === 'boolean' ? raw.full_quality_decode : true,
    inferenceDtype: typeof raw.inference_dtype === 'string' ? raw.inference_dtype : null,
  };
}

/** The number format a run computes in: fp16 exactly when it runs on the GPU
 *  with reduced precision and the model has the fp16 graph, as buzzdetect
 *  decides it (engine/src/inference/onnx.py run_dtype). */
export function runDtype(s: BuzzdetectAnalysisSettings, model: BuzzdetectModel | undefined): 'fp16' | 'fp32' {
  return s.useGpu && s.fp16 && model?.hasFp16 ? 'fp16' : 'fp32';
}

/**
 * `current` with everything a locked folder dictates: the model, classes, gain
 * and decoding, and the number format. An fp16 folder needs the GPU and
 * reduced precision; an fp32 one rules reduced precision out but leaves the
 * processor free. Settings a manifest doesn't record (low priority) are kept.
 */
export function lockToManifest(current: BuzzdetectAnalysisSettings | null | undefined, m: LockingManifest): BuzzdetectAnalysisSettings {
  const locked: BuzzdetectAnalysisSettings = {
    ...current,
    modelname: m.modelname,
    classesOut: m.classesOut ?? [],
    gain: m.gain,
    fullQualityDecode: m.fullQualityDecode,
  };
  if (m.inferenceDtype === 'fp16') return { ...locked, useGpu: true, fp16: true };
  if (m.inferenceDtype === 'fp32') return { ...locked, fp16: false };
  return locked;
}

/** Starting settings for a model: every class, unchanged audio, fast decoding, on the CPU. */
export function defaultAnalysisSettings(model: BuzzdetectModel): BuzzdetectAnalysisSettings {
  return {
    modelname: model.name, classesOut: [...model.classes], gain: 1, fullQualityDecode: false,
    useGpu: false, fp16: false, lowPriority: false,
  };
}

/**
 * Why a folder's existing results rule out any run from SeeNote, whatever its
 * settings, or null. SeeNote writes activations, so it can't add to a folder
 * of detections.
 */
export function manifestBlocker(m: LockingManifest | null): string | null {
  if (m?.outputMode === 'detections') {
    return 'This results folder holds buzzdetect detections, not activations. SeeNote can only add activations, so choose another Results Directory to analyze into.';
  }
  return null;
}

/** How `s` differs from what a folder's manifest locked, one line per setting. */
export function manifestConflicts(s: BuzzdetectAnalysisSettings, m: LockingManifest, model?: BuzzdetectModel): string[] {
  const out: string[] = [];
  if (s.modelname !== m.modelname) out.push(`model: the folder has ${m.modelname}, the settings say ${s.modelname}`);
  if (m.classesOut) {
    const have = new Set(m.classesOut);
    const want = new Set(s.classesOut);
    if (have.size !== want.size || [...want].some(c => !have.has(c))) {
      out.push(`classes: the folder has ${m.classesOut.join(', ')}`);
    }
  }
  if (s.gain !== m.gain) out.push(`gain: the folder has ${m.gain}, the settings say ${s.gain}`);
  if (s.fullQualityDecode !== m.fullQualityDecode) {
    out.push(`full quality decoding: the folder has it ${m.fullQualityDecode ? 'on' : 'off'}`);
  }
  if (m.inferenceDtype && model && runDtype(s, model) !== m.inferenceDtype) {
    out.push(m.inferenceDtype === 'fp16'
      ? 'precision: the folder was analyzed in reduced precision (fp16) on a GPU'
      : 'precision: the folder was analyzed in full precision (fp32)');
  }
  return out;
}

/**
 * Why SeeNote can't analyze with these settings, or null if it can: settings
 * missing or incomplete, a model this install doesn't have, a GPU or fp16
 * graph that isn't there, or a folder whose manifest rules the run out.
 */
export function analysisProblem(
  s: BuzzdetectAnalysisSettings | undefined,
  models: BuzzdetectModel[],
  manifest: LockingManifest | null,
  gpu = true,
): string | null {
  const blocker = manifestBlocker(manifest);
  if (blocker) return blocker;
  if (!s || !s.modelname) return 'Choose a model in the buzzdetect analysis settings.';
  const model = models.find(m => m.name === s.modelname);
  if (!model) return `The buzzdetect app has no model named ${s.modelname}. Import it in buzzdetect's Models window.`;
  if (s.classesOut.length === 0) return 'Choose at least one class to output.';
  const unknown = s.classesOut.filter(c => !model.classes.includes(c));
  if (unknown.length) return `${s.modelname} has no class named ${unknown.join(', ')}.`;
  if (!(Number.isFinite(s.gain) && s.gain > 0)) return 'Gain must be a number greater than 0.';
  if (s.useGpu && !gpu) return 'This buzzdetect install has no GPU support. Turn off Use GPU.';
  if (s.useGpu && s.fp16 && !model.hasFp16) {
    return `${s.modelname} has no reduced-precision (fp16) graph. Turn off Reduced precision.`;
  }
  if (manifest) {
    const conflicts = manifestConflicts(s, manifest, model);
    if (conflicts.length) return `These settings don't match the results already in the folder (${conflicts.join('; ')}).`;
  }
  return null;
}

/** How far a one-file run has got. */
export interface RunProgress {
  /** Seconds of audio in the file; null until the engine opens it. */
  durationS: number | null;
  /** Seconds analyzed: what an earlier run left, plus this run's chunks. */
  doneS: number;
}

export const NO_PROGRESS: RunProgress = { durationS: null, doneS: 0 };

/** Fold one engine progress event into `p`. `file_start` gives the file's
 * length and how much of it is left (less than all of it when resuming);
 * each `chunk_done` adds its span. */
export function foldProgress(p: RunProgress, e: { event: string; [key: string]: unknown }): RunProgress {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  if (e.event === 'file_start') {
    const duration = num(e.duration);
    const work = num(e.work_seconds) ?? duration;
    if (duration === null || work === null) return p;
    return { durationS: duration, doneS: Math.max(0, duration - work) };
  }
  if (e.event === 'chunk_done') {
    const start = num(e.chunk_start);
    const end = num(e.chunk_end);
    if (start === null || end === null) return p;
    return { ...p, doneS: p.doneS + Math.max(0, end - start) };
  }
  return p;
}

/** 0–1, or null while the length is unknown. */
export function progressFraction(p: RunProgress): number | null {
  if (p.durationS === null || p.durationS <= 0) return null;
  return Math.min(1, p.doneS / p.durationS);
}

/** The message a run should show for a line of the engine's output, if the
 * line reports a failure: an engine too old for `--only`, or a logged ERROR. */
export function engineErrorFromLine(line: string): string | null {
  if (/unrecognized arguments:.*--(only|write_manifest)/.test(line)) {
    return 'This version of buzzdetect is too old to analyze from SeeNote. Update buzzdetect to the latest version.';
  }
  const logged = line.match(/\[ERROR\]\s*(.+)$/);
  if (logged) return logged[1].trim();
  const fatal = line.match(/^(?:ERROR|error):\s*(.+)$/);
  return fatal ? fatal[1].trim() : null;
}

/** What the progress bar says while a run has no fraction to show yet. */
export function stageLabel(stage: string | null): string {
  switch (stage) {
    case 'scanning': return 'Checking results folder…';
    case 'loading': return 'Loading model…';
    case 'analyzing': return 'Analyzing…';
    case 'stopping': return 'Stopping…';
    default: return 'Starting buzzdetect…';
  }
}

/** One finished chunk: when it was reported, and how much audio it covered. */
export interface ChunkDone { at: number; audioS: number }

/** How far back the analysis rate looks. */
export const RATE_WINDOW_MS = 5000;

/**
 * Seconds of audio analyzed per second of wall time, over the last
 * RATE_WINDOW_MS: the audio of the chunks reported in that window, divided by
 * the window, or by the time since analysis began while that is shorter.
 * SeeNote's own measure, not buzzdetect's. Null before analysis has begun.
 */
export function rollingRate(chunks: ChunkDone[], now: number, startedAt: number | null): number | null {
  if (startedAt === null) return null;
  const span = Math.min(RATE_WINDOW_MS, now - startedAt);
  if (span <= 0) return null;
  const from = now - RATE_WINDOW_MS;
  const audio = chunks.reduce((sum, c) => (c.at > from && c.at <= now ? sum + c.audioS : sum), 0);
  return audio / (span / 1000);
}

/** Where a run reads and writes: the engine walks `dirAudio` for just `file`
 *  (relative to it) and writes `{file without extension}_buzzdetect.csv`, with
 *  its manifest, into `dirOut`. */
export interface BuzzdetectRunTarget {
  dirAudio: string;
  dirOut: string;
  file: string;
  /** Check and write `dirOut`'s manifest (default true). Off for a single
   *  file, whose results shouldn't lock the folder they sit in. */
  writeManifest?: boolean;
}

/** The finished and in-progress result files a run on `t` writes. */
export function runResultPaths(t: BuzzdetectRunTarget): { complete: string; partial: string } {
  const base = `${t.dirOut.replace(/[/\\]+$/, '')}/${t.file.replace(/\.[^./\\]*$/, '')}`;
  return { complete: `${base}_buzzdetect.csv`, partial: `${base}_buzzpart.csv` };
}

const stripActivation = (name: string) => name.replace(/^activation_/, '');

/**
 * Whether an unfinished results file can be resumed by a run with these
 * classes. buzzdetect appends new rows to the partial file under the header
 * it already has, so a run with other classes would write misaligned columns.
 * Compared without the `activation_` prefix, which the reader may have trimmed.
 */
export function partialMatchesClasses(neurons: string[], classesOut: string[]): boolean {
  const have = new Set(neurons.map(stripActivation));
  const want = new Set(classesOut.map(stripActivation));
  return have.size === want.size && [...want].every(c => have.has(c));
}
