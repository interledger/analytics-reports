import type { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';
import { serverVersionSchema, type ServerVersion } from '../version.js';
import { withCallLog } from './callLog.js';
import { structuredResult } from './result.js';

export const GET_VERSION_TOOL = 'getVersion';

export function registerGetVersion(
  server: McpServer,
  version: ServerVersion,
  logger: Logger,
): void {
  server.registerTool(
    GET_VERSION_TOOL,
    {
      title: 'Get version',
      description: 'Returns the name and version of the analytics reporting MCP server.',
      outputSchema: serverVersionSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    withCallLog(logger, GET_VERSION_TOOL, () => structuredResult(version)),
  );
}
