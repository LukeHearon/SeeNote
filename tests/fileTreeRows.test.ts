import { describe, it, expect } from 'vitest';
import { buildTree, flattenTree } from '../utils/fileTreeBuild';
import { ROW_HEIGHTS, rowCrumb, rowIndexAt, rowName, rowOffsets, rowRange, TREE_ROW_H, widestNames } from '../utils/fileTreeRows';

const files = ['/r/a/x.mp3', '/r/a/y.mp3', '/r/c/w.mp3', '/r/top.mp3'];
const nonMedia = ['/r/a/n.txt', '/r/root.txt'];
const tree = buildTree('/r', files, nonMedia, new Set(), new Set(), files);
const rows = flattenTree(tree, '/r', new Set(['/r/a']), new Set(['/r/a']), ['/r/root.txt']);
const offsets = rowOffsets(rows);

describe('fileTreeRows', () => {
  it('offsets stack each row by its own height and end at the total', () => {
    expect(offsets).toHaveLength(rows.length + 1);
    rows.forEach((r, i) => expect(offsets[i + 1] - offsets[i]).toBe(ROW_HEIGHTS[r.kind]));
  });

  it('rowIndexAt finds the row covering a height, clamped to the list', () => {
    expect(rowIndexAt(offsets, 0)).toBe(0);
    expect(rowIndexAt(offsets, TREE_ROW_H - 1)).toBe(0);
    expect(rowIndexAt(offsets, TREE_ROW_H)).toBe(1);
    expect(rowIndexAt(offsets, -50)).toBe(0);
    expect(rowIndexAt(offsets, 1e6)).toBe(rows.length - 1);
    expect(rowIndexAt(rowOffsets([]), 0)).toBe(-1);
  });

  it('rowRange covers every row touching the stretch and no others', () => {
    for (let top = -30; top < offsets[rows.length] + 30; top += 7) {
      const { start, end } = rowRange(offsets, top, top + 40);
      rows.forEach((_, i) => {
        const touches = offsets[i + 1] > top && offsets[i] < top + 40;
        expect(i >= start && i < end).toBe(touches);
      });
      expect(end).toBeGreaterThanOrEqual(start);
    }
  });

  it('names the folder each row speaks for', () => {
    const crumb = (key: string) => rowCrumb(rows.find(r => r.key === key)!);
    expect(crumb('/r/a')).toBe('/r/a');   // expanded: itself
    expect(crumb('/r/c')).toBe('/r');     // collapsed: its parent
    expect(crumb('/r/a/x.mp3')).toBe('/r/a');
    expect(crumb('nm:/r/a')).toBe('/r/a');
    expect(crumb('nmi:/r/a/n.txt')).toBe('/r/a');
    expect(crumb('nm:/r')).toBeNull();
  });

  it('measures only named rows, furthest-reaching first', () => {
    expect(rowName(rows.find(r => r.kind === 'nonMediaToggle')!)).toBeNull();
    const names = [{ text: 'ab', left: 10 }, { text: 'a much longer name', left: 10 }, { text: 'ab', left: 50 }];
    expect(widestNames(names, 2)).toEqual([names[1], names[2]]);
  });
});
