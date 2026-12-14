import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { selectReportContext, type ContextCatalog } from '../context/catalog.js';
import type { Logger } from '../logger.js';
import { withCallLog } from './callLog.js';
import { errorResult, structuredResult } from './result.js';

export const GET_REPORT_CONTEXT_TOOL = 'getReportContext';

export interface ReportContextSource {
  catalog: ContextCatalog;
  lookbackDays: number;
}

const inputSchema = z.object({
  site: z.string().min(1).describe('The site the report is for, for example interledger-org.'),
  from: z.iso.date().describe('The first day of the reporting period, YYYY-MM-DD, in UTC.'),
  to: z.iso.date().describe('The last day of the reporting period, YYYY-MM-DD, in UTC.'),
});

const reportContextSchema = z.object({
  site: z.string(),
  from: z.string(),
  to: z.string(),
  lookbackDays: z
    .number()
    .describe('Dated documents sent this many days before the period are included.'),
  documents: z.array(
    z.object({
      uri: z.string().describe('The resource URI of the document.'),
      path: z.string().describe('The path in the context folder of interledger/analytics-reports.'),
      title: z.string(),
      sentAt: z
        .string()
        .optional()
        .describe('When a dated document, such as a newsletter, was sent.'),
      text: z.string().describe('The whole document, in Markdown.'),
    }),
  ),
});

export function registerGetReportContext(
  server: McpServer,
  source: ReportContextSource,
  logger: Logger,
): void {
  server.registerTool(
    GET_REPORT_CONTEXT_TOOL,
    {
      title: 'Get report context',
      description:
        'Returns the context documents for one site and reporting period: the guides that ' +
        'explain how to read the site analytics, and the newsletters and announcements sent ' +
        'in the period or shortly before it.',
      inputSchema,
      outputSchema: reportContextSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    withCallLog(logger, GET_REPORT_CONTEXT_TOOL, ({ site, from, to }) => {
      if (!source.catalog.sites.includes(site)) {
        return errorResult(
          `Unknown site ${site}. The sites with context are: ${source.catalog.sites.join(', ')}.`,
        );
      }
      if (from > to) {
        return errorResult(`The period starts (${from}) after it ends (${to}).`);
      }
      const documents = selectReportContext(
        source.catalog,
        site,
        { from, to },
        source.lookbackDays,
      );
      return structuredResult({
        site,
        from,
        to,
        lookbackDays: source.lookbackDays,
        documents: documents.map(({ uri, path, title, sentAt, text }) => ({
          uri,
          path,
          title,
          ...(sentAt === undefined ? {} : { sentAt }),
          text,
        })),
      });
    }),
  );
}
