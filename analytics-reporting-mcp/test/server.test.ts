import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { afterEach, describe, expect, it } from 'vitest';
import { createLogger } from '../src/logger.js';
import { createServerFactory } from '../src/server.js';
import type { UmamiConnectionStatus } from '../src/umami/connection.js';
import { memoryDestination } from './helpers.js';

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
): Promise<Client> {
  const destination = memoryDestination();
  logLines = destination.lines;
  const factory = createServerFactory({
    version: VERSION,
    checkUmamiConnection,
    logger: createLogger({ level: 'DEBUG', json: true }, destination),
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await factory().connect(serverTransport);
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await client.connect(clientTransport);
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

  it('lists the getVersion and isUmamiConnected tools', async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(['getVersion', 'isUmamiConnected']);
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
