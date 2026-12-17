import type { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';
import { withCallLog } from './callLog.js';
import { textResult } from './result.js';

export interface InstructionsTool {
  name: string;
  title: string;
  description: string;
}

// Registers a read-only tool that takes nothing and returns a prompt, in Markdown.
export function registerInstructionsTool(
  server: McpServer,
  tool: InstructionsTool,
  instructions: string,
  logger: Logger,
): void {
  server.registerTool(
    tool.name,
    {
      title: tool.title,
      description: tool.description,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    withCallLog(logger, tool.name, () => textResult(instructions)),
  );
}
