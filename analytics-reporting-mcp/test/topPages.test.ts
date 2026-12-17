import { describe, expect, it } from 'vitest';
import {
  buildTopPages,
  fetchTopPagesRows,
  TOP_PAGES_LIMIT,
  type TopPagesRows,
} from '../src/report/topPages.js';
import { UNKNOWN_LABEL } from '../src/report/rankedList.js';
import { listWindows, reportWindows, type TimeRange } from '../src/report/windows.js';
import type { MetricQuery, MetricRow, MetricRows } from '../src/umami/metrics.js';
import { fakeUmami, REPORT_PERIOD_START, REPORT_TO, WEBSITE_ID } from './helpers.js';

const WINDOWS = listWindows(reportWindows(REPORT_TO));
const THRESHOLDS = { lowVolumeThreshold: 100 };
// All views in the period, from /stats: the share denominator.
const TOTAL_PAGEVIEWS = 20_000;
const BLOCK_COUNT = 6;

function metricRow(label: string | null, counts: Partial<MetricRow> = {}): MetricRow {
  return {
    label,
    pageviews: 0,
    visitors: 0,
    visits: 0,
    bounces: 0,
    totaltimeSeconds: 0,
    ...counts,
  };
}

// The path rows of every window: views per path, the same in each block.
function pathRows(
  period: readonly MetricRow[],
  block: readonly MetricRow[] = period,
): TopPagesRows['paths'] {
  const asViews = (rows: readonly MetricRow[]) =>
    rows.map((row) => ({ label: row.label, value: row.pageviews }));
  return {
    period: { rows: asViews(period), capped: false },
    blocks: Array.from({ length: BLOCK_COUNT }, () => ({ rows: asViews(block), capped: false })),
  };
}

function rowsOf(paths: TopPagesRows['paths'], entries: MetricRow[] = [], exits: MetricRow[] = []) {
  return { paths, entries, exits };
}

describe('fetchTopPagesRows', () => {
  function recordingUmami(answer: (query: MetricQuery, range: TimeRange) => MetricRows) {
    const requests: { websiteId: string; range: TimeRange; query: MetricQuery }[] = [];
    const umami = fakeUmami({
      metricRows: (websiteId, range, query) => {
        requests.push({ websiteId, range, query });
        return Promise.resolve(answer(query, range));
      },
    });
    return { umami, requests };
  }

  it('asks for paths in the period and each of the 6 blocks, and entries and exits in the period only', async () => {
    const { umami, requests } = recordingUmami(() => ({ rows: [], capped: false }));

    await fetchTopPagesRows(umami, WEBSITE_ID, WINDOWS);

    expect(requests).toHaveLength(9);
    expect(requests.every((request) => request.websiteId === WEBSITE_ID)).toBe(true);
    expect(requests.every((request) => request.query.filters === undefined)).toBe(true);
    expect(requests.filter((request) => request.query.type === 'path')).toHaveLength(7);
    for (const type of ['entry', 'exit']) {
      const ofType = requests.filter((request) => request.query.type === type);
      expect(ofType.map((request) => request.range.startAt)).toEqual([REPORT_PERIOD_START]);
    }
  });

  it('counts each path by its views, and keeps whether a list was capped', async () => {
    const { umami } = recordingUmami((query, range) => ({
      rows: [metricRow('/blog/', { pageviews: 900, visits: 300 })],
      capped: query.type === 'path' && range.startAt !== REPORT_PERIOD_START,
    }));

    const rows = await fetchTopPagesRows(umami, WEBSITE_ID, WINDOWS);

    expect(rows.paths.period).toEqual({ rows: [{ label: '/blog/', value: 900 }], capped: false });
    expect(rows.paths.blocks.every((block) => block?.capped === true)).toBe(true);
    expect(rows.entries).toEqual([metricRow('/blog/', { pageviews: 900, visits: 300 })]);
  });

  it('fails when one request fails', async () => {
    const failure = new Error('Umami answered 503.');
    const umami = fakeUmami({ metricRows: () => Promise.reject(failure) });

    await expect(fetchTopPagesRows(umami, WEBSITE_ID, WINDOWS)).rejects.toBe(failure);
  });
});

