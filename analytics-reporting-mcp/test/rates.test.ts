import { describe, expect, it } from 'vitest';
import { collectRate, type RateDefinition } from '../src/report/rates.js';
import { listWindows, reportWindows, type TimeRange } from '../src/report/windows.js';
import type { UmamiFilters } from '../src/umami/filters.js';
import { fakeUmami, REPORT_PERIOD_START, REPORT_TO, WEBSITE_ID, WINDOW_STATS } from './helpers.js';

const WINDOWS = listWindows(reportWindows(REPORT_TO));
const BLOCK_STARTS = WINDOWS.threeMonthBlocks.map((block) => Date.parse(block.from));
const OPTIONS = { lowVolumeThreshold: 100 };

const CLICKED: UmamiFilters = {
  event: 'button_form',
  eventProperties: [{ name: 'current-path', value: 'contact' }],
};
const VISITED: UmamiFilters = { path: 'c./contact/' };
const DEFINITION: RateDefinition = { clickedFilters: [CLICKED], visitedFilters: VISITED };

interface WindowCounts {
  period: number;
  /** One per block, oldest first; a single number is every block. */
  blocks: number | readonly number[];
}

// The count of the window that starts at range.startAt.
function countIn(counts: WindowCounts, range: TimeRange): number {
  if (range.startAt === REPORT_PERIOD_START) return counts.period;
  if (typeof counts.blocks === 'number') return counts.blocks;
  const count = counts.blocks[BLOCK_STARTS.indexOf(range.startAt)];
  if (count === undefined) throw new Error(`No count for the window at ${String(range.startAt)}`);
  return count;
}

// An Umami whose events/stats answers `clickers` unique visitors for each
// clicked filter, and whose stats answers `visitors`; it records each request.
function recordingUmami(clickers: WindowCounts, visitors: WindowCounts) {
  const eventStatsRequests: { range: TimeRange; filters: UmamiFilters | undefined }[] = [];
  const statsRequests: { range: TimeRange; filters: UmamiFilters | undefined }[] = [];
  const umami = fakeUmami({
    eventStats: (_websiteId, range, filters) => {
      eventStatsRequests.push({ range, filters });
      const count = countIn(clickers, range);
      return Promise.resolve({ events: count * 2, visitors: count, visits: count });
    },
    stats: (_websiteId, range, filters) => {
      statsRequests.push({ range, filters });
      return Promise.resolve({ ...WINDOW_STATS, visitors: countIn(visitors, range) });
    },
  });
  return { umami, eventStatsRequests, statsRequests };
}

