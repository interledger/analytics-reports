import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPORT_PROMPT_FILE = 'biweekly-report.md';

export class PromptError extends Error {
  override name = 'PromptError';
}

// Read once at start-up: a missing prompt stops the server before any report.
export function loadReportInstructions(directory: string): string {
  const path = join(directory, REPORT_PROMPT_FILE);
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    throw new PromptError(`Cannot read the report prompt ${path}: ${errorMessage(error)}`);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
