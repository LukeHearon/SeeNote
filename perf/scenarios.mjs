// What the profiling run does. Each scenario is code executed in the page with
// the agent's helpers as `p` (see perf/agent.js): `setup` is not measured,
// `body` is, `after` puts things back. `needs` names a scenario whose state this
// one builds on, so choosing it with --only runs that one too. A body that returns early is held until
// `sec` has passed, so the CPU figures always cover the same stretch.
const SPEC = `const area = p.rect('[data-help-target="spectrogram-canvas"] .cursor-none');`;
const BUZZ = `const area = p.rect('[style*="crosshair"]');`;
/** Call `step(i, t)` once per frame for `ms`, t running 0 -> 1. */
const EACH = `const each = async (ms, step) => { const t0 = performance.now(); for (let i = 0, t; (t = (performance.now() - t0) / ms) < 1; i++) { step(i, t); await p.frame(); } };`;
const READOUT = `document.querySelector('[data-help-target="current-time"] button').textContent`;
/** Start playback and wait until the clock is really running (video buffers first). */
const PLAY = `{ const t = ${READOUT}; p.key(' '); await p.waitFor(() => ${READOUT} !== t, 15000, 'playback to start'); await p.sleep(500); }`;
const STOP = `p.key(' '); await p.sleep(300);`;
/** The tree's button cycles: open the folders, then show their files, then collapse. */
const TREE_BUTTON = `document.querySelector('[data-help-target="file-panel-header"] button:is([data-tooltip^="Expand all"], [data-tooltip="Collapse all"])').click();`;
const openTrack = name => `
  let row = p.byText('${name}', 'span,div'); if (!row) throw new Error('no row ${name}');
  row.click(); await p.sleep(1500);`;

export const scenarios = [
  { name: 'idle', sec: 3, body: '' },
  { name: 'play', sec: 3, setup: PLAY, body: '', after: STOP },
  { name: 'play, view locked to playhead', sec: 3, setup: `p.key('c'); ${PLAY}`, body: '', after: `${STOP} p.key('c');` },
  { name: 'hover spectrogram', sec: 3, body: `${SPEC}${EACH}
      await each(3000, (i, t) => p.mouse('mousemove', area.left + area.width * (0.5 + 0.45 * Math.sin(t * 20)), area.top + area.height * 0.7));` },
  { name: 'hover annotations', sec: 3, body: `${SPEC}${EACH}
      await each(3000, (i, t) => p.mouse('mousemove', area.left + area.width * (0.5 + 0.45 * Math.sin(t * 12)), (() => { const b = document.querySelector('.annotation-item'); return b ? p.rect(b).top + 8 : area.top + 40; })()));` },
  { name: 'hover buzzdetect', sec: 3, body: `${BUZZ}${EACH}
      await each(3000, (i, t) => p.mouse('mousemove', area.left + area.width * (0.5 + 0.45 * Math.sin(t * 20)), area.top + area.height * (0.5 + 0.3 * Math.sin(t * 31))));` },
  { name: 'wheel pan', sec: 3, body: `${SPEC}${EACH}
      await each(3000, (i, t) => p.mouse('mousemove', area.left + area.width / 2, area.top + 90).dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: area.left + area.width / 2, clientY: area.top + 90, deltaX: t < 0.5 ? 40 : -40, deltaY: 0 })));` },
  { name: 'wheel zoom', sec: 3, body: `${SPEC}${EACH}
      await each(3000, (i, t) => document.elementFromPoint(area.left + area.width / 2, area.top + area.height * 0.7).dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, clientX: area.left + area.width / 2, clientY: area.top + 90, deltaX: 0, deltaY: Math.floor(t * 4) % 2 ? -12 : 12 })));` },
  { name: 'drag a selection', sec: 3, body: `${SPEC}${EACH}
      const y = area.top + area.height * 0.7; p.mouse('mousedown', area.left + area.width * 0.2, y, { buttons: 1 });
      await each(3000, (i, t) => p.mouse('mousemove', area.left + area.width * (0.5 + 0.3 * Math.sin(t * 15)), y, { buttons: 1 }));
      p.mouse('mouseup', area.left + area.width * 0.6, y);`, after: `p.key('Escape'); p.key('Escape'); await p.sleep(300);` },
  { name: 'drag an annotation', sec: 3, body: `${SPEC}${EACH}
      const box = [...document.querySelectorAll('.annotation-item')].map(b => p.rect(b)).find(r => r.left > area.left && r.right < area.right && r.width > 24);
      if (!box) throw new Error('no annotation in view'); const x = box.left + box.width / 2, y = box.top + 8;
      p.mouse('mousedown', x, y, { buttons: 1 });
      await each(3000, (i, t) => p.mouse('mousemove', x + 60 * Math.sin(t * 15), y, { buttons: 1 }));
      p.mouse('mouseup', x, y);`, after: `p.key('z', { ctrlKey: true, metaKey: false }); p.key('Escape'); await p.sleep(1500);` },
  { name: 'hold arrow key', sec: 3, body: `
      const o = { key: 'ArrowRight', code: 'ArrowRight', bubbles: true, cancelable: true };
      for (let i = 0; i < 85; i++) { document.body.dispatchEvent(new KeyboardEvent('keydown', { ...o, repeat: i > 0 })); await p.sleep(33); }
      document.body.dispatchEvent(new KeyboardEvent('keyup', o));` },
  { name: 'scroll file tree', sec: 3, setup: `
      ${TREE_BUTTON} await p.sleep(800); ${TREE_BUTTON} await p.sleep(1200);`,
    body: `${EACH}
      const el = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 500 && /auto|scroll/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
      if (!el) throw new Error('file tree does not scroll'); await each(3000, (i, t) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * (0.5 - 0.5 * Math.cos(t * 6)); }); el.scrollTop = 0;` },
  { name: 'play, file tree expanded', needs: 'scroll file tree', sec: 3, setup: PLAY, body: '', after: STOP },
  { name: 'edit annotations, tree expanded', needs: 'scroll file tree', sec: 3, body: `${SPEC}
      for (let i = 0; i < 8; i++) { const x = area.left + area.width * (0.1 + 0.1 * i), y = area.top + area.height * 0.75;
        p.key('1'); p.mouse('mousedown', x, y, { buttons: 1 }); for (let j = 1; j <= 8; j++) { p.mouse('mousemove', x + j * 6, y, { buttons: 1 }); await p.frame(); } p.mouse('mouseup', x + 48, y); await p.sleep(350); }`,
    after: `p.key('Escape'); p.key('Escape'); ${TREE_BUTTON} await p.sleep(800);` },
  { name: 'switch tracks x12', sec: 7, leakCheck: true, body: `
      for (let i = 0; i < 12; i++) { p.byText('short' + (i % 6) + '.wav', 'span,div').click(); await p.sleep(500); }`, after: openTrack('long.wav') },
  { name: 'guide window open, idle', sec: 3, setup: `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', code: 'F1', bubbles: true })); await p.sleep(3500);`, body: '' },
  { name: 'guide window open, play', needs: 'guide window open, idle', sec: 3, setup: PLAY, body: '', after: STOP, closeGuide: true },
  { name: 'video open, idle', sec: 3, video: true, setup: openTrack('video.mp4') + 'await p.sleep(3000);', body: '' },
  { name: 'video play', needs: 'video open, idle', sec: 3, video: true, setup: PLAY, body: '', after: STOP + openTrack('long.wav') },
  { name: 'idle at the end', sec: 3, body: '' },
];
