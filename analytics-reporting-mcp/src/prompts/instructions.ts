import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPORT_PROMPT_FILE = 'biweekly-report.md';

export class PromptError extends Error {
  override name = 'PromptError';
}

// Read once at start-up: a missing or empty prompt stops the server before any report.
export function loadReportInstructions(directory: string): string {
  const path = join(directory, REPORT_PROMPT_FILE);
  const text = readPrompt(path);
  if (text.trim() === '') {
    throw new PromptError(`The report prompt ${path} is empty.`);
  }
  return text;
}

function readPrompt(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    throw new PromptError(
      `Cannot read the report prompt ${path}: ${errorMessage(error)}. ` +
        'Set prompts.directory in the config file to the folder that holds it.',
    );
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
