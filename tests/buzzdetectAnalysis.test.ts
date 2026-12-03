import { describe, it, expect } from 'vitest';
import {
  analysisProblem, defaultAnalysisSettings, engineErrorFromLine, foldProgress, manifestBlocker, manifestConflicts,
  NO_PROGRESS, parseLockingManifest, progressFraction, lockToManifest, rollingRate, runDtype, runResultPaths,
} from '../utils/buzzdetectAnalysis';

const model = { name: 'balanced_v1', classes: ['ins_buzz', 'ambient_rain', 'human'], framelengthS: 0.96, description: null, hasFp16: true };
const manifestText = JSON.stringify({
  modelname: 'balanced_v1', output_mode: 'activations', classes_out: ['human', 'ins_buzz'],
  precision: null, framehop_prop: 1, full_quality_decode: false, gain: 1.0, inference_dtype: 'fp32',
});

describe('parseLockingManifest', () => {
  it('reads the locking keys', () => {
    expect(parseLockingManifest(manifestText)).toEqual({
      modelname: 'balanced_v1', outputMode: 'activations', classesOut: ['human', 'ins_buzz'],
      gain: 1, fullQualityDecode: false, inferenceDtype: 'fp32',
    });
  });
  it('gives an old manifest buzzdetect\'s legacy values', () => {
    const m = parseLockingManifest('{"modelname": "m", "output_mode": "activations", "classes_out": ["a"]}');
    expect(m?.fullQualityDecode).toBe(true);
    expect(m?.gain).toBe(1);
    expect(m?.inferenceDtype).toBeNull();
  });
  it('is null for something that is not a manifest', () => {
    expect(parseLockingManifest('nope')).toBeNull();
    expect(parseLockingManifest('{}')).toBeNull();
  });
});

describe('locking', () => {
  const m = parseLockingManifest(manifestText)!;
  const locked = lockToManifest(null, m);
  it('adopts the manifest\'s settings, which then conflict with nothing', () => {
    expect(manifestConflicts(locked, m, model)).toEqual([]);
    expect(analysisProblem(locked, [model], m)).toBeNull();
  });
  it('compares classes as a set', () => {
    expect(manifestConflicts({ ...locked, classesOut: ['ins_buzz', 'human'] }, m)).toEqual([]);
    expect(manifestConflicts({ ...locked, classesOut: ['ins_buzz'] }, m)).toHaveLength(1);
  });
  it('names each setting that differs', () => {
    const s = { modelname: 'heavy_v1', classesOut: ['human', 'ins_buzz'], gain: 2, fullQualityDecode: true };
    expect(manifestConflicts(s, m)).toHaveLength(3);
  });
  it('locks the number format: fp16 means the GPU at reduced precision, fp32 rules it out', () => {
    const fp16 = lockToManifest({ ...locked, lowPriority: true }, { ...m, inferenceDtype: 'fp16' });
    expect([fp16.useGpu, fp16.fp16, fp16.lowPriority]).toEqual([true, true, true]);
    expect(runDtype(fp16, model)).toBe('fp16');
    const fp32 = lockToManifest({ ...locked, useGpu: true, fp16: true }, m);
    expect([fp32.useGpu, fp32.fp16]).toEqual([true, false]);
    expect(runDtype(fp32, model)).toBe('fp32');
  });
  it('flags a run whose number format differs from the folder\'s', () => {
    expect(manifestConflicts({ ...locked, useGpu: true, fp16: true }, m, model)).toEqual([
      'precision: the folder was analyzed in full precision (fp32)',
    ]);
    expect(analysisProblem(locked, [model], { ...m, inferenceDtype: 'fp16' })).toMatch(/fp16/);
  });
  it('rules out a detections folder whatever the settings', () => {
    expect(manifestBlocker({ ...m, outputMode: 'detections' })).toMatch(/detections/);
    expect(manifestBlocker(m)).toBeNull();
  });
});

