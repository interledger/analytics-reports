import { describe, expect, it } from 'vitest';
import { buildSources, CHANNEL_NAMES, fetchSourcesRows } from '../src/report/sources.js';
import { listWindows, reportWindows, type TimeRange } from '../src/report/windows.js';
import type { MetricQuery, MetricRow, MetricRows } from '../src/umami/metrics.js';
import { fakeUmami, REPORT_PERIOD_START, REPORT_TO, WEBSITE_ID } from './helpers.js';
import type { UmamiReader } from '../src/umami/reader.js';

const WINDOWS = listWindows(reportWindows(REPORT_TO));
const THRESHOLDS = { lowVolumeThreshold: 100 };
// All visits in the period, from /stats: the share denominator of every list.
const TOTAL_VISITS = 10_000;

async function sourcesFrom(umami: UmamiReader, totalVisits = TOTAL_VISITS) {
  const rows = await fetchSourcesRows(umami, WEBSITE_ID, WINDOWS);
  return buildSources(rows, totalVisits, THRESHOLDS);
}

function metricRow(label: string | null, visits: number): MetricRow {
  return {
    label,
    pageviews: visits * 2,
    visitors: visits,
    visits,
    bounces: 0,
    totaltimeSeconds: 0,
  };
}

// Answers each type with its period rows, or its block rows, and records each request.
function recordingUmami(answers: Record<string, { period: MetricRow[]; block: MetricRow[] }>) {
  const requests: { websiteId: string; range: TimeRange; query: MetricQuery }[] = [];
  const umami = fakeUmami({
    metricRows: (websiteId, range, query): Promise<MetricRows> => {
      requests.push({ websiteId, range, query });
      const answer = answers[query.type] ?? { period: [], block: [] };
      const rows = range.startAt === REPORT_PERIOD_START ? answer.period : answer.block;
      return Promise.resolve({ rows, capped: false });
    },
  });
  return { umami, requests };
}

