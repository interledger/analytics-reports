import { McpServer } from '@modelcontextprotocol/server';
import { registerGetVersion } from './tools/getVersion.js';
import { registerIsUmamiConnected, type UmamiConnectionCheck } from './tools/isUmamiConnected.js';
import type { ServerVersion } from './version.js';

export interface ServerDependencies {
  version: ServerVersion;
  checkUmamiConnection: UmamiConnectionCheck;
}

export type McpServerFactory = () => McpServer;

export function createServerFactory(dependencies: ServerDependencies): McpServerFactory {
  return () => createMcpServer(dependencies);
}

function createMcpServer({ version, checkUmamiConnection }: ServerDependencies): McpServer {
  const server = new McpServer({ name: version.name, version: version.version });
  registerGetVersion(server, version);
  registerIsUmamiConnected(server, checkUmamiConnection);
  return server;
}
