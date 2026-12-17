// The sections the LLM writes for renderReport: prose with placeholders for
// figures. The schema holds the shape and, in its descriptions, the whole
// contract: the agent sees it as renderReport's input schema.
// checkSections (figureReferences.ts) checks the counts, word limits and
// every placeholder, so a problem comes back in one list the agent can fix
// rather than as a schema error.

import { z } from 'zod';
import { trafficSectionSchema } from '../report/traffic.js';

export const SUMMARY_BULLETS = { min: 2, max: 4 };

/** The most words in each text field. A placeholder counts as one word. */
export const MAX_WORDS = { summaryBullet: 25, explanation: 60, trafficNote: 60 };

const TEXT_RULES =
  'Each figure is a placeholder, {{path}}, with its path in the getReportData output, ' +
  "leading to a number, a date or a label (a list item's label or name) that is not null. " +
  'No digit or brace outside a placeholder.';

export const trafficMetricSchema = trafficSectionSchema.shape.changes
  .keyof()
  .describe('The key of the metric in traffic.changes.');

export const sectionsSchema = z.object({
  summary: z
    .array(z.string())
    .describe(
      `${String(SUMMARY_BULLETS.min)} to ${String(SUMMARY_BULLETS.max)} bullets, at most ` +
        `${String(MAX_WORDS.summaryBullet)} words each: the most important things about the ` +
        `two weeks, flagged metrics first. May cite a list item that matters, by its name ` +
        `({{…items.<i>.name}}). ${TEXT_RULES}`,
    ),
  anomalies: z
    .array(
      z.object({
        metric: trafficMetricSchema,
        explanation: z
          .string()
          .describe(
            `At most ${String(MAX_WORDS.explanation)} words: what changed against both ` +
              `baselines and what it coincides with. ${TEXT_RULES}`,
          ),
        contextPaths: z
          .array(z.string())
          .optional()
          .describe('The path of each getReportContext document the explanation relies on.'),
      }),
    )
    .describe(
      'One entry per metric whose anomaly is not null, no more and no fewer. ' +
        'Empty when nothing is flagged.',
    ),
  trafficNote: z
    .string()
    .describe(
      `One to three sentences, at most ${String(MAX_WORDS.trafficNote)} words: what a reader ` +
        `needs to read the figures fairly. ${TEXT_RULES}`,
    ),
});

export type Sections = z.infer<typeof sectionsSchema>;
export type TrafficMetric = z.infer<typeof trafficMetricSchema>;
