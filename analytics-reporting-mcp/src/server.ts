import { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from './logger.js';
import { registerContextResources } from './resources/context.js';
import { registerGetReportContext, type ReportContextSource } from './tools/getReportContext.js';
import { registerGetVersion } from './tools/getVersion.js';
import { registerIsUmamiConnected, type UmamiConnectionCheck } from './tools/isUmamiConnected.js';
import type { ServerVersion } from './version.js';

export interface ServerDependencies {
  version: ServerVersion;
  checkUmamiConnection: UmamiConnectionCheck;
  context: ReportContextSource;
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
  logger,
}: ServerDependencies): McpServer {
  const server = new McpServer({ name: version.name, version: version.version });
  registerGetVersion(server, version, logger);
  registerIsUmamiConnected(server, checkUmamiConnection, logger);
  registerGetReportContext(server, context, logger);
  registerContextResources(server, context.catalog, logger);
  return server;
}