describe('buildTopPages', () => {
  it(`keeps the top ${String(TOP_PAGES_LIMIT)} pages by views, each with its share of all views`, () => {
    const pages = Array.from({ length: 12 }, (_, index) =>
      metricRow(`/page-${String(index)}/`, { pageviews: 2_000 - index * 100 }),
    );

    const topPages = buildTopPages(rowsOf(pathRows(pages)), TOTAL_PAGEVIEWS, THRESHOLDS);

    expect(topPages.total).toBe(TOTAL_PAGEVIEWS);
    expect(topPages.items).toHaveLength(TOP_PAGES_LIMIT);
    expect(topPages.items[0]).toMatchObject({
      label: '/page-0/',
      name: '/page-0/',
      value: 2_000,
      sharePercent: 10,
      typical: 2_000,
      change: { percentChange: 0, lowVolume: false, noRecentHistory: false },
    });
    expect(topPages.items.at(-1)?.label).toBe('/page-9/');
  });

  it('compares views with a typical two weeks', () => {
    const paths = pathRows(
      [metricRow('/grant/', { pageviews: 1_500 })],
      [metricRow('/grant/', { pageviews: 1_000 })],
    );

    const [grant] = buildTopPages(rowsOf(paths), TOTAL_PAGEVIEWS, THRESHOLDS).items;

    expect(grant).toMatchObject({ typical: 1_000, change: { percentChange: 50 } });
  });

  it('keeps paths as Umami records them, English and Spanish apart', () => {
    const paths = pathRows([
      metricRow('/grant/', { pageviews: 500 }),
      metricRow('/es/grant/', { pageviews: 400 }),
      metricRow('/blog/page/2/', { pageviews: 300 }),
    ]);

    const topPages = buildTopPages(rowsOf(paths), TOTAL_PAGEVIEWS, THRESHOLDS);

    expect(topPages.items.map((item) => item.label)).toEqual([
      '/grant/',
      '/es/grant/',
      '/blog/page/2/',
    ]);
  });

  it('gives each page the visits that started and ended on it', () => {
    const paths = pathRows([
      metricRow('/', { pageviews: 900 }),
      metricRow('/blog/', { pageviews: 600 }),
    ]);
    const entries = [
      metricRow('/blog/', { pageviews: 250, visits: 250 }),
      metricRow('/', { pageviews: 700, visits: 700 }),
    ];
    const exits = [metricRow('/', { pageviews: 400, visits: 400 })];

    const topPages = buildTopPages(rowsOf(paths, entries, exits), TOTAL_PAGEVIEWS, THRESHOLDS);

    expect(topPages.items.map(({ label, entries, exits }) => ({ label, entries, exits }))).toEqual([
      { label: '/', entries: 700, exits: 400 },
      { label: '/blog/', entries: 250, exits: 0 },
    ]);
  });

  it('gives the Unknown page the entries and exits Umami records with no path', () => {
    const paths = pathRows([metricRow(null, { pageviews: 300 })]);
    const entries = [metricRow('', { visits: 120 })];
    const exits = [metricRow(null, { visits: 90 })];

    const [unknown] = buildTopPages(
      rowsOf(paths, entries, exits),
      TOTAL_PAGEVIEWS,
      THRESHOLDS,
    ).items;

    expect(unknown).toMatchObject({ label: UNKNOWN_LABEL, entries: 120, exits: 90 });
  });

  it('gives no share when the period has no views', () => {
    const paths = pathRows([metricRow('/', { pageviews: 40 })]);

    const [home] = buildTopPages(rowsOf(paths), 0, THRESHOLDS).items;

    expect(home).toMatchObject({ sharePercent: null });
  });

  it('returns no pages for a period with no views', () => {
    const topPages = buildTopPages(rowsOf(pathRows([])), 0, THRESHOLDS);

    expect(topPages).toEqual({ total: 0, items: [] });
  });

  it('gives no baseline to a page missing from a capped block', () => {
    const paths = pathRows([metricRow('/rare/', { pageviews: 300 })], []);
    const firstBlock = paths.blocks[0];
    if (firstBlock === null || firstBlock === undefined) throw new Error('no first block');
    paths.blocks[0] = { ...firstBlock, capped: true };

    const [rare] = buildTopPages(rowsOf(paths), TOTAL_PAGEVIEWS, THRESHOLDS).items;

    expect(rare).toMatchObject({
      typical: null,
      change: { percentChange: null, lowVolume: false, noRecentHistory: false },
    });
  });
});
