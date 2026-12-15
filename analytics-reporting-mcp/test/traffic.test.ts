import { describe, expect, it } from 'vitest';
import {
  buildTrafficSection,
  type BlockStats,
  type TrafficThresholds,
} from '../src/report/traffic.js';
import { reportWindows } from '../src/report/windows.js';
import type { WebsiteStats } from '../src/umami/stats.js';

// The 6 older blocks: bounce rate 40%, 120 s a visit.
const OLDER: WebsiteStats = {
  visitors: 2_000,
  visits: 2_500,
  pageviews: 5_000,
  bounces: 1_000,
  totaltimeSeconds: 300_000,
};
// The 6 latest blocks, the 3-month baseline: bounce rate 50%, 100 s a visit.
const LATEST: WebsiteStats = {
  visitors: 1_000,
  visits: 1_500,
  pageviews: 3_000,
  bounces: 750,
  totaltimeSeconds: 150_000,
};
// The period: bounce rate 55%, 90 s a visit.
const PERIOD: WebsiteStats = {
  visitors: 1_100,
  visits: 1_800,
  pageviews: 2_700,
  bounces: 990,
  totaltimeSeconds: 162_000,
};
const ZERO: WebsiteStats = {
  visitors: 0,
  visits: 0,
  pageviews: 0,
  bounces: 0,
  totaltimeSeconds: 0,
};

function blocksOf(older: WebsiteStats, latest: WebsiteStats): BlockStats[] {
  return reportWindows('2026-12-13').blocks.map((window, index) => ({
    window,
    stats: index < 6 ? older : latest,
  }));
}

function thresholds(
  lowVolumeThreshold: number,
  anomalyThresholdPercent = 20,
  anomalyThresholdPoints = 5,
): TrafficThresholds {
  return { lowVolumeThreshold, anomalyThresholdPercent, anomalyThresholdPoints };
}

function standardSection() {
  return buildTrafficSection(PERIOD, blocksOf(OLDER, LATEST), thresholds(100));
}

