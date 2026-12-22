// Where each row of the file tree sits, worked out from the row list alone.
// Only the rows near the view are in the page (components/VirtualRows.tsx), so
// nothing may find a row, or measure one, by looking for its element.

import type { VisibleRow } from './fileTreeBuild';
import { firstIndexWhere } from './binarySearch';

/** Height of a folder or track row, px. */
export const TREE_ROW_H = 24;

/** Every row is given exactly this height, which is what makes the offsets true. */
export const ROW_HEIGHTS: Record<VisibleRow['kind'], number> = {
  dir: TREE_ROW_H,
  file: TREE_ROW_H,
  nonMediaToggle: 18,
  nonMediaItem: 17,
};

/** Top of each row, plus one last entry: the height of the whole list. */
export function rowOffsets(rows: readonly { kind: VisibleRow['kind'] }[]): Float64Array {
  const offsets = new Float64Array(rows.length + 1);
  for (let i = 0; i < rows.length; i++) offsets[i + 1] = offsets[i] + ROW_HEIGHTS[rows[i].kind];
  return offsets;
}

/** The row covering height `y`, clamped to the list; -1 when it's empty. */
export function rowIndexAt(offsets: Float64Array, y: number): number {
  const count = offsets.length - 1;
  return Math.min(firstIndexWhere(count, i => offsets[i + 1] > y), count - 1);
}

/** Rows [start, end) touching the stretch from `top` to `bottom`. */
export function rowRange(offsets: Float64Array, top: number, bottom: number): { start: number; end: number } {
  const count = offsets.length - 1;
  const start = firstIndexWhere(count, i => offsets[i + 1] > top);
  return { start, end: Math.max(start, firstIndexWhere(count, i => offsets[i] >= bottom)) };
}

/** The folder a row speaks for in the pinned breadcrumb, or null for none. */
export function rowCrumb(row: VisibleRow): string | null {
  switch (row.kind) {
    // The breadcrumb covers this row when it reaches the top edge, so an
    // expanded folder stands in for itself there: that's what makes the crumb
    // grow a level as you scroll into a folder rather than all at once when its
    // files arrive. A collapsed folder isn't context.
    case 'dir': return row.expanded ? row.node.path : row.parentPath;
    case 'file': return row.parentPath;
    case 'nonMediaToggle': return row.depth < 0 ? null : row.path;
    case 'nonMediaItem': return row.crumb;
  }
}

/** A name, and how far right of the list's edge it starts (px). */
export interface PlacedName {
  text: string;
  left: number;
}

export const folderIndent = (depth: number): number => depth * 12 + 8;
export const fileIndent = (depth: number): number => depth * 12 + 22;
/** Indent of a row in shuffle's flat list. */
export const FLAT_INDENT = 12;
// The icons and gaps between a row's indent and its name.
const FOLDER_ICONS_PX = 33;
export const FILE_ICON_PX = 20;

/** A folder or track row's name; null for the unsupported-file rows. */
export function rowName(row: VisibleRow): PlacedName | null {
  switch (row.kind) {
    case 'dir': return { text: row.node.name, left: folderIndent(row.depth) + FOLDER_ICONS_PX };
    case 'file': return { text: row.node.name, left: fileIndent(row.depth) + FILE_ICON_PX };
    default: return null;
  }
}

// Rough px width of a character, to find the few names that could be widest.
const CHAR_PX = 6.5;

/** The `count` names likely to reach furthest right: the only ones worth measuring. */
export function widestNames(names: readonly PlacedName[], count: number): PlacedName[] {
  const reach = (n: PlacedName) => n.left + n.text.length * CHAR_PX;
  return [...names].sort((a, b) => reach(b) - reach(a)).slice(0, count);
}
