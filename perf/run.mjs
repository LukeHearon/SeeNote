// Profile the running app. `node perf/run.mjs --help` for options; see perf/README.md.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFixture } from './fixture.mjs';
import { PORT, selfTimes, startHarness } from './harness.mjs';
import { scenarios } from './scenarios.mjs';

const perfDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(perfDir, '..');
const work = join(root, 'local', 'perf');
const dist = join(work, 'dist');
const binary = join(root, 'src-tauri', 'target', 'perf', 'release', process.platform === 'win32' ? 'seenote.exe' : 'seenote');
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args[i + 1] ?? ''; };
const flag = name => args.includes(`--${name}`);

if (flag('help')) {
  console.log(`node perf/run.mjs [options]
  --only <text>      run only scenarios whose name contains text (comma-separated for several)
  --label <name>     name for the saved results (local/perf/<name>.json); default "latest"
  --compare <name>   print the change against a saved run
  --no-profile       skip the JS profiler, whose own sampling adds a few % CPU
  --skip-build       reuse the last frontend build
  --rebuild-app      rebuild the Rust binary (needed after changing src-tauri)`);
  process.exit(0);
}

function sh(cmd, cmdArgs, env = {}) {
  const r = spawnSync(cmd, cmdArgs, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, ...env }, shell: process.platform === 'win32' && cmd === 'npx' });
  if (r.status !== 0) throw new Error(`${cmd} ${cmdArgs.join(' ')} failed`);
}

mkdirSync(work, { recursive: true });
if (!existsSync(binary) || flag('rebuild-app')) {
  // An optimized binary without Tauri's custom-protocol feature loads its UI
  // from devUrl, which is the harness's server. Its own identifier keeps it off
  // the real app's settings, project list and single-instance lock.
  console.log('Building the app (slow the first time)...');
  sh('cargo', ['build', '--release', '--manifest-path', 'src-tauri/Cargo.toml', '--target-dir', 'src-tauri/target/perf'], {
    TAURI_CONFIG: JSON.stringify({ identifier: 'com.seenote.perf', productName: 'SeeNotePerf', build: { devUrl: `http://localhost:${PORT}` } }),
  });
}
if (!flag('skip-build') || !existsSync(dist)) sh('npx', ['vite', 'build', '--minify', 'false', '--outDir', 'local/perf/dist', '--emptyOutDir', '--logLevel', 'error']);

const fixture = buildFixture(join(work, 'project'));

const only = opt('only')?.split(',').map(s => s.trim());
const chosen = new Set(scenarios.filter(s => !only || only.some(o => s.name.includes(o))).flatMap(s => [s.name, s.needs]));
const label = opt('label') || 'latest';
const results = {};
const h = await startHarness({ dist, binary, perfDir });
try {
  await h.run(`
    const { invoke } = window.__TAURI_INTERNALS__;
    const dir = await invoke('get_app_data_dir');
    await invoke('save_projects', { projectsFile: dir + '/.projects/projects.json', projects: [{ id: 'perf', project_dir: ${JSON.stringify(fixture.root.replaceAll('\\', '/'))}, last_opened: '2026-01-01T00:00:00Z', name: 'Perf fixture' }] });
    setTimeout(() => location.reload(), 100);`);
  await new Promise(r => setTimeout(r, 1500));
  const openMs = await h.run(`
    const row = await p.waitFor(() => p.byText('Perf fixture'), 20000, 'launch screen');
    const t0 = performance.now(); p.click(row);
    await p.waitFor(() => document.querySelectorAll('.annotation-item').length > 0, 30000, 'annotations');
    return performance.now() - t0;`);
  console.log(`project open to annotations on screen: ${openMs.toFixed(0)} ms`);
  await h.run(`await p.sleep(6000);`);

  for (const s of scenarios) {
    if (!chosen.has(s.name)) continue;
    if (s.video && !fixture.hasVideo) { console.log(`${s.name}: skipped (no ffmpeg to make a video)`); continue; }
    try {
      if (s.setup) await h.run(s.setup);
      const heap = async () => { await h.cdp.send('HeapProfiler.collectGarbage'); return (await h.cdp.metrics()).JSHeapUsedSize / 1048576; };
      const heap0 = h.cdp && s.leakCheck ? await heap() : null;
      const cpu0 = await h.cpu();
      const m0 = await h.cdp?.metrics();
      if (h.cdp && !flag('no-profile')) await h.cdp.send('Profiler.start');
      const page = await h.run(`p.start(); const t0 = performance.now(); try { ${s.body} } catch (e) { p.stop(); throw e; }
        await p.sleep(Math.max(0, ${s.sec * 1000} - (performance.now() - t0))); return p.stop();`, { timeout: s.sec * 1000 + 60000 });
      const prof = h.cdp && !flag('no-profile') ? await h.cdp.send('Profiler.stop') : null;
      const m1 = await h.cdp?.metrics();
      const cpu1 = await h.cpu();
      if (s.after) await h.run(s.after);
      const wall = cpu1.at - cpu0.at;
      const cpu = Object.fromEntries(Object.entries(cpu1.roles).map(([k, v]) => [k, +(100 * (v.cpu - (cpu0.roles[k]?.cpu ?? 0)) / wall).toFixed(1)]));
      const mb = Object.fromEntries(Object.entries(cpu1.roles).map(([k, v]) => [k, Math.round(v.mb)]));
      const r = results[s.name] = { cpu, mb, ...page };
      if (m1) Object.assign(r, {
        jsMs: Math.round(1000 * (m1.ScriptDuration - m0.ScriptDuration)), styleMs: Math.round(1000 * (m1.RecalcStyleDuration - m0.RecalcStyleDuration)),
        layoutMs: Math.round(1000 * (m1.LayoutDuration - m0.LayoutDuration)), layouts: m1.LayoutCount - m0.LayoutCount, styles: m1.RecalcStyleCount - m0.RecalcStyleCount,
        nodes: m1.Nodes, listeners: m1.JSEventListeners, heapMb: +(m1.JSHeapUsedSize / 1048576).toFixed(1),
        selfMs: prof && selfTimes(prof.profile).slice(0, 25).map(([k, v]) => [k, +v.toFixed(1)]),
      });
      if (heap0 !== null) r.heapGrowthMb = +((await heap()) - heap0).toFixed(1);
      if (s.closeGuide) await h.run(`await window.__TAURI_INTERNALS__.invoke('close_help_window');`);
      print(s.name, r);
    } catch (e) { console.log(`\n## ${s.name}\n  FAILED: ${e.message.split('\n')[0]}`); results[s.name] = { error: e.message }; }
  }
  const errors = await h.run('return p.errors;');
  if (errors.length) console.log(`\npage errors:\n  ${[...new Set(errors)].join('\n  ')}`);
} finally { await h.close(); }