describe('buildTrafficSection', () => {
  it('reports the period with its rates', () => {
    expect(standardSection().period).toEqual({
      ...PERIOD,
      bounceRatePercent: 55,
      avgVisitDurationSeconds: 90,
    });
  });

  it('averages the latest 6 blocks for the 3-month baseline', () => {
    expect(standardSection().threeMonths).toEqual({
      ...LATEST,
      bounceRatePercent: 50,
      avgVisitDurationSeconds: 100,
    });
  });

  it('averages all 12 blocks for the 6-month baseline, with rates from the summed totals', () => {
    expect(standardSection().sixMonths).toEqual({
      visitors: 1_500,
      visits: 2_000,
      pageviews: 4_000,
      bounces: 875,
      totaltimeSeconds: 225_000,
      bounceRatePercent: 43.8,
      avgVisitDurationSeconds: 113,
    });
  });

  it('works out the changes against each baseline, from the figures as reported', () => {
    // 6 months: bounce rate 55 − 43.8 (not 43.75), visit duration 90 against 113 (not 112.5).
    const percent = (percentChange: number) => ({ percentChange, lowVolume: false });
    expect(standardSection().changes).toEqual({
      visitors: { threeMonths: percent(10), sixMonths: percent(-26.7), anomaly: null },
      visits: { threeMonths: percent(20), sixMonths: percent(-10), anomaly: null },
      pageviews: { threeMonths: percent(-10), sixMonths: percent(-32.5), anomaly: null },
      bounceRatePercent: {
        threeMonths: { pointChange: 5, lowVolume: false },
        sixMonths: { pointChange: 11.2, lowVolume: false },
        anomaly: 'up',
      },
      avgVisitDurationSeconds: {
        threeMonths: percent(-10),
        sixMonths: percent(-20.4),
        anomaly: null,
      },
    });
  });

  it('flags each metric that changed past its threshold against both baselines', () => {
    // Percent threshold 10: views (−10, −32.5) and visit duration (−10, −20.4)
    // drop against both; visitors (+10, −26.7) and visits (+20, −10) go both ways.
    // Points threshold 12: bounce rate (+5, +11.2) is under it.
    const changes = buildTrafficSection(
      PERIOD,
      blocksOf(OLDER, LATEST),
      thresholds(100, 10, 12),
    ).changes;
    expect({
      visitors: changes.visitors.anomaly,
      visits: changes.visits.anomaly,
      pageviews: changes.pageviews.anomaly,
      bounceRatePercent: changes.bounceRatePercent.anomaly,
      avgVisitDurationSeconds: changes.avgVisitDurationSeconds.anomaly,
    }).toEqual({
      visitors: null,
      visits: null,
      pageviews: 'down',
      bounceRatePercent: null,
      avgVisitDurationSeconds: 'down',
    });
  });

  it('gives a change a reader gets again from the rounded figures', () => {
    // Period 79.6 s a visit, reported as 80; baseline 115.5 s, reported as 116.
    // 80 ÷ 116 − 1 is −31.0%; the unrounded figures would give −31.1%.
    const period = { ...ZERO, visits: 1_000, totaltimeSeconds: 79_600 };
    const block = { ...ZERO, visits: 1_000, totaltimeSeconds: 115_500 };
    const section = buildTrafficSection(period, blocksOf(block, block), thresholds(100));
    expect(section.period.avgVisitDurationSeconds).toBe(80);
    expect(section.threeMonths.avgVisitDurationSeconds).toBe(116);
    expect(section.changes.avgVisitDurationSeconds.threeMonths.percentChange).toBe(-31);
  });

  it('rounds a change of exactly half a tenth away from zero, up or down', () => {
    const block = { ...ZERO, visits: 2_000 };
    const changeIn = (visits: number) =>
      buildTrafficSection({ ...ZERO, visits }, blocksOf(block, block), thresholds(0)).changes.visits
        .threeMonths.percentChange;
    expect(changeIn(1_955)).toBe(-2.3);
    expect(changeIn(2_045)).toBe(2.3);
  });

  it('averages empty blocks into the baselines, as Umami reports days before tracking as zeros', () => {
    const blocks = blocksOf(ZERO, LATEST);
    expect(buildTrafficSection(PERIOD, blocks, thresholds(100)).sixMonths.visits).toBe(750);
  });

  it('flags low volume, not a drop, when the period has no visits against a busy baseline', () => {
    const changes = buildTrafficSection(ZERO, blocksOf(OLDER, LATEST), thresholds(100)).changes;
    expect(changes.visits.threeMonths).toEqual({ percentChange: null, lowVolume: true });
    expect(changes.bounceRatePercent.sixMonths).toEqual({ pointChange: null, lowVolume: true });
  });

  it('refuses any number of blocks but 12', () => {
    const tooFew = blocksOf(OLDER, LATEST).slice(-3);
    expect(() => buildTrafficSection(PERIOD, tooFew, thresholds(100))).toThrow(
      'The baselines need 12 blocks, got 3.',
    );
  });

  it('keeps the raw figures of each block, oldest first', () => {
    expect(standardSection().blocks).toHaveLength(12);
    expect(standardSection().blocks[0]).toEqual({ from: '2026-06-15', to: '2026-06-28', ...OLDER });
    expect(standardSection().blocks.at(-1)).toEqual({
      from: '2026-11-16',
      to: '2026-11-29',
      ...LATEST,
    });
  });

  it('flags low volume instead of a change when a count is below the threshold', () => {
    // Threshold 2,000: period visitors (1,100) and visits (1,800) are below it,
    // period and 3-month views (2,700 and 3,000) are not.
    const low = buildTrafficSection(PERIOD, blocksOf(OLDER, LATEST), thresholds(2_000)).changes;
    expect(low.visitors.threeMonths).toEqual({ percentChange: null, lowVolume: true });
    expect(low.pageviews.threeMonths).toEqual({ percentChange: -10, lowVolume: false });
  });

  it('flags low volume for rates when the period has fewer visits than the threshold', () => {
    const low = buildTrafficSection(PERIOD, blocksOf(OLDER, LATEST), thresholds(2_000)).changes;
    expect(low.bounceRatePercent.sixMonths).toEqual({ pointChange: null, lowVolume: true });
    expect(low.avgVisitDurationSeconds.threeMonths).toEqual({
      percentChange: null,
      lowVolume: true,
    });
  });

  it('flags low volume for rates when the baseline has fewer visits than the threshold', () => {
    // 3-month visits 1,500 are below 1,600; period visits 1,800 are not.
    const low = buildTrafficSection(PERIOD, blocksOf(OLDER, LATEST), thresholds(1_600)).changes;
    expect(low.bounceRatePercent.threeMonths).toEqual({ pointChange: null, lowVolume: true });
    expect(low.bounceRatePercent.sixMonths).toEqual({ pointChange: 11.2, lowVolume: false });
  });

  it('has no rates and no changes for windows without visits', () => {
    const empty = buildTrafficSection(ZERO, blocksOf(ZERO, ZERO), thresholds(0));
    expect(empty.period.bounceRatePercent).toBeNull();
    expect(empty.period.avgVisitDurationSeconds).toBeNull();
    expect(empty.changes.visitors.threeMonths).toEqual({ percentChange: null, lowVolume: false });
    expect(empty.changes.bounceRatePercent.threeMonths).toEqual({
      pointChange: null,
      lowVolume: false,
    });
    expect(empty.changes.avgVisitDurationSeconds.sixMonths).toEqual({
      percentChange: null,
      lowVolume: false,
    });
  });
});