describe('fetchSourcesRows and buildSources', () => {
  it('asks for channels, referrers and campaigns for the period and each of the 6 blocks', async () => {
    const { umami, requests } = recordingUmami({});

    await sourcesFrom(umami);

    expect(requests).toHaveLength(21);
    expect(requests.every((request) => request.websiteId === WEBSITE_ID)).toBe(true);
    for (const type of ['channel', 'referrer', 'utmCampaign']) {
      const ofType = requests.filter((request) => request.query.type === type);
      expect(ofType).toHaveLength(7);
      expect(ofType.every((request) => request.query.filters === undefined)).toBe(true);
    }
  });

  it('lists every channel with visits, by visits, named for readers', async () => {
    const channels = [
      metricRow('organicSearch', 900),
      metricRow('direct', 1_200),
      metricRow('referral', 300),
      metricRow('email', 250),
      metricRow('organicSocial', 200),
      metricRow('llm', 150),
      metricRow('paidAds', 120),
    ];
    const { umami } = recordingUmami({ channel: { period: channels, block: channels } });

    const sources = await sourcesFrom(umami);

    expect(sources.channels.items.map((item) => item.name)).toEqual([
      'Direct',
      'Search',
      'Other referring websites',
      'Email',
      'Social',
      'AI assistants',
      'Paid ads',
    ]);
    expect(sources.channels.items[0]).toMatchObject({
      label: 'direct',
      value: 1_200,
      typical: 1_200,
      change: { percentChange: 0, lowVolume: false, noRecentHistory: false },
    });
  });

  it('keeps the label of a channel it has no name for', async () => {
    const { umami } = recordingUmami({
      channel: { period: [metricRow('sms', 200)], block: [] },
    });

    const { channels } = await sourcesFrom(umami);

    expect(channels.items[0]).toMatchObject({ label: 'sms', name: 'sms' });
  });

  it('leaves out a channel with no visits in the period', async () => {
    const { umami } = recordingUmami({
      channel: {
        period: [metricRow('direct', 500), metricRow('email', 0)],
        block: [metricRow('email', 200)],
      },
    });

    const { channels } = await sourcesFrom(umami);

    expect(channels.items.map((item) => item.label)).toEqual(['direct']);
  });

  it('keeps the top 5 referring websites, as Umami names them', async () => {
    const referrers = [
      'google.com',
      'linkedin.com',
      'github.com',
      'bing.com',
      'x.com',
      'a.com',
    ].map((domain, index) => metricRow(domain, 600 - index * 10));
    const { umami } = recordingUmami({ referrer: { period: referrers, block: referrers } });

    const { referrers: list } = await sourcesFrom(umami);

    expect(list.items.map((item) => item.name)).toEqual([
      'google.com',
      'linkedin.com',
      'github.com',
      'bing.com',
      'x.com',
    ]);
  });

  it('merges campaigns that differ only in case, and keeps the top 5', async () => {
    const campaigns = [
      metricRow('LinkedIn', 300),
      metricRow('linkedin', 200),
      ...['a', 'b', 'c', 'd', 'e'].map((name, index) => metricRow(name, 400 - index * 10)),
    ];
    const { umami } = recordingUmami({ utmCampaign: { period: campaigns, block: campaigns } });

    const { campaigns: list } = await sourcesFrom(umami);

    expect(list.items).toHaveLength(5);
    expect(list.items[0]).toMatchObject({ label: 'linkedin', value: 500, typical: 500 });
  });

  it('fails when one request fails', async () => {
    const failure = new Error('Umami answered 503.');
    const umami = fakeUmami({ metricRows: () => Promise.reject(failure) });

    await expect(fetchSourcesRows(umami, WEBSITE_ID, WINDOWS)).rejects.toBe(failure);
  });

  it('divides every share by all visits in the period, not by the list sum', async () => {
    const { umami } = recordingUmami({
      channel: { period: [metricRow('direct', 6_000), metricRow('referral', 2_000)], block: [] },
      referrer: { period: [metricRow('google.com', 400), metricRow('github.com', 400)], block: [] },
      utmCampaign: { period: [metricRow('december-newsletter', 250)], block: [] },
    });

    const sources = await sourcesFrom(umami, 8_000);

    expect(sources.channels.total).toBe(8_000);
    expect(sources.referrers.total).toBe(8_000);
    expect(sources.campaigns.total).toBe(8_000);
    expect(sources.channels.items[0]).toMatchObject({ label: 'direct', sharePercent: 75 });
    expect(sources.referrers.items[0]).toMatchObject({ label: 'github.com', sharePercent: 5 });
    expect(sources.campaigns.items[0]).toMatchObject({ sharePercent: 3.1 });
  });

  it('gives no share when the period has no visits', async () => {
    const { umami } = recordingUmami({
      referrer: { period: [metricRow('google.com', 40)], block: [] },
    });

    const { referrers } = await sourcesFrom(umami, 0);

    expect(referrers.items[0]).toMatchObject({ sharePercent: null });
  });

  it('keeps referring websites that differ only in case apart', async () => {
    const { umami } = recordingUmami({
      referrer: { period: [metricRow('GitHub.com', 300), metricRow('github.com', 200)], block: [] },
    });

    const { referrers } = await sourcesFrom(umami);

    expect(referrers.items.map((item) => [item.label, item.value])).toEqual([
      ['GitHub.com', 300],
      ['github.com', 200],
    ]);
  });
});

describe('CHANNEL_NAMES', () => {
  it('names every channel Umami 3.5.1 sent in six months', () => {
    const seen = [
      'direct',
      'organicSearch',
      'paidAds',
      'organicSocial',
      'referral',
      'email',
      'llm',
      'organicVideo',
      'organicShopping',
    ];

    expect(seen.filter((channel) => CHANNEL_NAMES[channel] === undefined)).toEqual([]);
  });
});
