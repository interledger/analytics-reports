import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Logger } from '../src/logger.js';
import type { UmamiSettings } from '../src/settings.js';

export function writeTempFile(name: string, content: string): string {
  const path = join(mkdtempSync(join(tmpdir(), 'analytics-reporting-mcp-')), name);
  writeFileSync(path, content);
  return path;
}

export const silentLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

export const loginSettings: UmamiSettings = {
  apiUrl: 'https://umami.example.com/api',
  timeoutMs: 1_000,
  credentials: { method: 'login', username: 'reporter', password: 'not-a-real-password' },
};

export const apiKeySettings: UmamiSettings = {
  apiUrl: 'https://api.umami.example.com/v1',
  timeoutMs: 1_000,
  credentials: { method: 'apiKey', apiKey: 'not-a-real-key' },
};
