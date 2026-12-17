import { describe, expect, it } from 'vitest';
import { collectAudience, countryName, languageName } from '../src/report/audience.js';
import { listWindows, reportWindows, type TimeRange } from '../src/report/windows.js';
import type { MetricQuery, MetricRow, MetricRows } from '../src/umami/metrics.js';
import { fakeUmami, REPORT_PERIOD_START, REPORT_TO, WEBSITE_ID } from './helpers.js';

const WINDOWS = listWindows(reportWindows(REPORT_TO));
const THRESHOLDS = { lowVolumeThreshold: 100 };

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

describe('collectAudience', () => {
  it('asks for countries and languages for the period and each of the 6 blocks', async () => {
    const { umami, requests } = recordingUmami({});

    await collectAudience(umami, WEBSITE_ID, WINDOWS, THRESHOLDS);

    expect(requests).toHaveLength(14);
    expect(requests.every((request) => request.websiteId === WEBSITE_ID)).toBe(true);
    for (const type of ['country', 'language']) {
      const ofType = requests.filter((request) => request.query.type === type);
      expect(ofType).toHaveLength(7);
      expect(ofType.every((request) => request.query.filters === undefined)).toBe(true);
    }
  });

  it('ranks countries by visits, named for readers, code kept', async () => {
    const { umami } = recordingUmami({
      country: {
        period: [metricRow('US', 300), metricRow('DE', 500)],
        block: [metricRow('DE', 400), metricRow('US', 300)],
      },
    });

    const { countries } = await collectAudience(umami, WEBSITE_ID, WINDOWS, THRESHOLDS);

    expect(countries.total).toBe(800);
    expect(countries.items[0]).toMatchObject({
      label: 'DE',
      name: 'Germany',
      value: 500,
      sharePercent: 62.5,
      typical: 400,
      change: { percentChange: 25, lowVolume: false, noRecentHistory: false },
    });
    expect(countries.items[1]).toMatchObject({ label: 'US', name: 'United States' });
  });

  it('keeps the top 5 of each list', async () => {
    const languages = ['en', 'es', 'de', 'fr', 'zh', 'pt'].map((code, index) =>
      metricRow(code, 600 - index * 10),
    );
    const { umami } = recordingUmami({ language: { period: languages, block: languages } });

    const audience = await collectAudience(umami, WEBSITE_ID, WINDOWS, THRESHOLDS);

    expect(audience.languages.items.map((item) => item.name)).toEqual([
      'English',
      'Spanish',
      'German',
      'French',
      'Chinese',
    ]);
  });

  it('names a language Umami has none for Unknown', async () => {
    const { umami } = recordingUmami({ language: { period: [metricRow(null, 300)], block: [] } });

    const { languages } = await collectAudience(umami, WEBSITE_ID, WINDOWS, THRESHOLDS);

    expect(languages.items[0]).toMatchObject({ label: 'Unknown', name: 'Unknown' });
  });

  it('fails when one request fails', async () => {
    const failure = new Error('Umami answered 503.');
    const umami = fakeUmami({ metricRows: () => Promise.reject(failure) });

    await expect(collectAudience(umami, WEBSITE_ID, WINDOWS, THRESHOLDS)).rejects.toBe(failure);
  });
});

describe('countryName', () => {
  it.each([
    ['DE', 'Germany'],
    ['XK', 'Kosovo'],
  ])('names %s %s', (code, name) => {
    expect(countryName(code)).toBe(name);
  });

  it.each(['XX', 'Unknown', ''])('returns %j as it is when it is not a known region', (code) => {
    expect(countryName(code)).toBe(code);
  });
});

describe('languageName', () => {
  it.each([
    ['en', 'English'],
    ['es', 'Spanish'],
    ['en-US', 'American English'],
  ])('names %s %s', (code, name) => {
    expect(languageName(code)).toBe(name);
  });

  it.each(['en_US', ''])('returns the malformed tag %j as it is, without throwing', (code) => {
    expect(languageName(code)).toBe(code);
  });

  it('names a well-formed but unknown tag as Intl does', () => {
    expect(languageName('xx-invalid')).toBe('xx (INVALID)');
  });
});
