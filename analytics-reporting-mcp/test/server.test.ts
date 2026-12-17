import type { Client } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/logger.js';
import type { ReportDataSource } from '../src/tools/getReportData.js';
import type { UmamiConnectionStatus } from '../src/umami/connection.js';
import { UmamiRequestError, type WebsiteStatsFetcher } from '../src/umami/stats.js';
import {
  ANSWER_INSTRUCTIONS,
  connectClient,
  contextSource,
  fakeRenderer,
  memoryDestination,
  NEWSLETTER,
  NOW,
  REPORT_INSTRUCTIONS,
  reportDataSource,
  WEBSITE_ID,
  fakeUmami,
} from './helpers.js';

const VERSION = { name: 'analytics-reporting-mcp', version: '1.2.3' };
const CONNECTED: UmamiConnectionStatus = {
  reachable: true,
  authenticated: true,
  apiUrl: 'https://umami.example.com/api',
  message: 'Umami is reachable and accepted the API key.',
};

const clients: Client[] = [];
let logLines: string[] = [];

async function connectedClient(
  checkUmamiConnection: () => Promise<UmamiConnectionStatus> = () => Promise.resolve(CONNECTED),
  reportData: ReportDataSource = reportDataSource(),
): Promise<Client> {
  const destination = memoryDestination();
  logLines = destination.lines;
  const client = await connectClient({
    version: VERSION,
    checkUmamiConnection,
    context: contextSource(),
    reportData,
    reportInstructions: REPORT_INSTRUCTIONS,
    answerInstructions: ANSWER_INSTRUCTIONS,
    renderer: fakeRenderer(),
    logger: createLogger({ level: 'DEBUG', json: true }, destination),
  });
  clients.push(client);
  return client;
}

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