describe('analysisProblem', () => {
  const ok = defaultAnalysisSettings(model);
  it('passes complete settings for an installed model', () => {
    expect(analysisProblem(ok, [model], null)).toBeNull();
  });
  it('asks for settings, a known model, classes and a positive gain', () => {
    expect(analysisProblem(undefined, [model], null)).toMatch(/Choose a model/);
    expect(analysisProblem({ ...ok, modelname: 'gone' }, [model], null)).toMatch(/no model named gone/);
    expect(analysisProblem({ ...ok, classesOut: [] }, [model], null)).toMatch(/at least one class/);
    expect(analysisProblem({ ...ok, classesOut: ['bird'] }, [model], null)).toMatch(/no class named bird/);
    expect(analysisProblem({ ...ok, gain: 0 }, [model], null)).toMatch(/Gain/);
  });
  it('needs a GPU for the GPU, and an fp16 graph for reduced precision', () => {
    expect(analysisProblem({ ...ok, useGpu: true }, [model], null, false)).toMatch(/no GPU support/);
    expect(analysisProblem({ ...ok, useGpu: true, fp16: true }, [{ ...model, hasFp16: false }], null)).toMatch(/no reduced-precision/);
    expect(analysisProblem({ ...ok, useGpu: true, fp16: true }, [model], null)).toBeNull();
  });
});

describe('progress', () => {
  it('counts chunks against the file\'s length', () => {
    let p = foldProgress(NO_PROGRESS, { event: 'file_start', duration: 100, work_seconds: 100 });
    expect(progressFraction(p)).toBe(0);
    p = foldProgress(p, { event: 'chunk_done', chunk_start: 0, chunk_end: 25 });
    expect(progressFraction(p)).toBe(0.25);
  });
  it('starts a resumed run from what was already done', () => {
    const p = foldProgress(NO_PROGRESS, { event: 'file_start', duration: 100, work_seconds: 40 });
    expect(progressFraction(p)).toBe(0.6);
  });
  it('is unknown until the file opens, and ignores other events', () => {
    expect(progressFraction(NO_PROGRESS)).toBeNull();
    expect(foldProgress(NO_PROGRESS, { event: 'stage', name: 'loading' })).toBe(NO_PROGRESS);
  });
});

describe('engineErrorFromLine', () => {
  it('explains an engine too old for single files', () => {
    expect(engineErrorFromLine('buzzdetect.py: error: unrecognized arguments: --only a/b.wav'))
      .toMatch(/Update buzzdetect/);
  });
  it('takes the message from a logged error', () => {
    expect(engineErrorFromLine('2026-12-03 17:00:00.000 [ERROR] Results have already been written'))
      .toBe('Results have already been written');
    expect(engineErrorFromLine('ERROR: Output must either be a directory or a .csv file'))
      .toBe('Output must either be a directory or a .csv file');
  });
  it('ignores ordinary output', () => {
    expect(engineErrorFromLine('2026-12-03 17:00:00.000 [INFO] analyzer 0 launching')).toBeNull();
  });
});

describe('rollingRate', () => {
  it('divides the window\'s audio by the window', () => {
    const chunks = [{ at: 1000, audioS: 100 }, { at: 9000, audioS: 200 }, { at: 12000, audioS: 300 }];
    expect(rollingRate(chunks, 12000, 0)).toBe(100); // 500 s of audio in the last 5 s
  });
  it('uses the time since analysis began while that is shorter', () => {
    expect(rollingRate([{ at: 2000, audioS: 200 }], 2000, 0)).toBe(100);
  });
  it('is zero when nothing finished in the window, and null before analysis', () => {
    expect(rollingRate([{ at: 1000, audioS: 100 }], 20000, 0)).toBe(0);
    expect(rollingRate([], 1000, null)).toBeNull();
  });
});

describe('runResultPaths', () => {
  it('names the results after the file, under the output folder', () => {
    expect(runResultPaths({ dirAudio: '/m', dirOut: '/out/', file: 'site A/rec.2.wav' })).toEqual({
      complete: '/out/site A/rec.2_buzzdetect.csv',
      partial: '/out/site A/rec.2_buzzpart.csv',
    });
  });
});