describe('collectRate', () => {
  it('divides the visitors who clicked by the visitors to the page, 1 decimal', async () => {
    const { umami } = recordingUmami({ period: 13, blocks: 10 }, { period: 100, blocks: 200 });

    const rate = await collectRate(umami, WEBSITE_ID, WINDOWS, DEFINITION, OPTIONS);

    expect(rate).toEqual({
      clickers: 13,
      visitors: 100,
      ratePercent: 13,
      typicalRatePercent: 5,
      change: { pointChange: 8, lowVolume: false },
    });
  });

  it('asks events/stats with each clicked filter and stats with the visited filter, for every window', async () => {
    const other: UmamiFilters = { event: 'button_form', eventProperties: [] };
    const { umami, eventStatsRequests, statsRequests } = recordingUmami(
      { period: 0, blocks: 0 },
      { period: 0, blocks: 0 },
    );

    await collectRate(
      umami,
      WEBSITE_ID,
      WINDOWS,
      { clickedFilters: [CLICKED, other], visitedFilters: VISITED },
      OPTIONS,
    );

    expect(eventStatsRequests).toHaveLength(14);
    expect(eventStatsRequests.filter((request) => request.filters === CLICKED)).toHaveLength(7);
    expect(eventStatsRequests.filter((request) => request.filters === other)).toHaveLength(7);
    expect(statsRequests).toHaveLength(7);
    expect(statsRequests.every((request) => request.filters === VISITED)).toBe(true);
  });

  it('adds up the visitors who clicked over every clicked filter', async () => {
    const { umami } = recordingUmami({ period: 7, blocks: 5 }, { period: 200, blocks: 200 });

    const rate = await collectRate(
      umami,
      WEBSITE_ID,
      WINDOWS,
      { clickedFilters: [CLICKED, { ...CLICKED }], visitedFilters: VISITED },
      OPTIONS,
    );

    expect(rate).toMatchObject({ clickers: 14, ratePercent: 7, typicalRatePercent: 5 });
  });

  it('takes the typical rate from mean clickers over mean visitors, not the mean of block rates', async () => {
    const { umami } = recordingUmami(
      { period: 20, blocks: [10, 30, 10, 30, 10, 30] },
      { period: 200, blocks: [100, 500, 100, 500, 100, 500] },
    );

    const rate = await collectRate(umami, WEBSITE_ID, WINDOWS, DEFINITION, OPTIONS);

    // 120 clickers ÷ 1,800 visitors; the mean of the block rates would be 8.0.
    expect(rate).toMatchObject({ typicalRatePercent: 6.7, change: { pointChange: 3.3 } });
  });

  it('flags low volume, with no change, when the period has fewer page visitors than the threshold', async () => {
    const { umami } = recordingUmami({ period: 13, blocks: 10 }, { period: 99, blocks: 200 });

    const rate = await collectRate(umami, WEBSITE_ID, WINDOWS, DEFINITION, OPTIONS);

    expect(rate).toMatchObject({
      ratePercent: 13.1,
      change: { pointChange: null, lowVolume: true },
    });
  });

  it('flags low volume when the blocks average fewer page visitors than the threshold', async () => {
    const { umami } = recordingUmami(
      { period: 13, blocks: 1 },
      { period: 100, blocks: [100, 100, 100, 100, 100, 99] },
    );

    const rate = await collectRate(umami, WEBSITE_ID, WINDOWS, DEFINITION, OPTIONS);

    expect(rate.change).toEqual({ pointChange: null, lowVolume: true });
  });

  it('gives no rate, never Infinity, when the page had no visitors', async () => {
    const { umami } = recordingUmami({ period: 3, blocks: 0 }, { period: 0, blocks: 0 });

    const rate = await collectRate(umami, WEBSITE_ID, WINDOWS, DEFINITION, {
      lowVolumeThreshold: 0,
    });

    expect(rate).toEqual({
      clickers: 3,
      visitors: 0,
      ratePercent: null,
      typicalRatePercent: null,
      change: { pointChange: null, lowVolume: false },
    });
  });

  it('gives no typical rate when every block starts before events were tracked, and does not ask for their clicks', async () => {
    const { umami, eventStatsRequests } = recordingUmami(
      { period: 13, blocks: 10 },
      { period: 100, blocks: 200 },
    );

    const rate = await collectRate(umami, WEBSITE_ID, WINDOWS, DEFINITION, {
      ...OPTIONS,
      trackedSince: '2026-11-30',
    });

    expect(eventStatsRequests.map((request) => request.range.startAt)).toEqual([
      REPORT_PERIOD_START,
    ]);
    expect(rate).toEqual({
      clickers: 13,
      visitors: 100,
      ratePercent: 13,
      typicalRatePercent: null,
      change: { pointChange: null, lowVolume: false },
    });
  });

  it('gives no typical rate when one block starts before events were tracked', async () => {
    const { umami } = recordingUmami({ period: 13, blocks: 10 }, { period: 100, blocks: 200 });

    const rate = await collectRate(umami, WEBSITE_ID, WINDOWS, DEFINITION, {
      ...OPTIONS,
      trackedSince: '2026-09-08',
    });

    expect(rate).toMatchObject({
      typicalRatePercent: null,
      change: { pointChange: null, lowVolume: false },
    });
  });

  it('fails when one request fails', async () => {
    const failure = new Error('Umami answered 503.');
    const umami = fakeUmami({ eventStats: () => Promise.reject(failure) });

    await expect(collectRate(umami, WEBSITE_ID, WINDOWS, DEFINITION, OPTIONS)).rejects.toBe(
      failure,
    );
  });
});
