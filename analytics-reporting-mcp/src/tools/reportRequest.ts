// What getReportData and renderReport share: checking the site and the last
// day of the period, and collecting the figures. renderReport collects again
// rather than trusting figures sent back to it, so both tools must ask Umami
// the same way.

import type { CallToolResult } from '@modelcontextprotocol/server';
import { collectReportData, type ReportData, type ReportSite } from '../report/reportData.js';
import { addDays, todayUtc } from '../report/windows.js';
import type { SiteSettings, SitesSettings } from '../settings.js';
import type { UmamiReader } from '../umami/reader.js';
import { UmamiRequestError } from '../umami/stats.js';
import { errorResult } from './result.js';

export interface ReportDataSource {
  sites: SitesSettings;
  umami: UmamiReader;
  /** The current time. A call reads it once: for today's date and for collectedAt. */
  now: () => Date;
}

export interface ReportRequest {
  reportSite: ReportSite;
  /** The last day of the period, YYYY-MM-DD, in UTC. */
  lastDay: string;
  now: Date;
}

/** A value, or the error result that answers the tool call instead. */
export type Outcome<T> = { ok: true; value: T } | { ok: false; result: CallToolResult };

// The site's settings and the period's last day: `to`, or yesterday without it.
export function reportRequestOf(
  source: ReportDataSource,
  site: string,
  to: string | undefined,
): Outcome<ReportRequest> {
  const siteSettings = siteSettingsOf(source.sites, site);
  if (siteSettings === undefined) {
    const known = Object.keys(source.sites).join(', ');
    return failed(`Unknown site ${site}. The configured sites are: ${known}.`);
  }
  const now = source.now();
  const today = todayUtc(now);
  const lastDay = to ?? addDays(today, -1);
  if (lastDay >= today) {
    return failed(`The period must end before today (${today}, UTC): ${lastDay} is not over yet.`);
  }
  return { ok: true, value: { reportSite: { site, ...siteSettings }, lastDay, now } };
}

// A failed Umami request answers the call; any other error is a bug and throws.
export async function collectReport(
  source: ReportDataSource,
  request: ReportRequest,
): Promise<Outcome<ReportData>> {
  try {
    const { reportSite, lastDay, now } = request;
    const data = await collectReportData(reportSite, lastDay, source.umami, now);
    return { ok: true, value: data };
  } catch (error) {
    if (error instanceof UmamiRequestError) {
      return failed(`Cannot collect the report data. ${error.message}`);
    }
    throw error;
  }
}

function failed(message: string): { ok: false; result: CallToolResult } {
  return { ok: false, result: errorResult(message) };
}

// Own keys only, so a site named like an Object method, such as constructor,
// is not found by accident.
function siteSettingsOf(sites: SitesSettings, site: string): SiteSettings | undefined {
  return Object.hasOwn(sites, site) ? sites[site] : undefined;
}
