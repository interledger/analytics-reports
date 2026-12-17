// Fetches one thing (a list, a count) for the period and each block of the
// 3-month baseline, all at once.

import type { DateWindow, ListWindows } from './windows.js';

export interface AcrossBlocks<T> {
  period: T;
  /** The 3-month blocks, oldest first. Null: the block starts before tracking. */
  blocks: (T | null)[];
}

// A block that starts before `trackedSince` (YYYY-MM-DD) is null and never
// fetched: its figures would be zeros, not a baseline. One failed fetch fails
// the whole call.
export async function collectAcrossBlocks<T>(
  windows: ListWindows,
  fetch: (window: DateWindow) => Promise<T>,
  trackedSince?: string,
): Promise<AcrossBlocks<T>> {
  const isTracked = (window: DateWindow) =>
    trackedSince === undefined || window.from >= trackedSince;
  const [period, blocks] = await Promise.all([
    fetch(windows.period),
    Promise.all(
      windows.threeMonthBlocks.map((window) =>
        isTracked(window) ? fetch(window) : Promise.resolve(null),
      ),
    ),
  ]);
  return { period, blocks };
}
