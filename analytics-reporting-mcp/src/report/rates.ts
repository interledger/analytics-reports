// A conversion step as a rate: the unique visitors who clicked ÷ the unique
// visitors to the page(s), against a typical two weeks over the last three
// months. Low volume is judged on page visitors, the denominator.

import { z } from 'zod';
import type { UmamiFilters } from '../umami/filters.js';
import type { UmamiReader } from '../umami/reader.js';
import { collectAcrossBlocks, type AcrossBlocks } from './acrossBlocks.js';
import { PERCENT, pointChange, pointChangeSchema, roundToTenth } from './change.js';
import { windowTimeRange, type DateWindow, type ListWindows } from './windows.js';

export interface RateDefinition {
  /** One events/stats request each; their unique visitors are added up. */
  clickedFilters: readonly UmamiFilters[];
  /** The stats request whose unique visitors are the denominator. */
  visitedFilters: UmamiFilters;
}

export interface RateOptions {
  lowVolumeThreshold: number;
  /** Blocks that start before it (YYYY-MM-DD) have no clicks to compare with. */
  trackedSince?: string | undefined;
}

export const rateSchema = z.object({
  clickers: z.number().describe('Unique visitors who clicked in the period.'),
  visitors: z.number().describe('Unique visitors to the page(s) in the period: the denominator.'),
  ratePercent: z
    .number()
    .nullable()
    .describe('clickers ÷ visitors × 100, 1 decimal. Null when the page had no visitors.'),
  typicalRatePercent: z
    .number()
    .nullable()
    .describe(
      'The same rate over the last three months: mean clickers ÷ mean visitors per 2-week block × 100, ' +
        '1 decimal. Null: no baseline, because a block predates event tracking or the page had no visitors.',
    ),
  change: pointChangeSchema
    .extend({
      lowVolume: z
        .boolean()
        .describe('Page visitors in the period or typical are below the low-volume threshold.'),
    })
    .describe(
      'ratePercent against typicalRatePercent, in points. Shown, never flagged as unusual.',
    ),
});

export type Rate = z.infer<typeof rateSchema>;

export async function collectRate(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
  definition: RateDefinition,
  options: RateOptions,
): Promise<Rate> {
  const clickersIn = async (window: DateWindow) => {
    const range = windowTimeRange(window);
    const answers = await Promise.all(
      definition.clickedFilters.map((filters) => umami.eventStats(websiteId, range, filters)),
    );
    return sum(answers.map((answer) => answer.visitors));
  };
  const visitorsIn = async (window: DateWindow) =>
    (await umami.stats(websiteId, windowTimeRange(window), definition.visitedFilters)).visitors;
  const [clickers, visitors] = await Promise.all([
    collectAcrossBlocks(windows, clickersIn, options.trackedSince),
    collectAcrossBlocks(windows, visitorsIn),
  ]);
  return rateOf(clickers, visitors, options.lowVolumeThreshold);
}

function rateOf(
  clickers: AcrossBlocks<number>,
  visitors: AcrossBlocks<number>,
  lowVolumeThreshold: number,
): Rate {
  const ratePercent = percentOf(clickers.period, visitors.period);
  const typicalRatePercent = typicalRateOf(clickers.blocks, visitors.blocks);
  const meanVisitors = sum(visitors.blocks) / visitors.blocks.length;
  const lowVolume = visitors.period < lowVolumeThreshold || meanVisitors < lowVolumeThreshold;
  return {
    clickers: clickers.period,
    visitors: visitors.period,
    ratePercent,
    typicalRatePercent,
    change: pointChange(ratePercent, typicalRatePercent, lowVolume),
  };
}

// The ratio of the sums is mean clickers ÷ mean visitors: a block with more
// visitors weighs more, unlike a mean of the block rates.
function typicalRateOf(
  clickers: readonly (number | null)[],
  visitors: readonly (number | null)[],
): number | null {
  if (clickers.length === 0 || clickers.some((count) => count === null)) return null;
  return percentOf(sum(clickers), sum(visitors));
}

function percentOf(part: number, whole: number): number | null {
  return whole === 0 ? null : roundToTenth((part / whole) * PERCENT);
}

function sum(counts: readonly (number | null)[]): number {
  return counts.reduce<number>((total, count) => total + (count ?? 0), 0);
}
