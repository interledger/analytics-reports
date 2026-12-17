// The date windows of one report. Every window is a run of whole days in UTC.

export const PERIOD_DAYS = 14;
export const THREE_MONTH_BLOCKS = 6;
export const SIX_MONTH_BLOCKS = 12;
export const YOY_OFFSET_DAYS = 364;

const MS_PER_DAY = 86_400_000;
const ISO_DATE_LENGTH = 'YYYY-MM-DD'.length;

export interface DateWindow {
  /** The first day, YYYY-MM-DD, in UTC. */
  from: string;
  /** The last day, YYYY-MM-DD, in UTC. */
  to: string;
}

export interface TimeRange {
  /** The first millisecond of the first day. */
  startAt: number;
  /** The last millisecond of the last day. */
  endAt: number;
}

export interface ReportWindows {
  period: DateWindow;
  /** The SIX_MONTH_BLOCKS back-to-back blocks before the period, oldest first. */
  blocks: DateWindow[];
}

// The period is the PERIOD_DAYS days that end on `to`. Each block is as long
// as the period, so every baseline is made of windows like the period itself.
export function reportWindows(to: string): ReportWindows {
  const period = windowEndingOn(to);
  const blocks: DateWindow[] = [];
  let blockEnd = addDays(period.from, -1);
  for (let count = 0; count < SIX_MONTH_BLOCKS; count += 1) {
    const block = windowEndingOn(blockEnd);
    blocks.unshift(block);
    blockEnd = addDays(block.from, -1);
  }
  return { period, blocks };
}

export interface Baselines<T> {
  threeMonths: readonly T[];
  sixMonths: readonly T[];
}

// Splits the blocks before the period, oldest first, into the blocks each
// baseline averages. Fails on any other number of blocks: a baseline is never
// labeled 3 or 6 months when it is not.
export function baselineBlocks<T>(blocks: readonly T[]): Baselines<T> {
  if (blocks.length !== SIX_MONTH_BLOCKS) {
    throw new Error(
      `The baselines need ${String(SIX_MONTH_BLOCKS)} blocks, got ${String(blocks.length)}.`,
    );
  }
  return { threeMonths: blocks.slice(-THREE_MONTH_BLOCKS), sixMonths: blocks };
}

// The block just before the period: the previous two weeks. `blocks` are
// oldest first.
export function newestBlock<T>(blocks: readonly T[]): T {
  const newest = blocks.at(-1);
  if (newest === undefined) {
    throw new Error('No blocks.');
  }
  return newest;
}

// The same two weeks last year: the period moved back YOY_OFFSET_DAYS, a whole
// number of weeks, so weekdays line up.
export function lastYearWindow(period: DateWindow): DateWindow {
  return { from: addDays(period.from, -YOY_OFFSET_DAYS), to: addDays(period.to, -YOY_OFFSET_DAYS) };
}

export interface ListWindows {
  period: DateWindow;
  /** The THREE_MONTH_BLOCKS blocks before the period, oldest first. */
  threeMonthBlocks: readonly DateWindow[];
}

// The windows of a list: lists compare against the 3-month baseline only.
export function listWindows(windows: ReportWindows): ListWindows {
  return { period: windows.period, threeMonthBlocks: baselineBlocks(windows.blocks).threeMonths };
}

export function windowTimeRange(window: DateWindow): TimeRange {
  return {
    startAt: Date.parse(window.from),
    endAt: Date.parse(window.to) + MS_PER_DAY - 1,
  };
}

export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, ISO_DATE_LENGTH);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * MS_PER_DAY).toISOString().slice(0, ISO_DATE_LENGTH);
}

function windowEndingOn(to: string): DateWindow {
  return { from: addDays(to, 1 - PERIOD_DAYS), to };
}
