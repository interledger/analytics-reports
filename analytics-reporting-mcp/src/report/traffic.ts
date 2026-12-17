// Report item 13: the period against the 3- and 6-month baselines, for
// visitors, visits, views, bounce rate and visit duration. Also against the
// previous 2 weeks and the same 2 weeks last year, shown for context: only
// the baselines flag a change as unusual.
//
// Baselines are the average of 2-week blocks, not a whole window divided by its length.
//
// How: the 3-month baseline is the mean of the 6 back-to-back 14-day blocks
// before the period, the 6-month baseline the mean of 12. Counts are averaged
// per block. Rates (bounce rate, visit duration) come from the summed totals.
//
// Why: Umami counts a visitor once per window, and a visitor's ID stays the
// same for a calendar month (SALT_ROTATION unset). Someone who visits in two
// blocks of the same month is 2 visitors in the blocks but 1 in the whole
// window, so whole ÷ n undercounts visitors (about 5% on interledger.org,
// Dec 2026). Blocks count visitors the same way as the 2-week period, so the
// comparison is like for like. Visits, views, bounces and time add up, so
// they come out the same either way.

import { z } from 'zod';
import type { WebsiteStats } from '../umami/stats.js';
import { flagAnomaly, type Anomaly } from './anomalies.js';
import {
  countChange,
  PERCENT,
  percentChangeSchema,
  pointChange,
  pointChangeSchema,
  rateChange,
  roundToTenth,
  type PercentChange,
  type PointChange,
} from './change.js';
import { baselineBlocks, newestBlock, type DateWindow } from './windows.js';

const figuresSchema = z.object({
  visitors: z.number().describe('Unique visitors, an estimate. Baselines: mean per block.'),
  visits: z.number().describe('Visits. Baselines: mean per block.'),
  pageviews: z.number().describe('Page views. Baselines: mean per block.'),
  bounces: z
    .number()
    .describe('Visits with one page view and no event. Baselines: mean per block.'),
  totaltimeSeconds: z
    .number()
    .describe('Time spent in all visits, in seconds. Baselines: mean per block.'),
  bounceRatePercent: z
    .number()
    .nullable()
    .describe('Bounces ÷ visits × 100, 1 decimal. Null without visits.'),
  avgVisitDurationSeconds: z
    .number()
    .nullable()
    .describe('Time ÷ visits, in whole seconds. Null without visits.'),
});

const anomalySchema = z
  .enum(['up', 'down'])
  .nullable()
  .describe(
    'up or down when the change is at least the site threshold against both the 3- and ' +
      '6-month baselines, in the same direction, and neither side is low volume: explain it. ' +
      'Null otherwise.',
  );

const NEVER_FLAGGED = 'Shown, never flagged.';

function againstComparisons<T extends z.ZodType>(change: T) {
  return z.object({
    threeMonths: change,
    sixMonths: change,
    previousPeriod: change.describe(`Against the previous 2 weeks. ${NEVER_FLAGGED}`),
    lastYear: change.describe(`Against the same 2 weeks last year. ${NEVER_FLAGGED}`),
    anomaly: anomalySchema,
  });
}

const blockSchema = z.object({
  from: z.string(),
  to: z.string(),
  visitors: z.number(),
  visits: z.number(),
  pageviews: z.number(),
  bounces: z.number(),
  totaltimeSeconds: z.number(),
});

export const trafficSectionSchema = z.object({
  period: figuresSchema.describe('The 2-week period.'),
  threeMonths: figuresSchema.describe('The 3-month baseline: mean of the latest 6 blocks.'),
  sixMonths: figuresSchema.describe('The 6-month baseline: mean of all 12 blocks.'),
  previousPeriod: figuresSchema.describe(
    `The previous 2 weeks: the newest block, not a mean. ${NEVER_FLAGGED}`,
  ),
  lastYear: figuresSchema.describe(
    'The same 2 weeks last year: the 14 days ending 364 days before the period ends, not a ' +
      'mean. visits 0 means Umami has no data for it (before tracking): no data from last ' +
      `year, not a drop. ${NEVER_FLAGGED}`,
  ),
  changes: z.object({
    visitors: againstComparisons(percentChangeSchema),
    visits: againstComparisons(percentChangeSchema),
    pageviews: againstComparisons(percentChangeSchema),
    bounceRatePercent: againstComparisons(pointChangeSchema),
    avgVisitDurationSeconds: againstComparisons(percentChangeSchema),
  }),
  blocks: z
    .array(blockSchema)
    .describe('The raw Umami figures of each 2-week block, oldest first.'),
});

export type TrafficSection = z.infer<typeof trafficSectionSchema>;
type Figures = z.infer<typeof figuresSchema>;
type Changes = TrafficSection['changes'];
// What the period is compared with: the 3- and 6-month baselines (which set
// anomalies), the previous 2 weeks and last year (context only).
interface Comparisons {
  threeMonths: Figures;
  sixMonths: Figures;
  previousPeriod: Figures;
  lastYear: Figures;
}

export interface BlockStats {
  window: DateWindow;
  stats: WebsiteStats;
}

