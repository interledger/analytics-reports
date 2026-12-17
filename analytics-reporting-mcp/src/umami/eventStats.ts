// Umami's event stats: how many events matched the filters, and how many
// unique visitors and visits fired them. /stats can't answer this: with an
// event filter, Umami 3.5.1 gives it zeros.

import { z } from 'zod';
import type { TimeRange } from '../report/windows.js';
import type { UmamiSettings } from '../settings.js';
import type { Fetch } from './client.js';
import { filterQuery, type UmamiFilters } from './filters.js';
import { readUmami, umamiCountSchema } from './read.js';

export interface EventStats {
  events: number;
  /** Unique visitors who fired a matching event. */
  visitors: number;
  visits: number;
}

export type EventStatsFetcher = (
  websiteId: string,
  range: TimeRange,
  filters?: UmamiFilters,
) => Promise<EventStats>;

// Umami also returns uniqueEvents and the range before, under `comparison`.
// The report does not read them.
const eventStatsAnswerSchema = z.object({
  data: z.object({
    events: umamiCountSchema,
    visitors: umamiCountSchema,
    visits: umamiCountSchema,
  }),
});

// GET /websites/:websiteId/events/stats for one time range.
export async function fetchEventStats(
  umami: UmamiSettings,
  websiteId: string,
  range: TimeRange,
  filters?: UmamiFilters,
  fetchImpl: Fetch = fetch,
): Promise<EventStats> {
  const answer = await readUmami(
    umami,
    websiteId,
    range,
    {
      endpoint: 'events/stats',
      query: filterQuery(filters),
      schema: eventStatsAnswerSchema,
      expected: 'event stats',
    },
    fetchImpl,
  );
  const { events, visitors, visits } = answer.data;
  return { events, visitors, visits };
}
