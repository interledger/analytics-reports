// The data of one report: its windows, then one key per section. A new
// report item adds a section next to `traffic`.

import { z } from 'zod';
import type { WebsiteStatsFetcher } from '../umami/stats.js';
import { buildTrafficSection, trafficSectionSchema } from './traffic.js';
import {
  reportWindows,
  SIX_MONTH_BLOCKS,
  THREE_MONTH_BLOCKS,
  windowTimeRange,
  type DateWindow,
} from './windows.js';

const REPORT_NOTES = [
  'Visitor counts are estimates: Umami tracks without cookies, and ad blockers hide some visits.',
  'A visitor ID resets on the 1st of each month and with a new IP address or browser, so a returning visitor can count again.',
];

const dateWindowSchema = z.object({
  from: z.string().describe('The first day, YYYY-MM-DD, in UTC.'),
  to: z.string().describe('The last day, YYYY-MM-DD, in UTC.'),
});

const baselineSchema = dateWindowSchema.extend({
  blockCount: z.number().describe('The number of 2-week blocks averaged.'),
});

export const reportDataSchema = z.object({
  site: z.string(),
  websiteId: z.string().describe('The website ID in Umami.'),
  period: dateWindowSchema.describe('The 14 days the report covers.'),
  baselines: z.object({ threeMonths: baselineSchema, sixMonths: baselineSchema }),
  notes: z.array(z.string()).describe('How to read the figures.'),
  traffic: trafficSectionSchema.describe(
    'The period against the 3- and 6-month baselines: visitors, visits, views, bounce rate and visit duration.',
  ),
});

export type ReportData = z.infer<typeof reportDataSchema>;

export interface ReportSite {
  site: string;
  websiteId: string;
  lowVolumeThreshold: number;
}

// Fetches every window at once. One failed request fails the whole report:
// a report is never built from part of its data.
export async function collectReportData(
  reportSite: ReportSite,
  to: string,
  fetchStats: WebsiteStatsFetcher,
): Promise<ReportData> {
  const { period, blocks } = reportWindows(to);
  const statsOf = (window: DateWindow) => fetchStats(reportSite.websiteId, windowTimeRange(window));
  const [periodStats, blockStats] = await Promise.all([
    statsOf(period),
    Promise.all(blocks.map(async (window) => ({ window, stats: await statsOf(window) }))),
  ]);
  return {
    site: reportSite.site,
    websiteId: reportSite.websiteId,
    period,
    baselines: {
      threeMonths: baselineOf(blocks.slice(-THREE_MONTH_BLOCKS)),
      sixMonths: baselineOf(blocks.slice(-SIX_MONTH_BLOCKS)),
    },
    notes: [...REPORT_NOTES],
    traffic: buildTrafficSection(periodStats, blockStats, reportSite.lowVolumeThreshold),
  };
}

// `blocks` is never empty: reportWindows always makes SIX_MONTH_BLOCKS of them.
function baselineOf(blocks: readonly DateWindow[]) {
  const first = blocks[0];
  const last = blocks.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error('A baseline needs at least one block.');
  }
  return { from: first.from, to: last.to, blockCount: blocks.length };
}
