import { describe, expect, it } from 'vitest';
import { collectReportData } from '../src/report/reportData.js';
import type { TimeRange } from '../src/report/windows.js';
import type { UmamiFilters } from '../src/umami/filters.js';
import {
  UmamiRequestError,
  type WebsiteStats,
  type WebsiteStatsFetcher,
} from '../src/umami/stats.js';
import { fakeUmami, WEBSITE_ID, WINDOW_STATS } from './helpers.js';

const SITE = {
  site: 'example-org',
  websiteId: WEBSITE_ID,
  lowVolumeThreshold: 100,
  anomalyThresholdPercent: 20,
  anomalyThresholdPoints: 5,
};
const PERIOD_START = Date.UTC(2026, 10, 30);
const COLLECTED_AT = new Date('2026-12-14T06:30:00Z');
const PERIOD_STATS: WebsiteStats = {
  pageviews: 20_957,
  visitors: 7_964,
  visits: 11_703,
  bounces: 9_245,
  totaltimeSeconds: 936_240,
};

const LAST_YEAR_START = Date.UTC(2025, 11, 1);
const LAST_YEAR_STATS: WebsiteStats = {
  pageviews: 15_000,
  visitors: 6_000,
  visits: 9_000,
  bounces: 7_000,
  totaltimeSeconds: 700_000,
};

// Answers the period with PERIOD_STATS, last year with LAST_YEAR_STATS and
// every block with WINDOW_STATS, and records each request.
function recordingFetcher(): WebsiteStatsFetcher & {
  requests: [string, TimeRange, UmamiFilters | undefined][];
} {
  const requests: [string, TimeRange, UmamiFilters | undefined][] = [];
  const answers = new Map([
    [PERIOD_START, PERIOD_STATS],
    [LAST_YEAR_START, LAST_YEAR_STATS],
  ]);
  const fetcher: WebsiteStatsFetcher = (websiteId, range, filters) => {
    requests.push([websiteId, range, filters]);
    return Promise.resolve(answers.get(range.startAt) ?? WINDOW_STATS);
  };
  return Object.assign(fetcher, { requests });
}

