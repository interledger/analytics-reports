import type { CallToolResult } from '@modelcontextprotocol/server';

// Returns the output both as structured content and as JSON text, for clients
// that read only the text.
export function structuredResult(output: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(output) }],
    structuredContent: output,
  };
}

export function textResult(text: string): CallToolResult {
  return { content: [{ type: 'text', text }] };
}

// A tool error the model can read and act on, such as an argument it can correct.
export function errorResult(message: string): CallToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}
