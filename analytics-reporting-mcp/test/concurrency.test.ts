import { describe, expect, it } from 'vitest';
import { withConcurrencyLimit } from '../src/umami/concurrency.js';
import type { WebsiteStats } from '../src/umami/stats.js';
import { fakeUmami, WINDOW_STATS } from './helpers.js';

const RANGE = { startAt: 0, endAt: 1 };

interface Pending {
  id: string;
  resolve: (stats: WebsiteStats) => void;
  reject: (error: Error) => void;
}

// A reader whose stats calls wait until the test settles them, and which
// records how many run at once.
function deferredReader() {
  const pending: Pending[] = [];
  const started: string[] = [];
  let running = 0;
  let mostRunning = 0;
  const stats = (websiteId: string) =>
    new Promise<WebsiteStats>((resolve, reject) => {
      started.push(websiteId);
      running += 1;
      mostRunning = Math.max(mostRunning, running);
      const done = () => {
        running -= 1;
      };
      pending.push({
        id: websiteId,
        resolve: (value) => {
          done();
          resolve(value);
        },
        reject: (error) => {
          done();
          reject(error);
        },
      });
    });
  return {
    reader: fakeUmami({ stats }),
    pending,
    started,
    mostRunning: () => mostRunning,
  };
}

// Lets queued promise callbacks run.
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

describe('withConcurrencyLimit', () => {
  it('runs at most max requests at once, in call order, and resolves all of them', async () => {
    const { reader, pending, started, mostRunning } = deferredReader();
    const limited = withConcurrencyLimit(reader, 2);

    const calls = ['a', 'b', 'c', 'd', 'e'].map((id) => limited.stats(id, RANGE));
    await settle();
    expect(started).toEqual(['a', 'b']);

    while (pending.length > 0) {
      pending.shift()?.resolve({ ...WINDOW_STATS, visits: started.length });
      await settle();
    }

    expect(started).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(mostRunning()).toBe(2);
    await expect(Promise.all(calls)).resolves.toHaveLength(5);
  });

  it('frees the slot of a rejected request', async () => {
    const { reader, pending, started } = deferredReader();
    const limited = withConcurrencyLimit(reader, 1);
    const failure = new Error('Umami answered 503.');

    const first = limited.stats('a', RANGE);
    const second = limited.stats('b', RANGE);
    await settle();
    pending.shift()?.reject(failure);
    await expect(first).rejects.toBe(failure);
    await settle();

    expect(started).toEqual(['a', 'b']);
    pending.shift()?.resolve(WINDOW_STATS);
    await expect(second).resolves.toEqual(WINDOW_STATS);
  });

  it('shares one limit across every kind of request', async () => {
    const { reader, started } = deferredReader();
    const metricCalls: string[] = [];
    const limited = withConcurrencyLimit(
      {
        ...reader,
        metricRows: (websiteId) => {
          metricCalls.push(websiteId);
          return Promise.resolve({ rows: [], capped: false });
        },
      },
      1,
    );

    void limited.stats('a', RANGE);
    void limited.metricRows('b', RANGE, { type: 'country' });
    await settle();

    expect(started).toEqual(['a']);
    expect(metricCalls).toEqual([]);
  });
});
