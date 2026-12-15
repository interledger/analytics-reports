// Checks the sections against the report data and resolves each placeholder
// to its formatted figure. Every problem is collected, so one rejection lists
// all of them.

import { selectReportContext } from '../context/catalog.js';
import type { ReportData } from '../report/reportData.js';
import type { ReportContextSource } from '../tools/getReportContext.js';
import { FormatError, formatFigure, type FigureValue } from './format.js';
import {
  MAX_WORDS,
  SUMMARY_BULLETS,
  trafficMetricSchema,
  type Sections,
  type TrafficMetric,
} from './sections.js';

const PLACEHOLDER = /\{\{(.*?)\}\}/g;
const DIGIT = /\d/;
const BRACE = /[{}]/;
const WHITESPACE = /\s+/;

/** A piece of a text field: prose as written, or a figure from the data. */
export type TextPart = { text: string } | { path: string; figure: string };
export type ResolvedText = TextPart[];

export interface ResolvedSections {
  summary: ResolvedText[];
  anomalies: { metric: TrafficMetric; explanation: ResolvedText; contextPaths: string[] }[];
  trafficNote: ResolvedText;
}

export type SectionsCheck =
  { ok: true; sections: ResolvedSections } | { ok: false; problems: string[] };

type Lookup = { found: true; value: unknown } | { found: false };
type Report = (problem: string) => void;

export function checkSections(
  sections: Sections,
  data: ReportData,
  context: ReportContextSource,
): SectionsCheck {
  const problems: string[] = [];
  const report: Report = (problem) => {
    problems.push(problem);
  };
  const resolved = resolveSections(sections, data, report);
  checkSummaryLength(sections.summary, report);
  checkAnomalyEntries(sections, data, report);
  checkContextPaths(sections, data, context, report);
  return problems.length === 0 ? { ok: true, sections: resolved } : { ok: false, problems };
}

// Resolves every text field, each problem prefixed with the field's name.
function resolveSections(sections: Sections, data: ReportData, report: Report): ResolvedSections {
  const resolve = (text: string, field: string, maxWords: number) =>
    resolveText(text, data, maxWords, (problem) => {
      report(`${field}: ${problem}`);
    });
  return {
    summary: sections.summary.map((bullet, index) =>
      resolve(bullet, `summary[${String(index)}]`, MAX_WORDS.summaryBullet),
    ),
    anomalies: sections.anomalies.map(({ metric, explanation, contextPaths }, index) => ({
      metric,
      explanation: resolve(
        explanation,
        `anomalies[${String(index)}].explanation`,
        MAX_WORDS.explanation,
      ),
      contextPaths: contextPaths ?? [],
    })),
    trafficNote: resolve(sections.trafficNote, 'trafficNote', MAX_WORDS.trafficNote),
  };
}

function checkSummaryLength(summary: readonly string[], report: Report): void {
  const { min, max } = SUMMARY_BULLETS;
  if (summary.length < min || summary.length > max) {
    report(
      `summary: has ${String(summary.length)} bullets; write ${String(min)} to ${String(max)}.`,
    );
  }
}

// Every context path is a document getReportContext returns for the site and
// period, so an explanation rests only on what the agent was given.
function checkContextPaths(
  sections: Sections,
  data: ReportData,
  context: ReportContextSource,
  report: Report,
): void {
  const known = selectReportContext(
    context.catalog,
    data.site,
    data.period,
    context.lookbackDays,
  ).map((document) => document.path);
  sections.anomalies.forEach(({ contextPaths = [] }, index) => {
    for (const path of contextPaths.filter((path) => !known.includes(path))) {
      report(
        `anomalies[${String(index)}].contextPaths: ${path} is not in getReportContext for this ` +
          'site and period.',
      );
    }
  });
}

// One anomalies entry per flagged metric: no more, no fewer, no repeats.
function checkAnomalyEntries(sections: Sections, data: ReportData, report: Report): void {
  const flagged = trafficMetricSchema.options.filter(
    (metric) => data.traffic.changes[metric].anomaly !== null,
  );
  const entries = sections.anomalies.map((entry) => entry.metric);
  for (const metric of new Set(entries)) {
    if (!flagged.includes(metric)) {
      report(`anomalies: ${metric} is not flagged. Explain only flagged metrics.`);
    }
    if (entries.filter((entry) => entry === metric).length > 1) {
      report(`anomalies: ${metric} has more than one entry. Give each flagged metric one.`);
    }
  }
  for (const metric of flagged.filter((metric) => !entries.includes(metric))) {
    report(`anomalies: ${metric} is flagged but has no entry. Explain it.`);
  }
}

function resolveText(
  text: string,
  data: ReportData,
  maxWords: number,
  report: Report,
): ResolvedText {
  const parts: ResolvedText = [];
  let last = 0;
  for (const match of text.matchAll(PLACEHOLDER)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    const path = (match[1] ?? '').trim();
    parts.push({ path, figure: resolveFigure(path, data, report) });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  checkProse(parts, report);
  checkLength(parts, maxWords, report);
  return parts;
}

function checkLength(parts: ResolvedText, maxWords: number, report: Report): void {
  const count = wordCount(parts);
  if (count === 0) report('is empty.');
  if (count > maxWords) {
    report(`has ${String(count)} words; the most is ${String(maxWords)}. Shorten it.`);
  }
}

// A placeholder counts as one word.
function wordCount(parts: ResolvedText): number {
  return parts
    .map((part) => ('text' in part ? part.text : 'figure'))
    .join('')
    .split(WHITESPACE)
    .filter(Boolean).length;
}

// The prose between placeholders holds no digit, since a typed number cannot
// be checked against the data, and no brace, which marks a broken placeholder.
function checkProse(parts: ResolvedText, report: Report): void {
  const prose = parts.flatMap((part) => ('text' in part ? [part.text] : [])).join(' ');
  if (DIGIT.test(prose)) {
    report('has a digit outside a placeholder. Write numbers as words, figures as placeholders.');
  }
  if (BRACE.test(prose)) {
    report('has a brace outside a placeholder. Write each figure as {{path}}.');
  }
}

// The formatted figure at the path; empty, with a problem listed, when the
// path does not lead to a value the report can show.
function resolveFigure(path: string, data: ReportData, report: Report): string {
  const lookup = lookUp(data, path);
  if (!lookup.found) {
    report(`{{${path}}}: no such path in the getReportData output.`);
    return '';
  }
  if (lookup.value === null) {
    report(
      `{{${path}}}: the value is null (low volume or no baseline). Say volume was low instead.`,
    );
    return '';
  }
  if (typeof lookup.value === 'object') {
    report(`{{${path}}}: leads to an object, not a single value. Name one of its keys.`);
    return '';
  }
  try {
    return formatFigure(path, lookup.value as FigureValue);
  } catch (error) {
    if (!(error instanceof FormatError)) throw error;
    report(`{{${path}}}: the report cannot show this value. ${error.message}`);
    return '';
  }
}

// Walks the path through the data's own keys only, so a path such as
// `constructor` is not found.
function lookUp(data: ReportData, path: string): Lookup {
  let value: unknown = data;
  for (const key of path.split('.')) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) {
      return { found: false };
    }
    value = (value as Record<string, unknown>)[key];
  }
  return { found: true, value };
}
