import { ReactNode, useEffect, useRef, useState } from 'react';
import { Selection } from '../../types';
import { CurrentTimeStore, createCurrentTimeStore } from '../../utils/currentTimeStore';
import { LiveClient, LiveSnapshot } from '../../utils/liveBridge';
import { SPEED_MIN, SPEED_MAX, TimeDisplayUnit } from '../../utils/helpers';
import { DEMO_DURATION, DEMO_SAMPLE_RATE, DEMO_TRACK_START, demoAnnotationTools, demoSpectrogramSettings } from '../../utils/demoProject';
import { help } from '../../copy/help';
import { TransportButtons } from '../controls/TransportButtons';
import { TimeReadout } from '../controls/TimeReadout';
import { SelectionTimeFields } from '../controls/SelectionTimeFields';
import { PlaybackSpeedControl } from '../controls/PlaybackSpeedControl';
import { FilterToolButton, FilterStrengthSlider } from '../controls/FilterControls';
import { BuzzdetectToggle, IsolateToggle, SubsetToggle, SpectrogramSettingsButton } from '../controls/ToolbarToggles';
import { SpectrogramSettingsPanel } from '../controls/SpectrogramSettingsPanel';
import { FilePanelHeaderButtons } from '../controls/FilePanelHeaderButtons';
import { nextFileFilter } from '../../utils/fileFilter';
import AnnotationToolsPanel from '../AnnotationToolsPanel';
import { DebugConsolePanel } from '../DebugConsole';
import { ExampleBuzzdetectPanel, ExampleFilePanel, ExampleFindLabel } from './ExamplePanels';
import VolumeControl from '../VolumeControl';

/** Which control a `live` block renders. */
export type LiveControlId =
  | 'transport'
  | 'time'
  | 'selection'
  | 'speed'
  | 'volume'
  | 'filter'
  | 'buzzdetect'
  | 'subset'
  | 'isolate'
  | 'spectrogram-settings-button'
  | 'spectrogram-settings'
  | 'file-panel-header'
  | 'file-panel'
  | 'tool-palette'
  | 'buzzdetect-panel'
  | 'find-label'
  | 'debug';

// ---------------------------------------------------------------------------
// Demo state
//
// With no project open there's nothing to mirror, so the controls run against
// local state instead. They stay fully interactive — the point is that the
// reader can work out what a control does by driving it, project or no project.
// ---------------------------------------------------------------------------

const DEMO_FILE_PANEL = { fileFilter: 'all' as const, buzzdetectFilter: 'all' as const, hasBuzzdetect: true, shuffleMode: false, anyExpanded: false, expandAction: 'folders' as const };

// Stand-in log lines so the console shows its shape with no project open. The
// real ones come from playback and video-decode diagnostics.
const DEMO_DEBUG_LOGS = [
  { time: '00:00:01', msg: 'Video mode: Fast (element playback)', type: 'info' as const },
  { time: '00:00:03', msg: 'Selection playback: decoded 16.25s PCM in 214ms', type: 'info' as const },
  { time: '00:00:12', msg: 'Frame source: seek to 42.500s (keyframe at 41.960s)', type: 'info' as const },
];

const DEMO_PALETTE = {
  tools: demoAnnotationTools,
  activeToolKey: '1' as string | null,
  playingExampleToolId: null,
  knifeArmed: false,
};

function useDemoState(): { snapshot: LiveSnapshot; set: (patch: Partial<LiveSnapshot>) => void; store: CurrentTimeStore } {
  const storeRef = useRef<CurrentTimeStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = createCurrentTimeStore();
    storeRef.current.set(42.5);
  }
  const [snapshot, setSnapshot] = useState<LiveSnapshot>({
    hasTrack: true,
    duration: DEMO_DURATION,
    isPlaying: false,
    isBuffering: false,
    volume: 0.8,
    muted: false,
    playbackSpeed: 1,
    lastDefinedSpeed: 0.5,
    speedMin: SPEED_MIN,
    speedMax: SPEED_MAX,
    selection: { start: 30, end: 46.25 },
    multiSelection: null,
    annotationBounds: null,
    timeDisplayUnit: 'seconds',
    selectedTimeDisplayUnit: 'seconds',
    // The demo track stands in for one whose filename carries a timestamp, so
    // the Date unit is demonstrable with no project open.
    trackStartMs: DEMO_TRACK_START.getTime(),
    dateTimeFormat: 'iso',
    canGoPrevAnnotation: true,
    canGoNextAnnotation: true,
    playheadLocked: false,
    filterToolActive: false,
    filterUnavailable: false,
    filterEnabled: true,
    filterStrength: 0.6,
    bandPassFilter: null,
    buzzdetectAvailable: false,
    buzzdetectEnabled: false,
    subsetAvailable: false,
    subsetActive: false,
    isolateAvailable: false,
    isolateActive: false,
    spectrogramSettings: demoSpectrogramSettings,
    spectrogramSettingsOpen: true,
    sampleRate: DEMO_SAMPLE_RATE,
    filePanel: DEMO_FILE_PANEL,
    toolPalette: DEMO_PALETTE,
    debugLogs: DEMO_DEBUG_LOGS,
  });
  const set = (patch: Partial<LiveSnapshot>) => setSnapshot(s => ({ ...s, ...patch }));
  return { snapshot, set, store: storeRef.current };
}

