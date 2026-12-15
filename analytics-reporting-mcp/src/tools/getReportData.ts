import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { Logger } from '../logger.js';
import { collectReportData, reportDataSchema } from '../report/reportData.js';
import { addDays, todayUtc } from '../report/windows.js';
import type { SiteSettings, SitesSettings } from '../settings.js';
import { UmamiRequestError, type WebsiteStatsFetcher } from '../umami/stats.js';
import { withCallLog } from './callLog.js';
import { errorResult, structuredResult } from './result.js';

export const GET_REPORT_DATA_TOOL = 'getReportData';

export interface ReportDataSource {
  sites: SitesSettings;
  fetchStats: WebsiteStatsFetcher;
  /** The current time. A call reads it once: for today's date and for collectedAt. */
  now: () => Date;
}

const inputSchema = z.object({
  site: z.string().min(1).describe('The site the report is for, for example interledger-org.'),
  to: z.iso
    .date()
    .optional()
    .describe(
      'The last day of the 14-day reporting period, YYYY-MM-DD, in UTC. It must be before ' +
        'today. Defaults to yesterday.',
    ),
});

export function registerGetReportData(
  server: McpServer,
  source: ReportDataSource,
  logger: Logger,
): void {
  server.registerTool(
    GET_REPORT_DATA_TOOL,
    {
      title: 'Get report data',
      description:
        'Returns the Umami figures of the biweekly report for one site: the 14-day period ' +
        'against the 3- and 6-month baselines, with the changes already worked out. Every ' +
        'figure has a fixed path, such as traffic.changes.visitors.threeMonths.percentChange. ' +
        'Each metric in traffic.changes has an anomaly flag, up, down or null: explain only ' +
        'the flagged metrics.',
      inputSchema,
      outputSchema: reportDataSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    withCallLog(logger, GET_REPORT_DATA_TOOL, async ({ site, to }) => {
      const siteSettings = siteSettingsOf(source.sites, site);
      if (siteSettings === undefined) {
        const known = Object.keys(source.sites).join(', ');
        return errorResult(`Unknown site ${site}. The configured sites are: ${known}.`);
      }
      const now = source.now();
      const today = todayUtc(now);
      const lastDay = to ?? addDays(today, -1);
      if (lastDay >= today) {
        return errorResult(
          `The period must end before today (${today}, UTC): ${lastDay} is not over yet.`,
        );
      }
      try {
        const reportSite = { site, ...siteSettings };
        const data = await collectReportData(reportSite, lastDay, source.fetchStats, now);
        return structuredResult(data);
      } catch (error) {
        if (error instanceof UmamiRequestError) {
          return errorResult(`Cannot collect the report data. ${error.message}`);
        }
        throw error;
      }
    }),
  );
}

// Own keys only, so a site named like an Object method, such as constructor,
// is not found by accident.
function siteSettingsOf(sites: SitesSettings, site: string): SiteSettings | undefined {
  return Object.hasOwn(sites, site) ? sites[site] : undefined;
}
