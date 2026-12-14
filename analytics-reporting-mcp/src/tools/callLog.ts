import type { CallToolResult } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';

export function withCallLog<Args extends unknown[]>(
  logger: Logger,
  tool: string,
  handler: (...args: Args) => CallToolResult | Promise<CallToolResult>,
): (...args: Args) => Promise<CallToolResult> {
  return async (...args) => {
    const started = performance.now();
    const durationMs = () => Math.round(performance.now() - started);
    logger.debug({ tool }, 'Tool call started');
    try {
      const result = await handler(...args);
      logger.debug(
        { tool, durationMs: durationMs(), isError: result.isError === true },
        'Tool call finished',
      );
      return result;
    } catch (error) {
      logger.debug({ tool, durationMs: durationMs(), err: error }, 'Tool call failed');
      throw error;
    }
  };
}