writeFileSync(join(work, `${label}.json`), JSON.stringify(results, null, 1));
console.log(`\nsaved local/perf/${label}.json`);

if (opt('compare')) {
  const before = JSON.parse(readFileSync(join(work, `${opt('compare')}.json`), 'utf8'));
  const total = r => Object.values(r.cpu).reduce((a, b) => a + b, 0);
  console.log(`\n${'scenario'.padEnd(34)}${'cpu %'.padStart(16)}${'js ms'.padStart(14)}${'commits'.padStart(14)}${'frames'.padStart(12)}`);
  for (const [k, a] of Object.entries(results)) {
    const b = before[k];
    if (!b || a.error || b.error) continue;
    const pair = (x, y) => `${Math.round(x ?? 0)} > ${Math.round(y ?? 0)}`;
    console.log(k.padEnd(34) + pair(total(b), total(a)).padStart(16) + pair(b.jsMs, a.jsMs).padStart(14) + pair(b.commits, a.commits).padStart(14) + pair(b.frames, a.frames).padStart(12));
  }
}

function print(name, r) {
  const top = (o, n = 6) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${v}`).join(', ') || 'none';
  console.log(`\n## ${name}  (${r.sec.toFixed(1)}s)`);
  console.log(`  cpu % of one core: ${top(r.cpu)}   memory MB: ${top(r.mb)}`);
  console.log(`  frames ${r.frames} (gap p50 ${r.gapP50} p95 ${r.gapP95} max ${r.gapMax} ms), rAF callbacks ${r.rafCallbacks} taking ${Math.round(r.rafMs)} ms, long tasks ${r.longTasks} (${Math.round(r.longTaskMs)} ms, worst ${Math.round(r.worstTask)})`);
  if (r.jsMs !== undefined) console.log(`  js ${r.jsMs} ms, style ${r.styleMs} ms (${r.styles}), layout ${r.layoutMs} ms (${r.layouts}), heap ${r.heapMb} MB${r.heapGrowthMb !== undefined ? `, growth after GC ${r.heapGrowthMb} MB` : ''}, nodes ${r.nodes}, listeners ${r.listeners}`);
  console.log(`  react commits ${r.commits}: ${top(r.renders, 10)}`);
  console.log(`  canvas: ${top(r.canvas, 8)}; put ${(r.putPixels / 1e6).toFixed(1)} Mpx, clear ${(r.clearPixels / 1e6).toFixed(1)} Mpx`);
  console.log(`  ipc: ${top(r.ipc)} | layout reads: ${top(r.layout)} | timers: ${top(r.timers, 4)}`);
  if (r.selfMs) console.log(`  self ms: ${r.selfMs.slice(0, 12).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')}`);
}
