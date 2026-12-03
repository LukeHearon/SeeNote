import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { BuzzdetectData, BuzzdetectSeriesMode, ProjectUiSettings } from '../types';
import {
  DEFAULT_BUZZDETECT_PANEL_HEIGHT,
  DEFAULT_BUZZDETECT_MIN_DETECTION_RATE,
  DEFAULT_BUZZDETECT_SUBSET_BUFFER,
  defaultBuzzdetectThreshold,
} from '../constants';
import { readBuzzdetect, readBuzzdetectFile, readTextFile } from '../utils/tauriCommands';
import { joinPath, dirname } from '../utils/projectPaths';
import { BUZZDETECT_MANIFEST, manifestThresholds, prefillThresholds } from '../utils/buzzdetectManifest';

/**
 * Subset picks used to be a list of neuron labels beside an optional per-neuron
 * subset threshold; they're now the KEYS of that threshold map, so there's one
 * place a pick can live. Projects saved before the change carry the old list,
 * so fold it in: a picked neuron with no subset threshold of its own inherits
 * the detection threshold it was previously cut at.
 */
function migrateSubsetThresholds(ui: ProjectUiSettings | undefined): Record<string, number> {
  const subset = { ...(ui?.buzzdetectSubsetThresholds ?? {}) };
  for (const n of ui?.buzzdetectSubsetNeurons ?? []) {
    if (!(n in subset)) subset[n] = ui?.buzzdetectThresholds?.[n] ?? defaultBuzzdetectThreshold(n);
  }
  return subset;
}

/**
 * Pinned bin widths used to be one value, wiped on every series-mode flip; they
 * are now kept per mode. An older project's single value belongs to the mode it
 * was saved in.
 */
function migrateBinWidthOverrides(ui: ProjectUiSettings | undefined): Partial<Record<BuzzdetectSeriesMode, number>> {
  if (ui?.buzzdetectBinWidthOverrides) return { ...ui.buzzdetectBinWidthOverrides };
  const legacy = ui?.buzzdetectBinWidthOverride;
  return legacy != null ? { [ui?.buzzdetectSeriesMode ?? 'activation']: legacy } : {};
}

