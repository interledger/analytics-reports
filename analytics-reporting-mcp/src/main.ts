import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { checkSitesHaveContext, loadContextCatalog } from './context/catalog.js';
import { errorMessage } from './errors.js';
import { createLogger, type Logger } from './logger.js';
import { loadInstructions } from './prompts/instructions.js';
import { renderPdf } from './render/pdf.js';
import { DEFAULT_ASSETS_DIRECTORY, loadReportAssets } from './render/template/assets.js';
import { createServerFactory } from './server.js';
import { loadSettings, type Settings } from './settings.js';
import { startHttpServer } from './transports/http.js';
import { checkUmamiConnection } from './umami/connection.js';
import { MAX_PARALLEL_UMAMI_REQUESTS, withConcurrencyLimit } from './umami/concurrency.js';
import { createUmamiReader } from './umami/reader.js';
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
  const instructions = loadInstructions(settings.prompts.directory);
  logger.info({ directory: settings.prompts.directory }, 'Prompts loaded');
  const reportAssets = loadReportAssets();
  logger.info({ directory: DEFAULT_ASSETS_DIRECTORY }, 'Report assets loaded');
  const factory = createServerFactory({
    version,
    checkUmamiConnection: () => checkUmamiConnection(settings.umami),
    context: { catalog, lookbackDays: settings.context.lookbackDays },
    reportData: {
      sites: settings.sites,
      umami: withConcurrencyLimit(createUmamiReader(settings.umami), MAX_PARALLEL_UMAMI_REQUESTS),
      now: () => new Date(),
    },
    reportInstructions: instructions.report,
    answerInstructions: instructions.answer,
    renderer: {
      assets: reportAssets,
      renderPdf: (html) => renderPdf(html, settings.renderer),
    },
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
  process.stderr.write(`analytics-reporting-mcp failed to start: ${errorMessage(error)}\n`);
  process.exitCode = 1;
});
