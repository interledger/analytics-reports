import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETRY_DELAY_MS, type Fetch } from '../src/umami/client.js';
import { fetchEventStats } from '../src/umami/eventStats.js';
import { UmamiRequestError } from '../src/umami/stats.js';
import { jsonResponse, requestedUrl, umamiSettings, WEBSITE_ID } from './helpers.js';

const RANGE = { startAt: Date.UTC(2026, 10, 30), endAt: Date.UTC(2026, 11, 14) - 1 };

// What Umami 3.5.1 answers, comparison included.
const EVENT_STATS_ANSWER = {
  data: {
    events: 89,
    visitors: 60,
    visits: 61,
    uniqueEvents: 1,
    comparison: { events: 1, visitors: 1, visits: 1, uniqueEvents: 1 },
  },
};

const FILTERS = {
  event: 'button_form',
  eventProperties: [{ name: 'current-path', value: 'subscribe' }],
};

function eventStatsOf(fetchMock: Fetch) {
  return fetchEventStats(umamiSettings, WEBSITE_ID, RANGE, FILTERS, fetchMock);
}

async function failureOf(fetchMock: Fetch): Promise<UmamiRequestError> {
  try {
    await eventStatsOf(fetchMock);
  } catch (error) {
    if (error instanceof UmamiRequestError) return error;
    throw error;
  }
  throw new Error('fetchEventStats did not fail');
}

describe('fetchEventStats', () => {
  it('asks Umami for the event stats in the time range, with the filters', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, EVENT_STATS_ANSWER));

    await eventStatsOf(fetchMock);

    expect(requestedUrl(fetchMock)).toBe(
      `https://umami.example.com/api/websites/${WEBSITE_ID}/events/stats` +
        `?startAt=${String(RANGE.startAt)}&endAt=${String(RANGE.endAt)}` +
        `&event=button_form&epf0=1.eq.current-path.subscribe`,
    );
  });

  it('asks without filter parameters when given none', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, EVENT_STATS_ANSWER));

    await fetchEventStats(umamiSettings, WEBSITE_ID, RANGE, undefined, fetchMock);

    expect([...new URL(requestedUrl(fetchMock)).searchParams.keys()]).toEqual(['startAt', 'endAt']);
  });

  it('returns the events, and the visitors and visits that fired them', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, EVENT_STATS_ANSWER));

    expect(await eventStatsOf(fetchMock)).toEqual({ events: 89, visitors: 60, visits: 61 });
  });

  it('fails on an answer without event stats, without the API key in the message', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, { events: 89 }));

    const error = await failureOf(fetchMock);

    expect(error.message).toBe(
      `Umami answered websites/${WEBSITE_ID}/events/stats without event stats.`,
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
        .mockResolvedValueOnce(jsonResponse(502, {}))
        .mockResolvedValueOnce(jsonResponse(200, EVENT_STATS_ANSWER));

      const request = eventStatsOf(fetchMock);
      await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS);

      expect((await request).visitors).toBe(60);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
