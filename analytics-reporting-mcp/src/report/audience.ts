// Section 6: where visitors are (country) and their browser's language, by
// visits, each against a typical two weeks over the last three months.

import { z } from 'zod';
import type { UmamiReader } from '../umami/reader.js';
import type { MetricRows, MetricType } from '../umami/metrics.js';
import { collectAcrossBlocks } from './acrossBlocks.js';
import {
  buildRankedList,
  rankedListSchema,
  type BlockRows,
  type RankedList,
} from './rankedList.js';
import { windowTimeRange, type DateWindow, type ListWindows } from './windows.js';

export const AUDIENCE_LIMIT = 5;

const DISPLAY_LOCALE = 'en';
const REGION_NAMES = new Intl.DisplayNames([DISPLAY_LOCALE], { type: 'region' });
const LANGUAGE_NAMES = new Intl.DisplayNames([DISPLAY_LOCALE], { type: 'language' });

export const audienceSectionSchema = z.object({
  countries: rankedListSchema.describe('Top countries by visits. name is the country in English.'),
  languages: rankedListSchema.describe(
    "Top browser languages by visits: the browser's setting, not the page language.",
  ),
});

export type AudienceSection = z.infer<typeof audienceSectionSchema>;

export async function collectAudience(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
  thresholds: { lowVolumeThreshold: number },
): Promise<AudienceSection> {
  const listOf = (type: MetricType, nameOf: (code: string) => string) =>
    collectVisitsList(umami, websiteId, windows, type, { ...thresholds, nameOf });
  const [countries, languages] = await Promise.all([
    listOf('country', countryName),
    listOf('language', languageName),
  ]);
  return { countries, languages };
}

// Umami sends ISO 3166 codes. An unknown or malformed code stays as it is.
export function countryName(code: string): string {
  return displayName(REGION_NAMES, code);
}

// Umami sends language tags, mostly base codes (en, es). A malformed tag stays as it is.
export function languageName(code: string): string {
  return displayName(LANGUAGE_NAMES, code);
}

async function collectVisitsList(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
  type: MetricType,
  options: { lowVolumeThreshold: number; nameOf: (code: string) => string },
): Promise<RankedList> {
  const fetchRows = (window: DateWindow) =>
    umami.metricRows(websiteId, windowTimeRange(window), { type });
  const { period, blocks } = await collectAcrossBlocks(windows, fetchRows);
  return buildRankedList(
    visitsOf(period).rows,
    blocks.map((block) => block && visitsOf(block)),
    {
      ...options,
      limit: AUDIENCE_LIMIT,
    },
  );
}

function visitsOf({ rows, capped }: MetricRows): BlockRows {
  return { rows: rows.map((row) => ({ label: row.label, value: row.visits })), capped };
}

// Intl throws RangeError on a malformed code, and returns an unknown one as it is.
function displayName(names: Intl.DisplayNames, code: string): string {
  try {
    return names.of(code) ?? code;
  } catch (error) {
    if (error instanceof RangeError) return code;
    throw error;
  }
}
