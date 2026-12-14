import type { McpServer } from '@modelcontextprotocol/server';
import type { ContextCatalog } from '../context/catalog.js';
import type { Logger } from '../logger.js';

const MARKDOWN = 'text/markdown';

// One resource for each context file, so a client can list and read them.
export function registerContextResources(
  server: McpServer,
  catalog: ContextCatalog,
  logger: Logger,
): void {
  for (const document of catalog.documents) {
    server.registerResource(
      document.path,
      document.uri,
      { title: document.title, description: document.description, mimeType: MARKDOWN },
      () => {
        logger.debug({ resource: document.uri }, 'Resource read');
        return { contents: [{ uri: document.uri, mimeType: MARKDOWN, text: document.text }] };
      },
    );
  }
}
