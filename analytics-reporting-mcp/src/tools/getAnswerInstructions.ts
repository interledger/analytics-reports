import type { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';
import { GET_REPORT_INSTRUCTIONS_TOOL } from './getReportInstructions.js';
import { registerInstructionsTool } from './instructionsTool.js';

export const GET_ANSWER_INSTRUCTIONS_TOOL = 'getAnswerInstructions';

export function registerGetAnswerInstructions(
  server: McpServer,
  instructions: string,
  logger: Logger,
): void {
  registerInstructionsTool(
    server,
    {
      name: GET_ANSWER_INSTRUCTIONS_TOOL,
      title: 'Get answer instructions',
      description:
        "Returns the instructions for answering a question about a site's analytics, in " +
        'Markdown: which tools to call, the rules for figures and how to format the answer. ' +
        `Call it first for every question. For the biweekly report, use ${GET_REPORT_INSTRUCTIONS_TOOL}.`,
    },
    instructions,
    logger,
  );
}
