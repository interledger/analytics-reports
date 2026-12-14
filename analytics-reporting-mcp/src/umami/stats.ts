import { z } from 'zod';
import type { TimeRange } from '../report/windows.js';
import type { UmamiSettings } from '../settings.js';
import {
  parseAnswer,
  requestJson,
  retryOnceIfTransient,
  umamiErrorMessage,
  type Fetch,
} from './client.js';

export interface WebsiteStats {
  pageviews: number;
  visitors: number;
  visits: number;
  bounces: number;
  totaltimeSeconds: number;
}

export type WebsiteStatsFetcher = (websiteId: string, range: TimeRange) => Promise<WebsiteStats>;

// A failed stats request. Its message is safe to show: it never holds the API key.
export class UmamiRequestError extends Error {
  override name = 'UmamiRequestError';
}

const count = z.number().int().nonnegative();
// Umami also returns the figures of the range before, under `comparison`.
// The report does not read them.
const statsAnswerSchema = z.object({
  pageviews: count,
  visitors: count,
  visits: count,
  bounces: count,
  totaltime: count,
});

// GET /websites/:websiteId/stats for one time range. A server error, timeout
// or network failure is retried once, so one hiccup among a report's parallel
// requests does not fail the whole run.
export async function fetchWebsiteStats(
  umami: UmamiSettings,
  websiteId: string,
  range: TimeRange,
  fetchImpl: Fetch = fetch,
): Promise<WebsiteStats> {
  const path = `websites/${encodeURIComponent(websiteId)}/stats`;
  const query = { startAt: String(range.startAt), endAt: String(range.endAt) };
  try {
    const answer = await retryOnceIfTransient(() => requestJson(umami, path, fetchImpl, query));
    const stats = parseAnswer(statsAnswerSchema, answer, `Umami answered ${path} without stats.`);
    return {
      pageviews: stats.pageviews,
      visitors: stats.visitors,
      visits: stats.visits,
      bounces: stats.bounces,
      totaltimeSeconds: stats.totaltime,
    };
  } catch (error) {
    throw new UmamiRequestError(umamiErrorMessage(error, umami.timeoutMs));
  }
}