export interface BuzzdetectApi {
  buzzdetectEnabled: boolean;
  setBuzzdetectEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  buzzdetectThresholds: Record<string, number | null>;
  setBuzzdetectThresholds: React.Dispatch<React.SetStateAction<Record<string, number | null>>>;
  /**
   * Per-neuron threshold the SUBSET is cut at — the palette's "Subset at" box.
   * An entry here is what makes a neuron part of the subset, so this map's keys
   * are the picked neurons and there is no second list to keep in step with it.
   * Separate from the detection threshold, which stays about the graph.
   */
  buzzdetectSubsetThresholds: Record<string, number>;
  setBuzzdetectSubsetThresholds: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  buzzdetectHiddenNeurons: string[];
  setBuzzdetectHiddenNeurons: React.Dispatch<React.SetStateAction<string[]>>;
  buzzdetectNeuronColors: Record<string, string>;
  setBuzzdetectNeuronColors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  buzzdetectSeriesMode: BuzzdetectSeriesMode;
  setBuzzdetectSeriesMode: React.Dispatch<React.SetStateAction<BuzzdetectSeriesMode>>;
  /** The current series mode's pinned bin width; null = auto. */
  buzzdetectBinWidthOverride: number | null;
  /** Pins (or with null, unpins) the current series mode's bin width. */
  setBuzzdetectBinWidthOverride: (binWidth: number | null) => void;
  /** Every mode's pinned bin width — what's persisted to the project. */
  buzzdetectBinWidthOverrides: Partial<Record<BuzzdetectSeriesMode, number>>;
  buzzdetectSubsetEnabled: boolean;
  setBuzzdetectSubsetEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  /** Neuron labels the subset is keyed to — the keys of buzzdetectSubsetThresholds. */
  buzzdetectSubsetNeurons: string[];
  buzzdetectMinDetectionRate: number;
  setBuzzdetectMinDetectionRate: React.Dispatch<React.SetStateAction<number>>;
  /** Seconds of context kept either side of each subset bin. 0 = none. */
  buzzdetectSubsetBuffer: number;
  setBuzzdetectSubsetBuffer: React.Dispatch<React.SetStateAction<number>>;
  /** Neuron labels pinned to the top of the palette, in the order they were pinned. */
  buzzdetectPinnedNeurons: string[];
  setBuzzdetectPinnedNeurons: React.Dispatch<React.SetStateAction<string[]>>;
  buzzdetectPanelHeight: number;
  setBuzzdetectPanelHeight: React.Dispatch<React.SetStateAction<number>>;
  // ── Graph-wide settings shown in the neuron palette ────────────────────────
  /** Whether the palette's settings block is open. Gates the panel's reporting below. */
  buzzdetectSettingsOpen: boolean;
  setBuzzdetectSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  /**
   * User-pinned Y-axis range, or null to use the auto range. Transient, not
   * persisted: it's reset per file (each file gets its own auto range rather
   * than inheriting a stale override) and on a series-mode flip, since the two
   * modes plot in units that aren't comparable.
   */
  buzzdetectYAxisOverride: { min: number; max: number } | null;
  setBuzzdetectYAxisOverride: React.Dispatch<React.SetStateAction<{ min: number; max: number } | null>>;
  /**
   * Whether the graph is adjusted to baseline (see BuzzdetectPanel). Transient,
   * like isolation: a way of looking at the lines, not a setting.
   */
  buzzdetectBaselineAdjusted: boolean;
  setBuzzdetectBaselineAdjusted: React.Dispatch<React.SetStateAction<boolean>>;
  /**
   * Whether detection rates are rescaled to each neuron's own peak (see
   * BuzzdetectPanel). Transient, like the baseline adjustment.
   */
  buzzdetectRateRescaled: boolean;
  setBuzzdetectRateRescaled: React.Dispatch<React.SetStateAction<boolean>>;
  /**
   * The auto values the graph is currently drawing with, reported back up by
   * BuzzdetectPanel at draw time so the palette's fields can show them as
   * placeholders. Both change with zoom, so the panel only reports while the
   * settings block is open.
   */
  buzzdetectAutoBinWidth: number;
  setBuzzdetectAutoBinWidth: React.Dispatch<React.SetStateAction<number>>;
  buzzdetectAutoYRange: { min: number; max: number } | null;
  setBuzzdetectAutoYRange: React.Dispatch<React.SetStateAction<{ min: number; max: number } | null>>;
  buzzdetectData: BuzzdetectData | null;
  setBuzzdetectData: React.Dispatch<React.SetStateAction<BuzzdetectData | null>>;
  /** null clears the threshold: the neuron stops registering detections at all. */
  handleBuzzdetectThresholdChange: (neuron: string, value: number | null) => void;
  /** null clears the value, taking the neuron out of the subset entirely. */
  handleBuzzdetectSubsetThresholdChange: (neuron: string, value: number | null) => void;
  handleBuzzdetectToggleNeuron: (neuron: string, wasEnabled: boolean) => void;
  handleBuzzdetectNeuronColorChange: (neuron: string, color: string) => void;
  /** Drops the manual color, re-linking the neuron to its tool (or palette) color. */
  handleBuzzdetectNeuronColorReset: (neuron: string) => void;
  /** Pin a neuron to the top of the palette, or unpin it. Newly pinned goes last among the pinned. */
  handleBuzzdetectTogglePinNeuron: (neuron: string) => void;
  /**
   * The neurons being isolated. Isolating fades the OTHER lines on the graph
   * rather than un-plotting them, so it changes nothing that has to be put
   * back — and transient, never persisted: it's a way of looking at the graph
   * for a moment, not a setting.
   *
   * A list, not a single neuron: the question isolation answers is usually
   * about two or three lines together ("is this one firing where that one
   * is?"), and a one-at-a-time isolate can't ask it.
   */
  buzzdetectIsolatedNeurons: string[];
  /** Add this neuron to the isolated set, or take it out if it's already in. */
  handleBuzzdetectToggleIsolateNeuron: (neuron: string) => void;
  /**
   * The master isolate switch — "fade everything the palette doesn't name" vs
   * "fade nothing". Kept apart from the picks (as the subset's is) so flipping
   * the fade off to see the whole graph and back on again doesn't cost the
   * user the set they built.
   */
  buzzdetectIsolateEnabled: boolean;
  /** Toggle isolate mode. No-op when no neuron is isolated — there'd be nothing to fade against. */
  toggleBuzzdetectIsolate: () => void;
  /** Toggle subset mode. No-op when no neuron is picked — there'd be nothing to subset by. */
  toggleBuzzdetectSubset: () => void;
  /**
   * Show/hide every neuron in the graph at once. `neurons` is the file's own
   * list (from the loaded data) — hiding-all sets exactly that list, so a
   * label from a previously loaded file never lingers in `hiddenNeurons`.
   */
  handleBuzzdetectSetAllNeuronsHidden: (neurons: string[], hidden: boolean) => void;
}

