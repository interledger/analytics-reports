import { z } from 'zod';
import type { TimeRange } from '../report/windows.js';
import type { UmamiSettings } from '../settings.js';
import type { Fetch } from './client.js';
import { filterQuery, type UmamiFilters } from './filters.js';
import { countSchema, readUmami } from './read.js';

export { UmamiRequestError } from './read.js';

export interface WebsiteStats {
  pageviews: number;
  visitors: number;
  visits: number;
  bounces: number;
  totaltimeSeconds: number;
}

export type WebsiteStatsFetcher = (
  websiteId: string,
  range: TimeRange,
  filters?: UmamiFilters,
) => Promise<WebsiteStats>;

// Umami also returns the figures of the range before, under `comparison`.
// The report does not read them.
const statsAnswerSchema = z.object({
  pageviews: countSchema,
  visitors: countSchema,
  visits: countSchema,
  bounces: countSchema,
  totaltime: countSchema,
});

// GET /websites/:websiteId/stats for one time range. Only page filters
// apply: with an event filter, Umami 3.5.1 answers zeros (see eventStats.ts).
export async function fetchWebsiteStats(
  umami: UmamiSettings,
  websiteId: string,
  range: TimeRange,
  filters?: UmamiFilters,
  fetchImpl: Fetch = fetch,
): Promise<WebsiteStats> {
  const stats = await readUmami(
    umami,
    websiteId,
    range,
    {
      endpoint: 'stats',
      query: filterQuery(filters),
      schema: statsAnswerSchema,
      expected: 'stats',
    },
    fetchImpl,
  );
  return {
    pageviews: stats.pageviews,
    visitors: stats.visitors,
    visits: stats.visits,
    bounces: stats.bounces,
    totaltimeSeconds: stats.totaltime,
  };
}
