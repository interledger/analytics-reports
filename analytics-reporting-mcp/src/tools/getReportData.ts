import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { Logger } from '../logger.js';
import { reportDataSchema } from '../report/reportData.js';
import { withCallLog } from './callLog.js';
import { collectReport, reportRequestOf, type ReportDataSource } from './reportRequest.js';
import { structuredResult } from './result.js';

export type { ReportDataSource } from './reportRequest.js';

export const GET_REPORT_DATA_TOOL = 'getReportData';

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
      const request = reportRequestOf(source, site, to);
      if (!request.ok) return request.result;
      const data = await collectReport(source, request.value);
      return data.ok ? structuredResult(data.value) : data.result;
    }),
  );
}
