import { describe, expect, it } from 'vitest';
import {
  addDays,
  baselineBlocks,
  lastYearWindow,
  listWindows,
  newestBlock,
  PERIOD_DAYS,
  reportWindows,
  SIX_MONTH_BLOCKS,
  todayUtc,
  windowTimeRange,
  type DateWindow,
} from '../src/report/windows.js';

const MS_PER_DAY = 86_400_000;

function lengthInDays(window: DateWindow): number {
  return (Date.parse(window.to) - Date.parse(window.from)) / MS_PER_DAY + 1;
}

function expectBackToBack(windows: readonly DateWindow[]): void {
  for (let index = 1; index < windows.length; index += 1) {
    expect(windows[index]?.from).toBe(addDays(windows[index - 1]?.to ?? '', 1));
  }
}

describe('reportWindows', () => {
  it('makes the 14 days ending on `to` the period, and 12 blocks before it', () => {
    const { period, blocks } = reportWindows('2026-12-13');
    expect(period).toEqual({ from: '2026-11-30', to: '2026-12-13' });
    expect(blocks).toHaveLength(SIX_MONTH_BLOCKS);
    expect(blocks[0]).toEqual({ from: '2026-06-15', to: '2026-06-28' });
    expect(blocks.at(-1)).toEqual({ from: '2026-11-16', to: '2026-11-29' });
  });

  it.each(['2026-12-13', '2027-01-05', '2028-03-01', '2024-02-29'])(
    'leaves no gap and no overlap for a period ending %s',
    (to) => {
      const { period, blocks } = reportWindows(to);
      expectBackToBack([...blocks, period]);
      for (const window of [...blocks, period]) {
        expect(lengthInDays(window)).toBe(PERIOD_DAYS);
      }
    },
  );

  it('crosses a year boundary', () => {
    expect(reportWindows('2027-01-05').period).toEqual({ from: '2026-12-23', to: '2027-01-05' });
  });

  it('counts February 29 in a leap year', () => {
    expect(reportWindows('2028-03-01').period).toEqual({ from: '2028-02-17', to: '2028-03-01' });
  });
});

describe('baselineBlocks', () => {
  const blocks = Array.from({ length: SIX_MONTH_BLOCKS }, (_, index) => index);

  it('gives the 3-month baseline the latest 6 blocks and the 6-month baseline all 12', () => {
    expect(baselineBlocks(blocks)).toEqual({
      threeMonths: [6, 7, 8, 9, 10, 11],
      sixMonths: blocks,
    });
  });

  it.each([0, 11, 13])('refuses %i blocks', (count) => {
    expect(() => baselineBlocks(Array.from({ length: count }, () => 0))).toThrow(
      `The baselines need 12 blocks, got ${String(count)}.`,
    );
  });
});

describe('windowTimeRange', () => {
  it('runs from the first millisecond of the first day to the last of the last day, in UTC', () => {
    expect(windowTimeRange({ from: '2026-11-30', to: '2026-12-13' })).toEqual({
      startAt: Date.UTC(2026, 10, 30),
      endAt: Date.UTC(2026, 11, 14) - 1,
    });
  });
});

describe('todayUtc', () => {
  it('is the UTC date, whatever the local time zone', () => {
    expect(todayUtc(new Date('2026-12-14T23:30:00-05:00'))).toBe('2026-12-15');
  });
});

describe('lastYearWindow', () => {
  it('is the 14 days ending 364 days before the period ends', () => {
    expect(lastYearWindow({ from: '2026-11-30', to: '2026-12-13' })).toEqual({
      from: '2025-12-01',
      to: '2025-12-14',
    });
  });

  it('starts on the same weekday as the period', () => {
    const period = { from: '2028-02-17', to: '2028-03-01' };
    const lastYear = lastYearWindow(period);
    expect(new Date(lastYear.from).getUTCDay()).toBe(new Date(period.from).getUTCDay());
    expect(lengthInDays(lastYear)).toBe(PERIOD_DAYS);
  });
});

describe('newestBlock', () => {
  it('is the last block, the one just before the period', () => {
    expect(newestBlock(reportWindows('2026-12-13').blocks)).toEqual({
      from: '2026-11-16',
      to: '2026-11-29',
    });
  });

  it('refuses no blocks', () => {
    expect(() => newestBlock([])).toThrow('No blocks.');
  });
});

describe('listWindows', () => {
  it('gives the period and the last 6 of the 12 blocks, oldest first', () => {
    const { period, threeMonthBlocks } = listWindows(reportWindows('2026-12-13'));

    expect(period).toEqual({ from: '2026-11-30', to: '2026-12-13' });
    expect(threeMonthBlocks).toHaveLength(6);
    expect(threeMonthBlocks[0]).toEqual({ from: '2026-09-07', to: '2026-09-20' });
    expect(threeMonthBlocks.at(-1)).toEqual({ from: '2026-11-16', to: '2026-11-29' });
  });
});
