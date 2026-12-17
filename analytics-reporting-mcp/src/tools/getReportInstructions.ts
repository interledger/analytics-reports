import type { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';
import { registerInstructionsTool } from './instructionsTool.js';

export const GET_REPORT_INSTRUCTIONS_TOOL = 'getReportInstructions';

export function registerGetReportInstructions(
  server: McpServer,
  instructions: string,
  logger: Logger,
): void {
  registerInstructionsTool(
    server,
    {
      name: GET_REPORT_INSTRUCTIONS_TOOL,
      title: 'Get report instructions',
      description:
        'Returns the instructions for writing the biweekly traffic report, in Markdown: which ' +
        'tools to call, how to read the figures, and the sections to send to renderReport. ' +
        'Call it first.',
    },
    instructions,
    logger,
  );
}
