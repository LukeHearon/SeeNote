# Profiling SeeNote

`npm run perf` launches the real app against a generated project, drives it
through a list of scenarios (idle, playback, hovering, panning, zooming,
dragging, switching tracks, the guide, video) and prints what each one cost.

```
npm run perf                                   # everything; the first run also builds the app
npm run perf -- --only idle,play               # only scenarios whose name contains these
npm run perf -- --label before                 # save as local/perf/before.json
npm run perf -- --skip-build --compare before  # reuse the frontend build, print the change
npm run perf -- --no-profile                   # no JS profiler: truer CPU figures, no function list
npm run perf -- --rebuild-app                  # after changing src-tauri
```

Keep the app's window visible and leave the mouse alone while it runs: a hidden
window gets no animation frames. Compare runs from the same machine only, with
nothing else busy on it.

## How it works

- `run.mjs` builds an unminified frontend and an optimized Rust binary that loads
  it from a local server. The binary has its own app identifier, so it never
  touches your real settings or project list. Everything it writes is under
  `local/perf` and `src-tauri/target/perf`.
- `agent.js` is injected ahead of the app. It counts frames, React renders by
  component, canvas operations, IPC calls and layout reads, and dispatches the
  mouse and keyboard events. It uses only standard web APIs.
- `fixture.mjs` makes the project: an hour of audio with 600 annotations and
  buzzdetect results, six short tracks, 1,500 stub files, and a video if `ffmpeg`
  is on the PATH.
- `scenarios.mjs` is the list of things to do. Add one there.

## Reading the output

Counts (React commits, canvas operations, IPC calls) barely move between runs, so
trust them first. CPU percentages are of one core and vary by a few points.
On an idle screen every count should be close to zero. During playback React
should render nothing: the playhead and the time readout move without it.

JS CPU profiles, heap size and layout counts need the DevTools protocol, which
only the Windows webview exposes. The macOS and Linux runs print everything else.
