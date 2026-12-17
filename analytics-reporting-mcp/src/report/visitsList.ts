// A ranked list by visits from one Umami metric type (countries, channels,
// referrers), for the period and each block of the 3-month baseline.

import type { UmamiReader } from '../umami/reader.js';
import type { MetricRows, MetricType } from '../umami/metrics.js';
import { collectAcrossBlocks } from './acrossBlocks.js';
import {
  buildRankedList,
  type BlockRows,
  type RankedList,
  type RankedListOptions,
} from './rankedList.js';
import { windowTimeRange, type DateWindow, type ListWindows } from './windows.js';

export async function collectVisitsList(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
  type: MetricType,
  options: RankedListOptions,
): Promise<RankedList> {
  const fetchRows = (window: DateWindow) =>
    umami.metricRows(websiteId, windowTimeRange(window), { type });
  const { period, blocks } = await collectAcrossBlocks(windows, fetchRows);
  return buildRankedList(
    visitsOf(period).rows,
    blocks.map((block) => block && visitsOf(block)),
    options,
  );
}

function visitsOf({ rows, capped }: MetricRows): BlockRows {
  return { rows: rows.map((row) => ({ label: row.label, value: row.visits })), capped };
}