// ---------------------------------------------------------------------------
// Frame
// ---------------------------------------------------------------------------

type Mode = 'live' | 'demo' | 'example';

function Frame({ mode, wide, children }: { mode: Mode; wide?: boolean; children: ReactNode }) {
  const label = mode === 'live' ? help.live.connected : mode === 'example' ? help.live.example : help.live.demo;
  return (
    <div className={`my-3 rounded-lg border border-slate-700 bg-slate-800/60 overflow-hidden max-w-full ${wide ? 'w-full' : 'w-fit'}`}>
      <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-slate-700/70">
        <span className={`w-1.5 h-1.5 rounded-full ${mode === 'live' ? 'bg-emerald-400' : 'bg-slate-600'}`} />
        <span className="text-[10px] uppercase tracking-wider text-slate-500">{label}</span>
      </div>
      <div className="flex items-center gap-2 px-3 py-2.5 flex-wrap">{children}</div>
    </div>
  );
}

/**
 * Panels that always render against utils/demoProject rather than the open
 * project. Either the data is too big to mirror (a file list is thousands of
 * paths) or it means nothing outside the window that owns it (the buzzdetect
 * panel's x-axis IS the spectrogram's viewport). They say "example project" so
 * nobody mistakes the contents for their own.
 */
const EXAMPLE_ONLY: ReadonlySet<LiveControlId> = new Set(['file-panel', 'buzzdetect-panel', 'find-label']);

/** Controls that want the content column's full width rather than hugging. */
const WIDE: ReadonlySet<LiveControlId> = new Set(['buzzdetect-panel', 'debug']);

/**
 * Whether this control has something to drive in the main window. Most follow
 * the connection itself; the ones backed by a panel that doesn't exist in every
 * window — or by a feature that isn't configured — go by their own slice of the
 * snapshot, so they fall back to the demo rather than to a dead button.
 */
function isLive(id: LiveControlId, state: LiveSnapshot | null): boolean {
  if (!state || EXAMPLE_ONLY.has(id)) return false;
  switch (id) {
    case 'buzzdetect': return state.buzzdetectAvailable;
    // Nothing is ticked to subset by, so the real button isn't on screen to
    // drive — fall back to the demo rather than to a dead scissors.
    case 'subset': return state.subsetAvailable;
    // Same again: with no neuron isolated the real button isn't on screen.
    case 'isolate': return state.isolateAvailable;
    case 'file-panel-header': return state.filePanel !== null;
    case 'tool-palette': return state.toolPalette !== null;
    default: return true;
  }
}

// ---------------------------------------------------------------------------
// LiveControl
// ---------------------------------------------------------------------------

/**
 * A working copy of one of the app's controls, embedded in the guide.
 *
 * When a project is open it drives the real thing across the window boundary
 * (utils/liveBridge.ts) — moving the speed here moves playback over there, and
 * the time readout counts up with the project's playhead. Otherwise it falls
 * back to local demo state so the page still demonstrates something.
 *
 * The controls themselves are the same components the toolbar builds from
 * (components/controls/*), not reimplementations.
 */
