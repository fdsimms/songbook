/**
 * The roomy song list's table (src/ui/screens/Songs.tsx): the widths of its columns after the title,
 * and which of them fit at a given width. The title keeps `TITLE_MIN` before a column gives way: Takes
 * and Tracks go first, then Stage, so a narrow window beside the sidebar still reads each song's name.
 */
export const TABLE_COLUMN = { stage: 112, count: 56, edited: 150 };

/** The least room the tile and the title keep. */
export const TITLE_MIN = 240;

/** What the row spends besides its columns: its padding (8 a side), the play button's place (36), the gap before it (12). */
const ROW_EXTRA = 16 + 36 + 12;
const GAP = 12;

export type TableColumns = { stage: boolean; counts: boolean };

const WIDEST_FIRST: TableColumns[] = [
  { stage: true, counts: true },
  { stage: true, counts: false },
  { stage: false, counts: false },
];

function columnsWidth(c: TableColumns): number {
  return (c.stage ? TABLE_COLUMN.stage + GAP : 0) + (c.counts ? 2 * (TABLE_COLUMN.count + GAP) : 0) + TABLE_COLUMN.edited + GAP;
}

/** The columns shown in a table this wide. Not measured yet (0), it shows them all. */
export function tableColumns(width: number): TableColumns {
  if (width <= 0) return WIDEST_FIRST[0];
  return WIDEST_FIRST.find((c) => width - ROW_EXTRA - columnsWidth(c) >= TITLE_MIN) ?? WIDEST_FIRST[WIDEST_FIRST.length - 1];
}
