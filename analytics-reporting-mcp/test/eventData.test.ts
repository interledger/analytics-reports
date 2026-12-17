import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETRY_DELAY_MS, type Fetch } from '../src/umami/client.js';
import { fetchEventValues } from '../src/umami/eventData.js';
import { UmamiRequestError } from '../src/umami/stats.js';
import { jsonResponse, requestedUrl, umamiSettings, WEBSITE_ID } from './helpers.js';

const RANGE = { startAt: Date.UTC(2026, 10, 30), endAt: Date.UTC(2026, 11, 14) - 1 };

// What Umami 3.5.1 answers.
const VALUES_ANSWER = [
  { value: 'submittable', total: 269, grandTotal: 700 },
  { value: null, total: '3', grandTotal: 700 },
];

const QUERY = {
  propertyName: 'destination-path',
  filters: {
    event: 'button_cta',
    eventProperties: [{ name: 'destination-section', value: 'external' }],
  },
};

function eventValuesOf(fetchMock: Fetch) {
  return fetchEventValues(umamiSettings, WEBSITE_ID, RANGE, QUERY, fetchMock);
}

async function failureOf(fetchMock: Fetch): Promise<UmamiRequestError> {
  try {
    await eventValuesOf(fetchMock);
  } catch (error) {
    if (error instanceof UmamiRequestError) return error;
    throw error;
  }
  throw new Error('fetchEventValues did not fail');
}

describe('fetchEventValues', () => {
  it('asks Umami for the values of one event property, with the filters', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, []));

    await eventValuesOf(fetchMock);

    expect(requestedUrl(fetchMock)).toBe(
      `https://umami.example.com/api/websites/${WEBSITE_ID}/event-data/values` +
        `?startAt=${String(RANGE.startAt)}&endAt=${String(RANGE.endAt)}` +
        `&propertyName=destination-path&event=button_cta` +
        `&epf0=1.eq.destination-section.external`,
    );
  });

  it('maps each value to a label and its event count, keeping a null label', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, VALUES_ANSWER));

    expect(await eventValuesOf(fetchMock)).toEqual([
      { label: 'submittable', count: 269 },
      { label: null, count: 3 },
    ]);
  });

  it.each([
    ['an object', { values: [] }],
    ['a row without a total', [{ value: 'github' }]],
  ])('fails on %s, without the API key in the message', async (_case, answer) => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, answer));

    const error = await failureOf(fetchMock);

    expect(error.message).toBe(
      `Umami answered websites/${WEBSITE_ID}/event-data/values without event values.`,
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
        .mockResolvedValueOnce(jsonResponse(503, {}))
        .mockResolvedValueOnce(jsonResponse(200, VALUES_ANSWER));

      const request = eventValuesOf(fetchMock);
      await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS);

      expect(await request).toHaveLength(2);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
