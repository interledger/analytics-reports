// Umami's expanded metrics: one row per value of a dimension (a channel, a
// country, a page path), with its views, visitors and visits.

import { z } from 'zod';
import type { TimeRange } from '../report/windows.js';
import type { UmamiSettings } from '../settings.js';
import type { Fetch } from './client.js';
import { filterQuery, type UmamiFilters } from './filters.js';
import { readUmami, umamiCountSchema } from './read.js';

export type MetricType =
  | 'channel'
  | 'referrer'
  | 'utmCampaign'
  | 'country'
  | 'language'
  | 'path'
  | 'entry'
  | 'exit'
  | 'hostname';

export interface MetricRow {
  /** The value, such as a country code. Null when Umami has none. */
  label: string | null;
  pageviews: number;
  visitors: number;
  visits: number;
  /** 0 on every row for referrer, utmCampaign, path, entry, exit and hostname in Umami 3.5.1. */
  bounces: number;
  totaltimeSeconds: number;
}

export interface MetricRows {
  /** Umami's rows, most visitors first. */
  rows: MetricRow[];
  /** Umami returned METRIC_ROW_LIMIT rows: more may exist past the cap. */
  capped: boolean;
}

export interface MetricQuery {
  type: MetricType;
  filters?: UmamiFilters;
}

export type MetricRowsFetcher = (
  websiteId: string,
  range: TimeRange,
  query: MetricQuery,
) => Promise<MetricRows>;

// Umami's own default. A long-tail list (paths) can reach it, so an answer
// this long is marked capped rather than read as complete.
export const METRIC_ROW_LIMIT = 500;

const expandedRowSchema = z.object({
  name: z.string().nullable(),
  pageviews: umamiCountSchema,
  visitors: umamiCountSchema,
  visits: umamiCountSchema,
  bounces: umamiCountSchema,
  totaltime: umamiCountSchema,
});

// GET /websites/:websiteId/metrics/expanded for one type and time range.
export async function fetchMetricRows(
  umami: UmamiSettings,
  websiteId: string,
  range: TimeRange,
  query: MetricQuery,
  fetchImpl: Fetch = fetch,
): Promise<MetricRows> {
  const answer = await readUmami(
    umami,
    websiteId,
    range,
    {
      endpoint: 'metrics/expanded',
      query: { type: query.type, limit: String(METRIC_ROW_LIMIT), ...filterQuery(query.filters) },
      schema: z.array(expandedRowSchema),
      expected: 'metric rows',
    },
    fetchImpl,
  );
  return {
    rows: answer.map(({ name, totaltime, ...counts }) => ({
      label: name,
      ...counts,
      totaltimeSeconds: totaltime,
    })),
    capped: answer.length >= METRIC_ROW_LIMIT,
  };
}
