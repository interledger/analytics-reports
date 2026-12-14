import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { createLogger, type Logger } from '../src/logger.js';
import type { UmamiSettings } from '../src/settings.js';

export function writeTempFile(name: string, content: string): string {
  const path = join(mkdtempSync(join(tmpdir(), 'analytics-reporting-mcp-')), name);
  writeFileSync(path, content);
  return path;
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
