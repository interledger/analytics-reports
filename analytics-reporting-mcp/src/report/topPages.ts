// Section 4: the most viewed pages, as Umami records their paths, each with
// the visits that started and ended on it, against a typical two weeks over
// the last three months.
//
// Fetching and building are split: the share denominator is all views from
// /stats, because the path list is cut at Umami's row limit.

import { z } from 'zod';
import type { MetricRow, MetricRows, MetricType } from '../umami/metrics.js';
import type { UmamiReader } from '../umami/reader.js';
import { collectAcrossBlocks, type AcrossBlocks } from './acrossBlocks.js';
import { buildRankedList, normalizeLabel, rankedItemSchema, type BlockRows } from './rankedList.js';
import { windowTimeRange, type DateWindow, type ListWindows } from './windows.js';

export const TOP_PAGES_LIMIT = 10;

export const topPageSchema = rankedItemSchema.extend({
  label: rankedItemSchema.shape.label.describe(
    'The page path as Umami records it, such as /es/grant/. Paths are not merged.',
  ),
  value: rankedItemSchema.shape.value.describe("The page's views in the period."),
  entries: z.number().describe('Visits that started on this page in the period.'),
  exits: z.number().describe('Visits that ended on this page in the period.'),
});

export const topPagesSectionSchema = z.object({
  total: z.number().describe('All views in the period, the share denominator.'),
  items: z.array(topPageSchema).describe('The most viewed pages, most views first.'),
});

export type TopPage = z.infer<typeof topPageSchema>;
export type TopPagesSection = z.infer<typeof topPagesSectionSchema>;

export interface TopPagesRows {
  /** Views per path, for the period and each block. */
  paths: AcrossBlocks<BlockRows>;
  /** Entry and exit rows of the period: their visits are the visits that started or ended there. */
  entries: MetricRow[];
  exits: MetricRow[];
}

export async function fetchTopPagesRows(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
): Promise<TopPagesRows> {
  const rowsOf = (window: DateWindow, type: MetricType) =>
    umami.metricRows(websiteId, windowTimeRange(window), { type });
  const [paths, entries, exits] = await Promise.all([
    collectAcrossBlocks(windows, async (window) => viewsOf(await rowsOf(window, 'path'))),
    rowsOf(windows.period, 'entry'),
    rowsOf(windows.period, 'exit'),
  ]);
  return { paths, entries: entries.rows, exits: exits.rows };
}

// A page missing from the entry or exit list counts 0 there, even when the
// list is capped: past the cap it has at most as many as the last row.
export function buildTopPages(
  rows: TopPagesRows,
  totalPageviews: number,
  thresholds: { lowVolumeThreshold: number },
): TopPagesSection {
  const list = buildRankedList(rows.paths.period.rows, rows.paths.blocks, {
    ...thresholds,
    limit: TOP_PAGES_LIMIT,
    total: totalPageviews,
  });
  const entries = visitsByPath(rows.entries);
  const exits = visitsByPath(rows.exits);
  return {
    total: list.total,
    items: list.items.map((item) => ({
      ...item,
      entries: entries.get(item.label) ?? 0,
      exits: exits.get(item.label) ?? 0,
    })),
  };
}

function viewsOf({ rows, capped }: MetricRows): BlockRows {
  return { rows: rows.map((row) => ({ label: row.label, value: row.pageviews })), capped };
}

// On entry and exit rows, visits count the visits that started or ended there.
function visitsByPath(rows: readonly MetricRow[]): ReadonlyMap<string, number> {
  const visits = new Map<string, number>();
  for (const row of rows) {
    const path = normalizeLabel(row.label);
    visits.set(path, (visits.get(path) ?? 0) + row.visits);
  }
  return visits;
}