describe('MCP server', () => {
  it('reports its name and version to the client', async () => {
    const client = await connectedClient();
    expect(client.getServerVersion()).toMatchObject(VERSION);
  });

  it('lists its tools', async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'getAnswerInstructions',
      'getReportContext',
      'getReportData',
      'getReportInstructions',
      'getVersion',
      'isUmamiConnected',
      'renderReport',
    ]);
  });

  it('lists each context file as a resource', async () => {
    const client = await connectedClient();
    const { resources } = await client.listResources();
    expect(resources.map((resource) => resource.uri)).toEqual([
      'context:///example-org/guide.md',
      'context:///example-org/newsletter/2026-11.md',
      'context:///other-org/guide.md',
      'context:///umami.md',
    ]);
    expect(resources[1]).toMatchObject({
      name: 'example-org/newsletter/2026-11.md',
      title: 'Newsletter, November 2026',
      description: 'The grant opens.',
      mimeType: 'text/markdown',
    });
  });

  it('reads a context resource', async () => {
    const client = await connectedClient();
    const uri = 'context:///example-org/newsletter/2026-11.md';
    const { contents } = await client.readResource({ uri });
    expect(contents).toEqual([{ uri, mimeType: 'text/markdown', text: NEWSLETTER }]);
  });

  it('answers getReportContext with the documents for the site and period', async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: 'getReportContext',
      arguments: { site: 'example-org', from: '2026-12-01', to: '2026-12-14' },
    });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      site: 'example-org',
      from: '2026-12-01',
      to: '2026-12-14',
      lookbackDays: 31,
      documents: [
        { path: 'example-org/guide.md', title: 'Example site guide' },
        {
          path: 'example-org/newsletter/2026-11.md',
          uri: 'context:///example-org/newsletter/2026-11.md',
          sentAt: '2026-11-19T19:02:38Z',
          text: NEWSLETTER,
        },
        { path: 'umami.md', title: 'Umami' },
      ],
    });
  });

  it('answers getReportContext for an unknown site with the known sites', async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: 'getReportContext',
      arguments: { site: 'nowhere', from: '2026-12-01', to: '2026-12-14' },
    });
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      {
        type: 'text',
        text: 'Unknown site nowhere. The sites with context are: example-org, other-org.',
      },
    ]);
  });

  it('answers getReportContext for a period that ends before it starts', async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: 'getReportContext',
      arguments: { site: 'example-org', from: '2026-12-14', to: '2026-12-01' },
    });
    expect(result.isError).toBe(true);
  });

  it('rejects a getReportContext date that is not YYYY-MM-DD', async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: 'getReportContext',
      arguments: { site: 'example-org', from: '1 December', to: '2026-12-14' },
    });
    expect(result.isError).toBe(true);
  });

  it('answers getReportData with the figures of the period and its baselines', async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: 'getReportData',
      arguments: { site: 'example-org', to: '2026-12-13' },
    });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      site: 'example-org',
      siteName: 'example.org',
      websiteId: WEBSITE_ID,
      collectedAt: NOW,
      period: { from: '2026-11-30', to: '2026-12-13' },
      baselines: {
        threeMonths: { from: '2026-09-07', to: '2026-11-29', blockCount: 6 },
        sixMonths: { from: '2026-06-15', to: '2026-11-29', blockCount: 12 },
      },
      traffic: {
        period: { visitors: 1_000, bounceRatePercent: 50, avgVisitDurationSeconds: 100 },
        changes: { visitors: { threeMonths: { percentChange: 0, lowVolume: false } } },
      },
    });
  });

  it('ends the getReportData period yesterday by default', async () => {
    const fetchStats = vi.fn<WebsiteStatsFetcher>().mockResolvedValue({
      pageviews: 0,
      visitors: 0,
      visits: 0,
      bounces: 0,
      totaltimeSeconds: 0,
    });
    const client = await connectedClient(
      undefined,
      reportDataSource(fakeUmami({ stats: fetchStats })),
    );
    const result = await client.callTool({
      name: 'getReportData',
      arguments: { site: 'example-org' },
    });
    expect(result.structuredContent).toMatchObject({
      period: { from: '2026-11-30', to: '2026-12-13' },
    });
    // The site's windows; the rates' page visitors are stats calls with a path filter.
    const withoutFilters = fetchStats.mock.calls.filter(([, , filters]) => filters === undefined);
    expect(withoutFilters).toHaveLength(14);
  });

  it('answers getReportData for a period that is not over yet', async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: 'getReportData',
      arguments: { site: 'example-org', to: '2026-12-14' },
    });
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      {
        type: 'text',
        text: 'The period must end before today (2026-12-14, UTC): 2026-12-14 is not over yet.',
      },
    ]);
  });

  it.each(['nowhere', 'constructor'])(
    'answers getReportData for an unknown site %s with the configured sites',
    async (site) => {
      const client = await connectedClient();
      const result = await client.callTool({
        name: 'getReportData',
        arguments: { site, to: '2026-12-13' },
      });
      expect(result.isError).toBe(true);
      expect(result.content).toEqual([
        { type: 'text', text: `Unknown site ${site}. The configured sites are: example-org.` },
      ]);
    },
  );

  it('answers getReportData with an error when one Umami request fails', async () => {
    const fetchStats = vi
      .fn<WebsiteStatsFetcher>()
      .mockRejectedValue(new UmamiRequestError('Umami did not answer within 1000 ms.'));
    const client = await connectedClient(
      undefined,
      reportDataSource(fakeUmami({ stats: fetchStats })),
    );
    const result = await client.callTool({
      name: 'getReportData',
      arguments: { site: 'example-org', to: '2026-12-13' },
    });
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      {
        type: 'text',
        text: 'Cannot collect the report data. Umami did not answer within 1000 ms.',
      },
    ]);
  });

  it('fails getReportData on an error that is not an Umami request error', async () => {
    const fetchStats = vi.fn<WebsiteStatsFetcher>().mockRejectedValue(new Error('bug'));
    const client = await connectedClient(
      undefined,
      reportDataSource(fakeUmami({ stats: fetchStats })),
    );
    const result = await client.callTool({
      name: 'getReportData',
      arguments: { site: 'example-org', to: '2026-12-13' },
    });
    expect(result.isError).toBe(true);
  });

  it('answers getReportInstructions with the report prompt', async () => {
    const client = await connectedClient();
    const result = await client.callTool({ name: 'getReportInstructions', arguments: {} });
    expect(result.isError).toBeFalsy();
    expect(result.content).toEqual([{ type: 'text', text: REPORT_INSTRUCTIONS }]);
  });

  it('answers getAnswerInstructions with the answer prompt', async () => {
    const client = await connectedClient();
    const result = await client.callTool({ name: 'getAnswerInstructions', arguments: {} });
    expect(result.isError).toBeFalsy();
    expect(result.content).toEqual([{ type: 'text', text: ANSWER_INSTRUCTIONS }]);
  });

  it('answers getVersion with the server version', async () => {
    const client = await connectedClient();
    const result = await client.callTool({ name: 'getVersion', arguments: {} });
    expect(result.structuredContent).toEqual(VERSION);
  });

  it('answers isUmamiConnected with the probe result', async () => {
    const disconnected = { ...CONNECTED, reachable: false, authenticated: false, message: 'Down.' };
    const client = await connectedClient(() => Promise.resolve(disconnected));
    const result = await client.callTool({ name: 'isUmamiConnected', arguments: {} });
    expect(result.structuredContent).toEqual(disconnected);
    expect(result.isError).toBeFalsy();
  });

  it('logs each tool call at debug level', async () => {
    const client = await connectedClient();
    await client.callTool({ name: 'getVersion', arguments: {} });
    const entries = logLines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(entries).toEqual([
      expect.objectContaining({
        severity: 'DEBUG',
        message: 'Tool call started',
        tool: 'getVersion',
      }),
      expect.objectContaining({
        severity: 'DEBUG',
        message: 'Tool call finished',
        tool: 'getVersion',
        isError: false,
        durationMs: expect.any(Number) as number,
      }),
    ]);
  });

  it('logs a tool call that throws', async () => {
    const client = await connectedClient(() => Promise.reject(new Error('boom')));
    const result = await client.callTool({ name: 'isUmamiConnected', arguments: {} });
    expect(result.isError).toBe(true);
    const failed = logLines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((entry) => entry.message === 'Tool call failed');
    expect(failed).toMatchObject({ severity: 'DEBUG', tool: 'isUmamiConnected' });
  });
});
