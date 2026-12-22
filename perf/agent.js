// Injected into every SeeNote window by perf/harness.mjs, before the app loads.
// Counts the work the page does (frames, React commits, canvas ops, IPC calls,
// layout reads) and runs the snippets the harness sends over HTTP. Plain web
// APIs only, so it works in any webview: WebView2, WKWebView, WebKitGTK.
(() => {
  const win = new URLSearchParams(location.search).get('window') || 'main';
  const realFetch = window.fetch.bind(window);
  const realRaf = window.requestAnimationFrame.bind(window);
  let rec = null;
  const bump = (group, key, n = 1) => { if (rec) rec[group][key] = (rec[group][key] || 0) + n; };

  // ── Frames ──
  let lastFrame = -1;
  window.requestAnimationFrame = cb => realRaf(t => {
    if (!rec) return cb(t);
    rec.rafCallbacks++;
    if (t !== lastFrame) {
      if (lastFrame > 0 && rec.frames > 0) rec.gaps.push(t - lastFrame);
      rec.frames++;
      lastFrame = t;
    }
    const t0 = performance.now();
    try { return cb(t); } finally { if (rec) rec.rafMs += performance.now() - t0; }
  });

  // ── Timers ──
  for (const name of ['setTimeout', 'setInterval']) {
    const real = window[name].bind(window);
    window[name] = (cb, ms, ...args) => real(typeof cb === 'function'
      ? (...a) => { bump('timers', `${name}(${ms ?? 0})`); return cb(...a); } : cb, ms, ...args);
  }

  // ── Canvas and layout reads ──
  const C2D = CanvasRenderingContext2D.prototype;
  for (const op of ['drawImage', 'putImageData', 'createImageData', 'clearRect', 'fillRect', 'fillText', 'stroke', 'fill', 'measureText']) {
    const real = C2D[op];
    C2D[op] = function (...a) {
      if (rec) {
        bump('canvas', op);
        if (op === 'putImageData') rec.putPixels += a[0].width * a[0].height;
        if (op === 'clearRect') rec.clearPixels += a[2] * a[3];
      }
      return real.apply(this, a);
    };
  }
  const realRect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () { bump('layout', 'getBoundingClientRect'); return realRect.call(this); };
  const realStyle = window.getComputedStyle.bind(window);
  window.getComputedStyle = (...a) => { bump('layout', 'getComputedStyle'); return realStyle(...a); };

  // ── IPC: Tauri carries every invoke over fetch to its ipc protocol ──
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input.url ?? String(input);
    const m = /^(?:ipc:\/\/localhost|https?:\/\/ipc\.localhost)\/([^?]+)/.exec(url);
    if (m) bump('ipc', decodeURIComponent(m[1]));
    return realFetch(input, init);
  };

  // ── React commits, and which components actually rendered in them ──
  const name = f => { const t = f.type; return typeof t === 'function' ? t.displayName || t.name : t?.displayName || t?.type?.name || t?.render?.name; };
  const walk = fiber => {
    for (let f = fiber; f; f = f.sibling) {
      const prev = f.alternate;
      const comp = f.tag === 0 || f.tag === 1 || f.tag === 11 || f.tag === 14 || f.tag === 15;
      if (comp && (f.flags & 1) && (!prev || prev.memoizedProps !== f.memoizedProps || prev.memoizedState !== f.memoizedState || prev.child !== f.child)) {
        bump('renders', name(f) || 'anonymous');
      }
      if (!prev || prev.child !== f.child) walk(f.child);
    }
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), checkDCE() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    inject(r) { this.renderers.set(this.renderers.size + 1, r); return this.renderers.size; },
    onCommitFiberRoot(_id, root) {
      if (!rec) return;
      rec.commits++;
      try { walk(root.current.child); } catch { /* counting must never break the app */ }
    },
  };

  try {
    new PerformanceObserver(list => {
      if (rec) for (const e of list.getEntries()) { rec.longTasks++; rec.longTaskMs += e.duration; rec.worstTask = Math.max(rec.worstTask, e.duration); }
    }).observe({ entryTypes: ['longtask'] });
  } catch { /* WebKit has no longtask entries */ }

  const errors = [];
  window.addEventListener('error', e => errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', e => errors.push(`rejection: ${e.reason}`));

  // ── Input. Dispatched in-page so it needs no OS automation permission ──
  let over = null;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const frame = () => new Promise(r => realRaf(r));
  const mouse = (type, x, y, o = {}) => {
    const el = o.target || document.elementFromPoint(x, y) || document.body;
    const init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0, buttons: 0, ...o };
    if (el !== over) {
      over?.dispatchEvent(new MouseEvent('mouseout', { ...init, relatedTarget: el }));
      el.dispatchEvent(new MouseEvent('mouseover', { ...init, relatedTarget: over }));
      over = el;
    }
    el.dispatchEvent(new MouseEvent(type, init));
    return el;
  };
  const key = (k, o = {}) => {
    const target = document.activeElement || document.body;
    const init = { key: k, code: o.code ?? (k === ' ' ? 'Space' : /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : k), bubbles: true, cancelable: true, ...o };
    target.dispatchEvent(new KeyboardEvent('keydown', init));
    target.dispatchEvent(new KeyboardEvent('keyup', init));
  };
  const click = el => {
    if (!el) throw new Error('click: no such element');
    const r = realRect.call(el);
    const o = { target: el };
    for (const t of ['mousedown', 'mouseup', 'click']) mouse(t, r.left + r.width / 2, r.top + r.height / 2, o);
  };
  const type = (el, value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const rect = sel => { const el = typeof sel === 'string' ? document.querySelector(sel) : sel; if (!el) throw new Error(`no element: ${sel}`); return realRect.call(el); };
  const byText = (text, sel = '*') => [...document.querySelectorAll(sel)].filter(e => e.textContent.trim() === text).pop();
  const waitFor = async (fn, ms = 20000, what = String(fn)) => {
    const end = performance.now() + ms;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (performance.now() > end) throw new Error(`timed out waiting for ${what}`);
      await sleep(50);
    }
  };

  window.__perf = {
    sleep, frame, mouse, key, click, type, rect, byText, waitFor, errors,
    start() {
      lastFrame = -1;
      rec = { t0: performance.now(), frames: 0, rafCallbacks: 0, rafMs: 0, gaps: [], commits: 0, renders: {}, canvas: {}, putPixels: 0, clearPixels: 0, ipc: {}, layout: {}, timers: {}, longTasks: 0, longTaskMs: 0, worstTask: 0 };
    },
    stop() {
      const { t0, gaps, ...out } = rec;
      rec = null;
      gaps.sort((a, b) => a - b);
      const at = q => gaps.length ? +gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))].toFixed(1) : 0;
      return { sec: (performance.now() - t0) / 1000, gapP50: at(0.5), gapP95: at(0.95), gapMax: at(1), ...out };
    },
  };

  // ── Command loop ──
  const AsyncFunction = (async () => {}).constructor;
  (async () => {
    for (;;) {
      try {
        const res = await realFetch(`/__perf/next?win=${win}`);
        if (res.status !== 200) continue;
        const { id, code } = await res.json();
        let body;
        try { body = { id, value: await new AsyncFunction('p', code)(window.__perf) }; }
        catch (e) { body = { id, error: String(e?.stack || e) }; }
        await realFetch('/__perf/result', { method: 'POST', body: JSON.stringify(body) });
      } catch { await new Promise(r => setTimeout(r, 250)); }
    }
  })();
})();
