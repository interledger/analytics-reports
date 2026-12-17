import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadInstructions, PromptError } from '../src/prompts/instructions.js';
import { GET_REPORT_CONTEXT_TOOL } from '../src/tools/getReportContext.js';
import { GET_REPORT_DATA_TOOL } from '../src/tools/getReportData.js';
import { GET_REPORT_INSTRUCTIONS_TOOL } from '../src/tools/getReportInstructions.js';
import {
  ANSWER_INSTRUCTIONS,
  PROMPT_FILES,
  REPORT_INSTRUCTIONS,
  writeTempTree,
} from './helpers.js';

const REPOSITORY_PROMPTS = resolve(import.meta.dirname, '../../prompts');

function withoutFile(files: Record<string, string>, name: string): Record<string, string> {
  return Object.fromEntries(Object.entries(files).filter(([path]) => path !== name));
}

describe('loadInstructions', () => {
  it('reads both prompts from the prompts folder', () => {
    expect(loadInstructions(writeTempTree(PROMPT_FILES))).toEqual({
      report: REPORT_INSTRUCTIONS,
      answer: ANSWER_INSTRUCTIONS,
    });
  });

  it('fails on a folder without the report prompt, and names the file', () => {
    const directory = writeTempTree(withoutFile(PROMPT_FILES, 'biweekly-report.md'));
    expect(() => loadInstructions(directory)).toThrow(PromptError);
    expect(() => loadInstructions(directory)).toThrow(
      `Cannot read the report prompt ${join(directory, 'biweekly-report.md')}:`,
    );
  });

  it('says which setting to fix when the report prompt is missing', () => {
    const directory = writeTempTree(withoutFile(PROMPT_FILES, 'biweekly-report.md'));
    expect(() => loadInstructions(directory)).toThrow('Set prompts.directory');
  });

  it('fails on an empty report prompt, and names the file', () => {
    const directory = writeTempTree({ ...PROMPT_FILES, 'biweekly-report.md': ' \n\t\n' });
    expect(() => loadInstructions(directory)).toThrow(PromptError);
    expect(() => loadInstructions(directory)).toThrow(
      `The report prompt ${join(directory, 'biweekly-report.md')} is empty`,
    );
  });

  it('fails on a folder without the answer prompt, and names the file and the setting', () => {
    const directory = writeTempTree(withoutFile(PROMPT_FILES, 'answering-questions.md'));
    expect(() => loadInstructions(directory)).toThrow(PromptError);
    expect(() => loadInstructions(directory)).toThrow(
      `Cannot read the answer prompt ${join(directory, 'answering-questions.md')}:`,
    );
    expect(() => loadInstructions(directory)).toThrow('Set prompts.directory');
  });

  it('fails on an empty answer prompt, and names the file', () => {
    const directory = writeTempTree({ ...PROMPT_FILES, 'answering-questions.md': ' \n\t\n' });
    expect(() => loadInstructions(directory)).toThrow(
      `The answer prompt ${join(directory, 'answering-questions.md')} is empty`,
    );
  });

  it('reads the report prompt of this repository, which names the tools it calls', () => {
    const { report } = loadInstructions(REPOSITORY_PROMPTS);
    expect(report).toContain(GET_REPORT_DATA_TOOL);
    expect(report).toContain(GET_REPORT_CONTEXT_TOOL);
  });

  it('reads the answer prompt of this repository, which names the tools it calls', () => {
    const { answer } = loadInstructions(REPOSITORY_PROMPTS);
    expect(answer).toContain(GET_REPORT_CONTEXT_TOOL);
    expect(answer).toContain(GET_REPORT_DATA_TOOL);
    expect(answer).toContain(GET_REPORT_INSTRUCTIONS_TOOL);
  });
});
