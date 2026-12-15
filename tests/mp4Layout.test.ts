import { describe, it, expect } from 'vitest';
import { listTopLevelBoxes, planSampleReads } from '../utils/mp4Layout';

function box(type: string, size: number): Uint8Array {
  const b = new Uint8Array(size);
  new DataView(b.buffer).setUint32(0, size);
  for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i);
  return b;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function readerOf(file: Uint8Array) {
  const calls: [number, number][] = [];
  const read = async (s: number, e: number) => { calls.push([s, e]); return file.slice(s, e); };
  return { read, calls };
}

describe('listTopLevelBoxes', () => {
  it('finds moov after a large mdat with header-sized reads only', async () => {
    const file = concat([box('ftyp', 24), box('mdat', 1000), box('moov', 40)]);
    const { read, calls } = readerOf(file);
    const boxes = await listTopLevelBoxes(read, file.length);
    expect(boxes.map(b => [b.type, b.start, b.size])).toEqual([
      ['ftyp', 0, 24], ['mdat', 24, 1000], ['moov', 1024, 40],
    ]);
    expect(calls.every(([s, e]) => e - s <= 16)).toBe(true);
  });

  it('reads 64-bit box sizes', async () => {
    const big = new Uint8Array(32);
    const v = new DataView(big.buffer);
    v.setUint32(0, 1);
    big.set([0x6d, 0x64, 0x61, 0x74], 4); // 'mdat'
    v.setBigUint64(8, 32n);
    const file = concat([box('ftyp', 16), big, box('moov', 16)]);
    const boxes = await listTopLevelBoxes(readerOf(file).read, file.length);
    expect(boxes.map(b => b.type)).toEqual(['ftyp', 'mdat', 'moov']);
    expect(boxes[1].size).toBe(32);
  });

  it('treats size 0 as running to end of file and stops on corrupt sizes', async () => {
    const tail = box('mdat', 8);
    new DataView(tail.buffer).setUint32(0, 0);
    const file = concat([box('ftyp', 16), tail, new Uint8Array(100)]);
    const boxes = await listTopLevelBoxes(readerOf(file).read, file.length);
    expect(boxes[1]).toEqual({ type: 'mdat', start: 16, size: 108 });

    const bad = box('ftyp', 16);
    new DataView(bad.buffer).setUint32(0, 3);
    expect(await listTopLevelBoxes(readerOf(bad).read, bad.length)).toEqual([]);
  });
});

describe('planSampleReads', () => {
  it('merges samples separated by small gaps', () => {
    const runs = planSampleReads(
      [{ offset: 0, size: 10 }, { offset: 15, size: 10 }, { offset: 1000, size: 5 }],
      100, 1e6,
    );
    expect(runs).toEqual([
      { start: 0, end: 25, first: 0, last: 1 },
      { start: 1000, end: 1005, first: 2, last: 2 },
    ]);
  });

  it('splits at the run size cap and on backward offsets', () => {
    const runs = planSampleReads(
      [{ offset: 0, size: 60 }, { offset: 60, size: 60 }, { offset: 10, size: 5 }],
      100, 100,
    );
    expect(runs.map(r => [r.first, r.last])).toEqual([[0, 0], [1, 1], [2, 2]]);
  });
});
