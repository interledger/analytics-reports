import type { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';
import { umamiConnectionStatusSchema, type UmamiConnectionStatus } from '../umami/connection.js';
import { withCallLog } from './callLog.js';
import { structuredResult } from './result.js';

export const IS_UMAMI_CONNECTED_TOOL = 'isUmamiConnected';

export type UmamiConnectionCheck = () => Promise<UmamiConnectionStatus>;

export function registerIsUmamiConnected(
  server: McpServer,
  checkConnection: UmamiConnectionCheck,
  logger: Logger,
): void {
  server.registerTool(
    IS_UMAMI_CONNECTED_TOOL,
    {
      title: 'Is Umami connected',
      description: 'Checks that the Umami API can be reached and accepts the configured API key.',
      outputSchema: umamiConnectionStatusSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    withCallLog(logger, IS_UMAMI_CONNECTED_TOOL, async () =>
      structuredResult(await checkConnection()),
    ),
  );
}
