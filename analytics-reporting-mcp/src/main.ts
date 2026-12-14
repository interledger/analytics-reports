import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createLogger, type Logger } from './logger.js';
import { createServerFactory } from './server.js';
import { loadSettings, type Settings } from './settings.js';
import { startHttpServer } from './transports/http.js';
import { checkUmamiConnection } from './umami/connection.js';
import { readServerVersion } from './version.js';

const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM'] as const;

async function main(): Promise<void> {
  const settings = loadSettings(process.env);
  const logger = createLogger(settings.logLevel);
  const version = readServerVersion();
  const factory = createServerFactory({
    version,
    checkUmamiConnection: () => checkUmamiConnection(settings.umami),
  });
  logger.info('Starting', { ...version, transport: settings.server.transport });
  if (settings.server.transport === 'stdio') {
    serveStdio(factory);
    return;
  }
  await serveHttp(settings, factory, logger);
}

async function serveHttp(
  settings: Settings,
  factory: ReturnType<typeof createServerFactory>,
  logger: Logger,
): Promise<void> {
  const server = await startHttpServer(settings.server, factory, logger);
  logger.info('Listening', { url: server.url.href });
  for (const signal of SHUTDOWN_SIGNALS) {
    process.once(signal, () => {
      logger.info('Shutting down', { signal });
      void server.close();
    });
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`analytics-reporting-mcp failed to start: ${message}\n`);
  process.exitCode = 1;
});
