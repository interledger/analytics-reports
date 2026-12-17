// The data of one report: its windows, then one key per section. A new
// report item adds a section next to `traffic`.

import { z } from 'zod';
import type { UmamiReader } from '../umami/reader.js';
import { audienceSectionSchema, collectAudience } from './audience.js';
import { clicksSectionSchema, collectClicks } from './clicks.js';
import { buildSources, fetchSourcesRows, sourcesSectionSchema } from './sources.js';
import { buildTopPages, fetchTopPagesRows, topPagesSectionSchema } from './topPages.js';
import { buildTrafficSection, trafficSectionSchema, type TrafficThresholds } from './traffic.js';
import {
  baselineBlocks,
  lastYearWindow,
  listWindows,
  newestBlock,
  reportWindows,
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
  siteName: z
    .string()
    .describe(
      "The site's name for readers, such as interledger.org: use it, not site, in text people read.",
    ),
  websiteId: z.string().describe('The website ID in Umami.'),
  collectedAt: z
    .string()
    .describe(
      'When the figures were requested from Umami, ISO 8601 in UTC. renderReport fetches ' +
        'the same closed days again; Umami can still revise a past period slightly.',
    ),
  period: dateWindowSchema.describe('The 14 days the report covers.'),
  previousPeriod: dateWindowSchema.describe('The 14 days before the period: the newest block.'),
  lastYear: dateWindowSchema.describe(
    'The same 14 days last year: the period moved back 364 days, so weekdays line up.',
  ),
  baselines: z.object({ threeMonths: baselineSchema, sixMonths: baselineSchema }),
  notes: z.array(z.string()).describe('How to read the figures.'),
  traffic: trafficSectionSchema.describe(
    'The period against the 3- and 6-month baselines: visitors, visits, views, bounce rate and visit duration.',
  ),
  sources: sourcesSectionSchema.describe(
    'Where visitors came from, by visits: channels, top referring websites and top UTM campaigns, ' +
      'against a typical two weeks over the last three months.',
  ),
  topPages: topPagesSectionSchema.describe(
    'The top pages by views, as raw paths, with the visits that started and ended on each, ' +
      'against a typical two weeks over the last three months.',
  ),
  clicks: clicksSectionSchema.describe(
    'Clicks out to other sites and three conversion steps (grant pages to Submittable, newsletter ' +
      'and contact submit clicks), against a typical two weeks over the last three months. ' +
      'Blocks before the site tracked events give no baseline.',
  ),
  audience: audienceSectionSchema.describe(
    'Top countries and browser languages by visits, against a typical two weeks over the last three months.',
  ),
});

export type ReportData = z.infer<typeof reportDataSchema>;

export interface ReportSite extends TrafficThresholds {
  site: string;
  displayName?: string | undefined;
  websiteId: string;
  /** The day the site's event schema shipped, YYYY-MM-DD: event lists have no baseline before it. */
  eventsTrackedSince?: string | undefined;
}

// Fetches every window at once. One failed request fails the whole report:
// a report is never built from part of its data. `collectedAt` is the time
// the requests start.
export async function collectReportData(
  reportSite: ReportSite,
  to: string,
  umami: UmamiReader,
  collectedAt: Date,
): Promise<ReportData> {
  const windows = reportWindows(to);
  const { period, blocks } = windows;
  const lastYear = lastYearWindow(period);
  const statsOf = (window: DateWindow) =>
    umami.stats(reportSite.websiteId, windowTimeRange(window));
  const lists = listWindows(windows);
  const [periodStats, blockStats, lastYearStats, sourcesRows, topPagesRows, clicks, audience] =
    await Promise.all([
      statsOf(period),
      Promise.all(blocks.map(async (window) => ({ window, stats: await statsOf(window) }))),
      statsOf(lastYear),
      fetchSourcesRows(umami, reportSite.websiteId, lists),
      fetchTopPagesRows(umami, reportSite.websiteId, lists),
      collectClicks(umami, reportSite.websiteId, lists, reportSite),
      collectAudience(umami, reportSite.websiteId, lists, reportSite),
    ]);
  const baselines = baselineBlocks(blocks);
  return {
    site: reportSite.site,
    siteName: reportSite.displayName ?? reportSite.site,
    websiteId: reportSite.websiteId,
    collectedAt: collectedAt.toISOString(),
    period,
    previousPeriod: newestBlock(blocks),
    lastYear,
    baselines: {
      threeMonths: baselineOf(baselines.threeMonths),
      sixMonths: baselineOf(baselines.sixMonths),
    },
    notes: [...REPORT_NOTES],
    traffic: buildTrafficSection(periodStats, blockStats, reportSite, lastYearStats),
    sources: buildSources(sourcesRows, periodStats.visits, reportSite),
    topPages: buildTopPages(topPagesRows, periodStats.pageviews, reportSite),
    clicks,
    audience,
  };
}

// `blocks` is never empty: baselineBlocks checks their number.
function baselineOf(blocks: readonly DateWindow[]) {
  const first = blocks[0];
  const last = blocks.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error('A baseline needs at least one block.');
  }
  return { from: first.from, to: last.to, blockCount: blocks.length };
}
