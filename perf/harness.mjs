// Runs the real app against an instrumented build of the frontend: serves
// dist-perf with perf/agent.js injected, launches the perf binary (which loads
// its UI from this server) and exposes `run(code)` in any window. Where the
// webview speaks the DevTools protocol (WebView2 on Windows) it also records
// JS CPU profiles, heap size and layout counts.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

export const PORT = 3177;
const CDP_PORT = 9377;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const wait = ms => new Promise(r => setTimeout(r, ms));

export async function startHarness({ dist, binary, perfDir }) {
  // ── Frontend server + command channel ──
  const queues = new Map();   // window -> commands not yet picked up
  const pollers = new Map();  // window -> waiting response
  const pending = new Map();  // command id -> settle
  let nextId = 1;
  const deliver = win => {
    const q = queues.get(win);
    const res = pollers.get(win);
    if (!q?.length || !res) return;
    pollers.delete(win);
    res.writeHead(200, { 'content-type': 'application/json' }).end(q.shift());
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/__perf/next') {
      const win = url.searchParams.get('win');
      pollers.get(win)?.writeHead(204).end();
      pollers.set(win, res);
      req.on('close', () => { if (pollers.get(win) === res) pollers.delete(win); });
      return deliver(win);
    }
    if (url.pathname === '/__perf/result') {
      let body = '';
      for await (const c of req) body += c;
      const { id, value, error } = JSON.parse(body);
      const p = pending.get(id);
      pending.delete(id);
      if (error) p?.reject(new Error(error)); else p?.resolve(value);
      return res.writeHead(204).end();
    }
    try {
      const path = url.pathname === '/' || url.pathname === '/index.html' ? '/index.html' : url.pathname;
      let data = path === '/__perf/agent.js' ? await readFile(join(perfDir, 'agent.js')) : await readFile(join(dist, path));
      if (path === '/index.html') data = String(data).replace('<head>', '<head><script src="/__perf/agent.js"></script>');
      res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(data);
    } catch { res.writeHead(404).end(); }
  });
  server.keepAliveTimeout = 0;
  await new Promise((ok, fail) => server.once('error', fail).listen(PORT, '127.0.0.1', ok));

  /** Run an async function body in a window, with the agent's helpers as `p`. */
  const run = (code, { win = 'main', timeout = 60000 } = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`timed out in ${win}: ${code.slice(0, 80)}`)); }, timeout);
    const settle = f => v => { clearTimeout(timer); f(v); };
    pending.set(id, { resolve: settle(resolve), reject: settle(reject) });
    if (!queues.has(win)) queues.set(win, []);
    queues.get(win).push(JSON.stringify({ id, code }));
    deliver(win);
  });

  // ── The app ──
  const app = spawn(binary, [], {
    stdio: 'ignore',
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP_PORT} --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding` },
  });
  const procs = processSampler(app.pid);
  await run('return 1', { timeout: 60000 });
  const cdp = process.platform === 'win32' ? await connectCdp().catch(() => null) : null;

  return {
    run, cdp, cpu: procs.sample,
    async close() {
      cdp?.close();
      app.kill();
      procs.close();
      for (const r of pollers.values()) r.end();
      server.close();
      server.closeAllConnections();
      await wait(500);
    },
  };
}

/** CPU seconds and memory of the app and every process it started. macOS runs
 *  the webview's processes outside the app's tree, so there it is matched by
 *  name and includes any other WebKit app that is open. */
function processSampler(rootPid) {
  const group = (rows) => {
    const inTree = new Set([rootPid]);
    for (let grew = true; grew;) {
      grew = false;
      for (const r of rows) if (!inTree.has(r.pid) && inTree.has(r.ppid)) { inTree.add(r.pid); grew = true; }
    }
    const out = {};
    for (const r of rows) {
      const webkit = process.platform === 'darwin' && /com\.apple\.WebKit/.test(r.cmd);
      if (!inTree.has(r.pid) && !webkit) continue;
      const role = r.pid === rootPid ? 'app' : /--type=renderer|WebContent|WebKitWebProcess/.test(r.cmd) ? 'renderer' : /gpu-process|WebKit\.GPU/.test(r.cmd) ? 'gpu' : 'other';
      const o = out[role] ??= { cpu: 0, mb: 0 };
      o.cpu += r.cpu; o.mb += r.mb;
    }
    return { at: performance.now() / 1000, roles: out };
  };
  if (process.platform === 'win32') {
    const script = `while($null -ne [Console]::In.ReadLine()){ $r = Get-CimInstance Win32_Process -Filter "Name='seenote.exe' OR Name='msedgewebview2.exe'" | ForEach-Object { @{pid=$_.ProcessId;ppid=$_.ParentProcessId;cpu=($_.KernelModeTime+$_.UserModeTime)/1e7;mb=(Get-Process -Id $_.ProcessId).PrivateMemorySize64/1MB;cmd=[string]$_.CommandLine} }; ConvertTo-Json -Compress @($r) }`;
    const ps = spawn('powershell', ['-NoProfile', '-Command', script], { stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = '';
    let done = null;
    ps.stdout.on('data', d => { buf += d; const i = buf.indexOf('\n'); if (i >= 0 && done) { const line = buf.slice(0, i); buf = buf.slice(i + 1); done(group(JSON.parse(line))); } });
    return { sample: () => new Promise(r => { done = r; ps.stdin.write('\n'); }), close: () => ps.stdin.end() };
  }
  const secs = t => t.split(/[-:]/).reverse().reduce((s, v, i) => s + v * [1, 60, 3600, 86400][i], 0);
  return {
    sample: () => new Promise((resolve, reject) => {
      const ps = spawn('ps', ['-axo', 'pid=,ppid=,time=,rss=,command=']);
      let out = '';
      ps.stdout.on('data', d => { out += d; });
      ps.on('error', reject);
      ps.on('close', () => resolve(group(out.trim().split('\n').map(l => {
        const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(.*)$/.exec(l);
        return m && { pid: +m[1], ppid: +m[2], cpu: secs(m[3]), mb: m[4] / 1024, cmd: m[5] };
      }).filter(Boolean))));
    }),
    close() {},
  };
}

async function connectCdp() {
  let target;
  for (let i = 0; i < 20 && !target; i++) {
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json().catch(() => []);
    target = list.find(t => t.type === 'page' && t.url.startsWith(`http://localhost:${PORT}`) && !t.url.includes('window='));
    if (!target) await wait(250);
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  const waiting = new Map();
  let id = 1;
  ws.onmessage = e => { const m = JSON.parse(e.data); const p = waiting.get(m.id); if (p) { waiting.delete(m.id); m.error ? p.fail(new Error(m.error.message)) : p.ok(m.result); } };
  const send = (method, params = {}) => new Promise((ok, fail) => { const i = id++; waiting.set(i, { ok, fail }); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Performance.enable', { timeDomain: 'threadTicks' });
  await send('Profiler.enable');
  await send('Profiler.setSamplingInterval', { interval: 500 });
  return {
    send,
    metrics: async () => Object.fromEntries((await send('Performance.getMetrics')).metrics.map(m => [m.name, m.value])),
    close: () => ws.close(),
  };
}

/** Self time per function, in ms, from a V8 CPU profile. */
export function selfTimes(profile) {
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const out = new Map();
  profile.samples.forEach((s, i) => {
    const f = byId.get(s).callFrame;
    if (f.functionName === '(idle)' || f.functionName === '(program)' || f.url.includes('__perf')) return;
    const key = f.functionName || `(anonymous ${f.url.split('/').pop()}:${f.lineNumber + 1})`;
    out.set(key, (out.get(key) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000);
  });
  return [...out].sort((a, b) => b[1] - a[1]);
}
