import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETRY_DELAY_MS, type Fetch } from '../src/umami/client.js';
import { fetchMetricRows, METRIC_ROW_LIMIT } from '../src/umami/metrics.js';
import { UmamiRequestError } from '../src/umami/stats.js';
import { jsonResponse, requestedUrl, umamiSettings, WEBSITE_ID } from './helpers.js';

const RANGE = { startAt: Date.UTC(2026, 10, 30), endAt: Date.UTC(2026, 11, 14) - 1 };

// What Umami 3.5.1 answers: pageviews and totaltime can come back as numeric strings.
const EXPANDED_ANSWER = [
  { name: 'DE', pageviews: '1200', visitors: 400, visits: 520, bounces: 300, totaltime: '36000' },
  { name: null, pageviews: 10, visitors: 4, visits: 5, bounces: 2, totaltime: 60 },
];

function metricRowsOf(fetchMock: Fetch) {
  return fetchMetricRows(umamiSettings, WEBSITE_ID, RANGE, { type: 'country' }, fetchMock);
}

async function failureOf(fetchMock: Fetch): Promise<UmamiRequestError> {
  try {
    await metricRowsOf(fetchMock);
  } catch (error) {
    if (error instanceof UmamiRequestError) return error;
    throw error;
  }
  throw new Error('fetchMetricRows did not fail');
}

describe('fetchMetricRows', () => {
  it('asks Umami for the expanded metrics of one type, up to the row limit', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, []));

    await fetchMetricRows(umamiSettings, WEBSITE_ID, RANGE, { type: 'channel' }, fetchMock);

    expect(requestedUrl(fetchMock)).toBe(
      `https://umami.example.com/api/websites/${WEBSITE_ID}/metrics/expanded` +
        `?startAt=${String(RANGE.startAt)}&endAt=${String(RANGE.endAt)}` +
        `&type=channel&limit=${String(METRIC_ROW_LIMIT)}`,
    );
  });

  it('adds the filters to the request', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, []));

    await fetchMetricRows(
      umamiSettings,
      WEBSITE_ID,
      RANGE,
      { type: 'path', filters: { path: 'c./grant/' } },
      fetchMock,
    );

    expect(new URL(requestedUrl(fetchMock)).searchParams.get('path')).toBe('c./grant/');
  });

  it('maps each row, reading numeric strings as numbers and keeping a null label', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, EXPANDED_ANSWER));

    const { rows } = await metricRowsOf(fetchMock);

    expect(rows).toEqual([
      {
        label: 'DE',
        pageviews: 1200,
        visitors: 400,
        visits: 520,
        bounces: 300,
        totaltimeSeconds: 36000,
      },
      { label: null, pageviews: 10, visitors: 4, visits: 5, bounces: 2, totaltimeSeconds: 60 },
    ]);
  });

  it('marks an answer with fewer rows than the limit as complete', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, EXPANDED_ANSWER));

    expect((await metricRowsOf(fetchMock)).capped).toBe(false);
  });

  it('marks an answer with as many rows as the limit as capped: more rows may exist', async () => {
    const row = EXPANDED_ANSWER[0];
    const full = Array.from({ length: METRIC_ROW_LIMIT }, (_, i) => ({
      ...row,
      name: `/${String(i)}/`,
    }));
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, full));

    expect((await metricRowsOf(fetchMock)).capped).toBe(true);
  });

  it.each([
    ['an object', { rows: [] }],
    ['a negative count', [{ ...EXPANDED_ANSWER[1], visits: -1 }]],
    ['a count that is not a number', [{ ...EXPANDED_ANSWER[1], pageviews: 'many' }]],
  ])('fails on %s, without the API key in the message', async (_case, answer) => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, answer));

    const error = await failureOf(fetchMock);

    expect(error.message).toBe(
      `Umami answered websites/${WEBSITE_ID}/metrics/expanded without metric rows.`,
    );
    expect(error.message).not.toContain(umamiSettings.apiKey);
  });

  describe('after a server error', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('retries once', async () => {
      const fetchMock = vi
        .fn<Fetch>()
        .mockResolvedValueOnce(jsonResponse(500, {}))
        .mockResolvedValueOnce(jsonResponse(200, EXPANDED_ANSWER));

      const request = metricRowsOf(fetchMock);
      await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS);

      expect((await request).rows).toHaveLength(2);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
