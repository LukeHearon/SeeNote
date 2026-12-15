# CLAUDE.md

SeeNote is a Tauri v2 + React/TypeScript desktop app for annotating audio/video files to build ML training datasets.

There is no `src/` directory — frontend TS/TSX lives at the repo root and in `components/`, `utils/`, `hooks/`, `copy/`. Don't prefix searches with `src/`.

For domain terms (Track, Annotation Tool, Selection, Ident, etc.), see [`TERMS.md`](TERMS.md). For a quick codebase map, see [`FILEMAP.md`](FILEMAP.md).


## No duplicated logic

When a second place needs logic that already exists, extract it into a shared component, hook, utility or Rust module and have both call it, instead of writing a second copy.

## Non-obvious constraints

- **Keep the help guide current**: when a user-facing behavior or hotkey changes, update the relevant page in the same change. Prose lives in `copy/help.ts` (keyed `help.<page>.<block>`); page structure lives in `components/help/guide.ts`; the shortcut map lives in `components/KeyboardShortcutsView.tsx`. The guide runs in its own window — see the "Help guide" section of `FILEMAP.md`.
- **Toolbar controls are shared with the guide**: everything in `components/controls/` is rendered both by `Toolbar.tsx` and, live, by the guide (`components/help/LiveControls.tsx`). Keep them pure — state in, callbacks out, no project or engine access — and when adding a control prop, add the matching field to `LiveSnapshot` / `LiveHandlers` in `utils/liveBridge.ts` and wire it in both `AnnotationWindow` and `SingleFileWindow`.

## Tests

- Frontend (vitest, node env): `npm test`. Specs live in `tests/**/*.test.ts` and target pure functions in `utils/` and `MultiTierSpectrogramCache.ts`. `tests/setup.ts` mocks `@tauri-apps/api/core` so modules that call `invoke()` at construction time don't blow up.
- Rust: `cargo test --manifest-path src-tauri/Cargo.toml`. Unit tests live alongside the modules they cover (`audio/decoder.rs`, `audio/fft.rs`, `commands/filesystem.rs`). One test in `decoder.rs` (`chunked_matches_oneshot`) is `#[ignore]`d — it needs a real fixture at `local/test.mp3`.
- When adding new pure functions to `utils/`, add a corresponding test. When touching sample/time/pixel math, FFT layout, path resolution, or annotation export, run the suite — those tests pin the cornerstone time-axis-synchrony invariant and the portable-project path contract.

## Releasing a new version

Ask the user to confirm, then run `scripts/release.sh <x.y.z> [notes.md]` from `development`. It runs the tests, fast-forwards `main`, bumps and tags the version, pushes, and merges the bump back into `development`. With a notes file, it also creates the draft release with those notes.

## Commit workflow

After completing any task that modifies files, create a git commit. How much ceremony first depends on the branch:

- **`development` and worktree branches** — commit at will. Finish the change, run `npx tsc --noEmit` and `npm test`, then commit. Don't stop to ask; these commits are cheap and reversible.
- **`main`** — **edit → ask user to verify → wait for confirmation → commit.** Never commit to `main` proactively.

The `local/` directory is gitignored; never stage files from it.
