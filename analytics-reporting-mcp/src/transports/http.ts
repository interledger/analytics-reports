import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { hostHeaderValidation, toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';
import type { McpServerFactory } from '../server.js';
import type { ServerSettings } from '../settings.js';

export const MCP_PATH = '/mcp';
export const HEALTH_PATH = '/healthz';

type RequestHandler = (request: IncomingMessage, response: ServerResponse) => Promise<void>;

export interface RunningHttpServer {
  url: URL;
  close: () => Promise<void>;
}

export async function startHttpServer(
  settings: ServerSettings,
  factory: McpServerFactory,
  logger: Logger,
): Promise<RunningHttpServer> {
  const mcpHandler = createMcpHandler(factory, {
    onerror: (error) => {
      logger.warn('MCP request failed', { error: error.message });
    },
  });
  const handleRequest = routeRequests(settings, toNodeHandler(mcpHandler));
  const server = createServer((request, response) => {
    handleRequest(request, response).catch((error: unknown) => {
      logger.error('HTTP request failed', { error: String(error) });
      respond(response, 500, { error: 'Internal server error' });
    });
  });
  await listen(server, settings);
  return {
    url: serverUrl(server),
    close: async () => {
      await mcpHandler.close();
      await closeServer(server);
    },
  };
}

// The health check answers without Umami, so an Umami outage does not restart the pod.
function routeRequests(settings: ServerSettings, mcp: RequestHandler): RequestHandler {
  const validateHost = allowedHostsGuard(settings.allowedHosts);
  return async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (path === HEALTH_PATH && request.method === 'GET') {
      respond(response, 200, { status: 'ok' });
      return;
    }
    if (path !== MCP_PATH) {
      respond(response, 404, { error: 'Not found' });
      return;
    }
    if (!validateHost(request, response)) {
      return;
    }
    await mcp(request, response);
  };
}

function allowedHostsGuard(allowedHosts: string[]) {
  if (allowedHosts.length === 0) {
    return () => true;
  }
  return hostHeaderValidation(allowedHosts);
}

function respond(response: ServerResponse, statusCode: number, body: Record<string, string>): void {
  if (response.headersSent) {
    response.end();
    return;
  }
  response.writeHead(statusCode, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

function listen(server: Server, { host, port }: ServerSettings): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
}

function serverUrl(server: Server): URL {
  const { address, family, port } = server.address() as AddressInfo;
  const host = family === 'IPv6' ? `[${address}]` : address;
  return new URL(MCP_PATH, `http://${host}:${String(port)}`);
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
    server.closeAllConnections();
  });
}
