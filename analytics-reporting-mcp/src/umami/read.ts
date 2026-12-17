// One read from the Umami API, as every report request makes it: retried
// once if the failure may pass, checked against the answer's schema, and
// failed with an error that is safe to show.

import { z } from 'zod';
import type { TimeRange } from '../report/windows.js';
import type { UmamiSettings } from '../settings.js';
import {
  parseAnswer,
  requestJson,
  retryOnceIfTransient,
  umamiErrorMessage,
  type Fetch,
  type QueryParameters,
} from './client.js';

// A failed report request. Its message is safe to show: it never holds the API key.
export class UmamiRequestError extends Error {
  override name = 'UmamiRequestError';
}

const DIGITS = /^\d+$/;

export const countSchema = z.number().int().nonnegative();

// Umami 3.5.1 sends some counts, such as pageviews in expanded metrics, as
// numeric strings.
export const umamiCountSchema = z
  .union([countSchema, z.string().regex(DIGITS).transform(Number)])
  .pipe(countSchema);

export interface UmamiRead<T extends z.ZodType> {
  /** The API path under the website, such as 'stats' or 'metrics/expanded'. */
  endpoint: string;
  query: QueryParameters;
  schema: T;
  /** What a valid answer holds, for the error message: 'stats', 'metric rows'. */
  expected: string;
}

// GET /websites/:websiteId/<endpoint> for one time range. A server error,
// timeout or network failure is retried once, so one hiccup among a report's
// parallel requests does not fail the whole run.
export async function readUmami<T extends z.ZodType>(
  umami: UmamiSettings,
  websiteId: string,
  range: TimeRange,
  read: UmamiRead<T>,
  fetchImpl: Fetch,
): Promise<z.infer<T>> {
  const path = `websites/${encodeURIComponent(websiteId)}/${read.endpoint}`;
  const query = { startAt: String(range.startAt), endAt: String(range.endAt), ...read.query };
  try {
    const answer = await retryOnceIfTransient(() => requestJson(umami, path, fetchImpl, query));
    return parseAnswer(read.schema, answer, `Umami answered ${path} without ${read.expected}.`);
  } catch (error) {
    throw new UmamiRequestError(umamiErrorMessage(error, umami.timeoutMs));
  }
}
