import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETRY_DELAY_MS } from '../src/umami/client.js';
import type { Fetch } from '../src/umami/connection.js';
import { fetchWebsiteStats, UmamiRequestError } from '../src/umami/stats.js';
import { jsonResponse, requestedUrl, umamiSettings, WEBSITE_ID } from './helpers.js';

const RANGE = { startAt: Date.UTC(2026, 10, 30), endAt: Date.UTC(2026, 11, 14) - 1 };

// What Umami 3.5.1 answers, comparison included.
const STATS_ANSWER = {
  pageviews: 20_957,
  visitors: 7_964,
  visits: 11_703,
  bounces: 9_245,
  totaltime: 936_240,
  comparison: { pageviews: 1, visitors: 1, visits: 1, bounces: 1, totaltime: 1 },
};

// Headers arrived, then the connection closed: Node's fetch rejects the body
// read with TypeError('terminated').
function responseClosedWhileRead(): Response {
  const body = new ReadableStream({
    start(controller) {
      controller.error(new TypeError('terminated', { cause: new Error('other side closed') }));
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
}

async function failureOf(fetchMock: Fetch): Promise<UmamiRequestError> {
  try {
    await fetchWebsiteStats(umamiSettings, WEBSITE_ID, RANGE, undefined, fetchMock);
  } catch (error) {
    if (error instanceof UmamiRequestError) {
      return error;
    }
    throw error;
  }
  throw new Error('fetchWebsiteStats did not fail');
}

describe('fetchWebsiteStats', () => {
  it('asks Umami for the stats of the website in the time range, with the API key', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, STATS_ANSWER));

    await fetchWebsiteStats(umamiSettings, WEBSITE_ID, RANGE, undefined, fetchMock);

    const [input, init] = fetchMock.mock.calls[0] ?? [];
    const url = input instanceof Request ? input.url : (input?.toString() ?? '');
    expect(url).toBe(
      `https://umami.example.com/api/websites/${WEBSITE_ID}/stats` +
        `?startAt=${String(RANGE.startAt)}&endAt=${String(RANGE.endAt)}`,
    );
    expect(init?.headers).toMatchObject({ authorization: 'Bearer not-a-real-key' });
    expect(init?.redirect).toBe('manual');
  });

  it('adds the filters to the request', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, STATS_ANSWER));

    await fetchWebsiteStats(umamiSettings, WEBSITE_ID, RANGE, { path: 'c./grant/' }, fetchMock);

    expect(requestedUrl(fetchMock)).toBe(
      `https://umami.example.com/api/websites/${WEBSITE_ID}/stats` +
        `?startAt=${String(RANGE.startAt)}&endAt=${String(RANGE.endAt)}&path=c.%2Fgrant%2F`,
    );
  });

  it('returns the figures of the range, without the comparison', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, STATS_ANSWER));

    const stats = await fetchWebsiteStats(umamiSettings, WEBSITE_ID, RANGE, undefined, fetchMock);

    expect(stats).toEqual({
      pageviews: 20_957,
      visitors: 7_964,
      visits: 11_703,
      bounces: 9_245,
      totaltimeSeconds: 936_240,
    });
  });

  it('fails on an answer without stats', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, { visitors: 'many' }));

    const error = await failureOf(fetchMock);

    expect(error.message).toBe(`Umami answered websites/${WEBSITE_ID}/stats without stats.`);
  });

  it('fails when Umami rejects the API key', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(401, {}));

    const error = await failureOf(fetchMock);

    expect(error.message).toMatch(/^Umami rejected the API key \(.*answered HTTP 401\)\.$/);
  });

  it('does not retry when Umami rejects the API key', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValue(jsonResponse(401, {}));

    await failureOf(fetchMock);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  describe('after a failure that may pass', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    // Lets the wait before the retry pass, then settles the request.
    async function afterRetryDelay<T>(request: Promise<T>): Promise<T> {
      await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS);
      return request;
    }

    it('retries once after a server error', async () => {
      const fetchMock = vi
        .fn<Fetch>()
        .mockResolvedValueOnce(jsonResponse(502, {}))
        .mockResolvedValueOnce(jsonResponse(200, STATS_ANSWER));

      const stats = await afterRetryDelay(
        fetchWebsiteStats(umamiSettings, WEBSITE_ID, RANGE, undefined, fetchMock),
      );

      expect(stats.visits).toBe(11_703);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('retries once after a network failure', async () => {
      const networkFailure = new TypeError('fetch failed', { cause: new Error('ECONNRESET') });
      const fetchMock = vi
        .fn<Fetch>()
        .mockRejectedValueOnce(networkFailure)
        .mockResolvedValueOnce(jsonResponse(200, STATS_ANSWER));

      const stats = await afterRetryDelay(
        fetchWebsiteStats(umamiSettings, WEBSITE_ID, RANGE, undefined, fetchMock),
      );

      expect(stats.visits).toBe(11_703);
    });

    it('retries once when the connection closes while the answer is read', async () => {
      const fetchMock = vi
        .fn<Fetch>()
        .mockResolvedValueOnce(responseClosedWhileRead())
        .mockResolvedValueOnce(jsonResponse(200, STATS_ANSWER));

      const stats = await afterRetryDelay(
        fetchWebsiteStats(umamiSettings, WEBSITE_ID, RANGE, undefined, fetchMock),
      );

      expect(stats.visits).toBe(11_703);
    });

    it('fails when the connection closes while the answer is read twice', async () => {
      const fetchMock = vi
        .fn<Fetch>()
        .mockImplementation(() => Promise.resolve(responseClosedWhileRead()));

      const error = await afterRetryDelay(failureOf(fetchMock));

      expect(error.message).toBe('Umami cannot be reached: terminated (other side closed).');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('fails when Umami answers with a server error twice', async () => {
      const fetchMock = vi
        .fn<Fetch>()
        .mockImplementation(() => Promise.resolve(jsonResponse(500, {})));

      const error = await afterRetryDelay(failureOf(fetchMock));

      expect(error.message).toMatch(/^Umami answered with an error \(.*HTTP 500\)\.$/);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('fails when Umami does not answer in time twice', async () => {
      const timeout = new DOMException('The operation timed out.', 'TimeoutError');
      const fetchMock = vi.fn<Fetch>().mockRejectedValue(timeout);

      const error = await afterRetryDelay(failureOf(fetchMock));

      expect(error.message).toBe('Umami did not answer within 1000 ms.');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  it('never puts the API key in the error', async () => {
    const headerError = new TypeError(
      'Headers.append: "not-a-real-key" is an invalid header value.',
    );
    const fetchMock = vi.fn<Fetch>().mockRejectedValueOnce(headerError);

    const error = await failureOf(fetchMock);

    expect(error.message).toBe('Umami cannot be reached: the request failed.');
  });
});
