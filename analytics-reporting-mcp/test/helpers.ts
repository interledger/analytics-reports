import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Writable } from 'node:stream';
import type { Mock } from 'vitest';
import { loadContextCatalog } from '../src/context/catalog.js';
import { createLogger, type Logger } from '../src/logger.js';
import { collectReportData, type ReportData } from '../src/report/reportData.js';
import type { RenderedPdf } from '../src/render/pdf.js';
import { createServerFactory, type ServerDependencies } from '../src/server.js';
import type { ReportContextSource } from '../src/tools/getReportContext.js';
import type { ReportRenderer } from '../src/tools/renderReport.js';
import type { ReportDataSource } from '../src/tools/getReportData.js';
import type { SitesSettings, UmamiSettings } from '../src/settings.js';
import type { Fetch } from '../src/umami/client.js';
import type { UmamiReader } from '../src/umami/reader.js';
import type { WebsiteStats, WebsiteStatsFetcher } from '../src/umami/stats.js';

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// The URL of the nth request a fetch mock was given, as text.
export function requestedUrl(fetchMock: Mock<Fetch>, call = 0): string {
  const input = fetchMock.mock.calls[call]?.[0];
  return input instanceof Request ? input.url : (input?.toString() ?? '');
}

export function writeTempFile(name: string, content: string): string {
  const path = join(mkdtempSync(join(tmpdir(), 'analytics-reporting-mcp-')), name);
  writeFileSync(path, content);
  return path;
}

// Writes each file under a new temporary folder and returns the folder.
export function writeTempTree(files: Record<string, string>): string {
  const directory = mkdtempSync(join(tmpdir(), 'analytics-reporting-mcp-'));
  for (const [path, content] of Object.entries(files)) {
    const file = join(directory, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return directory;
}

export const NEWSLETTER = `---
title: Newsletter, November 2026
sent_at: 2026-11-19T19:02:38Z
utm:
  utm_source: hs_email
---

# Newsletter

The grant opens.
`;

export const SITE_GUIDE = `# Example site guide

What you need to know before you read the data.
`;

export const CONTEXT_FILES: Record<string, string> = {
  'umami.md': '# Umami\n\nHow Umami counts visitors.\n',
  'example-org/guide.md': SITE_GUIDE,
  'example-org/newsletter/2026-11.md': NEWSLETTER,
  'other-org/guide.md': '# Other site guide\n',
};

export const REPORT_INSTRUCTIONS = '# Biweekly report\n\nWrite the report.\n';
export const ANSWER_INSTRUCTIONS = '# Answering questions\n\nAnswer the question.\n';

export const PROMPT_FILES: Record<string, string> = {
  'biweekly-report.md': REPORT_INSTRUCTIONS,
  'answering-questions.md': ANSWER_INSTRUCTIONS,
};

export function contextSource(lookbackDays = 31): ReportContextSource {
  return { catalog: loadContextCatalog(writeTempTree(CONTEXT_FILES)), lookbackDays };
}

// Collects every log line, as text.
export function memoryDestination(): Writable & { lines: string[] } {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(...chunk.toString().split('\n').filter(Boolean));
      done();
    },
  });
  return Object.assign(destination, { lines });
}

export const silentLogger: Logger = createLogger(
  { level: 'ERROR', json: true },
  memoryDestination(),
);

export const umamiSettings: UmamiSettings = {
  apiUrl: 'https://umami.example.com/api',
  timeoutMs: 1_000,
  apiKey: 'not-a-real-key',
};

export const WEBSITE_ID = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';

export const SITES: SitesSettings = {
  'example-org': {
    displayName: 'example.org',
    websiteId: WEBSITE_ID,
    lowVolumeThreshold: 100,
    anomalyThresholdPercent: 20,
    anomalyThresholdPoints: 5,
  },
};

// The figures every window has, unless a test says otherwise.
export const WINDOW_STATS: WebsiteStats = {
  pageviews: 3_000,
  visitors: 1_000,
  visits: 1_500,
  bounces: 750,
  totaltimeSeconds: 150_000,
};

// The report data of a server whose clock reads NOW, on 2026-12-14 in UTC.
export const NOW = '2026-12-14T06:30:00.000Z';

// An Umami that answers every stats request with WINDOW_STATS, every list
// with no rows and every event stats request with zeros, unless overridden.
export function fakeUmami(overrides: Partial<UmamiReader> = {}): UmamiReader {
  return {
    stats: () => Promise.resolve(WINDOW_STATS),
    metricRows: () => Promise.resolve({ rows: [], capped: false }),
    eventValues: () => Promise.resolve([]),
    eventStats: () => Promise.resolve({ events: 0, visitors: 0, visits: 0 }),
    ...overrides,
  };
}

export function reportDataSource(umami: UmamiReader = fakeUmami()): ReportDataSource {
  return { sites: SITES, umami, now: () => new Date(NOW) };
}

// The period of a report whose last day is REPORT_TO.
export const REPORT_TO = '2026-12-13';
export const REPORT_PERIOD_START = Date.UTC(2026, 10, 30);

// The report data of example-org for the period ending REPORT_TO, collected
// at NOW, with Umami answering through umami.
export function exampleReportData(umami: UmamiReader): Promise<ReportData> {
  const settings = SITES['example-org'];
  if (settings === undefined) throw new Error('SITES has no example-org');
  return collectReportData({ site: 'example-org', ...settings }, REPORT_TO, umami, new Date(NOW));
}

// Answers the period with periodStats and every block with WINDOW_STATS.
export function periodFetcher(periodStats: WebsiteStats): WebsiteStatsFetcher {
  return (_websiteId, range) =>
    Promise.resolve(range.startAt === REPORT_PERIOD_START ? periodStats : WINDOW_STATS);
}

// The bytes the fake renderer returns, and its page count.
export const FAKE_PDF = new TextEncoder().encode('%PDF-1.7 fake');
export const FAKE_PAGE_COUNT = 2;

// A renderer with the page assets but no browser: it records each page it is
// given and returns FAKE_PDF, or what renderPdf returns.
export function fakeRenderer(
  renderPdf: (html: string) => Promise<RenderedPdf> = () =>
    Promise.resolve({ pdf: FAKE_PDF, pageCount: FAKE_PAGE_COUNT }),
): ReportRenderer & { pages: string[] } {
  const pages: string[] = [];
  return {
    assets: { css: 'body {}', logoSvg: '<svg></svg>' },
    renderPdf: (html) => {
      pages.push(html);
      return renderPdf(html);
    },
    pages,
  };
}

// A client connected to a server with the dependencies, in memory.
export async function connectClient(dependencies: ServerDependencies): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createServerFactory(dependencies)().connect(serverTransport);
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await client.connect(clientTransport);
  return client;
}
