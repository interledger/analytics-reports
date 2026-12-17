import { describe, expect, it } from 'vitest';
import { collectAcrossBlocks } from '../src/report/acrossBlocks.js';
import { listWindows, reportWindows, type DateWindow } from '../src/report/windows.js';

const WINDOWS = listWindows(reportWindows('2026-12-13'));

// Answers each window with its first day, and records what it was asked.
function recordingFetch() {
  const asked: string[] = [];
  const fetch = (window: DateWindow) => {
    asked.push(window.from);
    return Promise.resolve(window.from);
  };
  return { fetch, asked };
}

describe('collectAcrossBlocks', () => {
  it('fetches the period and each of the 6 blocks once', async () => {
    const { fetch, asked } = recordingFetch();

    const result = await collectAcrossBlocks(WINDOWS, fetch);

    expect(result.period).toBe('2026-11-30');
    expect(result.blocks).toEqual(WINDOWS.threeMonthBlocks.map((block) => block.from));
    expect(asked.toSorted()).toEqual(
      ['2026-11-30', ...WINDOWS.threeMonthBlocks.map((block) => block.from)].toSorted(),
    );
  });

  it('gives null, without fetching it, for a block that starts before trackedSince', async () => {
    const { fetch, asked } = recordingFetch();

    // The second block runs 2026-09-21 to 2026-10-04.
    const result = await collectAcrossBlocks(WINDOWS, fetch, '2026-09-22');

    expect(result.blocks.slice(0, 2)).toEqual([null, null]);
    expect(result.blocks[2]).toBe('2026-10-05');
    expect(asked).not.toContain('2026-09-07');
    expect(asked).not.toContain('2026-09-21');
    expect(asked).toHaveLength(5);
  });

  it('fetches a block that starts on trackedSince', async () => {
    const { fetch } = recordingFetch();

    const result = await collectAcrossBlocks(WINDOWS, fetch, '2026-09-07');

    expect(result.blocks[0]).toBe('2026-09-07');
  });

  it('fails when one fetch fails', async () => {
    const failure = new Error('Umami answered 503.');
    const fetch = (window: DateWindow) =>
      window.from === '2026-10-05' ? Promise.reject(failure) : Promise.resolve(window.from);

    await expect(collectAcrossBlocks(WINDOWS, fetch)).rejects.toBe(failure);
  });
});