export interface BuzzdetectParams {
  /** Persisted panel settings to start from — a project's, or none (single-file mode). */
  initialUi: ProjectUiSettings | undefined;
  /**
   * Where the results come from: a results directory plus the active track's
   * ident (a project — the file is `{ident}_buzzdetect.csv` under it), or one
   * CSV picked by path (single-file mode). `dir` and `file` are alternatives;
   * with neither, or `dir` without an `ident`, there is nothing to load.
   */
  dir: string | null;
  ident: string | null;
  file: string | null;
  /** Whether a leading `activation_` is stripped from neuron names. Default true. */
  trimActivationPrefix: boolean | undefined;
  // Bumped to force a re-read of the current results from disk (e.g. the
  // header's manual refresh) even though the source hasn't changed.
  reloadNonce: number;
  addLog: (msg: string, type?: 'info' | 'error') => void;
  /** Told when a read fails, for a window that has to show the user why nothing loaded. */
  onLoadError?: (message: string) => void;
}

/**
 * Buzzdetect activations panel UI state. Holds the persisted UI fields
 * (enabled/thresholds/hiddenNeurons — still persisted by AnnotationWindow's
 * consolidated UI-persistence effect, which reads these returned values), the
 * transient panel height + loaded data, and the load effect that reads
 * activations from the source above.
 */
