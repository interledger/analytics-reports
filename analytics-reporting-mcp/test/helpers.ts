import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Writable } from 'node:stream';
import { loadContextCatalog } from '../src/context/catalog.js';
import { createLogger, type Logger } from '../src/logger.js';
import type { ReportContextSource } from '../src/tools/getReportContext.js';
import type { UmamiSettings } from '../src/settings.js';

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
