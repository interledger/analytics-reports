// Turns the sections the LLM wrote into the report PDF. It collects the
// figures again for the same site and last day as getReportData, checks every
// placeholder against them, fills the template and prints it. The LLM never
// sends a number; every figure in the PDF comes from Umami through this call.

import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { Logger } from '../logger.js';
import { checkSections, type ResolvedSections } from '../render/figureReferences.js';
import { PdfRenderError, type RenderedPdf } from '../render/pdf.js';
import { sectionsSchema } from '../render/sections.js';
import { reportPage, type ReportAssets } from '../render/template/reportPage.js';
import type { ReportData } from '../report/reportData.js';
import type { ServerVersion } from '../version.js';
import { withCallLog } from './callLog.js';
import type { ReportContextSource } from './getReportContext.js';
import {
  collectReport,
  reportRequestOf,
  type ReportDataSource,
  type ReportRequest,
} from './reportRequest.js';
import { errorResult } from './result.js';

export const RENDER_REPORT_TOOL = 'renderReport';

/** The opening of a rejection: the agent fixes the sections and calls again only on it. */
export const SECTIONS_REJECTED = 'The sections were rejected.';

const PDF_MEDIA_TYPE = 'application/pdf';

export interface ReportRenderer {
  assets: ReportAssets;
  renderPdf: (html: string) => Promise<RenderedPdf>;
}

export interface RenderReportDependencies {
  reportData: ReportDataSource;
  context: ReportContextSource;
  renderer: ReportRenderer;
  version: ServerVersion;
}

const inputSchema = z.object({
  site: z.string().min(1).describe('The site the report is for, for example interledger-org.'),
  to: z.iso
    .date()
    .describe(
      'The last day of the period, YYYY-MM-DD, in UTC: copy period.to from the getReportData ' +
        'output, so both calls cover the same 14 days.',
    ),
  sections: sectionsSchema.describe('The prose of the report, with placeholders for figures.'),
});

export function registerRenderReport(
  server: McpServer,
  dependencies: RenderReportDependencies,
  logger: Logger,
): void {
  server.registerTool(
    RENDER_REPORT_TOOL,
    {
      title: 'Render report',
      description:
        'Renders the biweekly report as a tagged PDF from the sections you wrote. It fetches ' +
        'the figures again for the site and last day, checks every placeholder against them ' +
        `and returns the PDF as an embedded resource. If the sections break a rule, the answer ` +
        `starts with "${SECTIONS_REJECTED}" and lists every problem: fix them and call again.`,
      inputSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    withCallLog(logger, RENDER_REPORT_TOOL, async ({ site, to, sections }) => {
      const request = reportRequestOf(dependencies.reportData, site, to);
      if (!request.ok) return request.result;
      const data = await collectReport(dependencies.reportData, request.value);
      if (!data.ok) return data.result;
      const check = checkSections(sections, data.value, dependencies.context);
      if (!check.ok) return rejection(check.problems);
      return renderedReport(dependencies, request.value, data.value, check.sections);
    }),
  );
}

function rejection(problems: readonly string[]): CallToolResult {
  const list = problems.map((problem) => `- ${problem}`).join('\n');
  return errorResult(`${SECTIONS_REJECTED} Fix each problem and call renderReport again:\n${list}`);
}

// A PDF that cannot be printed answers the call; any other error is a bug and throws.
async function renderedReport(
  { renderer, version }: RenderReportDependencies,
  { reportSite, lastDay }: ReportRequest,
  data: ReportData,
  sections: ResolvedSections,
): Promise<CallToolResult> {
  const page = reportPage({
    data,
    sections,
    thresholds: reportSite,
    assets: renderer.assets,
    version,
  });
  try {
    const { pdf, pageCount } = await renderer.renderPdf(page.toString());
    return pdfResult(reportSite.site, lastDay, pdf, pageCount);
  } catch (error) {
    if (error instanceof PdfRenderError) {
      return errorResult(`Cannot render the report PDF. ${error.message}`);
    }
    throw error;
  }
}

function pdfResult(site: string, lastDay: string, pdf: Uint8Array, pageCount: number) {
  const fileName = `${site}-traffic-report-${lastDay}.pdf`;
  const pages = pageCount === 1 ? '1 page' : `${String(pageCount)} pages`;
  return {
    content: [
      {
        type: 'resource' as const,
        resource: {
          uri: `report:///${site}/${lastDay}.pdf`,
          mimeType: PDF_MEDIA_TYPE,
          blob: Buffer.from(pdf).toString('base64'),
        },
      },
      { type: 'text' as const, text: `Rendered ${fileName}: ${pages}.` },
    ],
  };
}
