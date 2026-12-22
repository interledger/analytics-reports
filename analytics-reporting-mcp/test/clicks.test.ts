import { describe, expect, it } from 'vitest';
import {
  CLICKS_LIMIT,
  collectClicks,
  EXTERNAL_NAMES,
  RATE_DEFINITIONS,
  withRemainder,
} from '../src/report/clicks.js';
import type { RankedItem, RankedList } from '../src/report/rankedList.js';
import { listWindows, reportWindows, type TimeRange } from '../src/report/windows.js';
import type { EventValueRow, EventValuesQuery } from '../src/umami/eventData.js';
import type { UmamiFilters } from '../src/umami/filters.js';
import { fakeUmami, REPORT_PERIOD_START, REPORT_TO, WEBSITE_ID } from './helpers.js';

const WINDOWS = listWindows(reportWindows(REPORT_TO));
const OPTIONS = { lowVolumeThreshold: 100 };
const EXTERNAL_CLICKS = [{ name: 'destination-section', value: 'external' }];

// Answers each property with its period rows or its block rows, and records each request.
function recordingUmami(
  answers: Partial<Record<string, { period: EventValueRow[]; block: EventValueRow[] }>>,
) {
  const valueRequests: { range: TimeRange; query: EventValuesQuery }[] = [];
  const eventStatsFilters: (UmamiFilters | undefined)[] = [];
  const statsFilters: (UmamiFilters | undefined)[] = [];
  const umami = fakeUmami({
    eventValues: (_websiteId, range, query) => {
      valueRequests.push({ range, query });
      const answer = answers[query.propertyName] ?? { period: [], block: [] };
      return Promise.resolve(range.startAt === REPORT_PERIOD_START ? answer.period : answer.block);
    },
    eventStats: (_websiteId, _range, filters) => {
      eventStatsFilters.push(filters);
      return Promise.resolve({ events: 0, visitors: 0, visits: 0 });
    },
    stats: (_websiteId, _range, filters) => {
      statsFilters.push(filters);
      return Promise.resolve({
        pageviews: 0,
        visitors: 0,
        visits: 0,
        bounces: 0,
        totaltimeSeconds: 0,
      });
    },
  });
  return { umami, valueRequests, eventStatsFilters, statsFilters };
}

