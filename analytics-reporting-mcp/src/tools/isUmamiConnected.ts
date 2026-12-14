import type { McpServer } from '@modelcontextprotocol/server';
import { umamiConnectionStatusSchema, type UmamiConnectionStatus } from '../umami/connection.js';
import { structuredResult } from './result.js';

export const IS_UMAMI_CONNECTED_TOOL = 'isUmamiConnected';

export type UmamiConnectionCheck = () => Promise<UmamiConnectionStatus>;

export function registerIsUmamiConnected(
  server: McpServer,
  checkConnection: UmamiConnectionCheck,
): void {
  server.registerTool(
    IS_UMAMI_CONNECTED_TOOL,
    {
      title: 'Is Umami connected',
      description:
        'Checks that the Umami API can be reached and accepts the configured credentials.',
      outputSchema: umamiConnectionStatusSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => structuredResult(await checkConnection()),
  );
}
