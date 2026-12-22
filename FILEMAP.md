# Codebase map

Quick reference for agents. One phrase per file.

## Entrypoints
- `AnnotationWindow.tsx` — project window orchestrator; wires together state and the hooks below (persistence, sync, playback, tools, navigation, scans, find, editing commands), owns top-level layout. Keyed on project id, so state initialises from the project
- `SingleFileWindow.tsx` — lean viewer for one file opened without a project; buzzdetect results are imported by hand (header button) and drive the neuron palette, panel and subset through the same hooks as AnnotationWindow
- `App.tsx` — top-level router: launch screen → project selection → AnnotationWindow
- `index.tsx` / `main.tsx` — Vite/React mount point

## Toolbar & panels
- `components/Toolbar.tsx` — composes the shared controls below into the strip above the spectrogram
- `components/FileTree.tsx` — left-side file browser with context menus and shuffle/filter
- `components/HelpHighlightHost.tsx` — draws the ghost highlight over a real control when the guide window asks for it
- `components/AnnotationToolsPanel.tsx` — annotation tool palette (add/edit/reorder tools)
- `components/FindLabelPanel.tsx` — right-hand Find & Rename dock: label search (exact/partial/regex), matched-label chips, prev/next match navigation, bulk rename
- `components/ToolCell.tsx` — compact tool button used inside the annotation tools panel
- `components/RepairProjectModal.tsx` — modal to re-point a project at a moved media directory
- `components/ReleaseNotesModal.tsx` — launch-screen "View changes" modal; fetches the live GitHub release body and renders it via `utils/releaseNotes.ts`
- `components/MessageDialog.tsx` — modal with a title, message and one dismiss button (import errors)
- `components/DebugConsole.tsx` — collapsible overlay listing debug logs (video/decode diagnostics) with copy-all
- `hooks/useDebugLog.ts` — the debug log both windows keep: buffered, flushed to state at most once a second, capped
- `components/BuzzdetectPanel.tsx` — line graph of buzzdetect activations docked below the spectrogram; shares its time→pixel transform
- `components/NeuronPalette.tsx` — sidebar list of every neuron (color dot toggles plotting; unplotted ones sort to the bottom) and the graph-wide settings (series, bin width, Y range, subset buffer + readout)
- `components/DirectoryField.tsx` — shared directory picker (label/input/browse/resolve/portability/existence) used by both project modals
- `components/CollapsibleSection.tsx` — small disclosure section (chevron + title) for optional form fields
- `components/FilenameTimeFields.tsx` / `BuzzdetectReadingFields.tsx` — filename-timestamp and buzzdetect-reading fields, shared by project settings and the app settings' Single File tab
- `components/ApplicationSettingsFields.tsx` / `SingleFileSettingsFields.tsx` — the app settings' Application and Single File tabs (inside ProjectSettingsModal); persist immediately via useAppSettings
- `components/AnnotatorNameField.tsx` / `DateTimeFormatField.tsx` — app-wide annotator name and datetime style, bound to useAppSettings
- `components/ProjectHeader.tsx` — the project window's header (back, refresh, name/settings, sync, debug, help)
- `components/ProjectOpeningView.tsx` — stand-in for the project window while an open is in progress (header + spinner); shown by App over the launch screen so a slow drive doesn't leave the click looking dead
- `components/SyncControls.tsx` — header sync button, commit-message popover, repo-page context menu
- `components/SyncToast.tsx` — post-sync summary / error toast, including the cleared-tracks confirmation
- `components/ToolModals.tsx` — the annotation-tool modals (settings, edit, create, example library, delete)
- `components/TransportToolbar.tsx` — Toolbar wired to usePlaybackTransport + useBandPassFilter; used by both windows
- `components/VideoSection.tsx` — video pane, its collapsed bar and the split handle; used by both windows
- `components/TrackColumn.tsx` — the column right of the sidebar (video, toolbar, spectrogram, buzzdetect results); owns the pop-out layout: popped panels leave, the rest stretch into the space, a bottom bar pops them back. Used by both windows
- `components/SubsetEmptyNotice.tsx` — notice over the spectrogram when a buzzdetect subset keeps no audio; shows the cutting values as editable fields, with a button to turn the subset off. Used by both windows
- `components/PopoutPortal.tsx` — renders children into a `window.open` window (React portal, so state stays shared) with a pop-in header; Rust side is `build_main_window`'s `on_new_window` in `commands/window.rs`
- `components/PopOutButton.tsx` — the corner button that pops a panel out
- `components/buzzdetect/BuzzdetectGraphSettings.tsx` — the graph-wide buzzdetect settings block; in the neuron palette, or in the results panel's popout
- `components/buzzdetect/SubsetInputs.tsx` — the Subset at and Min detection rate fields, shared by the palette, graph settings and the empty-subset notice
- `components/buzzdetect/BuzzdetectViews.tsx` — neuron palette and activations panel wired to useBuzzdetect + useSubsetTimeline; used by both windows
- `components/buzzdetect/stripPainter.ts` — canvas painter for the buzzdetect panel's strip
- `components/buzzdetect/AnalyzeControls.tsx` — the panel's Analyze this file button, Auto-analyze checkbox and run progress bar
- `components/buzzdetect/BuzzdetectAnalysisFields.tsx` — the Analysis settings block (model, classes, gain, GPU, precision, priority); shared by the project's buzzdetect tab and the Single File settings
- `components/buzzdetect/BuzzdetectAppField.tsx` — the buzzdetect app path, in Application Settings
- `components/BuzzdetectSettingsFields.tsx` — the buzzdetect settings tab (results directory, and the Analysis settings block locked to the folder's manifest); used by Project Settings and Create Project
- `components/spectrogram/canvasPainters.ts` / `overlayPainter.ts` — spectrogram gutter/ticks/joins and overlay drawing, shared with ExampleSpectrogram
- `components/ConfirmDialog.tsx` — titled dialog with a message and a row of actions; MessageDialog and the delete/import/relink prompts build on it
- `components/ModalBackdrop.tsx` — modal backdrop with Escape and outside-click dismissal on the shared Escape stack
- `components/FileRow.tsx` / `FileTreeScrollbar.tsx` / `PinnedBreadcrumb.tsx` — FileTree's row, custom scrollbar, and the pinned row naming the folders above the topmost visible row

## Help guide (its own window — `index.html?window=help`)
- `components/help/guide.ts` — the guide's page tree: parts → pages → blocks, plus nav/search derivations (keep in sync with behavior changes)
- `components/help/HelpWindow.tsx` — two-column shell: nav and page body; owns session browsing history (back/forward buttons and `Alt+←`/`Alt+→`) so a cross-reference or nav-rail click can be undone
- `components/help/HelpNav.tsx` — nested collapsible section tree with search filter
- `components/help/HelpContent.tsx` — renders a page's blocks through `renderInlineMarkdown`
- `components/help/LiveControls.tsx` — embeds the real controls in the guide, driving the open project (or local demo state when none is open, or when that control's panel doesn't exist in the host window)
- `components/help/ExamplePanels.tsx` — panels and modals rendered against the example project (too big / too window-bound to mirror)
- `utils/demoProject.ts` — fixture project the guide's example panels render against
- `components/HelpAnchor.tsx` — a term that ghosts a real control on hover (`target`) and/or is a clickable cross-reference to another guide page (`page`): light background + superscript icon, plus a delayed `HelpPreviewCard` of the target page
- `components/HelpPreviewCard.tsx` — the cross-reference hover preview, styled like a shrunken guide page (title + opening blurb) rather than a generic tooltip
- `components/HighlightOverlay.tsx` — shared ghost-overlay renderer; `HelpHighlightHost` drives it from the cross-window broadcast, `HelpWindow` drives it from local hover state (so the guide's own embedded chip highlights too)
- `utils/helpChannel.ts` — BroadcastChannel bridging the guide window and the main window (highlight / navigate)
- `utils/liveBridge.ts` — BroadcastChannel mirroring toolbar state to the guide and control actions back (`useLiveHost` / `useLiveClient`)
- `copy/help.ts` — all guide prose, keyed `help.<page>.<block>`

## Toolbar controls (shared by the toolbar and the guide's live copies)
- `components/controls/TransportButtons.tsx` — start/prev/play/next/end plus the playhead lock
- `components/controls/TimeReadout.tsx` — running playhead time, click-to-type, Seconds/HMS toggle
- `components/controls/SelectionTimeFields.tsx` — the from/to/dur trio
- `components/controls/PlaybackSpeedControl.tsx` — speed readout, wheel-to-nudge, 1× toggle
- `components/controls/FilterControls.tsx` — band-pass tool button and dry/wet strength slider
- `components/controls/ToolbarToggles.tsx` — buzzdetect panel toggle and spectrogram-settings gear
- `components/controls/SpectrogramSettingsPanel.tsx` — the settings popover body (level range, frequency, FFT)
- `components/controls/FilePanelHeaderButtons.tsx` — expand/collapse, refresh, file filter, shuffle
- `components/VolumeControl.tsx` — volume slider with 2× gain boost and mute
- `components/AnnotationToolsPanel.tsx` — the tool palette; already pure, so the guide embeds it directly

## Video
- `components/VideoPane.tsx` — video container; positions VideoPlayer and VideoZoomLayer
- `components/VideoZoomLayer.tsx` — marquee-zoom overlay and pan viewfinder UI
- `components/VideoPlayer.tsx` — presentational `<video>` element (Fast / Mixed-without-selection); transport driven externally by VideoElementEngine
- `components/CanvasVideoPlayer.tsx` — frame-accurate canvas renderer driven by VideoFrameSource (Accurate / Mixed-with-selection); draws the cached frame ≤ current media time
- `utils/VideoElementEngine.ts` — playback transport backed by a `<video>` element playing its own audio (Fast mode); mirrors the AudioEngine interface
- `utils/VideoFrameSource.ts` — frame-accurate decoder (WebCodecs) and frame cache for the canvas path; reads only the sample table up front, then each decode's frame bytes on demand
- `utils/videoFrameRenderer.ts` — puts a VideoFrame on a canvas (main view and minimap); measures once and uses WebGL (raw NV12/I420 planes, shader conversion) where 2D drawImage converts in software, as on WebKitGTK
- `utils/decoderWarmup.ts` (+ `decoderWarmup.worker.ts`) — touches WebCodecs from a worker at window mount, so the first video open doesn't freeze the main thread loading GStreamer (~1.6 s on Linux)
- `utils/mp4Boxes.ts` — byte-level MP4 helpers for that: top-level box scan (find `moov` without loading the file), read batching, segment merging
- `utils/videoZoom.ts` — zoom math: where the picture sits in the pane, marquee → viewport, pan clamping

## Audio / spectrogram
- `components/Spectrogram.tsx` — thin spectrogram orchestrator; delegates tile rendering to useChunkRenderer, pointer/selection logic to useSpectrogramInteraction, and overlays to the spectrogram/ leaf components
- `components/spectrogram/SelectionHandles.tsx` — selection rectangle and its drag handles overlay (a scroll-transform layer)
- `components/spectrogram/FilterHandles.tsx` — band-pass filter band and its drag handles overlay
- `components/spectrogram/AnnotationOverlay.tsx` — annotation boxes, labels, and text-input editing overlay; laid out in content pixels and scrolled by transform, not by React
- `components/spectrogram/FrequencyAxisInputs.tsx` — the min/max frequency number boxes docked on the Y-axis gutter (clamp logic in `utils/audioProcessing.ts` `clampFreqRange`)
- `src-tauri/src/audio/decoder.rs` — PCM decoder with seek-margin logic (canonical sample-accuracy contract); dispatches to `ffmpeg_stream` for formats symphonia can't decode
- `src-tauri/src/audio/ffmpeg_stream.rs` — fallback decode backend for `.wma` (no Rust decoder exists), shells out to a system ffmpeg/ffprobe binary rather than linking libavcodec
- `src-tauri/src/audio/fft.rs` — FFT / spectrogram chunk computation
- `src-tauri/src/audio/stream_pool.rs` — reuses open decoder streams across chunk and playback requests so repeated seeks into a long file dont rescan the container
- `src-tauri/src/audio/mod.rs` — audio module exports
- `utils/AudioEngine.ts` — thin Web Audio playback engine; delegates time-stretch to TimeStretchEngine, PCM caching to PcmCache, and filtering to BandPassFilterGraph
- `utils/audioProcessing.ts` — band-pass filter construction and group-delay compensation
- `utils/TimeStretchEngine.ts` — pitch-preserving time-stretch for AudioEngine; picks between the two stretch engines by speed
- `utils/PcmCache.ts` — LRU cache of decoded PCM ranges for instant selection replay (bypasses Rust IPC on hit)
- `utils/pcm.ts` — interleaved→planar split for PCM chunks, shared by AudioEngine and PcmCache
- `utils/BandPassFilterGraph.ts` — persistent Butterworth band-pass filter graph plus async group-delay measurement
- `utils/PhaseVocoder.ts` — phase vocoder for time-stretching (slow-down playback)
- `utils/rafTicker.ts` — shared requestAnimationFrame scheduler; owns the rAF handle for the playback engines' tick loops
- `utils/playheadLine.ts` — the playhead as a transform-moved element (spectrogram and buzzdetect panel), so a playback tick repaints no canvas
- `utils/scrollSyncHub.ts` — per-frame scroll broadcast that keeps the HTML overlay layers on the same clock as the canvas draws
- `utils/selectionExtend.ts` — the anchor/edge gesture math behind Shift+arrow selections
- `utils/arrowScrub.ts` — arrow-key movement math: the coarse 10%-of-window step and the held-key acceleration ramp
- `utils/subsetTimeline.ts` — piecewise display-time <-> source-time map used by subset mode; identity when no subset is active
- `utils/buzzdetectSubset.ts` — derives the subset timeline from buzzdetect activations, and re-expresses the activations on it
- `utils/buzzdetectStats.ts` — what a subset came to (kept seconds, regions, frames), for the palette's readout
- `utils/buzzdetectRates.ts` — detection-rate Y-axis extents: each neuron's file-wide peak rate at a bin width, and a round axis ceiling
- `utils/buzzdetectManifest.ts` — reads suggested thresholds from a results folder's `buzzdetect_manifest.json` and prefills unset Detection at values
- `utils/buzzdetectAnalysis.ts` — analysis settings vs. a folder's manifest lock, what blocks a run, and a run's progress
- `utils/binIndex.ts` — index lookups over buzzdetect frame starts; frame extent (`frameLength`) and frame spacing (`frameHop`) are separate and never interchangeable
- `utils/multiAnnotationEdit.ts` — Shift-multi-select math: one shared delta clamped against every member (move / edge resize) and the common-duration / set-duration helpers
- `utils/annotationProjection.ts` — projects annotations onto the display axis and reconciles edits back to source time
- `MultiTierSpectrogramCache.ts` — in-memory multi-tier cache of decoded spectrogram chunks, with LRU eviction and a bounded fetch queue

## IPC layer
- `utils/tauriCommands.ts` — typed wrappers for all general Tauri `invoke()` calls
- `utils/projectCommands.ts` — typed wrappers for project/annotation-specific Tauri commands

## Rust commands
- `src-tauri/src/commands/filesystem.rs` — file listing, reveal-in-finder, directory ops
- `src-tauri/src/commands/archive.rs` — extracts .zip/.tar/.tar.gz archives for "Open Project > From Archive", resolving the same extraction-target path the frontend previews
- `src-tauri/src/commands/projects.rs` — project CRUD and annotation read/write
- `src-tauri/src/commands/audio.rs` — spectrogram decode and PCM range commands
- `src-tauri/src/commands/media_protocol.rs` — the `media://` scheme: serves byte ranges of media files from a background thread (asset:// reads on the main thread)
- `src-tauri/src/commands/video_server.rs` — Linux-only loopback HTTP server for the `<video>` element
- `src-tauri/src/commands/buzzdetect.rs` — parses `{ident}_buzzdetect.csv` activations, or one CSV picked by path (`read_buzzdetect_file`); CSV only, bin width inferred, frame length from the folder's manifest
- `src-tauri/src/commands/buzzdetect_engine.rs` — finds a buzzdetect install's engine (app bundle, install folder or repo clone), lists its models, and starts/stops a one-file run (`--only`), streaming its progress
- `src-tauri/src/commands/shared.rs` — cross-module helpers: audio/video extension tables, `atomic_write`, recursive `walk_files`
- `src-tauri/src/commands/git_sync/mod.rs` — annotation sync to a remote git repo via embedded libgit2 (no system git required); module entry/exports
- `src-tauri/src/commands/git_sync/auth.rs` — credentials and auth-error classification for remote git operations
- `src-tauri/src/commands/git_sync/remote.rs` — fetch/push against the remote plus remote-tracking lookups
- `src-tauri/src/commands/git_sync/merge.rs` — three-way merge of the remote tracking branch into HEAD with conflict resolution
- `src-tauri/src/commands/git_sync/annotate.rs` — annotation set-merge (conflict-free model) and tree-diff change summaries
- `src-tauri/src/commands/git_sync/repo.rs` — repo setup (open/init, branch, gitignore), staging/commit, and local/remote status checks
- `src-tauri/src/commands/window.rs` — window bounds and secondary-window (help guide, sync guide, copy editor) commands; also `PendingOpenFile` state for OS "Open With" launches
- `src-tauri/src/lib.rs` — registers all commands in `invoke_handler!`; handles OS file-association launches (single-instance relaunch forwarding, `RunEvent::Opened` on macOS, cold-start argv on Windows/Linux)

## Hooks
- `hooks/useActivationStack.ts` — tracks which overlay/tool is currently "active" (focus stack)
- `hooks/useHotkeys.ts` — global keyboard shortcut dispatcher
- `hooks/useProjects.ts` — project list load/save logic
- `hooks/useExamplePlayer.ts` — plays annotation-tool example clips
- `hooks/useAnnotationHistory.ts` — undo/redo snapshot stack for annotations
- `hooks/usePanelLayout.ts` — split-ratio / panel-width layout state and drag resizing
- `hooks/useCollapsibleSidebar.ts` — width + drag-to-collapse for a docked side panel (the file panel, the guide's section rail, the find dock)
- `hooks/useDebouncedValue.ts` — a value as of when it last held still; keeps expensive work off the typing path
- `hooks/useBandPassFilter.ts` — band-pass filter tool state and draw/apply wiring
- `hooks/useBuzzdetectEngine.ts` — the buzzdetect install in use, its models, and a results folder's manifest
- `hooks/useBuzzdetectRun.ts` — runs buzzdetect on the open track (on request or auto-analysis), with progress and stop
- `hooks/useBuzzdetect.ts` — buzzdetect panel state plus the load effect; source is a results dir + ident (project) or one picked CSV (single-file mode)
- `hooks/useSubsetTimeline.ts` — subset criteria, the timeline they cut, and everything read off it (display duration, effective video mode, kept ranges); shared by both windows
- `hooks/useSubsetSync.ts` — keeps the chunk cache and the playback engine on the subset's axis (cache installer, timeline-swap effect, video draw clock)
- `hooks/useProjectPersistence.ts` — debounced persistence of project settings/preferences
- `hooks/useSyncManagement.ts` — git-sync status polling and sync/commit actions
- `hooks/useChunkRenderer.ts` — draws cached spectrogram tiles to the canvas as the viewport moves
- `hooks/useChunkCacheVersion.ts` — chunk-cache version counter, coalesced to one React update per animation frame
- `hooks/useScrollTransformLayer.ts` — makes one HTML overlay layer scroll by transform on the rAF clock (subscribes to the scroll-sync hub)
- `hooks/useAnnotationTools.ts` — annotation tool CRUD, hotkey map, and example import
- `hooks/useImportAnnotations.ts` — imports Audacity/annotation files into the current track
- `hooks/useSpectrogramInteraction.ts` — spectrogram pointer logic: selection, annotation drag/create, filter draw
- `hooks/usePlaybackTransport.ts` — selects/owns the active playback transport (audio vs video engine)
- `hooks/useArrowKeys.ts` — all arrow-key playhead movement: coarse scrub, held-key fine ramp, Shift extend; registered by both windows
- `hooks/useShiftSweep.ts` — hold Shift during playback to sweep out a selection behind the playhead; releases into a real selection
- `hooks/useFileNavigation.ts` — next/prev/shuffle track navigation
- `hooks/useVideoFrameSource.ts` — opens and tears down the VideoFrameSource for the active track/mode
- `hooks/useAnnotationLoad.ts` — loads annotations for a track and resets history
- `hooks/useOsOpenFile.ts` — routes an OS "Open With SeeNote" launch (file-association cold start, or a relaunch forwarded from a second instance) into the app
- `hooks/useProjectScans.ts` — media / annotation / buzzdetect directory scans and which tracks have results
- `hooks/useFindLabel.ts` — Find & Rename dock state, rename handlers, and Go-to-match (opening the match's track first)
- `hooks/useAnnotationCommands.ts` — annotation editing commands: tool activation and relabelling, Mod+A/Enter/Delete, copy-paste, bind-to-hotkey, keyboard/toolbar resize
- `hooks/useSelectionControl.ts` — the one setter for the selection (activation stack, frame pin, bounded stop); both windows
- `hooks/useExportSelection.ts` — export the selection's audio to a file; both windows
- `hooks/useTrackLoader.ts` — load a file into the engine and bring the view onto it (sample rate, zoom, chunk cache); both windows
- `hooks/useWindowLiveHost.ts` — publishes a window's toolbar state to the help guide and accepts its control input; both windows
- `hooks/usePopouts.ts` — which panels are popped out (in memory only)
- `hooks/useEscapeKey.ts` — Escape stack for modals and menus (innermost closes first)
- `hooks/useSpectrogramZoomPan.ts` / `useAnnotationJumps.ts` — Spectrogram's wheel zoom/pan and prev/next-annotation jumps
- `components/VirtualRows.tsx` — FileTree's row list, keeping only rows near the view in the page; `utils/fileTreeRows.ts` has the row heights and works out where each row sits
- `hooks/useScrollSync.ts` — re-runs a sync callback on scroll/resize (once per frame) for widgets that mirror a scroller (FileTree's scrollbar and breadcrumb)
- `hooks/useDirtyFrame.ts` — on-demand canvas painting: mark a dirty flag, get one animation frame. Use it instead of an endless rAF loop
- `hooks/useFlushableDebounce.ts` — debounced callback that can be flushed on demand (exit, track switch)
- `hooks/useAppSettings.ts` — shared in-memory store for `app_settings.json` (load once, serialized whole-file writes)
- `hooks/useTrackWallClock.ts` — a track's filename start time, the time unit in force, and the datetime style; used by both windows
- `hooks/useRecentFiles.ts` — single-file history (`files.json`), including each file's remembered buzzdetect CSV
- `hooks/useDraftField.ts` / `useProjectForm.ts` — draft-then-commit input state; project create/settings form state

## Profiling
- `perf/` — `npm run perf` drives the real app through scripted scenarios and reports CPU, memory, renders and canvas work; see `perf/README.md`

## Shared types & constants
- `types.ts` — all shared TypeScript types (Project, Annotation, AnnotationTool, etc.)
- `constants.ts` — supported file extensions, default values, keybinding constants
- `utils/exitFlush.ts` — pending debounced writes to flush before the window closes, plus the annotation write queue
- `utils/annotationIoGate.ts` — tracks pending sync/reload work so the autosave and track switches wait for it
- `utils/projectForm.ts` — project form values ↔ ProjectSettings, plus required-field checks
- `utils/appSettings.ts` — resolving app-wide settings against legacy per-project values; single-file settings merge
- `utils/fileTreeBuild.ts` — builds FileTree's folder tree from flat path lists
- `utils/windowRegistry.ts` — the windows the UI is drawn into (main + popouts); `addWindowListener` attaches a global listener to all of them. Use it, not `window.addEventListener`, for anything that must hear a popped-out panel (hotkeys, drags, click-outside); `requestFrame` is the matching `requestAnimationFrame`, for drawing that must continue while the main window is covered
- `utils/dragSession.ts` — window-level mousemove/mouseup drag session with cancel
- `utils/frameRequest.ts` — coalesces many calls into one animation frame
- `utils/memoWithHandlers.ts` — `React.memo` that ignores new identities of `on*`/`set*` function props; use it for panels whose parent passes inline callbacks
- `utils/binarySearch.ts` — first index satisfying a monotonic predicate
- `utils/dirDialogs.ts` — directory picker that opens near an existing path
- `utils/videoUrl.ts` — the URL a `<video>` element plays a file from (`media://` on macOS/Windows, local HTTP loopback on Linux)
- `utils/spectrogramPixels.ts` — spectrogram colormap LUT and chunk drawing
- `utils/previewLayer.ts` — the stacking layer an annotation being drawn would land on
- `utils/audio/playbackClock.ts` — effective playback rate under time-stretch
- `utils/audio/AudioClockDiagnostics.ts` — output-latency and clock-drift logging for AudioEngine

## Time display
- `utils/timeAxis.ts` — tick-spacing cascade and elapsed-time ruler label formatting/parsing
- `utils/filenameTime.ts` — parses/renders the timestamp embedded in media filenames from a project pattern like `YYMMDD_HHMM`
- `utils/datetimeDisplay.ts` — wall-clock rendering of track times: readouts, ruler tick alignment and labels, datetime input parsing
- `utils/numberFormat.ts` — cached `Intl.NumberFormat`s for the ruler labels and time readout, which format per frame
