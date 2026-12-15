import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { checkSitesHaveContext, loadContextCatalog } from './context/catalog.js';
import { createLogger, type Logger } from './logger.js';
import { loadReportInstructions } from './prompts/instructions.js';
import { createServerFactory } from './server.js';
import { loadSettings, type Settings } from './settings.js';
import { startHttpServer } from './transports/http.js';
import { checkUmamiConnection } from './umami/connection.js';
import { fetchWebsiteStats } from './umami/stats.js';
import { readServerVersion } from './version.js';

const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM'] as const;

async function main(): Promise<void> {
  const settings = loadSettings();
  const logger = createLogger(settings.logging);
  const version = readServerVersion();
  logger.info({ ...version, transport: settings.server.transport }, 'Starting');
  const catalog = loadContextCatalog(settings.context.directory);
  logger.info(
    {
      directory: settings.context.directory,
      documents: catalog.documents.length,
      sites: catalog.sites,
    },
    'Context loaded',
  );
  checkSitesHaveContext(catalog, Object.keys(settings.sites), settings.context.directory);
  const reportInstructions = loadReportInstructions(settings.prompts.directory);
  logger.info({ directory: settings.prompts.directory }, 'Prompts loaded');
  const factory = createServerFactory({
    version,
    checkUmamiConnection: () => checkUmamiConnection(settings.umami),
    context: { catalog, lookbackDays: settings.context.lookbackDays },
    reportData: {
      sites: settings.sites,
      fetchStats: (websiteId, range) => fetchWebsiteStats(settings.umami, websiteId, range),
      now: () => new Date(),
    },
    reportInstructions,
    logger,
  });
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
  logger.info({ url: server.url.href }, 'Listening');
  for (const signal of SHUTDOWN_SIGNALS) {
    process.once(signal, () => {
      logger.info({ signal }, 'Shutting down');
      void server.close();
    });
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`analytics-reporting-mcp failed to start: ${message}\n`);
  process.exitCode = 1;
});
