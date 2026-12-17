import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { errorMessage } from '../errors.js';

interface PromptFile {
  file: string;
  /** How error messages name the prompt. */
  label: string;
}

const REPORT_PROMPT: PromptFile = { file: 'biweekly-report.md', label: 'report prompt' };
const ANSWER_PROMPT: PromptFile = { file: 'answering-questions.md', label: 'answer prompt' };

export interface Instructions {
  /** The prompt for writing the biweekly report, in Markdown. */
  report: string;
  /** The prompt for answering a question about the analytics, in Markdown. */
  answer: string;
}

export class PromptError extends Error {
  override name = 'PromptError';
}

// Read once at start-up: a missing or empty prompt stops the server before any run.
export function loadInstructions(directory: string): Instructions {
  return {
    report: loadPrompt(directory, REPORT_PROMPT),
    answer: loadPrompt(directory, ANSWER_PROMPT),
  };
}

function loadPrompt(directory: string, prompt: PromptFile): string {
  const path = join(directory, prompt.file);
  const text = readPrompt(path, prompt.label);
  if (text.trim() === '') {
    throw new PromptError(`The ${prompt.label} ${path} is empty.`);
  }
  return text;
}

function readPrompt(path: string, label: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    throw new PromptError(
      `Cannot read the ${label} ${path}: ${errorMessage(error)}. ` +
        'Set prompts.directory in the config file to the folder that holds it.',
    );
  }
}
