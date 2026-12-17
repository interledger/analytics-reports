// Every Umami read a report makes, bound to one Umami instance.

import type { UmamiSettings } from '../settings.js';
import { fetchEventValues, type EventValuesFetcher } from './eventData.js';
import { fetchEventStats, type EventStatsFetcher } from './eventStats.js';
import { fetchMetricRows, type MetricRowsFetcher } from './metrics.js';
import { fetchWebsiteStats, type WebsiteStatsFetcher } from './stats.js';

export interface UmamiReader {
  stats: WebsiteStatsFetcher;
  metricRows: MetricRowsFetcher;
  eventValues: EventValuesFetcher;
  eventStats: EventStatsFetcher;
}

export function createUmamiReader(umami: UmamiSettings): UmamiReader {
  return {
    stats: (websiteId, range, filters) => fetchWebsiteStats(umami, websiteId, range, filters),
    metricRows: (websiteId, range, query) => fetchMetricRows(umami, websiteId, range, query),
    eventValues: (websiteId, range, query) => fetchEventValues(umami, websiteId, range, query),
    eventStats: (websiteId, range, filters) => fetchEventStats(umami, websiteId, range, filters),
  };
}
