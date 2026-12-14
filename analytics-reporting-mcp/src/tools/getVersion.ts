import type { McpServer } from '@modelcontextprotocol/server';
import { serverVersionSchema, type ServerVersion } from '../version.js';
import { structuredResult } from './result.js';

export const GET_VERSION_TOOL = 'getVersion';

export function registerGetVersion(server: McpServer, version: ServerVersion): void {
  server.registerTool(
    GET_VERSION_TOOL,
    {
      title: 'Get version',
      description: 'Returns the name and version of the analytics reporting MCP server.',
      outputSchema: serverVersionSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => structuredResult(version),
  );
}
