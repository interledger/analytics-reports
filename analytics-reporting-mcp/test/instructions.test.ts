import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadReportInstructions, PromptError } from '../src/prompts/instructions.js';
import { GET_REPORT_CONTEXT_TOOL } from '../src/tools/getReportContext.js';
import { GET_REPORT_DATA_TOOL } from '../src/tools/getReportData.js';
import { REPORT_INSTRUCTIONS, writeTempTree } from './helpers.js';

const REPOSITORY_PROMPTS = resolve(import.meta.dirname, '../../prompts');

describe('loadReportInstructions', () => {
  it('reads the report prompt from the prompts folder', () => {
    const directory = writeTempTree({ 'biweekly-report.md': REPORT_INSTRUCTIONS });
    expect(loadReportInstructions(directory)).toBe(REPORT_INSTRUCTIONS);
  });

  it('fails on a folder without the report prompt, and names the file', () => {
    const directory = writeTempTree({ 'other.md': REPORT_INSTRUCTIONS });
    expect(() => loadReportInstructions(directory)).toThrow(PromptError);
    expect(() => loadReportInstructions(directory)).toThrow(
      `Cannot read the report prompt ${join(directory, 'biweekly-report.md')}:`,
    );
  });

  it('says which setting to fix when the report prompt is missing', () => {
    const directory = writeTempTree({ 'other.md': REPORT_INSTRUCTIONS });
    expect(() => loadReportInstructions(directory)).toThrow('Set prompts.directory');
  });

  it('fails on an empty report prompt, and names the file', () => {
    const directory = writeTempTree({ 'biweekly-report.md': ' \n\t\n' });
    expect(() => loadReportInstructions(directory)).toThrow(PromptError);
    expect(() => loadReportInstructions(directory)).toThrow(
      `The report prompt ${join(directory, 'biweekly-report.md')} is empty`,
    );
  });

  it('reads the report prompt of this repository, which names the tools it calls', () => {
    const instructions = loadReportInstructions(REPOSITORY_PROMPTS);
    expect(instructions).toContain(GET_REPORT_DATA_TOOL);
    expect(instructions).toContain(GET_REPORT_CONTEXT_TOOL);
  });
});