describe('collectClicks', () => {
  it('asks for the destination and page of external clicks, in the period and each of the 6 blocks', async () => {
    const { umami, valueRequests } = recordingUmami({});

    await collectClicks(umami, WEBSITE_ID, WINDOWS, OPTIONS);

    expect(valueRequests).toHaveLength(14);
    for (const propertyName of ['destination-path', 'current-path']) {
      const ofProperty = valueRequests.filter(
        (request) => request.query.propertyName === propertyName,
      );
      expect(ofProperty).toHaveLength(7);
      expect(ofProperty.every((r) => r.query.filters?.event === undefined)).toBe(true);
      expect(ofProperty.map((r) => r.query.filters?.eventProperties)).toEqual(
        Array(7).fill(EXTERNAL_CLICKS),
      );
    }
  });

  it(`keeps the top ${String(CLICKS_LIMIT)} external destinations by clicks, named for readers`, async () => {
    const destinations = [
      { label: 'other_external', count: 316 },
      { label: 'submittable', count: 269 },
      { label: 'community_interledger', count: 56 },
      { label: 'github', count: 40 },
      { label: 'linkedin', count: 30 },
      { label: 'x', count: 20 },
    ];
    const { umami } = recordingUmami({
      'destination-path': { period: destinations, block: destinations },
    });

    const { destinations: list } = await collectClicks(umami, WEBSITE_ID, WINDOWS, OPTIONS);

    expect(list.total).toBe(731);
    expect(list.items.map((item) => item.name)).toEqual([
      'Other sites',
      'Submittable',
      'Interledger Community',
      'GitHub',
      'LinkedIn',
    ]);
    expect(list.items[0]).toMatchObject({
      label: 'other_external',
      value: 316,
      sharePercent: 43.2,
      typical: 316,
      change: { percentChange: 0, lowVolume: false, noRecentHistory: false },
    });
    expect(list.other).toEqual({ value: 20, sharePercent: 2.7 });
  });

  it('keeps the bucket of a destination it has no name for', async () => {
    const { umami } = recordingUmami({
      'destination-path': { period: [{ label: 'new_bucket', count: 150 }], block: [] },
    });

    const { destinations } = await collectClicks(umami, WEBSITE_ID, WINDOWS, OPTIONS);

    expect(destinations.items[0]).toMatchObject({ label: 'new_bucket', name: 'new_bucket' });
  });

  it('lists external clicks by the section of the page they came from, home pages named', async () => {
    const sections = [
      { label: 'grant', count: 400 },
      { label: 'foundation_home', count: 200 },
      { label: 'blog', count: 120 },
    ];
    const { umami } = recordingUmami({ 'current-path': { period: sections, block: sections } });

    const { bySection } = await collectClicks(umami, WEBSITE_ID, WINDOWS, OPTIONS);

    expect(bySection.items.map((item) => [item.label, item.name])).toEqual([
      ['grant', 'grant'],
      ['foundation_home', 'Home page'],
      ['blog', 'blog'],
    ]);
  });

  it('asks events/stats and stats with exactly the pinned filters of each rate', async () => {
    const { umami, eventStatsFilters, statsFilters } = recordingUmami({});

    await collectClicks(umami, WEBSITE_ID, WINDOWS, OPTIONS);

    const grantClicked = {
      eventProperties: [
        { name: 'destination-path', value: 'submittable' },
        { name: 'current-path', value: 'grant' },
      ],
    };
    const submitOnSubscribe = (linkText: string) => ({
      event: 'button_form',
      eventProperties: [
        { name: 'current-path', value: 'subscribe' },
        { name: 'link-text', value: linkText },
      ],
    });
    const contactClicked = {
      event: 'button_form',
      eventProperties: [{ name: 'current-path', value: 'contact' }],
    };
    expect(RATE_DEFINITIONS).toEqual({
      grant: { clickedFilters: [grantClicked], visitedFilters: { path: 'c./grant/' } },
      newsletter: {
        clickedFilters: [submitOnSubscribe('Subscribe'), submitOnSubscribe('Suscribirse')],
        visitedFilters: { path: 'c./subscribe/' },
      },
      contact: { clickedFilters: [contactClicked], visitedFilters: { path: 'c./contact/' } },
    });
    // 4 clicked filters and 3 visited filters, each for the period and 6 blocks.
    expect(eventStatsFilters).toHaveLength(28);
    expect(statsFilters).toHaveLength(21);
    expect(new Set(eventStatsFilters.map((filters) => JSON.stringify(filters)))).toEqual(
      new Set(
        [
          grantClicked,
          submitOnSubscribe('Subscribe'),
          submitOnSubscribe('Suscribirse'),
          contactClicked,
        ].map((filters) => JSON.stringify(filters)),
      ),
    );
    expect(new Set(statsFilters.map((filters) => filters?.path))).toEqual(
      new Set(['c./grant/', 'c./subscribe/', 'c./contact/']),
    );
  });

  it('gives each rate its clickers and page visitors', async () => {
    const umami = fakeUmami({
      eventStats: (_websiteId, _range, filters) =>
        Promise.resolve({
          events: 0,
          visitors: filters?.eventProperties?.[0]?.value === 'submittable' ? 26 : 0,
          visits: 0,
        }),
      stats: (_websiteId, _range, filters) =>
        Promise.resolve({
          pageviews: 0,
          visitors: filters?.path === 'c./grant/' ? 200 : 0,
          visits: 0,
          bounces: 0,
          totaltimeSeconds: 0,
        }),
    });

    const { rates } = await collectClicks(umami, WEBSITE_ID, WINDOWS, OPTIONS);

    expect(rates.grant).toEqual({
      clickers: 26,
      visitors: 200,
      ratePercent: 13,
      typicalRatePercent: 13,
      change: { pointChange: 0, lowVolume: false },
    });
    expect(rates.contact).toMatchObject({ ratePercent: null });
  });

  it('gives every list item and rate no baseline when every block predates event tracking', async () => {
    const destinations = [{ label: 'submittable', count: 269 }];
    const { umami, valueRequests } = recordingUmami({
      'destination-path': { period: destinations, block: destinations },
      'current-path': { period: [{ label: 'grant', count: 223 }], block: [] },
    });

    const clicks = await collectClicks(umami, WEBSITE_ID, WINDOWS, {
      ...OPTIONS,
      eventsTrackedSince: '2026-11-30',
    });

    expect(valueRequests.every((request) => request.range.startAt === REPORT_PERIOD_START)).toBe(
      true,
    );
    for (const item of [...clicks.destinations.items, ...clicks.bySection.items]) {
      expect(item).toMatchObject({
        typical: null,
        change: { percentChange: null, lowVolume: false, noRecentHistory: false },
      });
    }
    for (const rate of Object.values(clicks.rates)) {
      expect(rate.typicalRatePercent).toBeNull();
    }
  });

  it('fails when one request fails', async () => {
    const failure = new Error('Umami answered 503.');
    const umami = fakeUmami({ eventValues: () => Promise.reject(failure) });

    await expect(collectClicks(umami, WEBSITE_ID, WINDOWS, OPTIONS)).rejects.toBe(failure);
  });
});

// A list of the given total with one item per value; only the values count here.
function listOf(total: number, values: readonly number[]): RankedList {
  const items = values.map((value, index): RankedItem => ({
    label: `item_${String(index)}`,
    name: `Item ${String(index)}`,
    value,
    sharePercent: null,
    typical: null,
    change: { percentChange: null, lowVolume: false, noRecentHistory: false },
  }));
  return { total, items };
}

describe('withRemainder', () => {
  it('gives the clicks outside the top items as other, with their share', () => {
    expect(withRemainder(listOf(600, [316, 223])).other).toEqual({ value: 61, sharePercent: 10.2 });
  });

  it('gives other 0 when the items are every click', () => {
    expect(withRemainder(listOf(539, [316, 223])).other).toEqual({ value: 0, sharePercent: 0 });
  });

  it('never gives a negative other', () => {
    expect(withRemainder(listOf(500, [316, 223])).other.value).toBe(0);
  });

  it('gives other no share when there were no clicks', () => {
    expect(withRemainder(listOf(0, [])).other).toEqual({ value: 0, sharePercent: null });
  });

  it('keeps the total and items as they are', () => {
    const list = listOf(600, [316, 223]);

    expect(withRemainder(list)).toMatchObject(list);
  });
});

describe('EXTERNAL_NAMES', () => {
  it('names every external bucket of the site, and other_external as Other sites', () => {
    const buckets = [
      'tito',
      'submittable',
      'github',
      'webmonetization',
      'openpayments',
      'rafiki',
      'learn_interledger',
      'community_interledger',
      'wallet',
      'slack',
      'x',
      'linkedin',
      'youtube',
      'instagram',
      'facebook',
      'mastodon',
      'podcast_interledger',
      'eventtia',
      'hubspot',
      'google',
    ];

    expect(buckets.filter((bucket) => EXTERNAL_NAMES[bucket] === undefined)).toEqual([]);
    expect(EXTERNAL_NAMES.other_external).toBe('Other sites');
  });
});