describe('collectReportData', () => {
  it('asks for the period, the 12 blocks before it and the same two weeks last year, for the site', async () => {
    const fetcher = recordingFetcher();

    await collectReportData(SITE, '2026-12-13', fakeUmami({ stats: fetcher }), COLLECTED_AT);

    // The rates' page visitors are stats requests too, with a path filter.
    const withoutFilters = fetcher.requests.filter(([, , filters]) => filters === undefined);
    expect(withoutFilters).toHaveLength(14);
    expect(withoutFilters.map(([websiteId]) => websiteId)).toEqual(Array(14).fill(WEBSITE_ID));
    const ranges = withoutFilters.map(([, range]) => range);
    expect(ranges).toContainEqual({ startAt: PERIOD_START, endAt: Date.UTC(2026, 11, 14) - 1 });
    expect(ranges).toContainEqual({
      startAt: Date.UTC(2026, 5, 15),
      endAt: Date.UTC(2026, 5, 29) - 1,
    });
    expect(ranges).toContainEqual({ startAt: LAST_YEAR_START, endAt: Date.UTC(2025, 11, 15) - 1 });
  });

  it('puts the previous two weeks and last year in the traffic section', async () => {
    const data = await collectReportData(
      SITE,
      '2026-12-13',
      fakeUmami({ stats: recordingFetcher() }),
      COLLECTED_AT,
    );

    expect(data.previousPeriod).toEqual({ from: '2026-11-16', to: '2026-11-29' });
    expect(data.lastYear).toEqual({ from: '2025-12-01', to: '2025-12-14' });
    expect(data.traffic.previousPeriod).toMatchObject(WINDOW_STATS);
    expect(data.traffic.lastYear).toMatchObject(LAST_YEAR_STATS);
  });

  it('describes the period and its baselines', async () => {
    const data = await collectReportData(
      SITE,
      '2026-12-13',
      fakeUmami({ stats: recordingFetcher() }),
      COLLECTED_AT,
    );

    expect(data).toMatchObject({
      site: 'example-org',
      websiteId: WEBSITE_ID,
      collectedAt: '2026-12-14T06:30:00.000Z',
      period: { from: '2026-11-30', to: '2026-12-13' },
      baselines: {
        threeMonths: { from: '2026-09-07', to: '2026-11-29', blockCount: 6 },
        sixMonths: { from: '2026-06-15', to: '2026-11-29', blockCount: 12 },
      },
    });
    expect(data.notes.length).toBeGreaterThan(0);
  });

  it('names the site by its display name, for readers', async () => {
    const data = await collectReportData(
      { ...SITE, displayName: 'example.org' },
      '2026-12-13',
      fakeUmami({ stats: recordingFetcher() }),
      COLLECTED_AT,
    );

    expect(data.siteName).toBe('example.org');
  });

  it('names the site by its key when it has no display name', async () => {
    const data = await collectReportData(
      SITE,
      '2026-12-13',
      fakeUmami({ stats: recordingFetcher() }),
      COLLECTED_AT,
    );

    expect(data.siteName).toBe('example-org');
  });

  it('puts the period figures and the blocks in the traffic section', async () => {
    const data = await collectReportData(
      SITE,
      '2026-12-13',
      fakeUmami({ stats: recordingFetcher() }),
      COLLECTED_AT,
    );

    expect(data.traffic.period).toMatchObject(PERIOD_STATS);
    expect(data.traffic.threeMonths).toMatchObject(WINDOW_STATS);
    expect(data.traffic.blocks[0]).toEqual({
      from: '2026-06-15',
      to: '2026-06-28',
      ...WINDOW_STATS,
    });
  });

  it("uses the site's low-volume threshold", async () => {
    const data = await collectReportData(
      { ...SITE, lowVolumeThreshold: 1_000_000 },
      '2026-12-13',
      fakeUmami({ stats: recordingFetcher() }),
      COLLECTED_AT,
    );

    expect(data.traffic.changes.visitors.threeMonths).toEqual({
      percentChange: null,
      lowVolume: true,
    });
  });

  it("uses the site's anomaly thresholds", async () => {
    // The period has about 8 times the visitors of each block, and a bounce
    // rate 29 points higher.
    const collect = (thresholds: object) =>
      collectReportData(
        { ...SITE, ...thresholds },
        '2026-12-13',
        fakeUmami({ stats: recordingFetcher() }),
        COLLECTED_AT,
      );

    const low = await collect({ anomalyThresholdPercent: 20, anomalyThresholdPoints: 5 });
    const high = await collect({ anomalyThresholdPercent: 1_000, anomalyThresholdPoints: 30 });

    expect(low.traffic.changes.visitors.anomaly).toBe('up');
    expect(low.traffic.changes.bounceRatePercent.anomaly).toBe('up');
    expect(high.traffic.changes.visitors.anomaly).toBeNull();
    expect(high.traffic.changes.bounceRatePercent.anomaly).toBeNull();
  });

  it('collects the audience section', async () => {
    const umami = fakeUmami({
      stats: recordingFetcher(),
      metricRows: (_websiteId, _range, query) =>
        Promise.resolve({
          rows:
            query.type === 'country'
              ? [
                  {
                    label: 'DE',
                    pageviews: 900,
                    visitors: 300,
                    visits: 400,
                    bounces: 0,
                    totaltimeSeconds: 0,
                  },
                ]
              : [],
          capped: false,
        }),
    });

    const data = await collectReportData(SITE, '2026-12-13', umami, COLLECTED_AT);

    expect(data.audience.countries.items).toEqual([
      expect.objectContaining({ label: 'DE', name: 'Germany', value: 400 }),
    ]);
    expect(data.audience.languages.items).toEqual([]);
  });

  it('collects the sources section', async () => {
    const umami = fakeUmami({
      stats: recordingFetcher(),
      metricRows: (_websiteId, _range, query) =>
        Promise.resolve({
          rows:
            query.type === 'channel'
              ? [
                  {
                    label: 'organicSearch',
                    pageviews: 900,
                    visitors: 300,
                    visits: 400,
                    bounces: 0,
                    totaltimeSeconds: 0,
                  },
                ]
              : [],
          capped: false,
        }),
    });

    const data = await collectReportData(SITE, '2026-12-13', umami, COLLECTED_AT);

    expect(data.sources.channels.items).toEqual([
      expect.objectContaining({ label: 'organicSearch', name: 'Search', value: 400 }),
    ]);
    expect(data.sources.referrers.items).toEqual([]);
    expect(data.sources.campaigns.items).toEqual([]);
  });

  it('shares every source list out of all visits in the period', async () => {
    const umami = fakeUmami({
      stats: recordingFetcher(),
      metricRows: (_websiteId, _range, query) =>
        Promise.resolve({
          rows:
            query.type === 'referrer'
              ? [
                  {
                    label: 'github.com',
                    pageviews: 900,
                    visitors: 300,
                    visits: 1_170,
                    bounces: 0,
                    totaltimeSeconds: 0,
                  },
                ]
              : [],
          capped: false,
        }),
    });

    const data = await collectReportData(SITE, '2026-12-13', umami, COLLECTED_AT);

    expect(data.sources.referrers.total).toBe(data.traffic.period.visits);
    expect(data.sources.channels.total).toBe(PERIOD_STATS.visits);
    expect(data.sources.referrers.items[0]?.sharePercent).toBe(10);
  });

  it('collects the top pages section, sharing views out of all views in the period', async () => {
    const fetcher = recordingFetcher();
    const umami = fakeUmami({
      stats: fetcher,
      metricRows: (_websiteId, _range, query) =>
        Promise.resolve({
          rows: ['path', 'entry'].includes(query.type)
            ? [
                {
                  label: '/grant/',
                  pageviews: 4_191,
                  visitors: 300,
                  visits: 800,
                  bounces: 0,
                  totaltimeSeconds: 0,
                },
              ]
            : [],
          capped: false,
        }),
    });

    const data = await collectReportData(SITE, '2026-12-13', umami, COLLECTED_AT);

    const periodWithoutFilters = fetcher.requests.filter(
      ([, range, filters]) => range.startAt === PERIOD_START && filters === undefined,
    );
    expect(periodWithoutFilters).toHaveLength(1);
    expect(data.topPages.total).toBe(data.traffic.period.pageviews);
    expect(data.topPages.items).toEqual([
      expect.objectContaining({ label: '/grant/', value: 4_191, sharePercent: 20, entries: 800 }),
    ]);
  });

  it('collects the clicks section, with no baseline before the site tracked events', async () => {
    const valueRanges: TimeRange[] = [];
    const umami = fakeUmami({
      stats: recordingFetcher(),
      eventValues: (_websiteId, range, query) => {
        valueRanges.push(range);
        return Promise.resolve(
          query.propertyName === 'destination-path' ? [{ label: 'submittable', count: 269 }] : [],
        );
      },
    });

    const data = await collectReportData(
      { ...SITE, eventsTrackedSince: '2026-11-30' },
      '2026-12-13',
      umami,
      COLLECTED_AT,
    );

    expect(valueRanges.every((range) => range.startAt === PERIOD_START)).toBe(true);
    expect(data.clicks.destinations.items).toEqual([
      expect.objectContaining({
        label: 'submittable',
        name: 'Submittable',
        value: 269,
        typical: null,
      }),
    ]);
    expect(data.clicks.rates.grant).toMatchObject({ typicalRatePercent: null });
  });

  it('fails the whole report when one event request fails', async () => {
    const failure = new UmamiRequestError('Umami did not answer within 1000 ms.');
    const umami = fakeUmami({
      stats: recordingFetcher(),
      eventStats: () => Promise.reject(failure),
    });

    await expect(collectReportData(SITE, '2026-12-13', umami, COLLECTED_AT)).rejects.toBe(failure);
  });

  it('fails the whole report when one list request fails', async () => {
    const failure = new UmamiRequestError('Umami did not answer within 1000 ms.');
    const umami = fakeUmami({
      stats: recordingFetcher(),
      metricRows: () => Promise.reject(failure),
    });

    await expect(collectReportData(SITE, '2026-12-13', umami, COLLECTED_AT)).rejects.toBe(failure);
  });

  it('fails the whole report when one request fails', async () => {
    const failure = new UmamiRequestError('Umami did not answer within 1000 ms.');
    const fetcher: WebsiteStatsFetcher = (_websiteId, range) =>
      range.startAt === Date.UTC(2026, 5, 15)
        ? Promise.reject(failure)
        : Promise.resolve(WINDOW_STATS);

    await expect(
      collectReportData(SITE, '2026-12-13', fakeUmami({ stats: fetcher }), COLLECTED_AT),
    ).rejects.toBe(failure);
  });
});