export interface TrafficThresholds {
  /** Below this many (visits, for rates) a change is low volume. */
  lowVolumeThreshold: number;
  /** The smallest % change flagged as an anomaly. */
  anomalyThresholdPercent: number;
  /** The smallest bounce-rate change, in points, flagged as an anomaly. */
  anomalyThresholdPoints: number;
}

// `blocks` holds the SIX_MONTH_BLOCKS blocks before the period, oldest first.
// `lastYear` is the same two weeks last year (see `lastYearWindow`).
export function buildTrafficSection(
  period: WebsiteStats,
  blocks: readonly BlockStats[],
  thresholds: TrafficThresholds,
  lastYear: WebsiteStats,
): TrafficSection {
  const baselines = baselineBlocks(blocks.map((block) => block.stats));
  const figures = {
    period: figuresOf(period),
    threeMonths: figuresOf(averageOf(baselines.threeMonths)),
    sixMonths: figuresOf(averageOf(baselines.sixMonths)),
    previousPeriod: figuresOf(newestBlock(baselines.sixMonths)),
    lastYear: figuresOf(lastYear),
  };
  return {
    ...figures,
    changes: changesOf(figures.period, figures, thresholds),
    blocks: blocks.map(({ window, stats }) => ({ ...window, ...stats })),
  };
}

// The mean of each figure over the blocks. Rates derived from it are the
// rates of the summed totals, a mean weighted by visits.
function averageOf(blocks: readonly WebsiteStats[]): WebsiteStats {
  const mean = (pick: (stats: WebsiteStats) => number) =>
    blocks.reduce((sum, stats) => sum + pick(stats), 0) / blocks.length;
  return {
    visitors: mean((stats) => stats.visitors),
    visits: mean((stats) => stats.visits),
    pageviews: mean((stats) => stats.pageviews),
    bounces: mean((stats) => stats.bounces),
    totaltimeSeconds: mean((stats) => stats.totaltimeSeconds),
  };
}

function bounceRatePercent(stats: WebsiteStats): number | null {
  return stats.visits === 0 ? null : (stats.bounces / stats.visits) * PERCENT;
}

function avgVisitDurationSeconds(stats: WebsiteStats): number | null {
  return stats.visits === 0 ? null : stats.totaltimeSeconds / stats.visits;
}

function figuresOf(stats: WebsiteStats): Figures {
  return {
    visitors: Math.round(stats.visitors),
    visits: Math.round(stats.visits),
    pageviews: Math.round(stats.pageviews),
    bounces: Math.round(stats.bounces),
    totaltimeSeconds: Math.round(stats.totaltimeSeconds),
    bounceRatePercent: roundOrNull(bounceRatePercent(stats), roundToTenth),
    avgVisitDurationSeconds: roundOrNull(avgVisitDurationSeconds(stats), Math.round),
  };
}

// Changes are worked out from the figures as reported, so a reader who redoes
// the arithmetic gets the same result.
function changesOf(
  period: Figures,
  comparisons: Comparisons,
  thresholds: TrafficThresholds,
): Changes {
  const {
    lowVolumeThreshold: low,
    anomalyThresholdPercent: percent,
    anomalyThresholdPoints: points,
  } = thresholds;
  const fewVisits = (other: Figures) => period.visits < low || other.visits < low;
  return {
    visitors: againstEachComparison(
      comparisons,
      (other) => countChange(period.visitors, other.visitors, low),
      percent,
    ),
    visits: againstEachComparison(
      comparisons,
      (other) => countChange(period.visits, other.visits, low),
      percent,
    ),
    pageviews: againstEachComparison(
      comparisons,
      (other) => countChange(period.pageviews, other.pageviews, low),
      percent,
    ),
    bounceRatePercent: againstEachComparison(
      comparisons,
      (other) => pointChange(period.bounceRatePercent, other.bounceRatePercent, fewVisits(other)),
      points,
    ),
    avgVisitDurationSeconds: againstEachComparison(
      comparisons,
      (other) =>
        rateChange(period.avgVisitDurationSeconds, other.avgVisitDurationSeconds, fewVisits(other)),
      percent,
    ),
  };
}

// The change against each comparison, and whether it is an anomaly. Only the
// 3- and 6-month baselines set the anomaly: the previous 2 weeks are noisy,
// and last year is context.
function againstEachComparison<T extends PercentChange | PointChange>(
  comparisons: Comparisons,
  changeAgainst: (comparison: Figures) => T,
  anomalyThreshold: number,
): Record<keyof Comparisons, T> & { anomaly: Anomaly | null } {
  const baselines = {
    threeMonths: changeAgainst(comparisons.threeMonths),
    sixMonths: changeAgainst(comparisons.sixMonths),
  };
  return {
    ...baselines,
    previousPeriod: changeAgainst(comparisons.previousPeriod),
    lastYear: changeAgainst(comparisons.lastYear),
    anomaly: flagAnomaly(baselines, anomalyThreshold),
  };
}

function roundOrNull(value: number | null, round: (value: number) => number): number | null {
  return value === null ? null : round(value);
}
