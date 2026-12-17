import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createServerFactory } from '../src/server.js';
import type { ServerSettings } from '../src/settings.js';
import { startHttpServer, type RunningHttpServer } from '../src/transports/http.js';
import {
  ANSWER_INSTRUCTIONS,
  contextSource,
  fakeRenderer,
  REPORT_INSTRUCTIONS,
  reportDataSource,
  silentLogger,
} from './helpers.js';

const VERSION = { name: 'analytics-reporting-mcp', version: '1.2.3' };
const LOCAL_SERVER: ServerSettings = {
  transport: 'http',
  host: '127.0.0.1',
  port: 0,
  allowedHosts: [],
};

const servers: RunningHttpServer[] = [];

async function start(settings: Partial<ServerSettings> = {}): Promise<RunningHttpServer> {
  const factory = createServerFactory({
    version: VERSION,
    checkUmamiConnection: () => Promise.reject(new Error('not called')),
    context: contextSource(),
    reportData: reportDataSource(),
    reportInstructions: REPORT_INSTRUCTIONS,
    answerInstructions: ANSWER_INSTRUCTIONS,
    renderer: fakeRenderer(),
    logger: silentLogger,
  });
  const server = await startHttpServer({ ...LOCAL_SERVER, ...settings }, factory, silentLogger);
  servers.push(server);
  return server;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

describe('HTTP transport', () => {
  it('answers the health check', async () => {
    const { url } = await start();
    const response = await fetch(new URL('/healthz', url));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('answers 404 outside the MCP and health paths', async () => {
    const { url } = await start();
    const response = await fetch(new URL('/other', url));
    expect(response.status).toBe(404);
  });

  it('serves MCP tool calls on /mcp', async () => {
    const { url } = await start();
    const client = new Client({ name: 'test-client', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(url));
    try {
      const result = await client.callTool({ name: 'getVersion', arguments: {} });
      expect(result.structuredContent).toEqual(VERSION);
    } finally {
      await client.close();
    }
  });

  it('rejects a Host header that is not allowed', async () => {
    const { url } = await start({ allowedHosts: ['mcp.example.com'] });
    const response = await fetch(url, { method: 'POST', body: '{}' });
    expect(response.status).toBe(403);
  });
});
