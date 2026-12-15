// Report item 13: the period against the 3- and 6-month baselines, for
// visitors, visits, views, bounce rate and visit duration.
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
import { baselineBlocks, type DateWindow } from './windows.js';

const PERCENT = 100;
const TENTHS = 10;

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

const percentChangeSchema = z.object({
  percentChange: z
    .number()
    .nullable()
    .describe(
      '(period − baseline) ÷ baseline × 100, 1 decimal. Null when low volume or no baseline.',
    ),
  lowVolume: z
    .boolean()
    .describe('A side is below the low-volume threshold: flag low volume, give no % change.'),
});

const pointChangeSchema = z.object({
  pointChange: z
    .number()
    .nullable()
    .describe('Period − baseline, in percentage points, 1 decimal. Null when low volume.'),
  lowVolume: z.boolean().describe('A side has fewer visits than the low-volume threshold.'),
});

const anomalySchema = z
  .enum(['up', 'down'])
  .nullable()
  .describe(
    'up or down when the change is at least the site threshold against both baselines, ' +
      'in the same direction, and neither side is low volume: explain it. Null otherwise.',
  );

function againstBaselines<T extends z.ZodType>(change: T) {
  return z.object({ threeMonths: change, sixMonths: change, anomaly: anomalySchema });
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
  changes: z.object({
    visitors: againstBaselines(percentChangeSchema),
    visits: againstBaselines(percentChangeSchema),
    pageviews: againstBaselines(percentChangeSchema),
    bounceRatePercent: againstBaselines(pointChangeSchema),
    avgVisitDurationSeconds: againstBaselines(percentChangeSchema),
  }),
  blocks: z
    .array(blockSchema)
    .describe('The raw Umami figures of each 2-week block, oldest first.'),
});

export type TrafficSection = z.infer<typeof trafficSectionSchema>;
type Figures = z.infer<typeof figuresSchema>;
type PercentChange = z.infer<typeof percentChangeSchema>;
type PointChange = z.infer<typeof pointChangeSchema>;
type Changes = TrafficSection['changes'];
interface Baselines {
  threeMonths: Figures;
  sixMonths: Figures;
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
export function buildTrafficSection(
  period: WebsiteStats,
  blocks: readonly BlockStats[],
  thresholds: TrafficThresholds,
): TrafficSection {
  const baselines = baselineBlocks(blocks.map((block) => block.stats));
  const figures = {
    period: figuresOf(period),
    threeMonths: figuresOf(averageOf(baselines.threeMonths)),
    sixMonths: figuresOf(averageOf(baselines.sixMonths)),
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
function changesOf(period: Figures, baselines: Baselines, thresholds: TrafficThresholds): Changes {
  const {
    lowVolumeThreshold: low,
    anomalyThresholdPercent: percent,
    anomalyThresholdPoints: points,
  } = thresholds;
  const fewVisits = (baseline: Figures) => period.visits < low || baseline.visits < low;
  return {
    visitors: againstEachBaseline(
      baselines,
      (baseline) => countChange(period.visitors, baseline.visitors, low),
      percent,
    ),
    visits: againstEachBaseline(
      baselines,
      (baseline) => countChange(period.visits, baseline.visits, low),
      percent,
    ),
    pageviews: againstEachBaseline(
      baselines,
      (baseline) => countChange(period.pageviews, baseline.pageviews, low),
      percent,
    ),
    bounceRatePercent: againstEachBaseline(
      baselines,
      (baseline) =>
        pointChange(period.bounceRatePercent, baseline.bounceRatePercent, fewVisits(baseline)),
      points,
    ),
    avgVisitDurationSeconds: againstEachBaseline(
      baselines,
      (baseline) =>
        rateChange(
          period.avgVisitDurationSeconds,
          baseline.avgVisitDurationSeconds,
          fewVisits(baseline),
        ),
      percent,
    ),
  };
}

// The change against each baseline, and whether it is an anomaly.
function againstEachBaseline<T extends PercentChange | PointChange>(
  baselines: Baselines,
  changeAgainst: (baseline: Figures) => T,
  anomalyThreshold: number,
): { threeMonths: T; sixMonths: T; anomaly: Anomaly | null } {
  const changes = {
    threeMonths: changeAgainst(baselines.threeMonths),
    sixMonths: changeAgainst(baselines.sixMonths),
  };
  return { ...changes, anomaly: flagAnomaly(changes, anomalyThreshold) };
}

function countChange(current: number, baseline: number, threshold: number): PercentChange {
  if (current < threshold || baseline < threshold) {
    return { percentChange: null, lowVolume: true };
  }
  return { percentChange: relativeChange(current, baseline), lowVolume: false };
}

function rateChange(
  current: number | null,
  baseline: number | null,
  lowVolume: boolean,
): PercentChange {
  if (lowVolume || current === null || baseline === null) {
    return { percentChange: null, lowVolume };
  }
  return { percentChange: relativeChange(current, baseline), lowVolume: false };
}

function pointChange(
  current: number | null,
  baseline: number | null,
  lowVolume: boolean,
): PointChange {
  if (lowVolume || current === null || baseline === null) {
    return { pointChange: null, lowVolume };
  }
  return { pointChange: roundToTenth(current - baseline), lowVolume: false };
}

function relativeChange(current: number, baseline: number): number | null {
  return baseline === 0 ? null : roundToTenth(((current - baseline) / baseline) * PERCENT);
}

// Halves round away from zero, so −2.25 and +2.25 round to −2.3 and +2.3.
// Math.round alone would give −2.2 and +2.3.
function roundToTenth(value: number): number {
  const rounded = Math.round(Math.abs(value) * TENTHS) / TENTHS;
  return rounded === 0 ? 0 : Math.sign(value) * rounded;
}

function roundOrNull(value: number | null, round: (value: number) => number): number | null {
  return value === null ? null : round(value);
}