export function LiveControl({ id, client }: { id: LiveControlId; client: LiveClient }) {
  const demo = useDemoState();
  const connected = isLive(id, client.state);
  const s = connected && client.state ? client.state : demo.snapshot;
  const store = connected ? client.currentTimeStore : demo.store;

  // Demo playback: with no project to follow, the readout still needs to move
  // for the control to mean anything, so run a local clock while "playing".
  useEffect(() => {
    if (connected || !demo.snapshot.isPlaying) return;
    const id = setInterval(() => {
      const next = demo.store.get() + 0.05 * demo.snapshot.playbackSpeed;
      demo.store.set(next > DEMO_DURATION ? 0 : next);
    }, 50);
    return () => clearInterval(id);
  }, [connected, demo.snapshot.isPlaying, demo.snapshot.playbackSpeed, demo.store]);

  // Drive the project if there is one, else the demo. Both branches are written
  // out at each call site so `client.call` keeps its per-action argument types.
  const act = (live: () => void, fallback: () => void) => (connected ? live() : fallback());

  const body = () => {
    switch (id) {
      case 'transport':
        return (
          <TransportButtons
            enabled={s.hasTrack}
            isPlaying={s.isPlaying}
            isBuffering={s.isBuffering}
            canGoPrevAnnotation={s.canGoPrevAnnotation}
            canGoNextAnnotation={s.canGoNextAnnotation}
            playheadLocked={s.playheadLocked}
            onPlay={() => act(() => client.call('play'), () => demo.set({ isPlaying: !demo.snapshot.isPlaying }))}
            onSkipToStart={() => act(() => client.call('skipToStart'), () => demo.store.set(0))}
            onSkipToEnd={() => act(() => client.call('skipToEnd'), () => demo.store.set(DEMO_DURATION))}
            onPrevAnnotation={() => act(() => client.call('prevAnnotation'), () => demo.store.set(30))}
            onNextAnnotation={() => act(() => client.call('nextAnnotation'), () => demo.store.set(96))}
            onTogglePlayheadLock={() => act(() => client.call('togglePlayheadLock'), () => demo.set({ playheadLocked: !demo.snapshot.playheadLocked }))}
          />
        );
      case 'time':
        return (
          <TimeReadout
            currentTimeStore={store}
            duration={s.duration}
            unit={s.timeDisplayUnit}
            selectedUnit={s.selectedTimeDisplayUnit}
            trackStartDate={s.trackStartMs === null ? null : new Date(s.trackStartMs)}
            dateTimeFormat={s.dateTimeFormat}
            onSeek={(t, scroll) => act(() => client.call('seek', t, scroll), () => demo.store.set(t))}
            onUnitChange={(u: TimeDisplayUnit) => act(() => client.call('setTimeDisplayUnit', u), () => demo.set({ timeDisplayUnit: u, selectedTimeDisplayUnit: u }))}
          />
        );
      case 'selection':
        return (
          <SelectionTimeFields
            selection={s.selection}
            isPlaying={s.isPlaying}
            duration={s.duration}
            currentTimeStore={store}
            unit={s.timeDisplayUnit}
            trackStartDate={s.trackStartMs === null ? null : new Date(s.trackStartMs)}
            dateTimeFormat={s.dateTimeFormat}
            onApply={(sel: Selection) => act(() => client.call('setSelection', sel), () => demo.set({ selection: sel }))}
            multiSelection={s.multiSelection}
            annotationBounds={s.annotationBounds}
            onApplyMultiDuration={(d: number) => act(() => client.call('setMultiDuration', d), () => {})}
          />
        );
      case 'speed':
        return (
          <PlaybackSpeedControl
            speed={s.playbackSpeed}
            lastDefinedSpeed={s.lastDefinedSpeed}
            min={s.speedMin}
            max={s.speedMax}
            onSpeedChange={v => act(() => client.call('setPlaybackSpeed', v), () => demo.set({ playbackSpeed: v }))}
            onLastDefinedSpeedChange={v => act(() => client.call('setLastDefinedSpeed', v), () => demo.set({ lastDefinedSpeed: v }))}
          />
        );
      case 'volume':
        return (
          <VolumeControl
            volume={s.volume}
            muted={s.muted}
            setVolume={v => act(() => client.call('setVolume', v), () => demo.set({ volume: v }))}
            setMuted={m => act(() => client.call('setMuted', m), () => demo.set({ muted: m }))}
          />
        );
      case 'filter':
        return (
          <>
            <FilterToolButton
              active={s.filterToolActive}
              unavailable={s.filterUnavailable}
              onToggle={() => act(() => client.call('toggleFilterTool'), () => demo.set({ filterToolActive: !demo.snapshot.filterToolActive }))}
            />
            <FilterStrengthSlider
              strength={s.filterStrength}
              enabled={s.filterEnabled}
              unavailable={s.filterUnavailable}
              onSetStrength={v => act(() => client.call('setFilterStrength', v), () => demo.set({ filterStrength: v }))}
              onDisable={() => act(() => client.call('disableFilter'), () => demo.set({ filterEnabled: false }))}
              onEnable={v => act(() => client.call('enableFilter', v), () => demo.set({ filterEnabled: true, filterStrength: v }))}
            />
          </>
        );
      case 'buzzdetect':
        return (
          <BuzzdetectToggle
            enabled={s.buzzdetectEnabled}
            onToggle={() => act(() => client.call('toggleBuzzdetect'), () => demo.set({ buzzdetectEnabled: !demo.snapshot.buzzdetectEnabled }))}
          />
        );
      case 'subset':
        return (
          <SubsetToggle
            active={s.subsetActive}
            onToggle={() => act(() => client.call('toggleSubset'), () => demo.set({ subsetActive: !demo.snapshot.subsetActive }))}
          />
        );
      case 'isolate':
        return (
          <IsolateToggle
            active={s.isolateActive}
            onToggle={() => act(() => client.call('toggleIsolate'), () => demo.set({ isolateActive: !demo.snapshot.isolateActive }))}
          />
        );
      case 'spectrogram-settings-button':
        return (
          <SpectrogramSettingsButton
            open={s.spectrogramSettingsOpen}
            onToggle={() => act(() => client.call('toggleSpectrogramSettings'), () => demo.set({ spectrogramSettingsOpen: !demo.snapshot.spectrogramSettingsOpen }))}
          />
        );
      case 'spectrogram-settings':
        return (
          <div className="w-72">
            <SpectrogramSettingsPanel
              settings={s.spectrogramSettings}
              onChange={patch => act(
                () => client.call('setSpectrogramSettings', patch),
                () => demo.set({ spectrogramSettings: { ...demo.snapshot.spectrogramSettings, ...patch } }),
              )}
            />
          </div>
        );
      case 'file-panel-header': {
        const fp = s.filePanel ?? DEMO_FILE_PANEL;
        const setFp = (patch: Partial<typeof fp>) => demo.set({ filePanel: { ...fp, ...patch } });
        return (
          <FilePanelHeaderButtons
            shuffleMode={fp.shuffleMode}
            anyExpanded={fp.anyExpanded}
            expandAction={fp.expandAction}
            fileFilter={fp.fileFilter}
            showBuzzdetect={fp.hasBuzzdetect}
            buzzdetectFilter={fp.buzzdetectFilter}
            onToggleExpandCollapse={() => act(() => client.call('toggleFileExpandCollapse'), () => setFp(fp.expandAction === 'folders' ? { anyExpanded: true, expandAction: 'files' } : fp.expandAction === 'files' ? { expandAction: 'collapse' } : { anyExpanded: false, expandAction: 'folders' }))}
            onToggleFileFilter={() => act(() => client.call('toggleFileFilter'), () => setFp({ fileFilter: nextFileFilter(fp.fileFilter) }))}
            onToggleBuzzdetectFilter={() => act(() => client.call('toggleBuzzdetectFilter'), () => setFp({ buzzdetectFilter: nextFileFilter(fp.buzzdetectFilter) }))}
          />
        );
      }
      case 'file-panel':
        return <ExampleFilePanel />;
      case 'buzzdetect-panel':
        return <ExampleBuzzdetectPanel />;
      case 'find-label':
        return <ExampleFindLabel />;
      case 'debug':
        // The real modal chrome, minus the backdrop — same panel the app shows.
        // Live when a project is open (its actual diagnostics), demo otherwise.
        return (
          <div className="w-full h-[26rem] bg-slate-800 rounded-lg border border-slate-700 p-4">
            <DebugConsolePanel logs={s.debugLogs} />
          </div>
        );
      case 'tool-palette': {
        const tp = s.toolPalette ?? DEMO_PALETTE;
        const setTp = (patch: Partial<typeof tp>) => demo.set({ toolPalette: { ...tp, ...patch } });
        // The buttons that open a modal do it in the main window — there is no
        // modal to open in the guide, so with no project they do nothing.
        return (
          <div className="w-56 h-72 flex flex-col bg-slate-900 rounded border border-slate-700 overflow-hidden">
            <AnnotationToolsPanel
              collapsed={false}
              onToggleCollapsed={() => {}}
              annotationTools={tp.tools}
              activeToolKey={tp.activeToolKey}
              onToolActivate={key => act(() => client.call('activateTool', key), () => setTp({ activeToolKey: key }))}
              onSelectModeActivate={() => act(() => client.call('activateSelectMode'), () => setTp({ activeToolKey: null }))}
              onOpenSettings={() => act(() => client.call('openToolSettings'), () => {})}
              onOpenFindLabel={() => act(() => client.call('openFindLabel'), () => {})}
              knifeArmed={tp.knifeArmed}
              onToggleKnife={() => act(() => client.call('toggleKnife'), () => setTp({ knifeArmed: !tp.knifeArmed }))}
              onEditTool={i => act(() => client.call('editTool', i), () => {})}
              onRequestDeleteTool={i => act(() => client.call('requestDeleteTool', i), () => {})}
              playingExampleToolId={tp.playingExampleToolId}
              onPlayExample={tool => act(() => client.call('playExample', tool.id), () => {})}
              onShowExamples={i => act(() => client.call('showExamples', i), () => {})}
            />
          </div>
        );
      }
    }
  };

  return (
    <Frame mode={connected ? 'live' : EXAMPLE_ONLY.has(id) ? 'example' : 'demo'} wide={WIDE.has(id)}>
      {body()}
    </Frame>
  );
}
