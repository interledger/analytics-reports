// The filters a report request can put on an Umami query, and the query
// parameters Umami reads them from.

export interface EventPropertyFilter {
  /** The property name as Umami stores it, such as current-path. */
  name: string;
  value: string;
}

export interface UmamiFilters {
  /** Passed as is, such as 'c./grant/' (contains) or '/subscribe/' (equals). */
  path?: string;
  /** The event name, such as button_form. */
  event?: string;
  /** Each matches events whose property equals the value. All must match. */
  eventProperties?: readonly EventPropertyFilter[];
}

// epf<i>=1.eq.<name>.<value>: Umami splits the filter on dots, so a dot in
// the name would end it early.
const EVENT_PROPERTY_PREFIX = 'epf';
const STRING_EQUALS = '1.eq';
const ENCODED_DOT = '%2E';

export function filterQuery(filters: UmamiFilters | undefined): Record<string, string> {
  if (filters === undefined) {
    return {};
  }
  const query: Record<string, string> = {};
  if (filters.path !== undefined) query.path = filters.path;
  if (filters.event !== undefined) query.event = filters.event;
  (filters.eventProperties ?? []).forEach(({ name, value }, index) => {
    query[`${EVENT_PROPERTY_PREFIX}${String(index)}`] =
      `${STRING_EQUALS}.${name.replaceAll('.', ENCODED_DOT)}.${value}`;
  });
  return query;
}
