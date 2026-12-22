// Builds the throwaway project the profiling run opens: one long track with
// annotations and buzzdetect results, a few short tracks to switch between, a
// folder of stub files to give the file tree some weight, and (when ffmpeg is
// on PATH) a short video. Deterministic, so runs are comparable across machines.
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';

const RATE = 22050;
export const LONG_SEC = 3600;
export const ANNOTATIONS = 600;
export const STUB_FILES = 1500;
const NEURONS = ['ins_buzz', 'ins_trill', 'ambient_day', 'ambient_night', 'human', 'mech_auto', 'mech_plane', 'rain', 'wind', 'bird'];
const FIXTURE_VERSION = 1;

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function wavHeader(bytes, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + bytes, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(bytes, 40);
  return h;
}

/** Noise plus a tone that steps every second: one minute of it, repeated. */
function writeWav(path, sec, rate, seed) {
  const rand = rng(seed);
  const blockSec = Math.min(60, sec);
  const block = Buffer.alloc(blockSec * rate * 2);
  for (let i = 0; i < blockSec * rate; i++) {
    const t = i / rate;
    const hz = 200 + 150 * (Math.floor(t) % 20);
    block.writeInt16LE(Math.round(5000 * Math.sin(2 * Math.PI * hz * t) + 3000 * (rand() - 0.5)), i * 2);
  }
  const fd = openSync(path, 'w');
  writeSync(fd, wavHeader(sec * rate * 2, rate));
  for (let s = 0; s < sec; s += blockSec) writeSync(fd, block, 0, Math.min(blockSec, sec - s) * rate * 2);
  closeSync(fd);
}

function annotationText(sec, count, seed) {
  const rand = rng(seed);
  const labels = ['bee', 'fly', 'bird', 'plane'];
  let out = '';
  for (let i = 0; i < count; i++) {
    const start = (i + rand() * 0.6) * (sec / count);
    const end = start + 0.5 + rand() * 6;
    out += `${start.toFixed(6)}\t${Math.min(end, sec).toFixed(6)}\t${labels[i % labels.length]}\n`;
  }
  return out;
}

function buzzdetectCsv(sec, seed) {
  const rand = rng(seed);
  const hop = 0.96;
  let out = `start,${NEURONS.map(n => `activation_${n}`).join(',')}\n`;
  for (let i = 0; i * hop < sec; i++) {
    const cells = NEURONS.map((_, n) => (-2 + 1.5 * Math.sin(i / (7 + n)) + rand()).toFixed(3));
    out += `${(i * hop).toFixed(2)},${cells.join(',')}\n`;
  }
  return out;
}

/** Create the fixture under `root` if it isn't there already. Per-user state
 *  (preferences) and annotations are rewritten every time, so a run never
 *  starts from what the last one left behind. */
export function buildFixture(root) {
  const stamp = join(root, `.fixture-${FIXTURE_VERSION}`);
  const media = join(root, 'media');
  const ann = join(root, 'annotations');
  const buzz = join(root, 'buzzdetect');
  const video = join(media, 'video.mp4');
  if (!existsSync(stamp)) {
    rmSync(root, { recursive: true, force: true });
    for (const d of [media, join(media, 'stubs'), buzz]) mkdirSync(d, { recursive: true });
    writeWav(join(media, 'long.wav'), LONG_SEC, RATE, 1);
    for (let i = 0; i < 6; i++) writeWav(join(media, `short${i}.wav`), 120, RATE, 10 + i);
    for (let d = 0; d < 15; d++) {
      const dir = join(media, 'stubs', `site${String(d).padStart(2, '0')}`);
      mkdirSync(dir);
      const stub = Buffer.concat([wavHeader(1600, 800), Buffer.alloc(1600)]);
      for (let i = 0; i < STUB_FILES / 15; i++) writeFileSync(join(dir, `rec${String(i).padStart(3, '0')}.wav`), stub);
    }
    writeFileSync(join(buzz, 'long_buzzdetect.csv'), buzzdetectCsv(LONG_SEC, 3));
    try {
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=60',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=60', '-c:v', 'libx264', '-preset', 'veryfast',
        '-pix_fmt', 'yuv420p', '-c:a', 'aac', video], { stdio: 'ignore' });
    } catch { /* no ffmpeg: the video scenarios are skipped */ }
    writeFileSync(stamp, '');
  }
  rmSync(ann, { recursive: true, force: true });
  mkdirSync(ann, { recursive: true });
  writeFileSync(join(ann, 'long.txt'), annotationText(LONG_SEC, ANNOTATIONS, 2));
  const tools = join(root, '.seenote', 'annotation-tools');
  rmSync(join(root, '.seenote'), { recursive: true, force: true });
  for (const [name, color] of [['bee', '#eab308'], ['fly', '#22c55e'], ['bird', '#3b82f6'], ['plane', '#ef4444']]) {
    mkdirSync(join(tools, name), { recursive: true });
    writeFileSync(join(tools, name, 'tool.json'), JSON.stringify({ color }));
  }
  const rel = path => ({ kind: 'relative', path });
  writeFileSync(join(root, '.seenote', 'settings.json'), JSON.stringify({
    projectName: 'Perf fixture', mediaDirectory: rel('media'), annotationDirectory: rel('annotations'), buzzdetectDirectory: rel('buzzdetect'), outputFormat: 'txt',
  }));
  // Silent, so a run doesn't play tones at whoever is nearby.
  writeFileSync(join(root, '.seenote', 'preferences.json'), JSON.stringify({
    toolHotkeys: { bee: '1', fly: '2' },
    uiSettings: { volume: 0, playheadLocked: false, zoomSec: 60, buzzdetectEnabled: true, videoMode: 'accurate', activeTrackPath: 'long.wav', buzzdetectHiddenNeurons: NEURONS.slice(4) },
  }));
  return { root, hasVideo: existsSync(video) };
}
