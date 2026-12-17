import { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from './logger.js';
import { registerContextResources } from './resources/context.js';
import { registerGetAnswerInstructions } from './tools/getAnswerInstructions.js';
import { registerGetReportContext, type ReportContextSource } from './tools/getReportContext.js';
import { registerGetReportData, type ReportDataSource } from './tools/getReportData.js';
import { registerGetReportInstructions } from './tools/getReportInstructions.js';
import { registerGetVersion } from './tools/getVersion.js';
import { registerIsUmamiConnected, type UmamiConnectionCheck } from './tools/isUmamiConnected.js';
import { registerRenderReport, type ReportRenderer } from './tools/renderReport.js';
import type { ServerVersion } from './version.js';

export interface ServerDependencies {
  version: ServerVersion;
  checkUmamiConnection: UmamiConnectionCheck;
  context: ReportContextSource;
  reportData: ReportDataSource;
  /** The report prompt, in Markdown, read at start-up. */
  reportInstructions: string;
  /** The answer prompt, in Markdown, read at start-up. */
  answerInstructions: string;
  /** The report page's assets and the PDF printer. */
  renderer: ReportRenderer;
  logger: Logger;
}

export type McpServerFactory = () => McpServer;

export function createServerFactory(dependencies: ServerDependencies): McpServerFactory {
  return () => createMcpServer(dependencies);
}

function createMcpServer({
  version,
  checkUmamiConnection,
  context,
  reportData,
  reportInstructions,
  answerInstructions,
  renderer,
  logger,
}: ServerDependencies): McpServer {
  const server = new McpServer({ name: version.name, version: version.version });
  registerGetVersion(server, version, logger);
  registerIsUmamiConnected(server, checkUmamiConnection, logger);
  registerGetReportContext(server, context, logger);
  registerGetReportData(server, reportData, logger);
  registerGetReportInstructions(server, reportInstructions, logger);
  registerGetAnswerInstructions(server, answerInstructions, logger);
  registerRenderReport(server, { reportData, context, renderer, version }, logger);
  registerContextResources(server, context.catalog, logger);
  return server;
}
