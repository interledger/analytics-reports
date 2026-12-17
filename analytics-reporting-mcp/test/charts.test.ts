import { beforeAll, describe, expect, it } from 'vitest';
import { visitorsChart } from '../src/render/template/charts.js';
import type { ReportData } from '../src/report/reportData.js';
import type { WebsiteStatsFetcher } from '../src/umami/stats.js';
import { exampleReportData, fakeUmami, REPORT_PERIOD_START, WINDOW_STATS } from './helpers.js';

// The 12 blocks have 1,000 visitors each, except the oldest, from June 15,
// with 400; the period has 1,300.
const OLDEST_BLOCK_START = Date.UTC(2026, 5, 15);
const fetchStats: WebsiteStatsFetcher = (_websiteId, range) => {
  if (range.startAt === REPORT_PERIOD_START) {
    return Promise.resolve({ ...WINDOW_STATS, visitors: 1_300 });
  }
  if (range.startAt === OLDEST_BLOCK_START) {
    return Promise.resolve({ ...WINDOW_STATS, visitors: 400 });
  }
  return Promise.resolve(WINDOW_STATS);
};

let data: ReportData;
let chart: string;

beforeAll(async () => {
  data = await exampleReportData(fakeUmami({ stats: fetchStats }));
  chart = visitorsChart(data).toString();
});

describe('visitorsChart', () => {
  it('draws one bar per block and one for the period', () => {
    expect(chart.match(/<rect class="bar[ "]/g)).toHaveLength(13);
    expect(chart.match(/<rect class="bar period"/g)).toHaveLength(1);
  });

  it('draws bars in proportion to the visitors, the tallest the period', () => {
    const heights = [...chart.matchAll(/<rect class="bar[^"]*"[^>]* height="([\d.]+)"/g)].map(
      (match) => Number(match[1]),
    );

    const [oldest = 0, next = 0] = heights;
    const period = heights.at(-1) ?? 0;

    expect(heights).toHaveLength(13);
    expect(oldest / period).toBeCloseTo(400 / 1_300);
    expect(next / period).toBeCloseTo(1_000 / 1_300);
  });

  it('is an image with a title and a description', () => {
    expect(chart).toMatch(
      /^<svg [^>]*role="img"[^>]*aria-labelledby="visitors-chart-title visitors-chart-desc"/,
    );
    expect(chart).toContain('<title id="visitors-chart-title">Visitors per two weeks</title>');
    expect(chart).toContain('<desc id="visitors-chart-desc">');
  });

  it('describes every bar with its dates and visitors, oldest first', () => {
    const description = /<desc[^>]*>(.*?)<\/desc>/.exec(chart)?.[1] ?? '';

    expect(description).toContain('two weeks from June 15, 2026: 400');
    expect(description).toContain('two weeks from June 29, 2026: 1,000');
    expect(description).toContain('this period, from November 30, 2026: 1,300');
    expect(description.indexOf('June 15')).toBeLessThan(description.indexOf('June 29'));
  });

  it('labels each bar with its visitors and start, and the period in words, not color alone', () => {
    expect(chart).toContain('>Jun 15</text>');
    expect(chart).toContain('>400</text>');
    expect(chart).toContain('>This period</text>');
    expect(chart).toContain('>1,300</text>');
  });

  it('draws a chart with no visitors at all without dividing by zero', async () => {
    const empty = await exampleReportData(
      fakeUmami({ stats: () => Promise.resolve({ ...WINDOW_STATS, visitors: 0 }) }),
    );

    expect(visitorsChart(empty).toString()).not.toContain('NaN');
  });
});