export function useBuzzdetect({ initialUi, dir, ident, file, trimActivationPrefix, reloadNonce, addLog, onLoadError }: BuzzdetectParams): BuzzdetectApi {
  // buzzdetect activations panel — UI fields persisted in uiSettings.
  const [buzzdetectEnabled, setBuzzdetectEnabled] = useState(initialUi?.buzzdetectEnabled ?? false);
  const [buzzdetectThresholds, setBuzzdetectThresholds] = useState<Record<string, number | null>>(initialUi?.buzzdetectThresholds ?? {});
  const [buzzdetectSubsetThresholds, setBuzzdetectSubsetThresholds] = useState<Record<string, number>>(
    () => migrateSubsetThresholds(initialUi),
  );
  const [buzzdetectHiddenNeurons, setBuzzdetectHiddenNeurons] = useState<string[]>(initialUi?.buzzdetectHiddenNeurons ?? []);
  const [buzzdetectNeuronColors, setBuzzdetectNeuronColors] = useState<Record<string, string>>(initialUi?.buzzdetectNeuronColors ?? {});
  const [buzzdetectSeriesMode, setBuzzdetectSeriesMode] = useState<BuzzdetectSeriesMode>(initialUi?.buzzdetectSeriesMode ?? 'activation');
  const [buzzdetectBinWidthOverrides, setBuzzdetectBinWidthOverrides] = useState<Partial<Record<BuzzdetectSeriesMode, number>>>(
    () => migrateBinWidthOverrides(initialUi),
  );
  const buzzdetectBinWidthOverride = buzzdetectBinWidthOverrides[buzzdetectSeriesMode] ?? null;
  const setBuzzdetectBinWidthOverride = useCallback((binWidth: number | null) => {
    setBuzzdetectBinWidthOverrides(prev => {
      const next = { ...prev };
      if (binWidth === null) delete next[buzzdetectSeriesMode];
      else next[buzzdetectSeriesMode] = binWidth;
      return next;
    });
  }, [buzzdetectSeriesMode]);
  // Subset mode's master toggle — "subset by everything" vs "subset by
  // nothing". Kept apart from the picks (the subset thresholds above) so
  // flipping the subset off and on again doesn't cost the user their selection.
  const [buzzdetectSubsetEnabled, setBuzzdetectSubsetEnabled] = useState(initialUi?.buzzdetectSubsetEnabled ?? false);
  const [buzzdetectMinDetectionRate, setBuzzdetectMinDetectionRate] = useState<number>(initialUi?.buzzdetectMinDetectionRate ?? DEFAULT_BUZZDETECT_MIN_DETECTION_RATE);
  const [buzzdetectSubsetBuffer, setBuzzdetectSubsetBuffer] = useState<number>(initialUi?.buzzdetectSubsetBuffer ?? DEFAULT_BUZZDETECT_SUBSET_BUFFER);
  const [buzzdetectPinnedNeurons, setBuzzdetectPinnedNeurons] = useState<string[]>(initialUi?.buzzdetectPinnedNeurons ?? []);
  // Transient (see BuzzdetectApi): a fade over the other lines, not a setting.
  const [buzzdetectIsolatedNeurons, setBuzzdetectIsolatedNeurons] = useState<string[]>([]);
  const [buzzdetectIsolateEnabled, setBuzzdetectIsolateEnabled] = useState(false);
  const [buzzdetectPanelHeight, setBuzzdetectPanelHeight] = useState(DEFAULT_BUZZDETECT_PANEL_HEIGHT);
  const [buzzdetectData, setBuzzdetectData] = useState<BuzzdetectData | null>(null);
  const [buzzdetectSettingsOpen, setBuzzdetectSettingsOpen] = useState(false);
  const [buzzdetectYAxisOverride, setBuzzdetectYAxisOverride] = useState<{ min: number; max: number } | null>(null);
  const [buzzdetectBaselineAdjusted, setBuzzdetectBaselineAdjusted] = useState(false);
  const [buzzdetectRateRescaled, setBuzzdetectRateRescaled] = useState(false);
  const [buzzdetectAutoBinWidth, setBuzzdetectAutoBinWidth] = useState(0);
  const [buzzdetectAutoYRange, setBuzzdetectAutoYRange] = useState<{ min: number; max: number } | null>(null);

  // Which results are loaded. A reload of the same source (the refresh button,
  // or a run streaming its results in) keeps what's shown until the new read
  // lands, and keeps the view's settings; only a different source starts over.
  const sourceKey = `${file ?? ''}\0${dir ?? ''}\0${ident ?? ''}\0${trimActivationPrefix ?? true}`;
  const loadedKeyRef = useRef<string | null>(null);

  // Each file starts from its own auto Y-range rather than inheriting a manual
  // override typed against a different file's activations.
  useEffect(() => { setBuzzdetectYAxisOverride(null); }, [sourceKey]);

  // A series-mode flip resets the pinned Y-range: an activation and a detection
  // rate aren't in comparable units. (Pinned bin widths are kept per mode
  // instead, so each mode comes back to its own.) Adjusting to baseline or
  // rescaling likewise moves every line off the values a range was pinned to.
  useEffect(() => { setBuzzdetectYAxisOverride(null); }, [buzzdetectSeriesMode, buzzdetectBaselineAdjusted, buzzdetectRateRescaled]);

  // Load buzzdetect activations from the source, located by ident under the
  // results directory or read straight from the picked file. `cancelled` guards
  // against the source changing while the read is in flight.
  useEffect(() => {
    const read = file
      ? () => readBuzzdetectFile(file, trimActivationPrefix)
      : dir && ident
        ? () => readBuzzdetect(dir, ident, trimActivationPrefix)
        : null;
    if (!read) { loadedKeyRef.current = null; setBuzzdetectData(null); return; }
    let cancelled = false;
    if (loadedKeyRef.current !== sourceKey) setBuzzdetectData(null);
    read()
      .then(d => { if (!cancelled) { loadedKeyRef.current = sourceKey; setBuzzdetectData(d); } })
      .catch(err => {
        if (cancelled) return;
        // A reload caught a file mid-write (a run is appending to it): keep
        // what's shown; the next reload will read it whole.
        if (loadedKeyRef.current === sourceKey) return;
        setBuzzdetectData(null);
        addLog(`buzzdetect load error: ${err}`, 'error');
        onLoadError?.(String(err));
      });
    return () => { cancelled = true; };
  }, [ident, dir, file, trimActivationPrefix, reloadNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const thresholdsRef = useRef(buzzdetectThresholds);
  thresholdsRef.current = buzzdetectThresholds;
  // Prefill Detection at from the results folder's buzzdetect_manifest.json,
  // which records the model's suggested thresholds. Only neurons with no entry
  // yet are filled, so anything the user set or cleared stays theirs; the fill
  // lands in the thresholds map and is saved with the project like a typed value.
  useEffect(() => {
    // buzzdetect writes the manifest at the top of a results folder; a single
    // picked file is looked for beside it.
    const manifestDir = file ? dirname(file) : dir;
    if (!manifestDir) return;
    let cancelled = false;
    const trim = trimActivationPrefix ?? true;
    readTextFile(joinPath(manifestDir, BUZZDETECT_MANIFEST))
      .then(text => {
        if (cancelled || text === null) return;
        const suggested = manifestThresholds(text, trim);
        // Named from the latest committed map rather than inside the updater,
        // which React may run twice.
        const { filled } = prefillThresholds(thresholdsRef.current, suggested);
        if (filled.length === 0) return;
        setBuzzdetectThresholds(prev => prefillThresholds(prev, suggested).thresholds);
        addLog(`buzzdetect: detection thresholds from ${BUZZDETECT_MANIFEST}: ${filled.map(n => `${n} ${suggested[n]}`).join(', ')}`);
      })
      .catch(err => { if (!cancelled) addLog(`buzzdetect manifest read error: ${err}`, 'error'); });
    return () => { cancelled = true; };
  }, [dir, file, trimActivationPrefix]); // eslint-disable-line react-hooks/exhaustive-deps

  // buzzdetect panel callbacks.
  // null is kept in the map rather than deleted: an absent entry means "never
  // set", which takes the default, while null is the user saying this neuron
  // detects nothing.
  const handleBuzzdetectThresholdChange = useCallback((neuron: string, value: number | null) => {
    setBuzzdetectThresholds(prev => ({ ...prev, [neuron]: value }));
  }, []);
  // Typing a subset threshold IS picking the neuron, so the first one engages
  // the subset outright: naming what you want to see is the whole decision, and
  // making the user then find a second switch would be a step with nothing in
  // it. Clearing the box un-picks the neuron.
  const handleBuzzdetectSubsetThresholdChange = useCallback((neuron: string, value: number | null) => {
    if (value !== null) setBuzzdetectSubsetEnabled(true);
    setBuzzdetectSubsetThresholds(prev => {
      if (value === null) {
        if (!(neuron in prev)) return prev;
        const next = { ...prev };
        delete next[neuron];
        return next;
      }
      return { ...prev, [neuron]: value };
    });
  }, []);
  const handleBuzzdetectToggleNeuron = useCallback((neuron: string, wasEnabled: boolean) => {
    setBuzzdetectHiddenNeurons(prev => wasEnabled ? [...prev, neuron] : prev.filter(n => n !== neuron));
  }, []);
  const handleBuzzdetectNeuronColorChange = useCallback((neuron: string, color: string) => {
    setBuzzdetectNeuronColors(prev => ({ ...prev, [neuron]: color }));
  }, []);
  const handleBuzzdetectNeuronColorReset = useCallback((neuron: string) => {
    setBuzzdetectNeuronColors(prev => {
      if (!(neuron in prev)) return prev;
      const next = { ...prev };
      delete next[neuron];
      return next;
    });
  }, []);
  const handleBuzzdetectSetAllNeuronsHidden = useCallback((neurons: string[], hidden: boolean) => {
    setBuzzdetectHiddenNeurons(hidden ? neurons : []);
  }, []);
  // Appended rather than prepended, so the pinned block reads in the order the
  // user built it up rather than reshuffling every time they pin one more.
  // Plotting state is untouched: a pin floats a neuron to the top regardless
  // of whether it's plotted, so pinning never needs to switch plotting on.
  const handleBuzzdetectTogglePinNeuron = useCallback((neuron: string) => {
    setBuzzdetectPinnedNeurons(prev => prev.includes(neuron) ? prev.filter(n => n !== neuron) : [...prev, neuron]);
  }, []);
  // Isolating also plots the neuron, since isolating one that isn't drawn
  // would fade every line and show nothing. Nothing else is touched: the other
  // neurons stay plotted, just faded, so dropping the isolation brings back
  // exactly what was there — and no more, since the ones the user had switched
  // off were never switched on.
  // Isolating the first neuron engages the fade outright, the same way typing a
  // Subset at value engages the subset: naming what you want to look at is the
  // whole decision. Taking the last one back out drops it again, so the graph
  // is never left with everything faded and nothing to compare against.
  const handleBuzzdetectToggleIsolateNeuron = useCallback((neuron: string) => {
    const adding = !buzzdetectIsolatedNeurons.includes(neuron);
    const next = adding
      ? [...buzzdetectIsolatedNeurons, neuron]
      : buzzdetectIsolatedNeurons.filter(n => n !== neuron);
    setBuzzdetectIsolatedNeurons(next);
    setBuzzdetectIsolateEnabled(next.length > 0);
    // Only on the way in: isolating a neuron that isn't drawn would fade every
    // line and show nothing. Dropping one from the set leaves it plotted as it
    // was — isolation never decides what's on the graph, only what's faded.
    if (adding) setBuzzdetectHiddenNeurons(prev => prev.filter(n => n !== neuron));
  }, [buzzdetectIsolatedNeurons]);
  const toggleBuzzdetectIsolate = useCallback(() => {
    setBuzzdetectIsolateEnabled(prev => {
      if (!prev && buzzdetectIsolatedNeurons.length === 0) return false;
      return !prev;
    });
  }, [buzzdetectIsolatedNeurons.length]);
  // The picks are the threshold map's keys — one place a pick can live, so a
  // typed "Subset at" value and the neuron being cut by can never disagree.
  const buzzdetectSubsetNeurons = useMemo(
    () => Object.keys(buzzdetectSubsetThresholds),
    [buzzdetectSubsetThresholds],
  );
  const toggleBuzzdetectSubset = useCallback(() => {
    setBuzzdetectSubsetEnabled(prev => {
      if (!prev && buzzdetectSubsetNeurons.length === 0) return false;
      return !prev;
    });
  }, [buzzdetectSubsetNeurons.length]);

  return {
    buzzdetectEnabled,
    setBuzzdetectEnabled,
    buzzdetectThresholds,
    setBuzzdetectThresholds,
    buzzdetectSubsetThresholds,
    setBuzzdetectSubsetThresholds,
    buzzdetectHiddenNeurons,
    setBuzzdetectHiddenNeurons,
    buzzdetectNeuronColors,
    setBuzzdetectNeuronColors,
    buzzdetectSeriesMode,
    setBuzzdetectSeriesMode,
    buzzdetectBinWidthOverride,
    setBuzzdetectBinWidthOverride,
    buzzdetectBinWidthOverrides,
    buzzdetectSubsetEnabled,
    setBuzzdetectSubsetEnabled,
    buzzdetectSubsetNeurons,
    buzzdetectMinDetectionRate,
    setBuzzdetectMinDetectionRate,
    buzzdetectSubsetBuffer,
    setBuzzdetectSubsetBuffer,
    buzzdetectPinnedNeurons,
    setBuzzdetectPinnedNeurons,
    buzzdetectPanelHeight,
    setBuzzdetectPanelHeight,
    buzzdetectData,
    setBuzzdetectData,
    buzzdetectSettingsOpen,
    setBuzzdetectSettingsOpen,
    buzzdetectYAxisOverride,
    setBuzzdetectYAxisOverride,
    buzzdetectBaselineAdjusted,
    setBuzzdetectBaselineAdjusted,
    buzzdetectRateRescaled,
    setBuzzdetectRateRescaled,
    buzzdetectAutoBinWidth,
    setBuzzdetectAutoBinWidth,
    buzzdetectAutoYRange,
    setBuzzdetectAutoYRange,
    handleBuzzdetectThresholdChange,
    handleBuzzdetectSubsetThresholdChange,
    handleBuzzdetectToggleNeuron,
    handleBuzzdetectNeuronColorChange,
    handleBuzzdetectNeuronColorReset,
    handleBuzzdetectTogglePinNeuron,
    buzzdetectIsolatedNeurons,
    handleBuzzdetectToggleIsolateNeuron,
    buzzdetectIsolateEnabled,
    toggleBuzzdetectIsolate,
    toggleBuzzdetectSubset,
    handleBuzzdetectSetAllNeuronsHidden,
  };
}
