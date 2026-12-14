import type { CallToolResult } from '@modelcontextprotocol/server';

// Returns the output both as structured content and as JSON text, for clients
// that read only the text.
export function structuredResult(output: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(output) }],
    structuredContent: output,
  };
}
