import type { Client } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it } from 'vitest';
import { PdfRenderError } from '../src/render/pdf.js';
import type { Sections } from '../src/render/sections.js';
import type { TimeRange } from '../src/report/windows.js';
import { SECTIONS_REJECTED } from '../src/tools/renderReport.js';
import { UmamiRequestError, type WebsiteStatsFetcher } from '../src/umami/stats.js';
import {
  ANSWER_INSTRUCTIONS,
  connectClient,
  contextSource,
  FAKE_PDF,
  fakeRenderer,
  REPORT_INSTRUCTIONS,
  reportDataSource,
  silentLogger,
  WEBSITE_ID,
  WINDOW_STATS,
  fakeUmami,
} from './helpers.js';

const VERSION = { name: 'analytics-reporting-mcp', version: '1.2.3' };
// The server's clock reads 2026-12-14 (NOW in helpers.ts).
const TO = '2026-12-13';

// Nothing is flagged: every window has the same figures.
const SECTIONS: Sections = {
  summary: [
    'The site had {{traffic.period.visitors}} visitors.',
    'Traffic was in line with a typical two weeks.',
  ],
  anomalies: [],
  trafficNote: 'The figures need no caveat this time.',
};

const clients: Client[] = [];

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

async function connectedClient(
  fetchStats?: WebsiteStatsFetcher,
  renderer = fakeRenderer(),
): Promise<Client> {
  const client = await connectClient({
    version: VERSION,
    checkUmamiConnection: () => Promise.reject(new Error('not used')),
    context: contextSource(),
    reportData: reportDataSource(fakeUmami(fetchStats ? { stats: fetchStats } : {})),
    reportInstructions: REPORT_INSTRUCTIONS,
    answerInstructions: ANSWER_INSTRUCTIONS,
    renderer,
    logger: silentLogger,
  });
  clients.push(client);
  return client;
}

function render(client: Client, args: Record<string, unknown>) {
  return client.callTool({
    name: 'renderReport',
    arguments: { site: 'example-org', to: TO, sections: SECTIONS, ...args },
  });
}

function textOf(result: Awaited<ReturnType<Client['callTool']>>): string {
  const content = result.content as { type: string; text?: string }[];
  return content.flatMap((part) => (part.type === 'text' ? [part.text ?? ''] : [])).join('\n');
}

describe('renderReport', () => {
  it('tells the agent a placeholder may lead to a label', async () => {
    const client = await connectedClient();

    const { tools } = await client.listTools();
    const schema = tools.find((tool) => tool.name === 'renderReport')?.inputSchema;

    expect(JSON.stringify(schema)).toContain('a number, a date or a label');
  });

  it('returns the PDF as an embedded resource, with its file name and page count', async () => {
    const client = await connectedClient();

    const result = await render(client, {});

    expect(result.isError).toBeFalsy();
    expect(result.content).toEqual([
      {
        type: 'resource',
        resource: {
          uri: 'report:///example-org/2026-12-13.pdf',
          mimeType: 'application/pdf',
          blob: Buffer.from(FAKE_PDF).toString('base64'),
        },
      },
      {
        type: 'text',
        text: 'Rendered example-org-traffic-report-2026-12-13.pdf: 2 pages.',
      },
    ]);
  });

  it('renders the page with the sections and the site figures', async () => {
    const renderer = fakeRenderer();
    const client = await connectedClient(undefined, renderer);

    await render(client, {});

    expect(renderer.pages).toHaveLength(1);
    expect(renderer.pages[0]).toContain('The site had <span class="figure">1,000</span> visitors.');
    expect(renderer.pages[0]).toContain('at least 20% (5 pts for bounce rate)');
  });

  it('collects the figures of the 14 days ending on the given day', async () => {
    const ranges: TimeRange[] = [];
    const fetchStats: WebsiteStatsFetcher = (websiteId, range) => {
      expect(websiteId).toBe(WEBSITE_ID);
      ranges.push(range);
      return Promise.resolve(WINDOW_STATS);
    };
    const client = await connectedClient(fetchStats);

    await render(client, { to: '2026-11-30' });

    expect(ranges).toContainEqual({
      startAt: Date.UTC(2026, 10, 17),
      endAt: Date.UTC(2026, 11, 1) - 1,
    });
  });

  it('rejects bad sections, listing every problem after a fixed opening', async () => {
    const renderer = fakeRenderer();
    const client = await connectedClient(undefined, renderer);
    const sections = {
      ...SECTIONS,
      summary: ['Visitors went up 3 times.', 'Visits: {{traffic.changes.vists}}.'],
    };

    const result = await render(client, { sections });

    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text.startsWith(SECTIONS_REJECTED)).toBe(true);
    expect(text).toContain('summary[0]');
    expect(text).toContain('traffic.changes.vists');
    expect(renderer.pages).toEqual([]);
  });

  it.each(['other-org', 'constructor'])('refuses the unknown site %s', async (site) => {
    const client = await connectedClient();

    const result = await render(client, { site });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('Unknown site');
    expect(textOf(result).startsWith(SECTIONS_REJECTED)).toBe(false);
  });

  it.each(['2026-12-14', '2026-12-20'])('refuses a period ending %s, not over yet', async (to) => {
    const client = await connectedClient();

    const result = await render(client, { to });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('must end before today');
  });

  it('refuses a call without the last day', async () => {
    const client = await connectedClient();

    const result = await client.callTool({
      name: 'renderReport',
      arguments: { site: 'example-org', sections: SECTIONS },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('to');
  });

  it('answers with an error when an Umami request fails', async () => {
    const fetchStats = () => Promise.reject(new UmamiRequestError('Umami answered 503.'));
    const client = await connectedClient(fetchStats);

    const result = await render(client, {});

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('Umami answered 503.');
    expect(textOf(result).startsWith(SECTIONS_REJECTED)).toBe(false);
  });

  it('answers with an error when the PDF cannot be rendered', async () => {
    const renderer = fakeRenderer(() =>
      Promise.reject(new PdfRenderError('Rendering the PDF took longer than 500 ms')),
    );
    const client = await connectedClient(undefined, renderer);

    const result = await render(client, {});

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('took longer than 500 ms');
    expect(textOf(result).startsWith(SECTIONS_REJECTED)).toBe(false);
  });

  it('says 1 page, not 1 pages, for a one-page report', async () => {
    const renderer = fakeRenderer(() => Promise.resolve({ pdf: FAKE_PDF, pageCount: 1 }));
    const client = await connectedClient(undefined, renderer);

    const result = await render(client, {});

    expect(textOf(result)).toBe('Rendered example-org-traffic-report-2026-12-13.pdf: 1 page.');
  });

  it('fails the call on an error that is not a render error', async () => {
    const renderer = fakeRenderer(() => Promise.reject(new TypeError('a bug')));
    const client = await connectedClient(undefined, renderer);

    const result = await render(client, {});

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe('a bug');
  });
});
