// Umami's event data: how many events carried each value of one property,
// such as the destination of a click.

import { z } from 'zod';
import type { TimeRange } from '../report/windows.js';
import type { UmamiSettings } from '../settings.js';
import type { Fetch } from './client.js';
import { filterQuery, type UmamiFilters } from './filters.js';
import { readUmami, umamiCountSchema } from './read.js';

export interface EventValueRow {
  /** The property value. Null when Umami has none. */
  label: string | null;
  /** The number of events with that value. */
  count: number;
}

export interface EventValuesQuery {
  /** The property name as Umami stores it, hyphenated, such as destination-path. */
  propertyName: string;
  /** The event name goes in filters.event. */
  filters?: UmamiFilters;
}

export type EventValuesFetcher = (
  websiteId: string,
  range: TimeRange,
  query: EventValuesQuery,
) => Promise<EventValueRow[]>;

// Umami also returns grandTotal, the events of every value. The report does not read it.
const valueRowSchema = z.object({ value: z.string().nullable(), total: umamiCountSchema });

// GET /websites/:websiteId/event-data/values for one property and time range.
export async function fetchEventValues(
  umami: UmamiSettings,
  websiteId: string,
  range: TimeRange,
  query: EventValuesQuery,
  fetchImpl: Fetch = fetch,
): Promise<EventValueRow[]> {
  const answer = await readUmami(
    umami,
    websiteId,
    range,
    {
      endpoint: 'event-data/values',
      query: { propertyName: query.propertyName, ...filterQuery(query.filters) },
      schema: z.array(valueRowSchema),
      expected: 'event values',
    },
    fetchImpl,
  );
  return answer.map(({ value, total }) => ({ label: value, count: total }));
}
