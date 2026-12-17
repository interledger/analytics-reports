// A ranked list by visits from one Umami metric type (countries, channels,
// referrers), for the period and each block of the 3-month baseline.
// Fetching and building are split for a list whose share denominator comes
// from elsewhere, such as all visits from /stats.

import type { UmamiReader } from '../umami/reader.js';
import type { MetricRows, MetricType } from '../umami/metrics.js';
import { collectAcrossBlocks, type AcrossBlocks } from './acrossBlocks.js';
import {
  buildRankedList,
  type BlockRows,
  type RankedList,
  type RankedListOptions,
} from './rankedList.js';
import { windowTimeRange, type DateWindow, type ListWindows } from './windows.js';

/** The visits per label of one metric type, for the period and each block. */
export type VisitsRows = AcrossBlocks<BlockRows>;

export async function fetchVisitsRows(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
  type: MetricType,
): Promise<VisitsRows> {
  const fetchRows = async (window: DateWindow) =>
    visitsOf(await umami.metricRows(websiteId, windowTimeRange(window), { type }));
  return collectAcrossBlocks(windows, fetchRows);
}

export function buildVisitsList(rows: VisitsRows, options: RankedListOptions): RankedList {
  return buildRankedList(rows.period.rows, rows.blocks, options);
}

export async function collectVisitsList(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
  type: MetricType,
  options: RankedListOptions,
): Promise<RankedList> {
  return buildVisitsList(await fetchVisitsRows(umami, websiteId, windows, type), options);
}

function visitsOf({ rows, capped }: MetricRows): BlockRows {
  return { rows: rows.map((row) => ({ label: row.label, value: row.visits })), capped };
}
