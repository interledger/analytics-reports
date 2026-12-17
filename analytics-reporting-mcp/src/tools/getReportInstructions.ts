import type { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';
import { withCallLog } from './callLog.js';
import { textResult } from './result.js';

export const GET_REPORT_INSTRUCTIONS_TOOL = 'getReportInstructions';

export function registerGetReportInstructions(
  server: McpServer,
  instructions: string,
  logger: Logger,
): void {
  server.registerTool(
    GET_REPORT_INSTRUCTIONS_TOOL,
    {
      title: 'Get report instructions',
      description:
        'Returns the instructions for writing the biweekly traffic report, in Markdown: which ' +
        'tools to call, how to read the figures, and the sections to send to renderReport. ' +
        'Call it first.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    withCallLog(logger, GET_REPORT_INSTRUCTIONS_TOOL, () => textResult(instructions)),
  );
}
